import UIKit
import WebKit
import Network

/// The Bike Pharma app screen. The app screens (bikepharma.com/app.html) open from the copy kept on the iPhone
/// (AppCopy), so the app opens at once; logins and data still come from bikepharma.com as before.
final class MainViewController: UIViewController, WKNavigationDelegate, WKUIDelegate {
    private(set) var webView: WKWebView!
    private let bridge = NativeBridge()
    private let cover = LaunchCoverView()
    private let offline = OfflineView()
    private let monitor = NWPathMonitor()
    private let copy = AppCopy()
    private var failedURL: URL?

    /// The opening screen waits this long for "is there a newer app?" (freshFor when a newer one is already coming).
    private static let holdForCheck: TimeInterval = 1.2, freshFor: TimeInterval = 4.5, giveUp: TimeInterval = 10
    /// Back after this long away: a newer app copy goes in at once; the server is asked again after recheck.
    private static let awayReload: TimeInterval = 600, recheck: TimeInterval = 300

    private var startAt = Date()
    private var freshUntil = Date()
    private var lastCheck = Date.distantPast
    private var pausedAt: Date?
    /// ready: the page shows its first screen; released: the opening screen has gone for the first time
    private var ready = false, released = false, checking = false, downloading = false, pending = false, touched = false
    private var pageGen = 0
    private var shownFromNet = false
    private var simulating: URL?
    private var topColor = AppConfig.black
    private var lightTop = false

    override var preferredStatusBarStyle: UIStatusBarStyle {
        if cover.showing || !lightTop { return .lightContent }
        return .darkContent
    }

    override func viewDidLoad() {
        super.viewDidLoad()
        view.backgroundColor = AppConfig.black
        startAt = Date()
        freshUntil = startAt.addingTimeInterval(Self.freshFor)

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
        web.backgroundColor = .white
        web.scrollView.backgroundColor = .white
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
        // someone touching the app screen: a newer app copy then waits for the next open
        let spy = TouchSpy(target: nil, action: nil)
        spy.onTouch = { [weak self] in self?.touched = true }
        web.addGestureRecognizer(spy)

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

        let center = NotificationCenter.default
        center.addObserver(self, selector: #selector(wentAway), name: UIApplication.didEnterBackgroundNotification, object: nil)
        center.addObserver(self, selector: #selector(cameBack), name: UIApplication.willEnterForegroundNotification, object: nil)

        loadApp(AppConfig.startURL)
        checkNow()
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.giveUp) { [weak self] in
            guard let self = self, !self.released, !self.ready else { return }
            NSLog("BPApp: the app screen did not say it was ready; showing it anyway")
            self.pageReady()
        }
    }

    // MARK: the app screens from the copy on the iPhone

    private func loadApp(_ url: URL) {
        ready = false
        pageGen += 1
        let c = copy.load()
        guard !c.html.isEmpty else {
            // no copy on the iPhone (should not happen): straight from bikepharma.com
            shownFromNet = false
            simulating = nil
            webView.load(URLRequest(url: url))
            return
        }
        shownFromNet = c.fromNet
        let headers = ["Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store"]
        guard let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers) else { return }
        simulating = url
        webView.loadSimulatedRequest(URLRequest(url: url), response: response, responseData: c.html)
    }

    /// The app screens again (a newer copy, or the page asked to reload), behind the opening screen.
    private func reloadApp(_ to: URL? = nil) {
        pending = false
        if released { cover.show() }
        setNeedsStatusBarAppearanceUpdate()
        let here = webView.url.flatMap { AppConfig.isAppPage($0) ? $0 : nil }
        loadApp(to ?? here ?? AppConfig.startURL)
    }

    /// The page's first screen is up (BridgeScript), or a check saw it.
    func pageReady() {
        guard !ready else { return }
        ready = true
        maybeRelease()
    }

    private func maybeRelease() {
        guard ready else { return }
        if !released {
            let waited = Date().timeIntervalSince(startAt)
            let hold = downloading ? Self.freshFor : Self.holdForCheck
            if checking && waited < hold {
                DispatchQueue.main.asyncAfter(deadline: .now() + (hold - waited)) { [weak self] in self?.maybeRelease() }
                return
            }
            released = true
            NSLog("%@", "BPApp: app screen shown \(Int(Date().timeIntervalSince(startAt) * 1000)) ms after the app started")
        }
        view.backgroundColor = topColor
        cover.hide()
        setNeedsStatusBarAppearanceUpdate()
        webView.evaluateJavaScript("window.__bpBars&&window.__bpBars()", completionHandler: nil)
    }

