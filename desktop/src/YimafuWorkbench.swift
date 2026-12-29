import Cocoa
import WebKit

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKScriptMessageHandler, NSWindowDelegate {
    private var window: NSWindow!
    private var webView: WKWebView!
    private var companionWindow: NSPanel!
    private var companionWebView: WKWebView!

    func applicationDidFinishLaunching(_ notification: Notification) {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = self
        webView.allowsBackForwardNavigationGestures = true

        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1440, height: 920),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "易码付工作台"
        window.minSize = NSSize(width: 980, height: 640)
        window.contentView = webView
        window.delegate = self
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps: true)

        let target = ProcessInfo.processInfo.environment["YMF_WORKBENCH_URL"] ?? "https://yg.payymf.com/"
        if let url = URL(string: target) {
            webView.load(URLRequest(url: url))
            createCompanion(for: url)
        }
    }

    private func createCompanion(for target: URL) {
        let configuration = WKWebViewConfiguration()
        configuration.websiteDataStore = .default()
        configuration.userContentController.add(self, name: "hideCompanion")
        configuration.userContentController.add(self, name: "openWorkbench")
        configuration.userContentController.add(self, name: "resizeCompanion")
        companionWebView = WKWebView(frame: .zero, configuration: configuration)
        companionWebView.navigationDelegate = self
        var components = URLComponents(url: target, resolvingAgainstBaseURL: false)
        components?.path = "/companion.html"
        components?.query = nil
        components?.fragment = nil
        if let url = components?.url {
            companionWebView.load(URLRequest(url: url))
        }
        let visible = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let size = NSSize(width: 320, height: 150)
        let origin = NSPoint(x: visible.maxX - size.width - 18, y: visible.minY + 18)
        companionWindow = NSPanel(contentRect: NSRect(origin: origin, size: size), styleMask: [.borderless, .nonactivatingPanel, .utilityWindow], backing: .buffered, defer: false)
        companionWindow.isFloatingPanel = true
        companionWindow.level = .floating
        companionWindow.hidesOnDeactivate = false
        companionWindow.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        companionWindow.isMovableByWindowBackground = true
        companionWindow.backgroundColor = .clear
        companionWindow.isOpaque = false
        companionWindow.hasShadow = false
        companionWindow.contentView = companionWebView
        companionWindow.orderFrontRegardless()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    private func resizeCompanion(expanded: Bool) {
        guard let panel = companionWindow else { return }
        let visible = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1440, height: 900)
        let size = expanded ? NSSize(width: 360, height: 520) : NSSize(width: 320, height: 150)
        let origin = NSPoint(x: visible.maxX - size.width - 18, y: visible.minY + 18)
        panel.setFrame(NSRect(origin: origin, size: size), display: true, animate: true)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        if message.name == "resizeCompanion" {
            resizeCompanion(expanded: (message.body as? String) == "expanded")
        } else if message.name == "hideCompanion" {
            companionWindow?.orderOut(nil)
        } else if message.name == "openWorkbench" {
            window?.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps: true)
        }
    }

    func windowWillClose(_ notification: Notification) {
        if notification.object as? NSPanel === companionWindow {
            companionWindow?.orderOut(nil)
        }
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(.allow)
    }
}

let application = NSApplication.shared
let delegate = AppDelegate()
application.delegate = delegate
application.setActivationPolicy(.regular)
application.run()
