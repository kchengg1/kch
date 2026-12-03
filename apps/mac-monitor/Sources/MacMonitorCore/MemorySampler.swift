import Darwin
import Foundation

public struct RawVMStats: Sendable, Equatable {
    public let pageSize: UInt64
    public let totalBytes: UInt64
    public let wireCount: UInt64
    public let compressorPageCount: UInt64
    public let internalPageCount: UInt64
    public let externalPageCount: UInt64
    public let purgeableCount: UInt64
    public let swapUsedBytes: UInt64
    public let swapTotalBytes: UInt64
    public let pressureLevel: Int32

    public init(
        pageSize: UInt64,
        totalBytes: UInt64,
        wireCount: UInt64,
        compressorPageCount: UInt64,
        internalPageCount: UInt64,
        externalPageCount: UInt64,
        purgeableCount: UInt64,
        swapUsedBytes: UInt64,
        swapTotalBytes: UInt64,
        pressureLevel: Int32
    ) {
        self.pageSize = pageSize
        self.totalBytes = totalBytes
        self.wireCount = wireCount
        self.compressorPageCount = compressorPageCount
        self.internalPageCount = internalPageCount
        self.externalPageCount = externalPageCount
        self.purgeableCount = purgeableCount
        self.swapUsedBytes = swapUsedBytes
        self.swapTotalBytes = swapTotalBytes
        self.pressureLevel = pressureLevel
    }
}

public struct MemorySampler: Sendable {
    public init() {}

    public func sample(now: Date = Date()) -> MemorySample {
        guard let raw = Self.readRawVMStats() else {
            return .empty
        }
        return Self.computeSample(from: raw, now: now)
    }

    public static func computeSample(from raw: RawVMStats, now: Date = Date()) -> MemorySample {
        let wiredBytes = raw.wireCount &* raw.pageSize
        let compressedBytes = raw.compressorPageCount &* raw.pageSize
        let appPages = raw.internalPageCount > raw.purgeableCount
            ? raw.internalPageCount - raw.purgeableCount
            : 0
        let appBytes = appPages &* raw.pageSize
        let cachedBytes = (raw.externalPageCount &+ raw.purgeableCount) &* raw.pageSize

        let usedBytes = min(raw.totalBytes, appBytes &+ wiredBytes &+ compressedBytes)
        let usedFraction = raw.totalBytes > 0 ? Double(usedBytes) / Double(raw.totalBytes) : 0
        let pressure = MemoryPressureLevel.fromKernelLevel(raw.pressureLevel, usedFraction: usedFraction)

        return MemorySample(
            timestamp: now,
            totalBytes: raw.totalBytes,
            appBytes: appBytes,
            wiredBytes: wiredBytes,
            compressedBytes: compressedBytes,
            cachedBytes: cachedBytes,
            swapUsedBytes: raw.swapUsedBytes,
            swapTotalBytes: raw.swapTotalBytes,
            pressure: pressure
        )
    }

    public static func readRawVMStats() -> RawVMStats? {
        let host = mach_host_self()
        var pageSizeValue: vm_size_t = 0
        guard host_page_size(host, &pageSizeValue) == KERN_SUCCESS else {
            return nil
        }

        var vmStat = vm_statistics64()
        var count = mach_msg_type_number_t(MemoryLayout<vm_statistics64_data_t>.stride / MemoryLayout<integer_t>.stride)
        let status = withUnsafeMutablePointer(to: &vmStat) { ptr in
            ptr.withMemoryRebound(to: integer_t.self, capacity: Int(count)) { intPtr in
                host_statistics64(host, HOST_VM_INFO64, intPtr, &count)
            }
        }
        guard status == KERN_SUCCESS else {
            return nil
        }

        let swap = readSwapUsage()
        let pressure = readMemoryPressureLevel()

        return RawVMStats(
            pageSize: UInt64(pageSizeValue),
            totalBytes: ProcessInfo.processInfo.physicalMemory,
            wireCount: UInt64(vmStat.wire_count),
            compressorPageCount: UInt64(vmStat.compressor_page_count),
            internalPageCount: UInt64(vmStat.internal_page_count),
            externalPageCount: UInt64(vmStat.external_page_count),
            purgeableCount: UInt64(vmStat.purgeable_count),
            swapUsedBytes: swap.used,
            swapTotalBytes: swap.total,
            pressureLevel: pressure
        )
    }

    private static func readSwapUsage() -> (used: UInt64, total: UInt64) {
        var swap = xsw_usage()
        var size = MemoryLayout<xsw_usage>.stride
        guard sysctlbyname("vm.swapusage", &swap, &size, nil, 0) == 0 else {
            return (0, 0)
        }
        return (swap.xsu_used, swap.xsu_total)
    }

    private static func readMemoryPressureLevel() -> Int32 {
        var level: Int32 = 0
        var size = MemoryLayout<Int32>.stride
        guard sysctlbyname("kern.memorystatus_vm_pressure_level", &level, &size, nil, 0) == 0 else {
            return 0
        }
        return level
    }
}
