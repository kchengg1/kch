import Foundation
import Testing
@testable import MacMonitorCore

@Suite("MacMonitorCore Tests")
struct MacMonitorCoreTests {
    @Test("CPU tick delta calculation computes total and per-core usage")
    func cpuDeltaMath() {
        let prev = [
            CPUTickSnapshot(user: 100, system: 50, nice: 0, idle: 850),
            CPUTickSnapshot(user: 200, system: 100, nice: 10, idle: 690),
        ]
        let curr = [
            // Core 0 delta: user 40, system 10, nice 0, idle 50 -> total 100 (user 40%, sys 10%)
            CPUTickSnapshot(user: 140, system: 60, nice: 0, idle: 900),
            // Core 1 delta: user 15, system 20, nice 5, idle 60 -> total 100 (user+nice 20%, sys 20%)
            CPUTickSnapshot(user: 215, system: 120, nice: 15, idle: 750),
        ]

        let sample = CPUSampler.computeSample(
            previous: prev,
            current: curr,
            loadAverage: (1.5, 1.2, 0.9)
        )

        #expect(abs(sample.user - 0.30) < 0.0001)
        #expect(abs(sample.system - 0.15) < 0.0001)
        #expect(abs(sample.idle - 0.55) < 0.0001)
        #expect(abs(sample.total - 0.45) < 0.0001)
        #expect(sample.perCore.count == 2)
        #expect(abs(sample.perCore[0].user - 0.40) < 0.0001)
        #expect(abs(sample.perCore[0].system - 0.10) < 0.0001)
        #expect(abs(sample.perCore[1].user - 0.20) < 0.0001)
        #expect(abs(sample.perCore[1].system - 0.20) < 0.0001)
        #expect(sample.loadAverage.0 == 1.5)
    }

    @Test("CPU delta handles zero elapsed ticks gracefully")
    func cpuZeroDelta() {
        let ticks = [CPUTickSnapshot(user: 50, system: 20, nice: 0, idle: 100)]
        let sample = CPUSampler.computeSample(previous: ticks, current: ticks, loadAverage: (0, 0, 0))
        #expect(sample.total == 0)
        #expect(sample.idle == 1)
    }

    @Test("Memory breakdown matches Activity Monitor accounting")
    func memoryBreakdownMath() {
        let pageSize: UInt64 = 16_384 // 16 KB Apple Silicon page size
        let gb: UInt64 = 1024 * 1024 * 1024
        let raw = RawVMStats(
            pageSize: pageSize,
            totalBytes: 16 * gb,
            wireCount: (2 * gb) / pageSize,          // 2 GB wired
            compressorPageCount: (1 * gb) / pageSize, // 1 GB compressed
            internalPageCount: (6 * gb) / pageSize,   // 6 GB internal
            externalPageCount: (3 * gb) / pageSize,   // 3 GB external
            purgeableCount: (1 * gb) / pageSize,      // 1 GB purgeable -> App = 5 GB, Cached = 4 GB
            swapUsedBytes: 512 * 1024 * 1024,
            swapTotalBytes: 2 * gb,
            pressureLevel: 1
        )

        let sample = MemorySampler.computeSample(from: raw)
        #expect(sample.wiredBytes == 2 * gb)
        #expect(sample.compressedBytes == 1 * gb)
        #expect(sample.appBytes == 5 * gb)
        #expect(sample.cachedBytes == 4 * gb)
        #expect(sample.usedBytes == 8 * gb)
        #expect(sample.freeBytes == 8 * gb)
        #expect(abs(sample.usedFraction - 0.5) < 0.0001)
        #expect(sample.pressure == .normal)
    }

