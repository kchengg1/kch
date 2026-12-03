import Foundation

public struct CPUTickSnapshot: Sendable, Equatable {
    public let user: UInt64
    public let system: UInt64
    public let nice: UInt64
    public let idle: UInt64

    public init(user: UInt64, system: UInt64, nice: UInt64, idle: UInt64) {
        self.user = user
        self.system = system
        self.nice = nice
        self.idle = idle
    }

    public var total: UInt64 {
        user &+ system &+ nice &+ idle
    }
}

public struct CoreUsage: Sendable, Equatable, Identifiable {
    public let id: Int
    public let user: Double
    public let system: Double

    public init(id: Int, user: Double, system: Double) {
        self.id = id
        self.user = user
        self.system = system
    }

    public var total: Double {
        min(1.0, max(0.0, user + system))
    }
}

public struct CPUSample: Sendable, Equatable {
    public let timestamp: Date
    public let user: Double
    public let system: Double
    public let idle: Double
    public let perCore: [CoreUsage]
    public let loadAverage: (Double, Double, Double)

    public init(
        timestamp: Date = Date(),
        user: Double,
        system: Double,
        idle: Double,
        perCore: [CoreUsage],
        loadAverage: (Double, Double, Double)
    ) {
        self.timestamp = timestamp
        self.user = user
        self.system = system
        self.idle = idle
        self.perCore = perCore
        self.loadAverage = loadAverage
    }

    public var total: Double {
        min(1.0, max(0.0, user + system))
    }

    public static func == (lhs: CPUSample, rhs: CPUSample) -> Bool {
        lhs.timestamp == rhs.timestamp
            && lhs.user == rhs.user
            && lhs.system == rhs.system
            && lhs.idle == rhs.idle
            && lhs.perCore == rhs.perCore
            && lhs.loadAverage.0 == rhs.loadAverage.0
            && lhs.loadAverage.1 == rhs.loadAverage.1
            && lhs.loadAverage.2 == rhs.loadAverage.2
    }

    public static let empty = CPUSample(
        user: 0,
        system: 0,
        idle: 1,
        perCore: [],
        loadAverage: (0, 0, 0)
    )
}

public enum MemoryPressureLevel: String, Sendable, Equatable {
    case normal = "Normal"
    case warning = "Warning"
    case critical = "Critical"

    public static func fromKernelLevel(_ level: Int32, usedFraction: Double) -> MemoryPressureLevel {
        switch level {
        case 4...:
            return .critical
        case 2...3:
            return .warning
        case 1:
            return .normal
        default:
            if usedFraction >= 0.90 {
                return .critical
            } else if usedFraction >= 0.78 {
                return .warning
            } else {
                return .normal
            }
        }
    }
}

public struct MemorySample: Sendable, Equatable {
    public let timestamp: Date
    public let totalBytes: UInt64
    public let appBytes: UInt64
    public let wiredBytes: UInt64
    public let compressedBytes: UInt64
    public let cachedBytes: UInt64
    public let swapUsedBytes: UInt64
    public let swapTotalBytes: UInt64
    public let pressure: MemoryPressureLevel

    public init(
        timestamp: Date = Date(),
        totalBytes: UInt64,
        appBytes: UInt64,
        wiredBytes: UInt64,
        compressedBytes: UInt64,
        cachedBytes: UInt64,
        swapUsedBytes: UInt64,
        swapTotalBytes: UInt64,
        pressure: MemoryPressureLevel
    ) {
        self.timestamp = timestamp
        self.totalBytes = totalBytes
        self.appBytes = appBytes
        self.wiredBytes = wiredBytes
        self.compressedBytes = compressedBytes
        self.cachedBytes = cachedBytes
        self.swapUsedBytes = swapUsedBytes
        self.swapTotalBytes = swapTotalBytes
        self.pressure = pressure
    }

    public var usedBytes: UInt64 {
        min(totalBytes, appBytes &+ wiredBytes &+ compressedBytes)
    }

