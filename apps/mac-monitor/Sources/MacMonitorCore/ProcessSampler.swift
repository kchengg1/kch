import Darwin
import Foundation

public struct ProcessSnapshot: Sendable, Equatable {
    public let topCPU: [ProcessMetric]
    public let topMemory: [ProcessMetric]

    public init(topCPU: [ProcessMetric], topMemory: [ProcessMetric]) {
        self.topCPU = topCPU
        self.topMemory = topMemory
    }

    public static let empty = ProcessSnapshot(topCPU: [], topMemory: [])
}

public struct ProcessSampler: Sendable {
    private var previousCPUTimeNs: [Int32: UInt64] = [:]
    private var previousTimestampNs: UInt64 = 0
    private let timebaseNumer: UInt64
    private let timebaseDenom: UInt64

    public init() {
        var info = mach_timebase_info_data_t()
        mach_timebase_info(&info)
        self.timebaseNumer = info.numer == 0 ? 1 : UInt64(info.numer)
        self.timebaseDenom = info.denom == 0 ? 1 : UInt64(info.denom)
    }

    public mutating func sample(limit: Int = 5) -> ProcessSnapshot {
        let nowNs = machTimeToNanoseconds(mach_continuous_time())
        let elapsedNs = previousTimestampNs > 0 && nowNs > previousTimestampNs
            ? nowNs - previousTimestampNs
            : 0

        let pids = Self.listAllPIDs()
        var currentCPUTimeNs: [Int32: UInt64] = [:]
        currentCPUTimeNs.reserveCapacity(pids.count)

        var metrics: [ProcessMetric] = []
        metrics.reserveCapacity(pids.count)

        for pid in pids where pid > 0 {
            var rusage = rusage_info_v4()
            let kr = withUnsafeMutablePointer(to: &rusage) { ptr in
                ptr.withMemoryRebound(to: rusage_info_t?.self, capacity: 1) { rebound in
                    proc_pid_rusage(pid, RUSAGE_INFO_V4, rebound)
                }
            }
            guard kr == 0 else { continue }

            let totalMachTime = rusage.ri_user_time &+ rusage.ri_system_time
            let totalNs = machTimeToNanoseconds(totalMachTime)
            currentCPUTimeNs[pid] = totalNs

            let cpuPercent: Double
            if elapsedNs > 0, let prevNs = previousCPUTimeNs[pid], totalNs >= prevNs {
                let deltaNs = totalNs - prevNs
                cpuPercent = (Double(deltaNs) / Double(elapsedNs)) * 100.0
            } else {
                cpuPercent = 0
            }

            let footprint = rusage.ri_phys_footprint
            let name = Self.processName(for: pid)
            guard !name.isEmpty else { continue }

            metrics.append(
                ProcessMetric(
                    id: pid,
                    name: name,
                    cpuPercent: cpuPercent,
                    memoryBytes: footprint
                )
            )
        }

        previousCPUTimeNs = currentCPUTimeNs
        previousTimestampNs = nowNs

        let topCPU = Array(
            metrics
                .sorted { lhs, rhs in
                    if lhs.cpuPercent != rhs.cpuPercent {
                        return lhs.cpuPercent > rhs.cpuPercent
                    }
                    return lhs.memoryBytes > rhs.memoryBytes
                }
                .prefix(limit)
        )

        let topMemory = Array(
            metrics
                .sorted { lhs, rhs in
                    if lhs.memoryBytes != rhs.memoryBytes {
                        return lhs.memoryBytes > rhs.memoryBytes
                    }
                    return lhs.cpuPercent > rhs.cpuPercent
                }
                .prefix(limit)
        )

        return ProcessSnapshot(topCPU: topCPU, topMemory: topMemory)
    }

    private func machTimeToNanoseconds(_ machTime: UInt64) -> UInt64 {
        if timebaseNumer == timebaseDenom {
            return machTime
        }
        let (product, overflow) = machTime.multipliedReportingOverflow(by: timebaseNumer)
        if overflow {
            return (machTime / timebaseDenom) &* timebaseNumer
        }
        return product / timebaseDenom
    }

    private static func listAllPIDs() -> [Int32] {
        let initialCount = proc_listallpids(nil, 0)
        guard initialCount > 0 else { return [] }
        let capacity = Int(initialCount) + 64
        var pids = [Int32](repeating: 0, count: capacity)
        let byteSize = Int32(capacity * MemoryLayout<Int32>.stride)
        let actualCount = proc_listallpids(&pids, byteSize)
        guard actualCount > 0 else { return [] }
        return Array(pids.prefix(Int(actualCount)))
    }

    private static func processName(for pid: Int32) -> String {
        let maxPathSize = 4 * Int(MAXPATHLEN)
        var pathBuffer = [CChar](repeating: 0, count: maxPathSize)
        let pathLen = proc_pidpath(pid, &pathBuffer, UInt32(pathBuffer.count))
        if pathLen > 0 {
            let bytes = pathBuffer.prefix(Int(pathLen)).map { UInt8(bitPattern: $0) }
            let fullPath = String(decoding: bytes, as: UTF8.self)
            let lastComponent = (fullPath as NSString).lastPathComponent
            if !lastComponent.isEmpty {
                return lastComponent
            }
        }

        var nameBuffer = [CChar](repeating: 0, count: 256)
        let nameLen = proc_name(pid, &nameBuffer, UInt32(nameBuffer.count))
        if nameLen > 0 {
            let bytes = nameBuffer.prefix(Int(nameLen)).map { UInt8(bitPattern: $0) }
            return String(decoding: bytes, as: UTF8.self)
        }
        return ""
    }
}
