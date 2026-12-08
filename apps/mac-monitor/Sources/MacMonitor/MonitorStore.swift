import AppKit
import Foundation
import Observation
import MacMonitorCore

@MainActor
@Observable
final class MonitorStore {
    private enum Keys {
        static let showCPU = "macmonitor.showCPU"
        static let showMemory = "macmonitor.showMemory"
        static let showPercentages = "macmonitor.showPercentages"
        static let colorMode = "macmonitor.colorMode"
        static let updateInterval = "macmonitor.updateInterval"
    }

    static let historyCapacity = 60

    // SwiftUI-observed properties — only mutated while the popover is visible
    // so closed-popover ticks never trigger hidden SwiftUI view invalidations.
    var cpuHistory: [CPUSample] = []
    var memoryHistory: [MemorySample] = []
    var latestCPU: CPUSample = .empty
    var latestMemory: MemorySample = .empty
    var processes: ProcessSnapshot = .empty
    var uptime: TimeInterval = 0
    let identity: SystemIdentity

    var showCPU: Bool {
        didSet {
            if !showCPU && !showMemory {
                showMemory = true
            }
            defaults.set(showCPU, forKey: Keys.showCPU)
            onMenuBarNeedsRedraw?()
        }
    }

    var showMemory: Bool {
        didSet {
            if !showMemory && !showCPU {
                showCPU = true
            }
            defaults.set(showMemory, forKey: Keys.showMemory)
            onMenuBarNeedsRedraw?()
        }
    }

    var showPercentages: Bool {
        didSet {
            defaults.set(showPercentages, forKey: Keys.showPercentages)
            onMenuBarNeedsRedraw?()
        }
    }

    var colorMode: GraphColorMode {
        didSet {
            defaults.set(colorMode.rawValue, forKey: Keys.colorMode)
            onMenuBarNeedsRedraw?()
        }
    }

    var updateInterval: UpdateInterval {
        didSet {
            defaults.set(updateInterval.rawValue, forKey: Keys.updateInterval)
            restartTimerIfActive()
        }
    }

    @ObservationIgnored
    var isPopoverVisible: Bool = false {
        didSet {
            guard isPopoverVisible != oldValue else { return }
            if isPopoverVisible {
                syncObservedStateFromBuffers()
                sampleProcessesNow()
            }
            restartTimerIfActive()
        }
    }

    @ObservationIgnored
    var onMenuBarNeedsRedraw: (() -> Void)?

    // Non-observed backing storage read directly by the menu bar renderer.
    @ObservationIgnored private let defaults: UserDefaults
    @ObservationIgnored private var cpuSampler = CPUSampler()
    @ObservationIgnored private let memorySampler = MemorySampler()
    @ObservationIgnored private var processSampler = ProcessSampler()
    @ObservationIgnored private var cpuBuffer = HistoryRingBuffer<CPUSample>(capacity: MonitorStore.historyCapacity)
    @ObservationIgnored private var memoryBuffer = HistoryRingBuffer<MemorySample>(capacity: MonitorStore.historyCapacity)
    @ObservationIgnored private var latestCPURaw: CPUSample = .empty
    @ObservationIgnored private var latestMemoryRaw: MemorySample = .empty
    @ObservationIgnored private var timer: Timer?
    @ObservationIgnored private var isRunning = false
    @ObservationIgnored private var isPausedForSleep = false
    @ObservationIgnored private var workspaceObservers: [NSObjectProtocol] = []
    @ObservationIgnored private var powerObserver: NSObjectProtocol?

    var menuBarLatestCPU: CPUSample { latestCPURaw }
    var menuBarLatestMemory: MemorySample { latestMemoryRaw }

    func menuBarCPUSamples(limit: Int) -> [CPUSample] {
        cpuBuffer.suffix(limit)
    }

    func menuBarMemorySamples(limit: Int) -> [MemorySample] {
        memoryBuffer.suffix(limit)
    }

    func loadPreviewData(
        cpuSamples: [CPUSample],
        memorySamples: [MemorySample],
        uptime: TimeInterval,
        processes: ProcessSnapshot
    ) {
        cpuBuffer = HistoryRingBuffer<CPUSample>(capacity: MonitorStore.historyCapacity)
        for sample in cpuSamples {
            cpuBuffer.append(sample)
        }
        memoryBuffer = HistoryRingBuffer<MemorySample>(capacity: MonitorStore.historyCapacity)
        for sample in memorySamples {
            memoryBuffer.append(sample)
        }
        latestCPURaw = cpuSamples.last ?? .empty
        latestMemoryRaw = memorySamples.last ?? .empty
        latestCPU = latestCPURaw
        latestMemory = latestMemoryRaw
        cpuHistory = cpuBuffer.elements
        memoryHistory = memoryBuffer.elements
        self.uptime = uptime
        self.processes = processes
    }

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        self.identity = CPUSampler.readSystemIdentity()

        let storedShowCPU = defaults.object(forKey: Keys.showCPU) as? Bool ?? true
        let storedShowMemory = defaults.object(forKey: Keys.showMemory) as? Bool ?? true
        self.showCPU = storedShowCPU || !storedShowMemory
        self.showMemory = storedShowMemory
        self.showPercentages = defaults.object(forKey: Keys.showPercentages) as? Bool ?? true