    public var freeBytes: UInt64 {
        totalBytes > usedBytes ? totalBytes - usedBytes : 0
    }

    public var usedFraction: Double {
        guard totalBytes > 0 else { return 0 }
        return min(1.0, Double(usedBytes) / Double(totalBytes))
    }

    public var wiredFraction: Double {
        guard totalBytes > 0 else { return 0 }
        return min(1.0, Double(wiredBytes) / Double(totalBytes))
    }

    public var appFraction: Double {
        guard totalBytes > 0 else { return 0 }
        return min(1.0, Double(appBytes) / Double(totalBytes))
    }

    public var compressedFraction: Double {
        guard totalBytes > 0 else { return 0 }
        return min(1.0, Double(compressedBytes) / Double(totalBytes))
    }

    public static let empty = MemorySample(
        totalBytes: 1,
        appBytes: 0,
        wiredBytes: 0,
        compressedBytes: 0,
        cachedBytes: 0,
        swapUsedBytes: 0,
        swapTotalBytes: 0,
        pressure: .normal
    )
}

public struct ProcessMetric: Sendable, Equatable, Identifiable {
    public let id: Int32
    public let name: String
    public let cpuPercent: Double
    public let memoryBytes: UInt64

    public init(id: Int32, name: String, cpuPercent: Double, memoryBytes: UInt64) {
        self.id = id
        self.name = name
        self.cpuPercent = cpuPercent
        self.memoryBytes = memoryBytes
    }
}

public struct SystemIdentity: Sendable, Equatable {
    public let chipName: String
    public let coreCount: Int
    public let totalMemoryBytes: UInt64
    public let osVersion: String

    public init(chipName: String, coreCount: Int, totalMemoryBytes: UInt64, osVersion: String) {
        self.chipName = chipName
        self.coreCount = coreCount
        self.totalMemoryBytes = totalMemoryBytes
        self.osVersion = osVersion
    }
}

public struct HistoryRingBuffer<Element: Sendable>: Sendable {
    public let capacity: Int
    private var storage: [Element] = []

    public init(capacity: Int) {
        precondition(capacity > 0, "HistoryRingBuffer capacity must be positive")
        self.capacity = capacity
        self.storage.reserveCapacity(capacity)
    }

    public var count: Int {
        storage.count
    }

    public var elements: [Element] {
        storage
    }

    public var latest: Element? {
        storage.last
    }

    public mutating func append(_ element: Element) {
        if storage.count == capacity {
            storage.removeFirst()
        }
        storage.append(element)
    }

    public func suffix(_ maxLength: Int) -> [Element] {
        guard maxLength > 0 else { return [] }
        if storage.count <= maxLength {
            return storage
        }
        return Array(storage.suffix(maxLength))
    }
}

public enum GraphColorMode: String, CaseIterable, Sendable, Identifiable {
    case color = "Color"
    case monochrome = "Monochrome"

    public var id: String { rawValue }
}

public enum UpdateInterval: Double, CaseIterable, Sendable, Identifiable {
    case fast = 1.0
    case balanced = 2.0
    case relaxed = 5.0

    public var id: Double { rawValue }

    public var label: String {
        switch self {
        case .fast: return "1s"
        case .balanced: return "2s"
        case .relaxed: return "5s"
        }
    }
}

public enum SamplingPolicy {
    public static func effectiveInterval(
        base: UpdateInterval,
        lowPowerMode: Bool,
        popoverVisible: Bool
    ) -> TimeInterval {
        if lowPowerMode && !popoverVisible {
            return max(base.rawValue, UpdateInterval.relaxed.rawValue)
        }
        return base.rawValue
    }

    public static func timerTolerance(for interval: TimeInterval, popoverVisible: Bool) -> TimeInterval {
        if popoverVisible {
            return min(0.3, interval * 0.15)
        }
        return min(1.0, max(0.35, interval * 0.35))
    }
}
