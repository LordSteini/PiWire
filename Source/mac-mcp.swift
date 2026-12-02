import Foundation

@MainActor
final class MCPBridge {
    private var child: Process?
    private var writer: FileHandle?
    private var startup: CheckedContinuation<String, Error>?
    private var buffer = Data()
    private var diagnostics = ""
    private(set) var id: String?

    private static func process(_ args: [String]) -> Process {
        let root = Bundle.main.resourceURL!.appendingPathComponent("mcp")
        #if arch(arm64)
        let target = "darwin-arm64"
        #else
        let target = "darwin-x64"
        #endif
        let process = Process()
        process.executableURL = root.appendingPathComponent("runtime/\(target)/node")
        process.arguments = [root.appendingPathComponent("desktop.mjs").path] + args
        var env = ProcessInfo.processInfo.environment
        env.removeValue(forKey: "NODE_OPTIONS")
        env.removeValue(forKey: "NODE_PATH")
        process.environment = env
        return process
    }

    nonisolated static func error(_ message: String) -> NSError {
        NSError(domain: "PiWire.MCP", code: 1, userInfo: [NSLocalizedDescriptionKey: message])
    }

    static func request(_ args: [String], payload: [String: Any]? = nil) async throws -> [String: Any] {
        let process = Self.process(args)
        let input = Pipe(), output = Pipe(), stderr = Pipe()
        process.standardInput = input
        process.standardOutput = output
        process.standardError = stderr
        let body = try payload.map { try JSONSerialization.data(withJSONObject: $0) }
        return try await withCheckedThrowingContinuation { continuation in
            process.terminationHandler = { process in
                let result = output.fileHandleForReading.readDataToEndOfFile()
                let diagnostics = stderr.fileHandleForReading.readDataToEndOfFile()
                guard process.terminationStatus == 0,
                      let response = try? JSONSerialization.jsonObject(with: result) as? [String: Any] else {
                    let message = String(data: diagnostics, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines)
                    continuation.resume(throwing: Self.error(message?.isEmpty == false ? message! : "The PiWire MCP helper failed"))
                    return
                }
                continuation.resume(returning: response)
            }
            do { try process.run() }
            catch { continuation.resume(throwing: error); return }
            DispatchQueue.global(qos: .userInitiated).async {
                if let body { try? input.fileHandleForWriting.write(contentsOf: body) }
                try? input.fileHandleForWriting.close()
            }
        }
    }

    func share(_ args: [String], dispatch: @escaping ([String: Any]) async throws -> [String: Any],
               ended: @escaping (String) -> Void) async throws -> String {
        guard child == nil else { throw Self.error("A project is already shared") }
        let process = Self.process(["bridge"] + args)
        let input = Pipe(), output = Pipe(), stderr = Pipe()
        process.standardInput = input; process.standardOutput = output; process.standardError = stderr
        return try await withCheckedThrowingContinuation { continuation in
            startup = continuation
            child = process
            writer = input.fileHandleForWriting
            output.fileHandleForReading.readabilityHandler = { [weak self] handle in
                let chunk = handle.availableData
                if chunk.isEmpty { handle.readabilityHandler = nil; return }
                DispatchQueue.main.async {
                    guard let self, self.child === process else { return }
                    self.receive(chunk, dispatch: dispatch)
                }
            }
            stderr.fileHandleForReading.readabilityHandler = { [weak self] handle in
                let chunk = handle.availableData
                if chunk.isEmpty { handle.readabilityHandler = nil; return }
                DispatchQueue.main.async {
                    guard let self, self.child === process else { return }
                    self.diagnostics = String((self.diagnostics + String(decoding: chunk, as: UTF8.self)).suffix(2000))
                }
            }
            process.terminationHandler = { [weak self] _ in
                DispatchQueue.main.async {
                    guard let self, self.child === process else { return }
                    let id = self.id
                    let message = self.diagnostics.trimmingCharacters(in: .whitespacesAndNewlines)
                    self.revoke(error: message.isEmpty ? "The live editor service closed" : message)
                    if let id { ended(id) }
                }
            }
            do { try process.run() }
            catch { revoke(error: error.localizedDescription); return }
            DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in
                guard let self, self.child === process, self.startup != nil else { return }
                self.revoke(error: "The live editor service did not start")
            }
        }
    }

    private func receive(_ chunk: Data, dispatch: @escaping ([String: Any]) async throws -> [String: Any]) {
        buffer.append(chunk)
        while let index = buffer.firstIndex(of: 10) {
            let line = Data(buffer[..<index])
            buffer.removeSubrange(...index)
            guard let message = try? JSONSerialization.jsonObject(with: line) as? [String: Any] else { continue }
            if message["ready"] as? Bool == true, let id = message["id"] as? String {
                self.id = id
                let continuation = startup
                startup = nil
                continuation?.resume(returning: id)
            } else if let request = message["request"] as? String, let child {
                Task { @MainActor in
                    var result: [String: Any]
                    do { result = try await dispatch(message) }
                    catch { result = ["error": error.localizedDescription] }
                    guard self.child === child else { return }
                    result["request"] = request
                    guard var bytes = try? JSONSerialization.data(withJSONObject: result) else { return }
                    bytes.append(10)
                    try? writer?.write(contentsOf: bytes)
                }
            }
        }
    }

    func revoke(_ requested: String? = nil, error: String = "The live editor service closed") {
        if let requested, requested != id { return }
        try? writer?.close()
        child = nil; writer = nil; id = nil
        buffer.removeAll(); diagnostics = ""
        let continuation = startup
        startup = nil
        continuation?.resume(throwing: Self.error(error))
    }
}
