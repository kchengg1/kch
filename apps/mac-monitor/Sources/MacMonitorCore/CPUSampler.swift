import Darwin
import Foundation

public struct CPUSampler: Sendable {
    private var previousTicks: [CPUTickSnapshot] = []

    public init() {}

    public mutating func sample(now: Date = Date()) -> CPUSample {
        let currentTicks = Self.readCoreTicks()
        let loadAverage = Self.readLoadAverage()

        guard !currentTicks.isEmpty else {
            return CPUSample(
                timestamp: now,
                user: 0,
                system: 0,
                idle: 1,
                perCore: [],
                loadAverage: loadAverage
            )
        }

        let result: CPUSample
        if previousTicks.count == currentTicks.count {
            result = Self.computeSample(
                previous: previousTicks,
                current: currentTicks,
                loadAverage: loadAverage,
                now: now
            )
        } else {
            let emptyCores = currentTicks.indices.map { CoreUsage(id: $0, user: 0, system: 0) }
            result = CPUSample(
                timestamp: now,
                user: 0,
                system: 0,
                idle: 1,
                perCore: emptyCores,
                loadAverage: loadAverage
            )
        }

        previousTicks = currentTicks
        return result
    }

    public static func computeSample(
        previous: [CPUTickSnapshot],
        current: [CPUTickSnapshot],
        loadAverage: (Double, Double, Double),
        now: Date = Date()
    ) -> CPUSample {
        let count = min(previous.count, current.count)
        guard count > 0 else {
            return CPUSample(
                timestamp: now,
                user: 0,
                system: 0,
                idle: 1,
                perCore: [],
                loadAverage: loadAverage
            )
        }

        var totalUserDelta: UInt64 = 0
        var totalSystemDelta: UInt64 = 0
        var totalIdleDelta: UInt64 = 0
        var perCore: [CoreUsage] = []
        perCore.reserveCapacity(count)

        for i in 0..<count {
            let prev = previous[i]
            let curr = current[i]

            let userDelta = (curr.user &- prev.user) &+ (curr.nice &- prev.nice)
            let systemDelta = curr.system &- prev.system
            let idleDelta = curr.idle &- prev.idle
            let coreTotal = userDelta &+ systemDelta &+ idleDelta

            totalUserDelta &+= userDelta
            totalSystemDelta &+= systemDelta
            totalIdleDelta &+= idleDelta

            if coreTotal > 0 {
                let u = Double(userDelta) / Double(coreTotal)
                let s = Double(systemDelta) / Double(coreTotal)
                perCore.append(CoreUsage(id: i, user: u, system: s))
            } else {
                perCore.append(CoreUsage(id: i, user: 0, system: 0))
            }
        }

        let grandTotal = totalUserDelta &+ totalSystemDelta &+ totalIdleDelta
        guard grandTotal > 0 else {
            return CPUSample(
                timestamp: now,
                user: 0,
                system: 0,
                idle: 1,
                perCore: perCore,
                loadAverage: loadAverage
            )
        }

        let userFrac = Double(totalUserDelta) / Double(grandTotal)
        let systemFrac = Double(totalSystemDelta) / Double(grandTotal)
        let idleFrac = Double(totalIdleDelta) / Double(grandTotal)

        return CPUSample(
            timestamp: now,
            user: userFrac,
            system: systemFrac,
            idle: idleFrac,
            perCore: perCore,
            loadAverage: loadAverage
        )
    }

    public static func readCoreTicks() -> [CPUTickSnapshot] {
        var numCPUs: natural_t = 0
        var cpuInfo: processor_info_array_t?
        var numCPUInfo: mach_msg_type_number_t = 0

        let result = host_processor_info(
            mach_host_self(),
            PROCESSOR_CPU_LOAD_INFO,
            &numCPUs,
            &cpuInfo,
            &numCPUInfo
        )

        guard result == KERN_SUCCESS, let info = cpuInfo else {
            return []
        }

        defer {
            let size = vm_size_t(Int(numCPUInfo) * MemoryLayout<integer_t>.stride)
            vm_deallocate(mach_task_self_, vm_address_t(bitPattern: info), size)
        }

        let stride = Int(CPU_STATE_MAX)
        let cpuCount = Int(numCPUs)
        var snapshots: [CPUTickSnapshot] = []
        snapshots.reserveCapacity(cpuCount)

        for i in 0..<cpuCount {
            let base = i * stride
            let user = UInt64(UInt32(bitPattern: info[base + Int(CPU_STATE_USER)]))
            let system = UInt64(UInt32(bitPattern: info[base + Int(CPU_STATE_SYSTEM)]))
            let nice = UInt64(UInt32(bitPattern: info[base + Int(CPU_STATE_NICE)]))
            let idle = UInt64(UInt32(bitPattern: info[base + Int(CPU_STATE_IDLE)]))
            snapshots.append(CPUTickSnapshot(user: user, system: system, nice: nice, idle: idle))
        }

        return snapshots
    }

    public static func readLoadAverage() -> (Double, Double, Double) {
        var loads = [Double](repeating: 0, count: 3)
        let count = getloadavg(&loads, 3)
        guard count == 3 else { return (0, 0, 0) }
        return (loads[0], loads[1], loads[2])
    }

    public static func readUptime() -> TimeInterval {
        var boottime = timeval()
        var size = MemoryLayout<timeval>.stride
        var mib: [Int32] = [CTL_KERN, KERN_BOOTTIME]
        guard sysctl(&mib, 2, &boottime, &size, nil, 0) == 0 else {
            return ProcessInfo.processInfo.systemUptime
        }
        let bootDate = Date(timeIntervalSince1970: TimeInterval(boottime.tv_sec) + TimeInterval(boottime.tv_usec) / 1_000_000)
        return max(0, Date().timeIntervalSince(bootDate))
    }

    public static func readSystemIdentity() -> SystemIdentity {
        let brand = readSysctlString("machdep.cpu.brand_string")
            ?? readSysctlString("hw.model")
            ?? "Apple Silicon"
        let coreCount = ProcessInfo.processInfo.processorCount
        let totalMemory = ProcessInfo.processInfo.physicalMemory
        let v = ProcessInfo.processInfo.operatingSystemVersion
        let osVersion = "macOS \(v.majorVersion).\(v.minorVersion).\(v.patchVersion)"
        return SystemIdentity(
            chipName: brand.trimmingCharacters(in: .whitespacesAndNewlines),
            coreCount: coreCount,
            totalMemoryBytes: totalMemory,
            osVersion: osVersion
        )
    }

    private static func readSysctlString(_ name: String) -> String? {
        var size = 0
        guard sysctlbyname(name, nil, &size, nil, 0) == 0, size > 0 else { return nil }
        var buffer = [CChar](repeating: 0, count: size)
        guard sysctlbyname(name, &buffer, &size, nil, 0) == 0 else { return nil }
        let bytes = buffer.prefix { $0 != 0 }.map { UInt8(bitPattern: $0) }
        return String(decoding: bytes, as: UTF8.self)
    }
}
