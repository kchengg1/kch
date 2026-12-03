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
            restartTimer()
        }
    }

    var isPopoverVisible: Bool = false {
        didSet {
            if isPopoverVisible {
                sampleProcessesNow()
            }
        }
    }

    var onMenuBarNeedsRedraw: (() -> Void)?

    private let defaults: UserDefaults
    private var cpuSampler = CPUSampler()
    private let memorySampler = MemorySampler()
    private var processSampler = ProcessSampler()
    private var cpuBuffer = HistoryRingBuffer<CPUSample>(capacity: MonitorStore.historyCapacity)
    private var memoryBuffer = HistoryRingBuffer<MemorySample>(capacity: MonitorStore.historyCapacity)
    private var timer: Timer?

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
        self.updateInterval = UpdateInterval(rawValue: rawInterval) ?? .fast

        // Prime CPU tick baseline so the first visible tick has a real delta.
        _ = cpuSampler.sample()
        let initialMem = memorySampler.sample()
        memoryBuffer.append(initialMem)
        latestMemory = initialMem
        memoryHistory = memoryBuffer.elements
        uptime = CPUSampler.readUptime()
    }

    func start() {
        guard timer == nil else { return }
        // Take a quick initial CPU sample shortly after launch so the graph starts populating immediately.
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
            self?.tick()
        }
        restartTimer()
    }

    func stop() {
        timer?.invalidate()
        timer = nil
    }

    func tick() {
        let now = Date()
        let cpu = cpuSampler.sample(now: now)
        let mem = memorySampler.sample(now: now)

        cpuBuffer.append(cpu)
        memoryBuffer.append(mem)

        latestCPU = cpu
        latestMemory = mem
        cpuHistory = cpuBuffer.elements
        memoryHistory = memoryBuffer.elements
        uptime = CPUSampler.readUptime()

        if isPopoverVisible {
            processes = processSampler.sample(limit: 5)
        }

        onMenuBarNeedsRedraw?()
    }

    func sampleProcessesNow() {
        // Prime if never sampled, then populate immediately on next tick;
        // memory footprint is already accurate on the first call.
        processes = processSampler.sample(limit: 5)
    }

    private func restartTimer() {
        timer?.invalidate()
        let interval = updateInterval.rawValue
        let scheduled = Timer(timeInterval: interval, repeats: true) { [weak self] _ in
            Task { @MainActor [weak self] in
                self?.tick()
            }
        }
        scheduled.tolerance = min(0.25, interval * 0.15)
        RunLoop.main.add(scheduled, forMode: .common)
        timer = scheduled
    }
}
