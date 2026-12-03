import AppKit
import SwiftUI
import MacMonitorCore

@MainActor
final class StatusBarController: NSObject, NSPopoverDelegate {
    private let store: MonitorStore
    private let statusItem: NSStatusItem
    private let popover: NSPopover
    private var appearanceObservation: NSKeyValueObservation?
    private var lastAppearanceName: NSAppearance.Name?
    private var lastStatusItemWidth: CGFloat = 0
    private var clickMonitor: Any?

    init(store: MonitorStore) {
        self.store = store
        self.statusItem = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        self.popover = NSPopover()
        super.init()

        configurePopover()
        configureStatusButton()

        store.onMenuBarNeedsRedraw = { [weak self] in
            self?.redrawStatusItem()
        }
        redrawStatusItem()
    }

    private func configurePopover() {
        popover.behavior = .transient
        popover.animates = true
        popover.delegate = self
        // Content view controller is mounted lazily on open and detached on close
        // so SwiftUI does zero work while the popover is hidden.
    }

    private func configureStatusButton() {
        guard let button = statusItem.button else { return }
        button.imagePosition = .imageOnly
        button.action = #selector(handleStatusItemClick(_:))
        button.target = self
        button.sendAction(on: [.leftMouseUp, .rightMouseUp])
        button.toolTip = "MacMonitor — CPU & Memory"
        lastAppearanceName = button.effectiveAppearance.name

        appearanceObservation = button.observe(\.effectiveAppearance, options: [.new]) { [weak self] _, _ in
            Task { @MainActor [weak self] in
                guard let self,
                      let newName = self.statusItem.button?.effectiveAppearance.name,
                      newName != self.lastAppearanceName else { return }
                self.lastAppearanceName = newName
                self.redrawStatusItem()
            }
        }
    }

    func redrawStatusItem() {
        guard let button = statusItem.button else { return }
        let image = MenuBarRenderer.renderImage(store: store, appearance: button.effectiveAppearance)
        button.image = image
        let desiredWidth = image.size.width + 6
        if abs(desiredWidth - lastStatusItemWidth) > 0.1 {
            lastStatusItemWidth = desiredWidth
            statusItem.length = desiredWidth
        }
    }

    @objc private func handleStatusItemClick(_ sender: NSStatusBarButton) {
        guard let event = NSApp.currentEvent else {
            togglePopover(sender)
            return
        }

        if event.type == .rightMouseUp {
            showContextMenu(relativeTo: sender)
        } else {
            togglePopover(sender)
        }
    }

    private func togglePopover(_ sender: NSStatusBarButton) {
        if popover.isShown {
            closePopover()
        } else {
            store.isPopoverVisible = true
            popover.contentViewController = NSHostingController(rootView: PopoverView(store: store))
            popover.show(relativeTo: sender.bounds, of: sender, preferredEdge: .minY)
            popover.contentViewController?.view.window?.makeKey()
            installClickOutsideMonitor()
        }
    }

    private func closePopover() {
        popover.performClose(nil)
        removeClickOutsideMonitor()
        store.isPopoverVisible = false
    }

    func popoverDidClose(_ notification: Notification) {
        removeClickOutsideMonitor()
        store.isPopoverVisible = false
        popover.contentViewController = nil
    }

    private func installClickOutsideMonitor() {
        removeClickOutsideMonitor()
        clickMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] _ in
            Task { @MainActor [weak self] in
                self?.closePopover()
            }
        }
    }

    private func removeClickOutsideMonitor() {
        if let clickMonitor {
            NSEvent.removeMonitor(clickMonitor)
            self.clickMonitor = nil
        }
    }

    private func showContextMenu(relativeTo button: NSStatusBarButton) {
        let menu = NSMenu()

        let activityItem = NSMenuItem(
            title: "Open Activity Monitor",
            action: #selector(openActivityMonitor),
            keyEquivalent: ""
        )
        activityItem.target = self
        menu.addItem(activityItem)

        menu.addItem(.separator())

        let cpuItem = NSMenuItem(title: "Show CPU", action: #selector(toggleCPU), keyEquivalent: "")
        cpuItem.target = self
        cpuItem.state = store.showCPU ? .on : .off
        menu.addItem(cpuItem)

        let memItem = NSMenuItem(title: "Show Memory", action: #selector(toggleMemory), keyEquivalent: "")
        memItem.target = self
        memItem.state = store.showMemory ? .on : .off
        menu.addItem(memItem)

        let pctItem = NSMenuItem(title: "Show Labels (% / GB)", action: #selector(togglePercentages), keyEquivalent: "")
        pctItem.target = self
        pctItem.state = store.showPercentages ? .on : .off
        menu.addItem(pctItem)

        menu.addItem(.separator())

        let quitItem = NSMenuItem(title: "Quit MacMonitor", action: #selector(quitApp), keyEquivalent: "q")
        quitItem.target = self
        menu.addItem(quitItem)

        statusItem.menu = menu
        button.performClick(nil)
        statusItem.menu = nil
    }

    @objc private func openActivityMonitor() {
        let url = URL(fileURLWithPath: "/System/Applications/Utilities/Activity Monitor.app")
        NSWorkspace.shared.openApplication(at: url, configuration: NSWorkspace.OpenConfiguration())
    }

    @objc private func toggleCPU() {
        store.showCPU.toggle()
    }

    @objc private func toggleMemory() {
        store.showMemory.toggle()
    }

    @objc private func togglePercentages() {
        store.showPercentages.toggle()
    }

    @objc private func quitApp() {
        NSApplication.shared.terminate(nil)
    }
}
