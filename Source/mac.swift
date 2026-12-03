import Cocoa
import CryptoKit
import WebKit
import UniformTypeIdentifiers

private let projectType = UTType(exportedAs: "de.piwire.project", conformingTo: .json)
private let symbolType = UTType(exportedAs: "de.piwire.symbol", conformingTo: .json)

final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandler, WKNavigationDelegate {
    private var window: NSWindow!
    private var web: WKWebView!
    private var file: URL?
    private var pendingFile: URL?
    private var fileRevision: String?
    private var pendingRevision: String?
    private var mcpWorkspace: URL?
    private var externalDocuments: [URL] = []
    private var rendererReady = false
    private var openingExternalDocument = false
    private var allowClose = false
    private var pdfWeb: WKWebView?
    private var pdfRequest: (id: Int, destination: URL)?
    private let updates = ReleaseUpdates()
    private let simulation = SimulationHost()
    private let mcpBridge = MCPBridge()
    private let defaults = UserDefaults.standard
    private let systemLanguage = Locale.preferredLanguages.first?.lowercased().hasPrefix("de") == true ? "de" : "en"

    private var language: String {
        let choice = defaults.string(forKey: "language")
        return choice == "de" || choice == "en" ? choice! : systemLanguage
    }

    private func text(_ de: String, _ en: String) -> String {
        language == "de" ? de : en
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        Task { @MainActor in
            do { if try await updates.resumeOnLaunch() { allowClose = true; NSApp.terminate(nil); return } } catch { updates.failed(error) }
            startApplication()
        }
    }

    private func startApplication() {
        let localBuild = Bundle.main.object(forInfoDictionaryKey: "PiWireLocalBuild") as? Bool == true
        defaults.register(defaults: ["language": "system", "autoUpdates": !localBuild, "ignoreUpdates": false,
                                     "updateFailures": 0, "skippedVersion": "", "showGrid": true, "appearance": "light",
                                     "accentColor": "", "showSimulationReadings": true, "pythonEditorSize": 12, "pythonWrap": false,
                                     "recoverProjects": true, "startupProject": "blank", "defaultWireColor": "#23323b",
                                     "mcpAccess": "read", "mcpPython": false])
        NSApp.setActivationPolicy(.regular)
        applyAppearance()
        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(self, name: "bridge")
        web = WKWebView(frame: .zero, configuration: configuration)
        web.navigationDelegate = self
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1360, height: 860),
                          styleMask: [.titled, .closable, .resizable, .miniaturizable],
                          backing: .buffered, defer: false)
        window.minSize = NSSize(width: 1080, height: 680)
        window.contentView = web
        window.delegate = self
        window.center()

        let url = Bundle.main.resourceURL!.appendingPathComponent("web/index.html")
        web.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        buildMenus()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
    }

    private func buildMenus() {
        window.title = "PiWire — " + text("Schaltplanstudio", "Schematic Editor")
        let root = NSMenu()
        func menu(_ title: String) -> NSMenu {
            let item = NSMenuItem(title: title, action: nil, keyEquivalent: "")
            let submenu = NSMenu(title: title)
            item.submenu = submenu
            root.addItem(item)
            return submenu
        }
        func command(_ menu: NSMenu, _ title: String, _ action: String, _ key: String = "",
                     modifiers: NSEvent.ModifierFlags = .command) {
            let item = NSMenuItem(title: title, action: #selector(editorAction(_:)), keyEquivalent: key)
            item.representedObject = action
            item.keyEquivalentModifierMask = modifiers
            item.target = self
            menu.addItem(item)
        }

        let application = menu("PiWire")
        application.addItem(withTitle: text("Über PiWire", "About PiWire"),
                            action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        application.addItem(.separator())
        command(application, text("Einstellungen …", "Settings…"), "settings", ",")
        application.addItem(.separator())
        application.addItem(withTitle: text("PiWire ausblenden", "Hide PiWire"),
                            action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        application.addItem(withTitle: text("Andere ausblenden", "Hide Others"),
                            action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        application.items.last?.keyEquivalentModifierMask = [.command, .option]
        application.addItem(withTitle: text("Alle einblenden", "Show All"),
                            action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
        application.addItem(.separator())
        application.addItem(withTitle: text("PiWire beenden", "Quit PiWire"), action: #selector(quit), keyEquivalent: "q").target = self

        let files = menu(text("Ablage", "File"))
        command(files, text("Neu", "New"), "new", "n")
        command(files, text("Öffnen …", "Open…"), "open", "o")
        files.addItem(.separator())
        command(files, text("Speichern", "Save"), "save", "s")
        command(files, text("Speichern unter …", "Save As…"), "saveAs", "s", modifiers: [.command, .shift])
        files.addItem(.separator())
        command(files, text("Projekt umbenennen …", "Rename Project…"), "renameProject")
        let exportItem = NSMenuItem(title: text("Exportieren", "Export"), action: nil, keyEquivalent: "")
        let exportMenu = NSMenu(title: exportItem.title)
        command(exportMenu, "PDF …", "exportPDF")
        command(exportMenu, "SVG …", "exportSVG")
        exportItem.submenu = exportMenu
        files.addItem(exportItem)
        files.addItem(.separator())
        files.addItem(withTitle: text("Fenster schließen", "Close Window"),
                      action: #selector(NSWindow.performClose(_:)), keyEquivalent: "w")

        let edit = menu(text("Bearbeiten", "Edit"))
        command(edit, text("Rückgängig", "Undo"), "undo", "z")
        command(edit, text("Wiederholen", "Redo"), "redo", "z", modifiers: [.command, .shift])
        command(edit, text("Duplizieren", "Duplicate"), "duplicate", "d")
        command(edit, text("Auswahl umbenennen …", "Rename Selection…"), "renameSelection",
                String(UnicodeScalar(NSF2FunctionKey)!), modifiers: [])
        edit.addItem(.separator())
        edit.addItem(withTitle: text("Ausschneiden", "Cut"), action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        command(edit, text("Kopieren", "Copy"), "copyComponent", "c")
        command(edit, text("Einfügen", "Paste"), "pasteComponent", "v")
        edit.addItem(withTitle: text("Alles auswählen", "Select All"), action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")

        let view = menu(text("Darstellung", "View"))
        command(view, text("Bauteile ein-/ausblenden", "Toggle Components"), "toggleParts")
        command(view, text("Eigenschaften ein-/ausblenden", "Toggle Properties"), "toggleInspector")
        view.addItem(.separator())
        command(view, text("Einpassen", "Fit to View"), "fit")
        command(view, text("Vergrößern", "Zoom In"), "zoomIn")
        command(view, text("Verkleinern", "Zoom Out"), "zoomOut")

        let windows = menu(text("Fenster", "Window"))
        windows.addItem(withTitle: text("Minimieren", "Minimize"),
                        action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        NSApp.windowsMenu = windows

        let help = menu(text("Hilfe", "Help"))
        command(help, text("PiWire-Hilfe", "PiWire Help"), "help")
        NSApp.helpMenu = help
        NSApp.mainMenu = root
    }

    @objc private func editorAction(_ sender: NSMenuItem) {
        guard let action = sender.representedObject as? String else { return }
        if action == "copyComponent" || action == "pasteComponent" {
            let selector = action == "copyComponent" ? #selector(NSText.copy(_:)) : #selector(NSText.paste(_:))
            web.evaluateJavaScript("window.componentClipboard('\(action)')") { result, _ in
                if result as? Bool != true { NSApp.sendAction(selector, to: nil, from: nil) }
            }
        } else {
            web.evaluateJavaScript("window.menuAction('\(action)')")
        }
    }

    @objc private func quit() { NSApp.terminate(nil) }

    private func applyAppearance() {
        let setting = defaults.string(forKey: "appearance")
        NSApp.appearance = setting == "system" ? nil : NSAppearance(named: setting == "dark" ? .darkAqua : .aqua)
    }

    private func preferences(_ changes: [String: Any]) -> [String: Any] {
        let previousLanguage = language
        if let value = changes["language"] as? String, ["system", "de", "en"].contains(value) {
            defaults.set(value, forKey: "language")
        }
        if let value = changes["autoUpdates"] as? Bool {
            defaults.set(value, forKey: "autoUpdates")
            if value { defaults.set(false, forKey: "ignoreUpdates") }
        }
        if changes["ignoreUpdates"] as? Bool == true {
            defaults.set(true, forKey: "ignoreUpdates")
            defaults.set(false, forKey: "autoUpdates")
        }
        if let value = changes["updateFailures"] as? Int, (0...5).contains(value) {
            defaults.set(value, forKey: "updateFailures")
        }
        if let value = changes["skippedVersion"] as? String, value.count <= 32 {
            defaults.set(value, forKey: "skippedVersion")
        }
        for key in ["partsHidden", "inspectorHidden", "tourSeen", "showGrid", "showSimulationReadings", "pythonWrap", "recoverProjects", "mcpPython"] {
            if let value = changes[key] as? Bool { defaults.set(value, forKey: key) }
        }
        if let accent = changes["accentColor"] as? String, accent.isEmpty || accent.range(of: #"^#[0-9a-fA-F]{6}$"#, options: .regularExpression) != nil { defaults.set(accent.lowercased(), forKey: "accentColor") }
        if let appearance = changes["appearance"] as? String, ["system", "light", "dark"].contains(appearance) {
            defaults.set(appearance, forKey: "appearance")
            applyAppearance()
        }
        if let gridStyle = changes["gridStyle"] as? String, ["dots", "tiles", "none"].contains(gridStyle) {
            defaults.set(gridStyle, forKey: "gridStyle")
            defaults.set(gridStyle != "none", forKey: "showGrid")
        }
        for (key, options) in [("startupProject", ["blank", "last"]), ("mcpAccess", ["read", "edit"]),
                               ("simulationReadings", ["none", "selected", "all"])] {
            if let value = changes[key] as? String, options.contains(value) {
                defaults.set(value, forKey: key)
                if key == "simulationReadings" { defaults.set(value != "none", forKey: "showSimulationReadings") }
            }
        }
        if let color = changes["defaultWireColor"] as? String,
           color.range(of: #"^#[0-9A-Fa-f]{6}$"#, options: .regularExpression) != nil {
            defaults.set(color, forKey: "defaultWireColor")
        }
        if let size = changes["pythonEditorSize"] as? Int, [12, 14, 16].contains(size) {
            defaults.set(size, forKey: "pythonEditorSize")
        }
        if language != previousLanguage { buildMenus() }
        return [
            "language": defaults.string(forKey: "language") ?? "system",
            "systemLanguage": systemLanguage,
            "autoUpdates": defaults.bool(forKey: "autoUpdates"),
            "ignoreUpdates": defaults.bool(forKey: "ignoreUpdates"),
            "partsHidden": defaults.bool(forKey: "partsHidden"),
            "inspectorHidden": defaults.bool(forKey: "inspectorHidden"),
            "tourSeen": defaults.bool(forKey: "tourSeen"),
            "showGrid": defaults.bool(forKey: "showGrid"),
            "gridStyle": defaults.string(forKey: "gridStyle") ?? (defaults.bool(forKey: "showGrid") ? "dots" : "none"),
            "appearance": defaults.string(forKey: "appearance") ?? "light", "accentColor": defaults.string(forKey: "accentColor") ?? "",
            "showSimulationReadings": defaults.bool(forKey: "showSimulationReadings"),
            "pythonWrap": defaults.bool(forKey: "pythonWrap"),
            "recoverProjects": defaults.bool(forKey: "recoverProjects"),
            "startupProject": defaults.string(forKey: "startupProject") ?? "blank",
            "defaultWireColor": defaults.string(forKey: "defaultWireColor") ?? "#23323b",
            "simulationReadings": defaults.string(forKey: "simulationReadings") ?? (defaults.bool(forKey: "showSimulationReadings") ? "all" : "none"),
            "mcpAccess": defaults.string(forKey: "mcpAccess") ?? "read",
            "mcpPython": defaults.bool(forKey: "mcpPython"),
            "pythonEditorSize": defaults.integer(forKey: "pythonEditorSize"),
            "updateFailures": defaults.integer(forKey: "updateFailures"),
            "skippedVersion": defaults.string(forKey: "skippedVersion") ?? "",
            "version": Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "",
            "platform": "mac"
        ]
    }

    private func reply(_ id: Int, _ value: Any = NSNull(), error: String? = nil) {
        let parts: [Any] = [id, value, error as Any? ?? NSNull()]
        guard let data = try? JSONSerialization.data(withJSONObject: parts),
              let json = String(data: data, encoding: .utf8) else { return }
        web.evaluateJavaScript("window.nativeReply(...\(json))")
    }

    private func savePanel(_ name: String, extension ext: String) async -> URL? {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = name + "." + ext
        let appTypes = ["piwire": projectType, "piwire-symbol": symbolType]
        panel.allowedContentTypes = [appTypes[ext] ?? UTType(filenameExtension: ext) ?? .data]
        if appTypes[ext] != nil { panel.isExtensionHidden = false }
        return await panel.beginSheetModal(for: window) == .OK ? panel.url : nil
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let request = message.body as? [String: Any],
              let id = request["id"] as? Int, let action = request["action"] as? String else { return }
        let data = request["data"] as? [String: Any] ?? [:]
        Task { @MainActor in
            do {
                try await respond(to: action, data: data, id: id)
            } catch {
                reply(id, error: error.localizedDescription)
            }
        }
    }

    private func recoveryURL() throws -> URL {
        let directory = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask,
                                                     appropriateFor: nil, create: true)
            .appendingPathComponent(Bundle.main.bundleIdentifier ?? "de.piwire.desktop2", isDirectory: true)
        return directory.appendingPathComponent("recovery.piwire")
    }

    private func rememberProject(_ url: URL) {
        if url.pathExtension.lowercased() == "piwire" { defaults.set(url.path, forKey: "lastProjectPath") }
    }

    private func respond(to action: String, data: [String: Any], id: Int) async throws {
        switch action {
        case "mcpChoose":
            let panel = NSOpenPanel()
            panel.canChooseDirectories = true
            panel.canChooseFiles = false
            panel.allowsMultipleSelection = false
            guard await panel.beginSheetModal(for: window) == .OK, let url = panel.url else { reply(id); return }
            let workspace = url.resolvingSymlinksInPath()
            if workspace != mcpWorkspace { mcpBridge.revoke() }
            mcpWorkspace = workspace
            reply(id, workspace.path)
        case "mcpCopy":
            guard let workspace = mcpWorkspace, let client = data["client"] as? String else { reply(id, false); return }
            let access = defaults.string(forKey: "mcpAccess") ?? "read"
            let python = defaults.bool(forKey: "mcpPython") ? "true" : "false"
            let response = try await MCPBridge.request(["config", workspace.path, client, access, python])
            guard let config = response["config"] as? String else { reply(id, false); return }
            NSPasteboard.general.clearContents()
            reply(id, NSPasteboard.general.setString(config, forType: .string))
        case "mcpShare":
            guard let workspace = mcpWorkspace else {
                reply(id, error: text("Wähle einen Projektordner.", "Choose a project folder.")); return
            }
            let args = [workspace.path] + (file.map { [$0.path] } ?? [])
            let shared = try await mcpBridge.share(args, dispatch: { [weak self] message in
                guard let self else { throw MCPBridge.error("The editor closed") }
                let result = try await self.web.callAsyncJavaScript(
                    "return await window.piwireMcpRequest(message);",
                    arguments: ["message": message], in: nil, contentWorld: .page
                )
                return result as? [String: Any] ?? [:]
            }, ended: { [weak self] id in
                self?.web.evaluateJavaScript("window.piwireMcpEnded('\(id)')")
            })
            reply(id, shared)
        case "mcpRevoke":
            if let shared = data["id"] as? String { mcpBridge.revoke(shared) }
            reply(id, true)
        case "openPython":
            let panel = NSOpenPanel()
            panel.allowedContentTypes = [UTType(filenameExtension: "py") ?? .plainText]
            panel.allowsMultipleSelection = false
            guard await panel.beginSheetModal(for: window) == .OK, let url = panel.url else { reply(id); return }
            let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
            guard size <= 200_000 else { reply(id, error: text("Pythondatei zu groß (max. 200 KB).", "Python file is too large (max. 200 KB).")); return }
            let code = try String(contentsOf: url, encoding: .utf8)
            reply(id, ["text": code, "name": url.lastPathComponent])
        case "saveTraceCSV":
            guard let csv = data["text"] as? String, csv.utf8.count <= 8_000_000 else { reply(id, error: "Invalid trace export"); return }
            guard let destination = await savePanel(data["name"] as? String ?? "measurements", extension: "csv") else { reply(id, false); return }
            try csv.write(to: destination, atomically: true, encoding: .utf8)
            reply(id, true)
        case "savePython":
            guard let code = data["text"] as? String, code.utf8.count <= 200_000 else { reply(id, error: "Invalid Python program"); return }
            guard let destination = await savePanel(data["name"] as? String ?? "program", extension: "py") else { reply(id, false); return }
            try code.write(to: destination, atomically: true, encoding: .utf8)
            reply(id, true)
        case "simulation":
            guard let command = data["action"] as? String,
                  ["status", "start", "stop", "poll", "switch", "reset", "transient", "trace_point", "bus", "input"].contains(command) else {
                reply(id, error: "Invalid simulation action")
                return
            }
            simulation.request(command, data: data["payload"] as? [String: Any] ?? [:]) { [weak self] result, error in
                self?.reply(id, result ?? NSNull(), error: error)
            }
        case "preferences":
            reply(id, preferences(data))
        case "checkUpdate":
            reply(id, try await updates.check())
        case "downloadUpdate":
            do { try await updates.fetchAsset(data["asset"] as? String ?? "", from: data["tag"] as? String ?? "") } catch { updates.failed(error); throw error }
            reply(id, true)
        case "updateStatus":
            reply(id, updates.state())
        case "confirmUpdate":
            reply(id, try await updates.manager("confirm"))
        case "updateProject":
            let url = try recoveryURL().deletingLastPathComponent().appendingPathComponent("update-project.json")
            if let bytes = try? Data(contentsOf: url), let source = try? JSONSerialization.jsonObject(with: bytes) as? [String: Any] {
                try? FileManager.default.removeItem(at: url)
                if let path = source["path"] as? String, let (value, version) = try? fileText(URL(fileURLWithPath: path)) { pendingFile = URL(fileURLWithPath: path); pendingRevision = version; reply(id, ["text": value]) }
                else if let value = source["text"] as? String { reply(id, ["text": value]) } else { reply(id) }
            } else { reply(id) }
        case "restartUpdate":
            let resume = data["resume"] as? String
            guard resume == nil || resume!.utf8.count <= 10_000_000 else { throw MCPBridge.error("Invalid restart project") }
            let url = try recoveryURL().deletingLastPathComponent().appendingPathComponent("update-project.json")
            try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
            let source: [String: Any] = ["text": resume as Any? ?? NSNull(), "path": file?.path as Any? ?? NSNull()]
            try JSONSerialization.data(withJSONObject: source).write(to: url, options: .atomic)
            try await updates.arm(true)
            reply(id, true); allowClose = true; NSApp.terminate(nil)
        case "showUpdate":
            try updates.showAsset()
            reply(id, true)
        case "dirty":
            window.isDocumentEdited = data["dirty"] as? Bool ?? false
            reply(id, true)
        case "recoveryRead":
            let url = try recoveryURL()
            if FileManager.default.fileExists(atPath: url.path) { reply(id, try fileText(url).0) }
            else { reply(id) }
        case "recoveryWrite":
            let url = try recoveryURL()
            if data["text"] is NSNull {
                if FileManager.default.fileExists(atPath: url.path) { try FileManager.default.removeItem(at: url) }
            } else {
                guard let snapshot = data["text"] as? String, snapshot.utf8.count <= 10_000_000 else {
                    throw MCPBridge.error("Invalid recovery snapshot")
                }
                try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true,
                                                        attributes: [.posixPermissions: 0o700])
                try snapshot.write(to: url, atomically: true, encoding: .utf8)
            }
            reply(id, true)
        case "openLast":
            guard file == nil, !openingExternalDocument, externalDocuments.isEmpty,
                  defaults.string(forKey: "startupProject") == "last",
                  let path = defaults.string(forKey: "lastProjectPath") else { reply(id); return }
            let url = URL(fileURLWithPath: path)
            let (value, version) = try fileText(url)
            pendingFile = url; pendingRevision = version
            reply(id, ["text": value])
        case "reset":
            mcpBridge.revoke()
            file = nil; fileRevision = nil
            reply(id, true)
        case "opened":
            mcpBridge.revoke()
            file = pendingFile
            fileRevision = pendingRevision
            pendingFile = nil; pendingRevision = nil
            if let file { rememberProject(file) }
            reply(id, true)
        case "copyComponent":
            guard let component = data["text"] as? String, component.utf8.count <= 100_000 else { reply(id, false); return }
            NSPasteboard.general.clearContents()
            reply(id, NSPasteboard.general.setString(component, forType: .init("de.piwire.component")))
        case "pasteComponent":
            if let component = NSPasteboard.general.string(forType: .init("de.piwire.component")), component.utf8.count <= 100_000 {
                reply(id, component)
            } else { reply(id) }
        case "symbolLibrary":
            if let value = data["text"] as? String, value.utf8.count <= 2_000_000 {
                defaults.set(value, forKey: "symbolLibrary")
            }
            reply(id, defaults.string(forKey: "symbolLibrary") ?? "[]")
        case "saveSymbol":
            guard let value = data["text"] as? String, value.utf8.count <= 100_000,
                  let destination = await savePanel(data["name"] as? String ?? "Symbol", extension: "piwire-symbol")
            else { reply(id, false); return }
            try value.write(to: destination, atomically: true, encoding: .utf8)
            reply(id, true)
        case "open", "openSymbol":
            let isSymbol = action == "openSymbol"
            let panel = NSOpenPanel()
            panel.allowedContentTypes = [isSymbol ? symbolType : projectType, .json]
            guard await panel.beginSheetModal(for: window) == .OK, let url = panel.url else { reply(id); return }
            let (value, version) = try fileText(url)
            if !isSymbol { pendingFile = url; pendingRevision = version }
            reply(id, ["text": value])
        case "save":
            guard let value = data["text"] as? String, value.utf8.count <= 10_000_000 else {
                reply(id, error: text("Ungültiges Projekt.", "Invalid project."))
                return
            }
            if let shared = data["mcpId"] as? String {
                guard mcpBridge.id == shared, let workspace = mcpWorkspace else {
                    reply(id, error: "Live document is no longer shared"); return
                }
                if let relative = data["mcpPath"] as? String {
                    let result = try await MCPBridge.request(["save-new", workspace.path],
                        payload: ["relative": relative, "text": value])
                    guard let saved = result["file"] as? String, let version = result["revision"] as? String else {
                        throw MCPBridge.error("Invalid workspace save result")
                    }
                    file = URL(fileURLWithPath: saved)
                    if let file { rememberProject(file) }
                    fileRevision = version
                    reply(id, true); return
                }
                guard file != nil else {
                    reply(id, error: "Choose a workspace-relative .piwire path to save an untitled project"); return
                }
            }
            var destination = file
            if destination == nil || data["as"] as? Bool == true {
                destination = await savePanel(data["name"] as? String ?? text("Schaltplan", "Schematic"), extension: "piwire")
            }
            guard let destination else { reply(id, false); return }
            let expected: String?
            if destination == file { expected = fileRevision }
            else if FileManager.default.fileExists(atPath: destination.path) { expected = try fileText(destination).1 }
            else { expected = nil }
            let result = try await MCPBridge.request(["save", destination.path],
                payload: ["text": value, "expected": expected as Any? ?? NSNull()])
            guard let version = result["revision"] as? String else { throw MCPBridge.error("Invalid save result") }
            if destination != file {
                mcpBridge.revoke()
                _ = try? await web.evaluateJavaScript("window.endMcpShare()")
            }
            file = destination
            rememberProject(destination)
            fileRevision = version
            reply(id, true)
        case "confirm":
            let alert = NSAlert()
            alert.messageText = data["message"] as? String ?? text("Fortfahren?", "Continue?")
            alert.informativeText = data["detail"] as? String ?? ""
            alert.addButton(withTitle: text("Fortfahren", "Continue"))
            alert.addButton(withTitle: text("Abbrechen", "Cancel"))
            reply(id, await alert.beginSheetModal(for: window) == .alertFirstButtonReturn)
        case "unsaved":
            let alert = NSAlert()
            alert.messageText = text("Änderungen speichern?", "Save changes?")
            alert.informativeText = text("Dieses Projekt enthält ungespeicherte Änderungen.", "This project has unsaved changes.")
            alert.addButton(withTitle: text("Speichern", "Save"))
            alert.addButton(withTitle: text("Abbrechen", "Cancel"))
            alert.addButton(withTitle: text("Verwerfen", "Discard"))
            let result = await alert.beginSheetModal(for: window)
            reply(id, result == .alertFirstButtonReturn ? "save" : result == .alertThirdButtonReturn ? "discard" : "cancel")
        case "close":
            try await updates.arm(false)
            reply(id, true)
            allowClose = true
            NSApp.terminate(nil)
        case "export":
            try await export(data, id: id)
        default:
            reply(id, error: text("Unbekannte Aktion.", "Unknown action."))
        }
    }

    private func fileText(_ url: URL) throws -> (String, String) {
        let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0
        if size <= 10_000_000 {
            let contents = try Data(contentsOf: url)
            if contents.count <= 10_000_000, let value = String(data: contents, encoding: .utf8) {
                let digest = SHA256.hash(data: contents).map { String(format: "%02x", $0) }.joined()
                return (value, digest)
            }
        }
        throw NSError(domain: "PiWire", code: 1, userInfo: [
            NSLocalizedDescriptionKey: text("Datei zu groß oder ungültig.", "File is too large or invalid.")
        ])
    }

    func application(_ application: NSApplication, open urls: [URL]) {
        externalDocuments.append(contentsOf: urls.filter { $0.isFileURL && $0.pathExtension.lowercased() == "piwire" })
        openQueuedDocuments()
    }

    private func openQueuedDocuments() {
        guard rendererReady, !openingExternalDocument, !externalDocuments.isEmpty else { return }
        openingExternalDocument = true
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)
        Task { @MainActor in
            defer { openingExternalDocument = false }
            while !externalDocuments.isEmpty {
                let url = externalDocuments.removeFirst()
                do {
                    let (source, version) = try fileText(url)
                    let opened = try await web.callAsyncJavaScript(
                        "return await window.openExternalProject(text);",
                        arguments: ["text": source], in: nil, contentWorld: .page
                    )
                    if opened as? Bool == true {
                        mcpBridge.revoke()
                        file = url
                        rememberProject(url)
                        fileRevision = version
                    } else {
                        // Keep the current project if the user cancels an Open request.
                        externalDocuments.removeAll()
                    }
                } catch {
                    let alert = NSAlert(error: error)
                    await alert.beginSheetModal(for: window)
                }
            }
        }
    }

    private func export(_ data: [String: Any], id: Int) async throws {
        guard let svg = data["svg"] as? String, svg.utf8.count <= 20_000_000,
              let type = data["type"] as? String, ["svg", "pdf"].contains(type) else {
            reply(id, error: text("Ungültiger Export.", "Invalid export."))
            return
        }
        guard pdfRequest == nil else {
            reply(id, error: text("Ein PDF wird bereits erstellt.", "A PDF is already being generated."))
            return
        }
        let title = data["title"] as? String ?? text("Schaltplan", "Schematic")
        guard let destination = await savePanel(title, extension: type) else { reply(id, false); return }
        if type == "svg" {
            try svg.write(to: destination, atomically: true, encoding: .utf8)
            reply(id, true)
        } else {
            pdfRequest = (id, destination)
            let view = WKWebView(frame: NSRect(x: 0, y: 0, width: 595, height: 842))
            pdfWeb = view
            view.navigationDelegate = self
            view.loadHTMLString("""
                <!doctype html><meta charset="utf-8">
                <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
                <style>
                html,body{margin:0;background:white;width:595px;height:842px}
                body{display:flex;align-items:center;justify-content:center}
                svg{width:535px;height:782px;display:block}
                </style>
                """ + svg, baseURL: nil)
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if webView === web {
            rendererReady = true
            openQueuedDocuments()
            return
        }
        guard webView === pdfWeb, let request = pdfRequest else { return }
        let configuration = WKPDFConfiguration()
        configuration.rect = CGRect(x: 0, y: 0, width: 595, height: 842)
        webView.createPDF(configuration: configuration) { [weak self] result in
            guard let self else { return }
            defer { self.pdfRequest = nil; self.pdfWeb = nil }
            do {
                try result.get().write(to: request.destination, options: .atomic)
                self.reply(request.id, true)
            } catch {
                self.reply(request.id, error: error.localizedDescription)
            }
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        guard webView === pdfWeb, let request = pdfRequest else { return }
        reply(request.id, error: error.localizedDescription)
        pdfWeb = nil
        pdfRequest = nil
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        self.webView(webView, didFail: navigation, withError: error)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let scheme = action.request.url?.scheme
        decisionHandler(scheme == "file" || scheme == "about" ? .allow : .cancel)
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if allowClose { return true }
        web.evaluateJavaScript("window.requestClose()")
        return false
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        if allowClose { mcpBridge.revoke(); simulation.close(); return .terminateNow }
        web?.evaluateJavaScript("window.requestClose()")
        return .terminateCancel
    }
}

@main
struct PiWireApplication {
    static func main() {
        let app = NSApplication.shared
        let delegate = App()
        app.delegate = delegate
        app.run()
    }
}

