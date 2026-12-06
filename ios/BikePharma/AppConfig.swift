import UIKit

enum AppConfig {
    /// The Bike Pharma app screens: the same ones the Android app shows.
    static let startURL = URL(string: "https://bikepharma.com/app.html")!
    static let siteHosts: Set<String> = ["bikepharma.com", "www.bikepharma.com"]
    /// Payment pages stay inside the app.
    static let paymentHosts: [String] = ["razorpay.com"]

    static let black = UIColor(red: 18 / 255, green: 18 / 255, blue: 18 / 255, alpha: 1)
    static let yellow = UIColor(red: 1, green: 194 / 255, blue: 14 / 255, alpha: 1)

    static var version: String {
        (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String) ?? "1.0"
    }

    /// Lets bikepharma.com know the screens are open in the iPhone app.
    static var appNameForUserAgent: String { "Mobile/15E148 Safari/604.1 BikePharmaApp-iOS/\(version)" }

    static func isSite(_ url: URL?) -> Bool {
        guard let host = url?.host?.lowercased() else { return false }
        return siteHosts.contains(host)
    }

    /// bikepharma.com/app.html (and /app, /app/): the app screens, opened from the copy on the iPhone.
    static func isAppPage(_ url: URL?) -> Bool {
        guard let url = url, url.scheme?.lowercased() == "https", isSite(url) else { return false }
        return ["/app", "/app/", "/app.html"].contains(url.path.isEmpty ? "/" : url.path)
    }

    static func isPayment(_ url: URL?) -> Bool {
        guard let host = url?.host?.lowercased() else { return false }
        return paymentHosts.contains { host == $0 || host.hasSuffix("." + $0) }
    }
}

enum ExternalOpener {
    /// Phone calls, WhatsApp, maps and other sites open in their own apps.
    static func open(_ url: URL) {
        UIApplication.shared.open(url, options: [:], completionHandler: nil)
    }
}