    @Test("Memory pressure maps kernel levels and fallback thresholds")
    func memoryPressureMapping() {
        #expect(MemoryPressureLevel.fromKernelLevel(1, usedFraction: 0.95) == .normal)
        #expect(MemoryPressureLevel.fromKernelLevel(2, usedFraction: 0.40) == .warning)
        #expect(MemoryPressureLevel.fromKernelLevel(4, usedFraction: 0.40) == .critical)
        #expect(MemoryPressureLevel.fromKernelLevel(0, usedFraction: 0.60) == .normal)
        #expect(MemoryPressureLevel.fromKernelLevel(0, usedFraction: 0.80) == .warning)
        #expect(MemoryPressureLevel.fromKernelLevel(0, usedFraction: 0.92) == .critical)
    }

    @Test("HistoryRingBuffer preserves order and evicts oldest entries")
    func ringBufferEviction() {
        var buffer = HistoryRingBuffer<Int>(capacity: 3)
        buffer.append(1)
        buffer.append(2)
        buffer.append(3)
        buffer.append(4)
        buffer.append(5)

        #expect(buffer.count == 3)
        #expect(buffer.elements == [3, 4, 5])
        #expect(buffer.latest == 5)
        #expect(buffer.suffix(2) == [4, 5])
    }

    @Test("MetricFormatter formats bytes, percentages, and uptime")
    func formatterOutputs() {
        #expect(MetricFormatter.bytes(512) == "512 B")
        #expect(MetricFormatter.bytes(2048) == "2 KB")
        #expect(MetricFormatter.bytes(50 * 1024 * 1024) == "50.0 MB")
        #expect(MetricFormatter.bytes(256 * 1024 * 1024) == "256 MB")
        #expect(MetricFormatter.bytes(12 * 1024 * 1024 * 1024) == "12.0 GB")
        #expect(MetricFormatter.compactGB(16 * 1024 * 1024 * 1024 + 750 * 1024 * 1024) == "16.7GB")
        #expect(MetricFormatter.compactGB(128 * 1024 * 1024 * 1024) == "128GB")
        #expect(MetricFormatter.compactPercent(0.146) == "15%")
        #expect(MetricFormatter.detailedPercent(0.146) == "14.6%")
        #expect(MetricFormatter.uptime(3 * 86_400 + 4 * 3_600 + 22 * 60) == "3d 4h 22m")
        #expect(MetricFormatter.uptime(2 * 3_600 + 5 * 60) == "2h 5m")
    }

    @Test("SamplingPolicy throttles in Low Power Mode when popover is closed")
    func samplingPolicyEnergyBehavior() {
        #expect(SamplingPolicy.effectiveInterval(base: .fast, lowPowerMode: false, popoverVisible: false) == 1.0)
        #expect(SamplingPolicy.effectiveInterval(base: .balanced, lowPowerMode: false, popoverVisible: false) == 2.0)
        #expect(SamplingPolicy.effectiveInterval(base: .fast, lowPowerMode: true, popoverVisible: false) == 5.0)
        #expect(SamplingPolicy.effectiveInterval(base: .balanced, lowPowerMode: true, popoverVisible: false) == 5.0)
        #expect(SamplingPolicy.effectiveInterval(base: .fast, lowPowerMode: true, popoverVisible: true) == 1.0)
        #expect(SamplingPolicy.timerTolerance(for: 2.0, popoverVisible: false) >= 0.7)
        #expect(SamplingPolicy.timerTolerance(for: 5.0, popoverVisible: false) == 1.0)
    }

    @Test("Live CPU and Memory samplers read real host metrics")
    func liveHostSamplersSmokeTest() {
        var cpuSampler = CPUSampler()
        _ = cpuSampler.sample()
        let secondCPU = cpuSampler.sample()
        #expect(!secondCPU.perCore.isEmpty)
        #expect(secondCPU.total >= 0 && secondCPU.total <= 1)

        let memSampler = MemorySampler()
        let mem = memSampler.sample()
        #expect(mem.totalBytes > 0)
        #expect(mem.usedBytes > 0)
        #expect(mem.usedBytes <= mem.totalBytes)

        let identity = CPUSampler.readSystemIdentity()
        #expect(identity.coreCount > 0)
        #expect(identity.totalMemoryBytes > 0)
        #expect(!identity.chipName.isEmpty)
    }
}
