import UIKit
import WebKit
import CoreLocation

/// What the app screens can ask the iPhone to do: print or save a bill as PDF, save a file,
/// share, and find the current location. Files go to the iPhone share sheet
/// (Print, Save to Files, WhatsApp, Mail).
final class NativeBridge: NSObject, WKScriptMessageHandler, WKDownloadDelegate, WKNavigationDelegate {
    weak var host: MainViewController?
    private var downloads: [ObjectIdentifier: URL] = [:]
    private var pdfView: WKWebView?
    private var pdfName = "Bike Pharma"
    private lazy var location = LocationHelper()

    // MARK: messages from the app screens

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? [String: Any], let kind = body["kind"] as? String else { return }
        switch kind {
        case "ready":
            if message.webView === host?.webView { host?.pageReady() }
        case "bars":
            if message.webView === host?.webView { host?.pageBars(top: body["top"] as? String ?? "") }
        case "print":
            makePDF(html: body["html"] as? String ?? "", name: body["title"] as? String ?? "Bike Pharma")
        case "save":
            save(base64: body["b64"] as? String ?? "", name: body["name"] as? String ?? "file")
        case "share":
            var items: [Any] = []
            if let text = body["text"] as? String, !text.isEmpty { items.append(text) }
            if let link = body["url"] as? String, !link.isEmpty, let url = URL(string: link) { items.append(url) }
            if !items.isEmpty { host?.share(items) }
        case "location":
            let id = (body["id"] as? NSNumber)?.intValue ?? 0
            let page = message.webView
            location.request { result in
                let js: String
                switch result {
                case .success(let place):
                    let c = place.coordinate
                    js = "window.__bpGeo&&window.__bpGeo(\(id),true,\(c.latitude),\(c.longitude),\(place.horizontalAccuracy),0,'')"
                case .failure(let problem):
                    js = "window.__bpGeo&&window.__bpGeo(\(id),false,0,0,0,\(problem.code),\(NativeBridge.jsString(problem.message)))"
                }
                page?.evaluateJavaScript(js, completionHandler: nil)
            }
        default:
            break
        }
    }

    static func jsString(_ text: String) -> String {
        guard let data = try? JSONSerialization.data(withJSONObject: [text]),
              let json = String(data: data, encoding: .utf8), json.count >= 2 else { return "''" }
        return String(json.dropFirst().dropLast())
    }

    // MARK: files

    static func tempFile(named name: String) throws -> URL {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var clean = name.replacingOccurrences(of: "/", with: "-").replacingOccurrences(of: ":", with: "-")
        clean = clean.trimmingCharacters(in: .whitespacesAndNewlines)
        return folder.appendingPathComponent(clean.isEmpty ? "file" : clean)
    }

    func shareFile(data: Data, name: String) {
        do {
            let url = try NativeBridge.tempFile(named: name)
            try data.write(to: url, options: .atomic)
            host?.share([url])
        } catch {
            host?.toast("Could not save the file. Please try again.")
        }
    }

    private func save(base64: String, name: String) {
        guard let data = Data(base64Encoded: base64) else {
            host?.toast("Could not save the file. Please try again.")
            return
        }
        shareFile(data: data, name: name)
    }

    // MARK: PDF (print, save, share)

    func sharePDF(of page: WKWebView, name: String) {
        let file = name.lowercased().hasSuffix(".pdf") ? name : name + ".pdf"
        shareFile(data: A4PageRenderer.pdf(of: page), name: file)
    }

    private func makePDF(html: String, name: String) {
        guard let host = host else { return }
        pdfView?.removeFromSuperview()
        let config = WKWebViewConfiguration()
        config.defaultWebpagePreferences.allowsContentJavaScript = false
        let page = WKWebView(frame: CGRect(x: 0, y: 0, width: 794, height: 1123), configuration: config)
        page.navigationDelegate = self
        page.isUserInteractionEnabled = false
        page.alpha = 0.01
        host.view.insertSubview(page, at: 0)
        pdfView = page
        pdfName = name.isEmpty ? "Bike Pharma" : name
        page.loadHTMLString(html, baseURL: AppConfig.startURL)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard webView === pdfView else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
            guard let self = self, let page = self.pdfView, page === webView else { return }
            self.sharePDF(of: page, name: self.pdfName)
            page.removeFromSuperview()
            self.pdfView = nil
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { pdfFailed(webView) }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { pdfFailed(webView) }

    private func pdfFailed(_ webView: WKWebView) {
        guard webView === pdfView else { return }
        webView.removeFromSuperview()
        pdfView = nil
        host?.toast("Could not make the PDF. Please try again.")
    }

    // MARK: WKDownloadDelegate (files the server sends as downloads)

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        do {
            let url = try NativeBridge.tempFile(named: suggestedFilename)
            downloads[ObjectIdentifier(download)] = url
            completionHandler(url)
        } catch {
            completionHandler(nil)
        }
    }

    func downloadDidFinish(_ download: WKDownload) {
        if let url = downloads.removeValue(forKey: ObjectIdentifier(download)) { host?.share([url]) }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        downloads.removeValue(forKey: ObjectIdentifier(download))
        host?.toast("Could not save the file. Please try again.")
    }
}

/// A4 pages for bills and lists.
final class A4PageRenderer: UIPrintPageRenderer {
    static let paper = CGRect(x: 0, y: 0, width: 595.2, height: 841.8)

    override var paperRect: CGRect { A4PageRenderer.paper }
    override var printableRect: CGRect { A4PageRenderer.paper.insetBy(dx: 24, dy: 28) }

    static func pdf(of page: WKWebView) -> Data {
        let renderer = A4PageRenderer()
        renderer.addPrintFormatter(page.viewPrintFormatter(), startingAtPageAt: 0)
        let data = NSMutableData()
        UIGraphicsBeginPDFContextToData(data, paper, nil)
        let pages = max(renderer.numberOfPages, 1)
        renderer.prepare(forDrawingPages: NSRange(location: 0, length: pages))
        let bounds = UIGraphicsGetPDFContextBounds()
        for index in 0..<pages {
            UIGraphicsBeginPDFPage()
            renderer.drawPage(at: index, in: bounds)
        }
        UIGraphicsEndPDFContext()
        return data as Data
    }
}

struct LocationProblem: Error {
    let code: Int
    let message: String
}

/// One location question from the iPhone itself.
final class LocationHelper: NSObject, CLLocationManagerDelegate {
    private let manager = CLLocationManager()
    private var waiting: [(Result<CLLocation, LocationProblem>) -> Void] = []
    private static let off = LocationProblem(code: 1, message: "Location is off for Bike Pharma. Turn it on in Settings > Bike Pharma > Location.")

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyNearestTenMeters
    }

    func request(_ done: @escaping (Result<CLLocation, LocationProblem>) -> Void) {
        waiting.append(done)
        guard waiting.count == 1 else { return }
        switch manager.authorizationStatus {
        case .notDetermined:
            manager.requestWhenInUseAuthorization()
        case .denied, .restricted:
            finish(.failure(LocationHelper.off))
        default:
            manager.requestLocation()
        }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        guard !waiting.isEmpty else { return }
        switch manager.authorizationStatus {
        case .notDetermined:
            break
        case .denied, .restricted:
            finish(.failure(LocationHelper.off))
        default:
            manager.requestLocation()
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        if let last = locations.last { finish(.success(last)) }
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        finish(.failure(LocationProblem(code: 2, message: "Could not find your location. Please try again.")))
    }

    private func finish(_ result: Result<CLLocation, LocationProblem>) {
        let list = waiting
        waiting = []
        list.forEach { $0(result) }
    }
}
