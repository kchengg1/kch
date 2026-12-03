import AppKit

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
    private var store: MonitorStore?
    private var statusBarController: StatusBarController?

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApplication.shared.setActivationPolicy(.accessory)

        let store = MonitorStore()
        let controller = StatusBarController(store: store)
        self.store = store
        self.statusBarController = controller

        store.start()
    }

    func applicationWillTerminate(_ notification: Notification) {
        store?.stop()
    }
}

@main
struct MacMonitorEntrypoint {
    @MainActor
    static func main() {
        let app = NSApplication.shared
        let delegate = AppDelegate()
        app.delegate = delegate
        app.run()
    }
}
