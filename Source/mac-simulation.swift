import Foundation

// The renderer only exchanges structured simulation commands over its native bridge.
final class SimulationHost {
    private var process: Process?
    private var input: FileHandle?
    private var pending: [Int: (Any?, String?) -> Void] = [:]
    private var serial = 0
    private var buffer = Data()

    func request(_ action: String, data: [String: Any], completion: @escaping (Any?, String?) -> Void) {
        do {
            if process == nil { try start() }
            serial += 1
            let id = serial
            pending[id] = completion
            var message = try JSONSerialization.data(withJSONObject: ["id": id, "action": action, "data": data])
            message.append(10)
            try input?.write(contentsOf: message)
            DispatchQueue.main.asyncAfter(deadline: .now() + (action == "transient" ? 30 : 15)) { [weak self] in
                guard let self = self, let callback = self.pending.removeValue(forKey: id) else { return }
                callback(nil, "Simulation request timed out")
                self.close()
            }
        } catch { completion(nil, "Simulation runtime unavailable: \(error.localizedDescription)") }
    }

    private func start() throws {
        let root = Bundle.main.resourceURL!.appendingPathComponent("simulation")
        #if arch(arm64)
        let architecture = "arm64"
        #else
        let architecture = "x86_64"
        #endif
        let bundled = root.appendingPathComponent("runtime/macos-\(architecture)/python/bin/python3").path
        let environment = ProcessInfo.processInfo.environment
        let python = environment["PIWIRE_PYTHON"] ?? bundled
        guard FileManager.default.isExecutableFile(atPath: python) else {
            throw NSError(domain: "PiWire.Simulation", code: 1, userInfo: [NSLocalizedDescriptionKey: "The app's bundled Python runtime is missing. Please use the complete PiWire app package."])
        }
        let child = Process(), stdin = Pipe(), stdout = Pipe(), stderr = Pipe()
        child.executableURL = URL(fileURLWithPath: python)
        child.arguments = ["-u", root.appendingPathComponent("host.py").path]
        var runtimeEnvironment = environment.merging(["PYTHONUTF8": "1"]) { _, new in new }
        runtimeEnvironment.removeValue(forKey: "PYTHONHOME")
        runtimeEnvironment.removeValue(forKey: "PYTHONPATH")
        runtimeEnvironment["PYTHONDONTWRITEBYTECODE"] = "1"
        child.environment = runtimeEnvironment
        child.standardInput = stdin; child.standardOutput = stdout; child.standardError = stderr
        stdout.fileHandleForReading.readabilityHandler = { [weak self] handle in
            let chunk = handle.availableData
            DispatchQueue.main.async { self?.receive(chunk) }
        }
        stderr.fileHandleForReading.readabilityHandler = { handle in _ = handle.availableData }
        child.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async { self?.failed("Python simulation process exited") }
        }
        try child.run()
        process = child; input = stdin.fileHandleForWriting
    }

    private func receive(_ chunk: Data) {
        buffer.append(chunk)
        while let index = buffer.firstIndex(of: 10) {
            let line = Data(buffer[..<index]); buffer.removeSubrange(...index)
            guard let response = try? JSONSerialization.jsonObject(with: line) as? [String: Any],
                  let id = response["id"] as? Int, let callback = pending.removeValue(forKey: id) else { continue }
            callback(response["result"], response["error"] as? String)
        }
    }

    private func failed(_ error: String) {
        process = nil; input = nil; buffer.removeAll()
        let callbacks = pending.values; pending.removeAll()
        for callback in callbacks { callback(nil, error) }
    }

    func close() {
        try? input?.close()
    }
}
