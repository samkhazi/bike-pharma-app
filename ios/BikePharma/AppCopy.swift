import Foundation

/// The app screens (bikepharma.com/app.html) kept on the iPhone, so the app opens at once without waiting for the
/// internet. The copy that came inside the app (Screens/, put there by the GitHub build) is used until a newer one has
/// come from bikepharma.com. The app asks the server only "has it changed?" (If-None-Match). A downloaded copy that
/// does not draw a screen is dropped and that version is never used again. An App Store update drops older downloads.
final class AppCopy {
    enum Result { case same, new, fail }

    struct Copy {
        let html: Data
        let etag: String
        let fromNet: Bool
    }

    private struct Meta: Codable {
        var etag = ""
        var prevEtag = ""
        var at: Double = 0
        var build = ""
        var bad: [String] = []
    }

    static let minSize = 200_000
    private let dir: URL
    private let build: String
    private let lock = NSLock()
    private var busy = false

    init() {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        dir = base.appendingPathComponent("app", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        build = (Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String) ?? "0"
    }

    private var file: URL { dir.appendingPathComponent("app.html") }
    private var prevFile: URL { dir.appendingPathComponent("prev.html") }
    private var metaFile: URL { dir.appendingPathComponent("app.json") }

    /// The copy to open now: the newest download for this app build, else the copy inside the app.
    func load() -> Copy {
        lock.lock()
        defer { lock.unlock() }
        return current(meta())
    }

    /// Asks bikepharma.com whether the app screens changed. downloading() runs when a newer copy starts to come.
    func check(userAgent: String, downloading: @escaping () -> Void, done: @escaping (Result) -> Void) {
        lock.lock()
        if busy {
            lock.unlock()
            done(.fail)
            return
        }
        busy = true
        let tag = newestTag(meta())
        lock.unlock()

        var request = URLRequest(url: AppConfig.startURL, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 20)
        request.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        request.setValue("text/html", forHTTPHeaderField: "Accept")
        request.setValue("no-cache", forHTTPHeaderField: "Cache-Control")
        if !tag.isEmpty { request.setValue(tag, forHTTPHeaderField: "If-None-Match") }

        let fetch = Fetch()
        fetch.onResponse = { response in
            if response.statusCode == 200 { downloading() }
        }
        fetch.onDone = { [weak self] response, data, error in
            guard let self = self else {
                done(.fail)
                return
            }
            let result = self.finish(response, data, error)
            self.lock.lock()
            self.busy = false
            self.lock.unlock()
            done(result)
        }
        let config = URLSessionConfiguration.ephemeral
        config.timeoutIntervalForResource = 90
        let session = URLSession(configuration: config, delegate: fetch, delegateQueue: nil)
        session.dataTask(with: request).resume()
        session.finishTasksAndInvalidate()
    }

    /// The downloaded copy did not draw a screen: drop it (that version is never used again) and go back one.
    func undo() -> Bool {
        lock.lock()
        defer { lock.unlock() }
        var m = meta()
        let files = FileManager.default
        guard m.build == build, files.fileExists(atPath: file.path) else { return false }
        if !m.etag.isEmpty && !m.bad.contains(m.etag) {
            m.bad.append(m.etag)
            if m.bad.count > 20 { m.bad.removeFirst(m.bad.count - 20) }
        }
        try? files.removeItem(at: file)
        if files.fileExists(atPath: prevFile.path) {
            try? files.moveItem(at: prevFile, to: file)
            m.etag = m.prevEtag
        } else {
            m.etag = ""
        }
        m.prevEtag = ""
        save(m)
        return true
    }

    static func good(_ data: Data) -> Bool {
        guard data.count >= minSize else { return false }
        return String(decoding: data.suffix(2048), as: UTF8.self).lowercased().contains("</html>")
    }

    // MARK: inside

    private func finish(_ response: HTTPURLResponse?, _ data: Data, _ error: Error?) -> Result {
        if let error = error {
            NSLog("BPApp: no app check now: %@", error.localizedDescription)
            return .fail
        }
        guard let response = response else { return .fail }
        if response.statusCode == 304 { return .same }
        guard response.statusCode == 200 else { return .fail }
        let type = (response.value(forHTTPHeaderField: "Content-Type") ?? "").lowercased()
        guard type.hasPrefix("text/html"), AppCopy.good(data) else {
            NSLog("BPApp: the server's app.html did not look right; kept the old copy")
            return .fail
        }
        let etag = response.value(forHTTPHeaderField: "ETag") ?? ""
        lock.lock()
        defer { lock.unlock() }
        let m = meta()
        if !etag.isEmpty && m.bad.contains(etag) { return .same }
        // a deploy that did not change the app screens: only the server's new tag is kept, no reload
        let same = data == current(m).html
        keep(data, etag: etag, meta: m)
        return same ? .same : .new
    }

    private func current(_ m: Meta) -> Copy {
        if m.build == build, let data = try? Data(contentsOf: file), AppCopy.good(data) {
            return Copy(html: data, etag: m.etag, fromNet: true)
        }
        let inside = Bundle.main.url(forResource: "app", withExtension: "html", subdirectory: "Screens")
            .flatMap { try? Data(contentsOf: $0) } ?? Data()
        return Copy(html: AppCopy.good(inside) ? inside : Data(), etag: AppCopy.insideTag(), fromNet: false)
    }

    private func newestTag(_ m: Meta) -> String {
        if m.build == build, FileManager.default.fileExists(atPath: file.path) { return m.etag }
        return AppCopy.insideTag()
    }

    private static func insideTag() -> String {
        guard let url = Bundle.main.url(forResource: "app", withExtension: "json", subdirectory: "Screens"),
              let data = try? Data(contentsOf: url),
              let info = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return "" }
        return info["etag"] as? String ?? ""
    }

    private func keep(_ data: Data, etag: String, meta old: Meta) {
        var m = old
        let files = FileManager.default
        try? files.removeItem(at: prevFile)
        if m.build == build && files.fileExists(atPath: file.path) {
            try? files.moveItem(at: file, to: prevFile)
            m.prevEtag = m.etag
        } else {
            m.prevEtag = ""
        }
        do {
            try data.write(to: file, options: .atomic)
        } catch {
            NSLog("BPApp: could not keep the new app copy: %@", error.localizedDescription)
            return
        }
        m.etag = etag
        m.at = Date().timeIntervalSince1970
        m.build = build
        save(m)
    }

    private func meta() -> Meta {
        guard let data = try? Data(contentsOf: metaFile), let m = try? JSONDecoder().decode(Meta.self, from: data) else { return Meta() }
        return m
    }

    private func save(_ m: Meta) {
        if let data = try? JSONEncoder().encode(m) { try? data.write(to: metaFile, options: .atomic) }
    }
}

/// One "has it changed?" question: tells when a newer copy starts to come, then gives the whole answer.
private final class Fetch: NSObject, URLSessionDataDelegate {
    var onResponse: ((HTTPURLResponse) -> Void)?
    var onDone: ((HTTPURLResponse?, Data, Error?) -> Void)?
    private var response: HTTPURLResponse?
    private var data = Data()

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                    completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        self.response = response as? HTTPURLResponse
        if let r = self.response { onResponse?(r) }
        completionHandler(.allow)
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        self.data.append(data)
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        onDone?(response, data, error)
        onDone = nil
        onResponse = nil
    }
}