    /// The colour at the top of the app screen: the iPhone's top bar takes it.
    func pageBars(top: String) {
        guard let color = UIColor(hex: top) else { return }
        topColor = color
        lightTop = color.isLight
        guard !cover.showing else { return }
        view.backgroundColor = color
        setNeedsStatusBarAppearanceUpdate()
    }

    /// Fallback when the page never said "ready": look at what it shows.
    private func checkShown(_ gen: Int, last: Bool) {
        guard gen == pageGen, !ready else { return }
        let js = "(function(){var v=document.getElementById('vp');return ((v&&v.textContent)||(document.body&&document.body.innerText)||'').trim().length})()"
        webView.evaluateJavaScript(js) { [weak self] value, _ in
            guard let self = self, gen == self.pageGen, !self.ready else { return }
            let n = (value as? NSNumber)?.intValue ?? 0
            if n >= 20 {
                self.pageReady()
            } else if last {
                if self.shownFromNet && self.copy.undo() {
                    NSLog("BPApp: the new app copy did not open; back to the one before it")
                    self.reloadApp()
                } else {
                    self.pageReady()
                }
            }
        }
    }

    private var checkAgent: String {
        let os = UIDevice.current.systemVersion.replacingOccurrences(of: ".", with: "_")
        return "Mozilla/5.0 (iPhone; CPU iPhone OS \(os) like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) \(AppConfig.appNameForUserAgent)"
    }

    private func checkNow() {
        guard !checking else { return }
        checking = true
        downloading = false
        lastCheck = Date()
        copy.check(userAgent: checkAgent, downloading: { [weak self] in
            DispatchQueue.main.async {
                guard let self = self else { return }
                self.downloading = true
                self.maybeRelease()
            }
        }, done: { [weak self] result in
            DispatchQueue.main.async { self?.onCheck(result) }
        })
    }

    private func onCheck(_ result: AppCopy.Result) {
        checking = false
        downloading = false
        if result == .new {
            // the newer app goes in now only while the app is just opening and nobody has touched it yet
            if Date() < freshUntil && !touched && presentedViewController == nil {
                reloadApp()
            } else {
                pending = true
            }
        }
        maybeRelease()
    }

    @objc private func wentAway() {
        pausedAt = Date()
    }

    @objc private func cameBack() {
        guard let since = pausedAt else { return }
        pausedAt = nil
        let now = Date()
        if now.timeIntervalSince(since) >= Self.awayReload {
            freshUntil = now.addingTimeInterval(Self.freshFor)
            touched = false
            if pending && presentedViewController == nil { reloadApp() }
        }
        if now.timeIntervalSince(lastCheck) >= Self.recheck { checkNow() }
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

    /// Another bikepharma.com page (privacy, delete account): in a window over the app, with Done.
    private func openPage(_ url: URL) {
        let popup = PopupViewController(configuration: webView.configuration, bridge: bridge)
        let nav = UINavigationController(rootViewController: popup)
        Dialogs.top(from: self).present(nav, animated: true)
        popup.webView.load(URLRequest(url: url))
    }

    // MARK: no internet (pages that are not the app screens)

    private func retry() {
        offline.isHidden = true
        let url = failedURL ?? AppConfig.startURL
        failedURL = nil
        if AppConfig.isAppPage(url) { loadApp(url) } else { webView.load(URLRequest(url: url)) }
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
            if inFrame {
                decisionHandler(.allow)
            } else if AppConfig.isAppPage(url) {
                if simulating != nil {
                    // the app's own load of the copy on the iPhone (loadApp)
                    simulating = nil
                    decisionHandler(.allow)
                } else if (navigationAction.request.httpMethod ?? "GET").uppercased() == "GET" && navigationAction.navigationType != .backForward {
                    // a reload or a link to the app screens: from the copy on the iPhone, not the internet
                    decisionHandler(.cancel)
                    DispatchQueue.main.async { self.reloadApp(url) }
                } else {
                    decisionHandler(.allow)
                }
            } else if AppConfig.isPayment(url) || AppConfig.isPayment(webView.url) {
                // payment steps run in the app screen and come back to bikepharma.com
                decisionHandler(.allow)
            } else if AppConfig.isSite(url) {
                decisionHandler(.cancel)
                openPage(url)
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

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        simulating = nil
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        offline.isHidden = true
        let gen = pageGen
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in self?.checkShown(gen, last: false) }
        DispatchQueue.main.asyncAfter(deadline: .now() + 8) { [weak self] in self?.checkShown(gen, last: true) }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        failed(error)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        failed(error)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        reloadApp()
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