        if let rawColor = defaults.string(forKey: Keys.colorMode),
           let parsed = GraphColorMode(rawValue: rawColor) {
            self.colorMode = parsed
        } else {
            self.colorMode = .color
        }

        let rawInterval = defaults.double(forKey: Keys.updateInterval)
        // Default to 2s (balanced) for minimal wakeups and energy impact.
        self.updateInterval = UpdateInterval(rawValue: rawInterval) ?? .balanced

        // Prime CPU tick baseline so the first visible tick has a real delta.
        _ = cpuSampler.sample()
        let initialMem = memorySampler.sample()
        memoryBuffer.append(initialMem)
        latestMemoryRaw = initialMem
        latestMemory = initialMem
        memoryHistory = memoryBuffer.elements
        uptime = CPUSampler.readUptime()
    }

    func start() {
        guard !isRunning else { return }
        isRunning = true
        installPowerAndSleepObservers()

        // Take a quick initial CPU sample shortly after launch so the graph starts populating immediately.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self] in
            guard let self, self.isRunning, !self.isPausedForSleep else { return }
            self.tick()
        }
        restartTimer()
    }

    func stop() {
        isRunning = false
        timer?.invalidate()
        timer = nil
        removePowerAndSleepObservers()
    }

    func tick() {
        let now = Date()
        let cpu = cpuSampler.sample(now: now)
        let mem = memorySampler.sample(now: now)

        cpuBuffer.append(cpu)
        memoryBuffer.append(mem)
        latestCPURaw = cpu
        latestMemoryRaw = mem

        if isPopoverVisible {
            latestCPU = cpu
            latestMemory = mem
            cpuHistory = cpuBuffer.elements
            memoryHistory = memoryBuffer.elements
            uptime = CPUSampler.readUptime()
            processes = processSampler.sample(limit: 5)
        }

        onMenuBarNeedsRedraw?()
    }

    func sampleProcessesNow() {
        processes = processSampler.sample(limit: 5)
    }

    private func syncObservedStateFromBuffers() {
        latestCPU = latestCPURaw
        latestMemory = latestMemoryRaw
        cpuHistory = cpuBuffer.elements
        memoryHistory = memoryBuffer.elements
        uptime = CPUSampler.readUptime()
    }

    private func pauseForSleep() {
        guard !isPausedForSleep else { return }
        isPausedForSleep = true
        timer?.invalidate()
        timer = nil
    }

    private func resumeFromSleep() {
        guard isPausedForSleep else { return }
        isPausedForSleep = false
        guard isRunning else { return }
        // Re-prime CPU ticks so post-wake delta doesn't average across sleep duration.
        _ = cpuSampler.sample()
        restartTimer()
        tick()
    }

    private func restartTimerIfActive() {
        guard isRunning, !isPausedForSleep else { return }
        restartTimer()
    }

    private func restartTimer() {
        timer?.invalidate()
        let lowPower = ProcessInfo.processInfo.isLowPowerModeEnabled
        let interval = SamplingPolicy.effectiveInterval(
            base: updateInterval,
            lowPowerMode: lowPower,
            popoverVisible: isPopoverVisible
        )
        let tolerance = SamplingPolicy.timerTolerance(
            for: interval,
            popoverVisible: isPopoverVisible
        )

        let scheduled = Timer(timeInterval: interval, repeats: true) { [weak self] _ in
            MainActor.assumeIsolated {
                self?.tick()
            }
        }
        scheduled.tolerance = tolerance
        RunLoop.main.add(scheduled, forMode: .common)
        timer = scheduled
    }

    private func installPowerAndSleepObservers() {
        removePowerAndSleepObservers()

        let wsCenter = NSWorkspace.shared.notificationCenter
        let sleepNames: [Notification.Name] = [
            NSWorkspace.screensDidSleepNotification,
            NSWorkspace.willSleepNotification,
            NSWorkspace.sessionDidResignActiveNotification,
        ]
        for name in sleepNames {
            let token = wsCenter.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated {
                    self?.pauseForSleep()
                }
            }
            workspaceObservers.append(token)
        }

        let wakeNames: [Notification.Name] = [
            NSWorkspace.screensDidWakeNotification,
            NSWorkspace.didWakeNotification,
            NSWorkspace.sessionDidBecomeActiveNotification,
        ]
        for name in wakeNames {
            let token = wsCenter.addObserver(forName: name, object: nil, queue: .main) { [weak self] _ in
                MainActor.assumeIsolated {
                    self?.resumeFromSleep()
                }
            }
            workspaceObservers.append(token)
        }

        powerObserver = NotificationCenter.default.addObserver(
            forName: .NSProcessInfoPowerStateDidChange,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated {
                self?.restartTimerIfActive()
            }
        }
    }

    private func removePowerAndSleepObservers() {
        let wsCenter = NSWorkspace.shared.notificationCenter
        for token in workspaceObservers {
            wsCenter.removeObserver(token)
        }
        workspaceObservers.removeAll()
        if let powerObserver {
            NotificationCenter.default.removeObserver(powerObserver)
            self.powerObserver = nil
        }
    }
}
