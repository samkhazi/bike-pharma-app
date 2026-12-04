import UIKit

/// Same look as the launch screen. Stays on top until the first screen has loaded.
final class LaunchCoverView: UIView {
    private let spinner = UIActivityIndicatorView(style: .medium)

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = AppConfig.black
        let logo = UIImageView(image: UIImage(named: "LaunchLogo"))
        logo.contentMode = .center
        logo.translatesAutoresizingMaskIntoConstraints = false
        spinner.color = .white
        spinner.hidesWhenStopped = true
        spinner.translatesAutoresizingMaskIntoConstraints = false
        addSubview(logo)
        addSubview(spinner)
        NSLayoutConstraint.activate([
            logo.centerXAnchor.constraint(equalTo: safeAreaLayoutGuide.centerXAnchor),
            logo.centerYAnchor.constraint(equalTo: safeAreaLayoutGuide.centerYAnchor),
            spinner.centerXAnchor.constraint(equalTo: centerXAnchor),
            spinner.topAnchor.constraint(equalTo: logo.bottomAnchor, constant: 32),
        ])
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
            guard let self = self, !self.isHidden else { return }
            self.spinner.startAnimating()
        }
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    func hide() {
        guard !isHidden else { return }
        UIView.animate(withDuration: 0.25, animations: { self.alpha = 0 }, completion: { _ in
            self.isHidden = true
            self.spinner.stopAnimating()
        })
    }
}

/// Shown when the phone has no internet. Tries again by itself when the internet is back.
final class OfflineView: UIView {
    var onRetry: (() -> Void)?

    override init(frame: CGRect) {
        super.init(frame: frame)
        backgroundColor = AppConfig.black

        let logo = UIImageView(image: UIImage(named: "LaunchLogo"))
        logo.contentMode = .scaleAspectFit

        let title = UILabel()
        title.text = "No internet connection"
        title.font = .systemFont(ofSize: 22, weight: .bold)
        title.textColor = .white
        title.textAlignment = .center
        title.numberOfLines = 0

        let body = UILabel()
        body.text = "Check your mobile data or Wi-Fi and try again. Bike Pharma opens by itself when the internet is back."
        body.font = .systemFont(ofSize: 15)
        body.textColor = UIColor(white: 1, alpha: 0.72)
        body.textAlignment = .center
        body.numberOfLines = 0

        let button = UIButton(type: .system)
        button.setTitle("Try again", for: .normal)
        button.setTitleColor(AppConfig.black, for: .normal)
        button.titleLabel?.font = .systemFont(ofSize: 17, weight: .semibold)
        button.backgroundColor = AppConfig.yellow
        button.layer.cornerRadius = 12
        button.addTarget(self, action: #selector(retryTapped), for: .touchUpInside)

        let stack = UIStackView(arrangedSubviews: [logo, title, body, button])
        stack.axis = .vertical
        stack.alignment = .fill
        stack.spacing = 12
        stack.setCustomSpacing(32, after: logo)
        stack.setCustomSpacing(32, after: body)
        stack.translatesAutoresizingMaskIntoConstraints = false
        addSubview(stack)
        NSLayoutConstraint.activate([
            logo.heightAnchor.constraint(equalToConstant: 96),
            button.heightAnchor.constraint(equalToConstant: 52),
            stack.leadingAnchor.constraint(equalTo: safeAreaLayoutGuide.leadingAnchor, constant: 32),
            stack.trailingAnchor.constraint(equalTo: safeAreaLayoutGuide.trailingAnchor, constant: -32),
            stack.centerYAnchor.constraint(equalTo: safeAreaLayoutGuide.centerYAnchor),
        ])
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

    @objc private func retryTapped() { onRetry?() }
}

/// A short message at the bottom of the screen.
enum Toast {
    static func show(_ text: String, in view: UIView) {
        let label = PaddedLabel()
        label.text = text
        label.textColor = .white
        label.backgroundColor = UIColor(white: 0.08, alpha: 0.94)
        label.font = .systemFont(ofSize: 15, weight: .medium)
        label.numberOfLines = 0
        label.textAlignment = .center
        label.layer.cornerRadius = 12
        label.clipsToBounds = true
        label.alpha = 0
        label.translatesAutoresizingMaskIntoConstraints = false
        view.addSubview(label)
        NSLayoutConstraint.activate([
            label.centerXAnchor.constraint(equalTo: view.centerXAnchor),
            label.widthAnchor.constraint(lessThanOrEqualTo: view.widthAnchor, constant: -48),
            label.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor, constant: -96),
        ])
        UIView.animate(withDuration: 0.2) { label.alpha = 1 }
        UIView.animate(withDuration: 0.3, delay: 2.6, options: [], animations: { label.alpha = 0 }, completion: { _ in
            label.removeFromSuperview()
        })
    }
}

final class PaddedLabel: UILabel {
    private let pad = UIEdgeInsets(top: 10, left: 16, bottom: 10, right: 16)

    override func drawText(in rect: CGRect) { super.drawText(in: rect.inset(by: pad)) }

    override func textRect(forBounds bounds: CGRect, limitedToNumberOfLines numberOfLines: Int) -> CGRect {
        let inner = super.textRect(forBounds: bounds.inset(by: pad), limitedToNumberOfLines: numberOfLines)
        return inner.inset(by: UIEdgeInsets(top: -pad.top, left: -pad.left, bottom: -pad.bottom, right: -pad.right))
    }
}

/// Alerts from the app screens, and the top screen to show things on.
enum Dialogs {
    static func top(from controller: UIViewController) -> UIViewController {
        var top = controller
        while let next = top.presentedViewController, !next.isBeingDismissed { top = next }
        return top
    }

    static func alert(_ message: String, from controller: UIViewController, done: @escaping () -> Void) {
        let sheet = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        sheet.addAction(UIAlertAction(title: "OK", style: .default) { _ in done() })
        show(sheet, from: controller, fallback: done)
    }

    static func confirm(_ message: String, from controller: UIViewController, done: @escaping (Bool) -> Void) {
        let sheet = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        sheet.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in done(false) })
        sheet.addAction(UIAlertAction(title: "OK", style: .default) { _ in done(true) })
        show(sheet, from: controller, fallback: { done(false) })
    }

    static func prompt(_ message: String, defaultText: String?, from controller: UIViewController, done: @escaping (String?) -> Void) {
        let sheet = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        sheet.addTextField { $0.text = defaultText }
        sheet.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in done(nil) })
        sheet.addAction(UIAlertAction(title: "OK", style: .default) { [weak sheet] _ in done(sheet?.textFields?.first?.text ?? "") })
        show(sheet, from: controller, fallback: { done(nil) })
    }

    private static func show(_ sheet: UIAlertController, from controller: UIViewController, fallback: @escaping () -> Void) {
        let top = Dialogs.top(from: controller)
        guard top.viewIfLoaded?.window != nil else { fallback(); return }
        top.present(sheet, animated: true)
    }
}
