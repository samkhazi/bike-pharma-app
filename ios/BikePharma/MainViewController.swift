import UIKit
import WebKit
import Network

final class MainViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private(set) var webView: WKWebView!
    private let bridge = NativeBridge()
    private let cover = LaunchCoverView()
    private let offline = OfflineView()
    private let monitor = NWPathMonitor()
    private var failedURL: URL?

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = AppConfig.black

        let config = WKWebViewConfiguration()
        config.websiteDataStore = WKWebsiteDataStore.default()
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.applicationNameForUserAgent = AppConfig.appNameForUserAgent
        config.preferences.javaScriptCanOpenWindowsAutomatically = true
        let scripts = WKUserContentController()
        scripts.addUserScript(WKUserScript(source: BridgeScript.atStart, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        scripts.addUserScript(WKUserScript(source: BridgeScript.atEnd, injectionTime: .atDocumentEnd, forMainFrameOnly: true))
        scripts.add(bridge, name: "bp")
        config.userContentController = scripts

        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsLinkPreview = false
        web.allowsBackForwardNavigationGestures = false
        web.isOpaque = false
        web.backgroundColor = AppConfig.black
        web.scrollView.backgroundColor = AppConfig.black
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(web)
        NSLayoutConstraint.activate([
            web.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            web.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            web.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            web.bottomAnchor.constraint(equalTo: view.bottomAnchor),
        ])
        webView = web
        bridge.host = self

        for overlay in [offline as UIView, cover as UIView] {
            overlay.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(overlay)
            NSLayoutConstraint.activate([
                overlay.topAnchor.constraint(equalTo: view.topAnchor),
                overlay.leadingAnchor.constraint(equalTo: view.leadingAnchor),
                overlay.trailingAnchor.constraint(equalTo: view.trailingAnchor),
                overlay.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            ])
        }
        offline.isHidden = true
        offline.onRetry = { [weak self] in self?.retry() }

        monitor.pathUpdateHandler = { [weak self] path in
            guard path.status == .satisfied else { return }
            DispatchQueue.main.async {
                guard let self = self, !self.offline.isHidden else { return }
                self.retry()
            }
        }
        monitor.start(queue: DispatchQueue(label: "com.bikepharma.app.network"))

        web.load(URLRequest(url: AppConfig.startURL))
    }

    // MARK: helpers used by the bridge

    func share(_ items: [Any]) {
        let sheet = UIActivityViewController(activityItems: items, applicationActivities: nil)
        let top = Dialogs.top(from: self)
        if let pop = sheet.popoverPresentationController {
            pop.sourceView = top.view
            pop.sourceRect = CGRect(x: top.view.bounds.midX, y: top.view.bounds.maxY - 100, width: 1, height: 1)
            pop.permittedArrowDirections = []
        }
        top.present(sheet, animated: true)
    }

    func toast(_ text: String) {
        Toast.show(text, in: Dialogs.top(from: self).view)
    }

    // MARK: no internet

    private func retry() {
        offline.isHidden = true
        let url = failedURL ?? AppConfig.startURL
        failedURL = nil
        webView.load(URLRequest(url: url))
    }

    private func showOffline(_ url: URL?) {
        failedURL = url
        cover.hide()
        offline.isHidden = false
    }

    private func failed(_ error: Error) {
        let e = error as NSError
        guard e.domain == NSURLErrorDomain else { return }
        let offlineCodes: Set<Int> = [
            NSURLErrorNotConnectedToInternet, NSURLErrorTimedOut, NSURLErrorCannotFindHost, NSURLErrorCannotConnectToHost,
            NSURLErrorNetworkConnectionLost, NSURLErrorDNSLookupFailed, NSURLErrorInternationalRoamingOff,
            NSURLErrorDataNotAllowed, NSURLErrorSecureConnectionFailed,
        ]
        guard offlineCodes.contains(e.code) else { return }
        showOffline((e.userInfo[NSURLErrorFailingURLErrorKey] as? URL) ?? webView.url)
    }

    // MARK: WKNavigationDelegate

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
        if navigationAction.shouldPerformDownload { decisionHandler(.download); return }
        let scheme = url.scheme?.lowercased() ?? ""
        switch scheme {
        case "about", "blob", "data", "javascript":
            decisionHandler(.allow)
        case "http", "https":
            let inFrame = navigationAction.targetFrame.map { !$0.isMainFrame } ?? false
            if inFrame || AppConfig.isSite(url) || AppConfig.isPayment(url) || AppConfig.isPayment(webView.url) {
                decisionHandler(.allow)
            } else {
                ExternalOpener.open(url)
                decisionHandler(.cancel)
            }
        default:
            ExternalOpener.open(url)
            decisionHandler(.cancel)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        if let http = navigationResponse.response as? HTTPURLResponse,
           let disposition = http.value(forHTTPHeaderField: "Content-Disposition"),
           disposition.lowercased().hasPrefix("attachment") {
            decisionHandler(.download)
            return
        }
        decisionHandler(navigationResponse.canShowMIMEType ? .allow : .download)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = bridge
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = bridge
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        offline.isHidden = true
        cover.hide()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        failed(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        failed(error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        webView.reload()
    }

    // MARK: WKUIDelegate

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url, let scheme = url.scheme?.lowercased(), !scheme.isEmpty, scheme != "about", scheme != "blob", scheme != "data" {
            let inside = (scheme == "http" || scheme == "https") && (AppConfig.isSite(url) || AppConfig.isPayment(url))
            if !inside {
                ExternalOpener.open(url)
                return nil
            }
        }
        let popup = PopupViewController(configuration: configuration, bridge: bridge)
        let nav = UINavigationController(rootViewController: popup)
        Dialogs.top(from: self).present(nav, animated: true)
        return popup.webView
    }

    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin, initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType, decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        decisionHandler(AppConfig.siteHosts.contains(origin.host.lowercased()) ? .grant : .prompt)
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        Dialogs.alert(message, from: self, done: completionHandler)
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        Dialogs.confirm(message, from: self, done: completionHandler)
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        Dialogs.prompt(prompt, defaultText: defaultText, from: self, done: completionHandler)
    }
}
