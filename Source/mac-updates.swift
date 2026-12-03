import Cocoa
import CryptoKit

final class ReleaseUpdates {
    private static let repository = "LordSteini/PiWire"
    private let session: URLSession = {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.timeoutIntervalForRequest = 12
        configuration.timeoutIntervalForResource = 300
        configuration.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: configuration)
    }()
    private var releases: [String: [Release.Asset]] = [:]
    private var download: URL?
    private var downloading = false
    private var activity: [String: Any]?

    struct Release: Decodable {
        struct Asset: Decodable {
            let name: String
            let size: Int
            let digest: String?
        }
        let tag_name: String
        let assets: [Asset]
        let draft: Bool
        let prerelease: Bool
    }

    enum UpdateError: Error {
        case invalidRelease, invalidAsset, invalidDownload, openingFailed
    }

    @MainActor
    func check() async throws -> [[String: Any]] {
        let url = URL(string: "https://api.github.com/repos/\(Self.repository)/releases?per_page=100")!
        var request = URLRequest(url: url, timeoutInterval: 12)
        request.setValue("application/vnd.github+json", forHTTPHeaderField: "Accept")
        request.setValue("PiWire", forHTTPHeaderField: "User-Agent")
        let (data, response) = try await session.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200,
              response.url?.host == "api.github.com" else { throw UpdateError.invalidRelease }
        let result = try JSONDecoder().decode([Release].self, from: data)
        releases = [:]
        for release in result where !release.draft && !release.prerelease {
            guard release.tag_name.range(of: #"^v?[0-9]+\.[0-9]+(?:\.[0-9]+)?$"#, options: .regularExpression) != nil
            else { continue }
            releases[release.tag_name] = release.assets.filter { (1...500_000_000).contains($0.size) }
        }
        return releases.map { tag, assets in
            ["tag_name": tag, "assets": assets.map { ["name": $0.name] }]
        }
    }

    @MainActor
    func fetchAsset(_ name: String, from tag: String) async throws {
        guard !downloading, let asset = releases[tag]?.first(where: { $0.name == name }),
              name.range(of: #"^PiWire-[0-9]+\.[0-9]+(?:\.[0-9]+)?-macOS-universal\.(?:dmg|zip)$"#,
                         options: .regularExpression) != nil
        else { throw UpdateError.invalidAsset }
        guard let digest = asset.digest, digest.range(of: #"^sha256:[0-9a-fA-F]{64}$"#, options: .regularExpression) != nil else { throw UpdateError.invalidDownload }
        activity = ["phase": "downloading", "version": tag.replacingOccurrences(of: "v", with: "")]
        downloading = true
        defer { downloading = false }
        download = nil
        let url = URL(string: "https://github.com/\(Self.repository)/releases/download/\(tag)/\(name)")!
        let (temporary, response) = try await session.download(from: url)
        defer { try? FileManager.default.removeItem(at: temporary) }

        let hosts = ["github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"]
        guard (response as? HTTPURLResponse)?.statusCode == 200, response.url?.scheme == "https",
              hosts.contains(response.url?.host ?? ""),
              try temporary.resourceValues(forKeys: [.fileSizeKey]).fileSize == asset.size
        else { throw UpdateError.invalidDownload }

        if let digest = asset.digest {
            let file = try FileHandle(forReadingFrom: temporary)
            defer { try? file.close() }
            var sha = SHA256()
            while let chunk = try file.read(upToCount: 1_048_576), !chunk.isEmpty { sha.update(data: chunk) }
            let actual = "sha256:" + sha.finalize().map { String(format: "%02x", $0) }.joined()
            guard digest.lowercased() == actual else { throw UpdateError.invalidDownload }
        }

        let directory = try updateRoot().appendingPathComponent("downloads", isDirectory: true)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let target = directory.appendingPathComponent(name)
        if FileManager.default.fileExists(atPath: target.path) {
            _ = try FileManager.default.replaceItemAt(target, withItemAt: temporary)
        } else {
            try FileManager.default.moveItem(at: temporary, to: target)
        }
        download = target
        activity = ["phase": "preparing", "version": tag.replacingOccurrences(of: "v", with: "")]
        _ = try await manager("prepare", extra: ["package": target.path, "sha256": String(digest.dropFirst(7)).lowercased(), "version": tag.replacingOccurrences(of: "v", with: "")])
        activity = nil
    }

    @MainActor
    func showAsset() throws {
        guard let download else { throw UpdateError.invalidAsset }
        if download.pathExtension == "dmg" {
            guard NSWorkspace.shared.open(download) else { throw UpdateError.openingFailed }
        } else {
            NSWorkspace.shared.activateFileViewerSelecting([download])
        }
    }

    private func updateRoot() throws -> URL {
        let base = try FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        return base.appendingPathComponent(Bundle.main.bundleIdentifier ?? "de.piwire.desktop2").appendingPathComponent("updater")
    }

    func failed(_ error: Error) { activity = ["phase": "failed", "error": error.localizedDescription] }

    func state() -> [String: Any] {
        if let activity { return activity }
        guard let root = try? updateRoot(), let data = try? Data(contentsOf: root.appendingPathComponent("pending.json")),
              let value = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return ["phase": "idle"] }
        if let target = value["target"] as? String, target != Bundle.main.bundleURL.path { return ["phase": "idle"] }
        return value.filter { ["phase", "version", "error"].contains($0.key) }
    }

    func manager(_ action: String, extra: [String: Any] = [:]) async throws -> [String: Any] {
        let resources = Bundle.main.resourceURL!
        #if arch(arm64)
        let arch = "arm64"
        #else
        let arch = "x86_64"
        #endif
        let python = resources.appendingPathComponent("simulation/runtime/macos-\(arch)/python/bin/python3")
        var request: [String: Any] = ["action": action, "root": try updateRoot().path, "kind": "mac", "target": Bundle.main.bundleURL.path,
                                      "current": Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? ""]
        request.merge(extra) { _, value in value }
        let data = try JSONSerialization.data(withJSONObject: request)
        return try await withCheckedThrowingContinuation { continuation in
            DispatchQueue.global(qos: .utility).async {
                do {
                    let child = Process(), input = Pipe(), output = Pipe(), errors = Pipe()
                    child.executableURL = python; child.arguments = [resources.appendingPathComponent("updater/manager.py").path]
                    var env = ProcessInfo.processInfo.environment
                    env.removeValue(forKey: "PYTHONHOME"); env.removeValue(forKey: "PYTHONPATH");env["PYTHONDONTWRITEBYTECODE"] = "1"
                    child.environment = env; child.standardInput = input; child.standardOutput = output; child.standardError = errors
                    try child.run(); DispatchQueue.global().asyncAfter(deadline: .now()+600) { if child.isRunning { child.terminate() } }; try input.fileHandleForWriting.write(contentsOf: data); try input.fileHandleForWriting.close()
                    let result = output.fileHandleForReading.readDataToEndOfFile(); child.waitUntilExit()
                    guard let reply = try JSONSerialization.jsonObject(with: result) as? [String: Any] else { throw UpdateError.invalidDownload }
                    if let message = reply["error"] as? String { throw NSError(domain: "PiWire.Update", code: 1, userInfo: [NSLocalizedDescriptionKey: message]) }
                    continuation.resume(returning: reply["result"] as? [String: Any] ?? [:])
                } catch { continuation.resume(throwing: error) }
            }
        }
    }

    func arm(_ restart: Bool) async throws {
        if ["ready", "applying"].contains(state()["phase"] as? String ?? "") {
            _ = try await manager("arm", extra: ["pid": ProcessInfo.processInfo.processIdentifier, "restart": restart])
        }
    }

    func resumeOnLaunch() async throws -> Bool {
        let value = state()
        let current = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String
        if value["phase"] as? String == "applying" || (value["phase"] as? String == "ready" && value["version"] as? String != current) {
            try await arm(true); return true
        }
        return false
    }

}
