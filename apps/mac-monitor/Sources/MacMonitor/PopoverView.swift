import AppKit
import SwiftUI
import MacMonitorCore

private enum MonitorTheme {
    static let cpuUser = Color(red: 0.18, green: 0.68, blue: 1.0)
    static let cpuSystem = Color(red: 1.0, green: 0.35, blue: 0.37)
    static let memWired = Color(red: 1.0, green: 0.68, blue: 0.18)
    static let memApp = Color(red: 0.22, green: 0.84, blue: 0.48)
    static let memCompressed = Color(red: 0.72, green: 0.44, blue: 1.0)
    static let memCached = Color(red: 0.45, green: 0.52, blue: 0.62)
}

struct PopoverView: View {
    @Bindable var store: MonitorStore
    @State private var showPreferences = false
    @State private var launchAtLogin = LaunchAtLoginManager.isEnabled

    var body: some View {
        VStack(spacing: 10) {
            headerBar

            if showPreferences {
                preferencesCard
                    .transition(.opacity.combined(with: .move(edge: .top)))
            }

            ScrollView(.vertical, showsIndicators: false) {
                VStack(spacing: 10) {
                    cpuSection
                    memorySection
                }
            }
            .frame(maxHeight: 740)
            .fixedSize(horizontal: false, vertical: true)

            footerBar
        }
        .padding(12)
        .frame(width: 356)
        .animation(.easeInOut(duration: 0.16), value: showPreferences)
        .onAppear {
            launchAtLogin = LaunchAtLoginManager.isEnabled
        }
    }

    private var headerBar: some View {
        HStack(alignment: .center, spacing: 8) {
            VStack(alignment: .leading, spacing: 2) {
                HStack(spacing: 6) {
                    Text("MacMonitor")
                        .font(.system(size: 13, weight: .semibold))
                    Text("Up \(MetricFormatter.uptime(store.uptime))")
                        .font(.system(size: 10, weight: .medium))
                        .foregroundStyle(.secondary)
                        .padding(.horizontal, 6)
                        .padding(.vertical, 2)
                        .background(.quaternary.opacity(0.6), in: Capsule())
                }
                Text("\(store.identity.chipName) · \(store.identity.coreCount) cores · \(MetricFormatter.bytes(store.identity.totalMemoryBytes))")
                    .font(.system(size: 10.5))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }

            Spacer()

            Button {
                showPreferences.toggle()
            } label: {
                Image(systemName: showPreferences ? "gearshape.fill" : "gearshape")
                    .font(.system(size: 13, weight: .medium))
                    .foregroundStyle(showPreferences ? Color.accentColor : Color.secondary)
                    .frame(width: 26, height: 26)
                    .background(.quaternary.opacity(showPreferences ? 0.8 : 0.4), in: RoundedRectangle(cornerRadius: 6))
            }
            .buttonStyle(.plain)
            .help("Preferences")
        }
    }

    private var preferencesCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Text("Menu Bar")
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(.secondary)
                Spacer()
                Toggle("CPU", isOn: $store.showCPU)
                    .toggleStyle(.checkbox)
                    .font(.system(size: 11))
                Toggle("Mem", isOn: $store.showMemory)
                    .toggleStyle(.checkbox)
                    .font(.system(size: 11))
                Toggle("Labels", isOn: $store.showPercentages)
                    .toggleStyle(.checkbox)
                    .font(.system(size: 11))
            }

            HStack {
                Text("Style")
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(.secondary)
                Spacer()
                Picker("", selection: $store.colorMode) {
                    ForEach(GraphColorMode.allCases) { mode in
                        Text(mode.rawValue).tag(mode)
                    }
                }
                .pickerStyle(.segmented)
                .labelsHidden()
                .frame(width: 170)
            }

            HStack {
                Text("Refresh")
                    .font(.system(size: 11, weight: .semibold))
                    .foregroundStyle(.secondary)
                Spacer()
                Picker("", selection: $store.updateInterval) {
                    ForEach(UpdateInterval.allCases) { interval in
                        Text(interval.label).tag(interval)
                    }
                }
                .pickerStyle(.segmented)
                .labelsHidden()
                .frame(width: 170)
            }

            HStack {
                Toggle("Launch at Login", isOn: Binding(
                    get: { launchAtLogin },
                    set: { newValue in
                        launchAtLogin = LaunchAtLoginManager.setEnabled(newValue)
                    }
                ))
                .font(.system(size: 11))
                .disabled(!LaunchAtLoginManager.isBundledApp)

                if !LaunchAtLoginManager.isBundledApp {
                    Spacer()
                    Text("Requires .app bundle")
                        .font(.system(size: 10))
                        .foregroundStyle(.tertiary)
                }
            }
        }
        .padding(10)
        .background(.quaternary.opacity(0.35), in: RoundedRectangle(cornerRadius: 10))
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(.primary.opacity(0.08), lineWidth: 1)
        )
    }

    private var cpuSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .firstTextBaseline) {
                Label("CPU", systemImage: "cpu")
                    .font(.system(size: 12, weight: .semibold))
                Spacer()
                Text(MetricFormatter.detailedPercent(store.latestCPU.total))
                    .font(.system(size: 17, weight: .bold, design: .rounded))
                    .monospacedDigit()
            }

            HStack(spacing: 12) {
                legendDot(color: MonitorTheme.cpuUser, label: "User", value: MetricFormatter.detailedPercent(store.latestCPU.user))
                legendDot(color: MonitorTheme.cpuSystem, label: "System", value: MetricFormatter.detailedPercent(store.latestCPU.system))
                legendDot(color: .secondary.opacity(0.45), label: "Idle", value: MetricFormatter.detailedPercent(store.latestCPU.idle))
                Spacer()
            }

            CPUHistoryChart(samples: store.cpuHistory, capacity: MonitorStore.historyCapacity)
                .frame(height: 62)

            if !store.latestCPU.perCore.isEmpty {
                VStack(alignment: .leading, spacing: 4) {
                    HStack {
                        Text("Cores (\(store.latestCPU.perCore.count))")
                            .font(.system(size: 10, weight: .semibold))
                            .foregroundStyle(.secondary)
                        Spacer()
                        let load = store.latestCPU.loadAverage
                        Text(String(format: "Load %.2f · %.2f · %.2f", load.0, load.1, load.2))
                            .font(.system(size: 10, weight: .medium))
                            .foregroundStyle(.secondary)
                            .monospacedDigit()
                    }
                    PerCoreBarsView(cores: store.latestCPU.perCore)
                        .frame(height: 22)
                }
            }

            if !store.processes.topCPU.isEmpty {
                Divider().opacity(0.5)
                processList(
                    title: "Top CPU Processes",
                    items: store.processes.topCPU,
                    value: { MetricFormatter.processCPU($0.cpuPercent) }
                )
            }
        }
        .padding(10)
        .background(.quaternary.opacity(0.28), in: RoundedRectangle(cornerRadius: 10))
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(.primary.opacity(0.08), lineWidth: 1)
        )
    }

    private var memorySection: some View {
        let mem = store.latestMemory
        return VStack(alignment: .leading, spacing: 8) {
            HStack(alignment: .center) {
                Label("Memory", systemImage: "memorychip")
                    .font(.system(size: 12, weight: .semibold))
                pressureBadge(mem.pressure)
                Spacer()
                VStack(alignment: .trailing, spacing: 0) {
                    Text(MetricFormatter.compactPercent(mem.usedFraction))
                        .font(.system(size: 17, weight: .bold, design: .rounded))
                        .monospacedDigit()
                    Text("\(MetricFormatter.bytes(mem.usedBytes)) / \(MetricFormatter.bytes(mem.totalBytes))")
                        .font(.system(size: 10, weight: .medium))
                        .foregroundStyle(.secondary)
                        .monospacedDigit()
                }
            }

            MemoryHistoryChart(samples: store.memoryHistory, capacity: MonitorStore.historyCapacity)
                .frame(height: 62)

            MemoryBreakdownBar(sample: mem)
                .frame(height: 7)

            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], alignment: .leading, spacing: 5) {
                legendDot(color: MonitorTheme.memApp, label: "App", value: MetricFormatter.bytes(mem.appBytes))
                legendDot(color: MonitorTheme.memWired, label: "Wired", value: MetricFormatter.bytes(mem.wiredBytes))
                legendDot(color: MonitorTheme.memCompressed, label: "Compressed", value: MetricFormatter.bytes(mem.compressedBytes))
                legendDot(color: MonitorTheme.memCached, label: "Cached", value: MetricFormatter.bytes(mem.cachedBytes))
            }

            HStack {
                Text("Free: \(MetricFormatter.bytes(mem.freeBytes))")
                Spacer()
                if mem.swapTotalBytes > 0 {
                    Text("Swap: \(MetricFormatter.bytes(mem.swapUsedBytes)) / \(MetricFormatter.bytes(mem.swapTotalBytes))")
                } else {
                    Text("Swap: 0 B")
                }
            }
            .font(.system(size: 10, weight: .medium))
            .foregroundStyle(.secondary)
            .monospacedDigit()

            if !store.processes.topMemory.isEmpty {
                Divider().opacity(0.5)
                processList(
                    title: "Top Memory Processes",
                    items: store.processes.topMemory,
                    value: { MetricFormatter.bytes($0.memoryBytes) }
                )
            }
        }
        .padding(10)
        .background(.quaternary.opacity(0.28), in: RoundedRectangle(cornerRadius: 10))
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(.primary.opacity(0.08), lineWidth: 1)
        )
    }

    private func legendDot(color: Color, label: String, value: String) -> some View {
        HStack(spacing: 4) {
            Circle()
                .fill(color)
                .frame(width: 6.5, height: 6.5)
            Text(label)
                .font(.system(size: 10.5))
                .foregroundStyle(.secondary)
            Text(value)
                .font(.system(size: 10.5, weight: .semibold))
                .monospacedDigit()
        }
    }

    private func pressureBadge(_ pressure: MemoryPressureLevel) -> some View {
        let color: Color = switch pressure {
        case .normal: .green
        case .warning: .orange
        case .critical: .red
        }
        return Text(pressure.rawValue)
            .font(.system(size: 9.5, weight: .semibold))
            .foregroundStyle(color)
            .padding(.horizontal, 6)
            .padding(.vertical, 2)
            .background(color.opacity(0.16), in: Capsule())
    }

    private func processList(
        title: String,
        items: [ProcessMetric],
        value: @escaping (ProcessMetric) -> String
    ) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(title)
                .font(.system(size: 10, weight: .semibold))
                .foregroundStyle(.secondary)
            ForEach(items) { proc in
                HStack(spacing: 8) {
                    Text(proc.name)
                        .font(.system(size: 11))
                        .lineLimit(1)
                        .truncationMode(.middle)
                    Spacer()
                    Text(value(proc))
                        .font(.system(size: 11, weight: .medium))
                        .foregroundStyle(.secondary)
                        .monospacedDigit()
                }
            }
        }
    }

    private var footerBar: some View {
        HStack {
            Button {
                let url = URL(fileURLWithPath: "/System/Applications/Utilities/Activity Monitor.app")
                NSWorkspace.shared.openApplication(at: url, configuration: NSWorkspace.OpenConfiguration())
            } label: {
                Label("Activity Monitor", systemImage: "waveform.path.ecg")
                    .font(.system(size: 11, weight: .medium))
            }
            .buttonStyle(.borderless)
            .foregroundStyle(.secondary)

            Spacer()

            Button("Quit") {
                NSApplication.shared.terminate(nil)
            }
            .buttonStyle(.borderless)
            .font(.system(size: 11, weight: .medium))
            .foregroundStyle(.secondary)
        }
        .padding(.top, 2)
    }
}

private struct CPUHistoryChart: View {
    let samples: [CPUSample]
    let capacity: Int

    var body: some View {
        Canvas { context, size in
            drawChartGrid(context: &context, size: size)
            guard !samples.isEmpty else { return }

            let stepX = size.width / CGFloat(max(1, capacity - 1))
            let startSlot = capacity - samples.count

            var totalPath = Path()
            var systemPath = Path()
            var topLine = Path()

            let firstX = CGFloat(startSlot) * stepX
            totalPath.move(to: CGPoint(x: firstX, y: size.height))
            systemPath.move(to: CGPoint(x: firstX, y: size.height))

            for (idx, sample) in samples.enumerated() {
                let x = CGFloat(startSlot + idx) * stepX
                let totalY = size.height * (1.0 - CGFloat(sample.total))
                let sysY = size.height * (1.0 - CGFloat(min(1.0, max(0.0, sample.system))))

                totalPath.addLine(to: CGPoint(x: x, y: totalY))
                systemPath.addLine(to: CGPoint(x: x, y: sysY))

                if idx == 0 {
                    topLine.move(to: CGPoint(x: x, y: totalY))
                } else {
                    topLine.addLine(to: CGPoint(x: x, y: totalY))
                }
            }

            let lastX = CGFloat(startSlot + samples.count - 1) * stepX
            totalPath.addLine(to: CGPoint(x: lastX, y: size.height))
            totalPath.closeSubpath()

            systemPath.addLine(to: CGPoint(x: lastX, y: size.height))
            systemPath.closeSubpath()

            context.fill(totalPath, with: .color(MonitorTheme.cpuUser.opacity(0.42)))
            context.fill(systemPath, with: .color(MonitorTheme.cpuSystem.opacity(0.72)))
            context.stroke(topLine, with: .color(MonitorTheme.cpuUser), lineWidth: 1.25)
        }
        .background(.primary.opacity(0.04), in: RoundedRectangle(cornerRadius: 6))
        .clipShape(RoundedRectangle(cornerRadius: 6))
        .overlay(
            RoundedRectangle(cornerRadius: 6)
                .stroke(.primary.opacity(0.08), lineWidth: 0.75)
        )
    }
}

private struct MemoryHistoryChart: View {
    let samples: [MemorySample]
    let capacity: Int

    var body: some View {
        Canvas { context, size in
            drawChartGrid(context: &context, size: size)
            guard !samples.isEmpty else { return }

            let stepX = size.width / CGFloat(max(1, capacity - 1))
            let startSlot = capacity - samples.count

            var compressedPath = Path()
            var appPath = Path()
            var wiredPath = Path()
            var topLine = Path()

            let firstX = CGFloat(startSlot) * stepX
            compressedPath.move(to: CGPoint(x: firstX, y: size.height))
            appPath.move(to: CGPoint(x: firstX, y: size.height))
            wiredPath.move(to: CGPoint(x: firstX, y: size.height))

            for (idx, sample) in samples.enumerated() {
                let x = CGFloat(startSlot + idx) * stepX
                let wired = min(1.0, sample.wiredFraction)
                let appTop = min(1.0, wired + sample.appFraction)
                let compTop = min(1.0, appTop + sample.compressedFraction)

                let wiredY = size.height * (1.0 - CGFloat(wired))
                let appY = size.height * (1.0 - CGFloat(appTop))
                let compY = size.height * (1.0 - CGFloat(compTop))

                compressedPath.addLine(to: CGPoint(x: x, y: compY))
                appPath.addLine(to: CGPoint(x: x, y: appY))
                wiredPath.addLine(to: CGPoint(x: x, y: wiredY))

                if idx == 0 {
                    topLine.move(to: CGPoint(x: x, y: compY))
                } else {
                    topLine.addLine(to: CGPoint(x: x, y: compY))
                }
            }

            let lastX = CGFloat(startSlot + samples.count - 1) * stepX
            compressedPath.addLine(to: CGPoint(x: lastX, y: size.height))
            compressedPath.closeSubpath()
            appPath.addLine(to: CGPoint(x: lastX, y: size.height))
            appPath.closeSubpath()
            wiredPath.addLine(to: CGPoint(x: lastX, y: size.height))
            wiredPath.closeSubpath()

            context.fill(compressedPath, with: .color(MonitorTheme.memCompressed.opacity(0.55)))
            context.fill(appPath, with: .color(MonitorTheme.memApp.opacity(0.58)))
            context.fill(wiredPath, with: .color(MonitorTheme.memWired.opacity(0.75)))
            context.stroke(topLine, with: .color(MonitorTheme.memApp), lineWidth: 1.2)
        }
        .background(.primary.opacity(0.04), in: RoundedRectangle(cornerRadius: 6))
        .clipShape(RoundedRectangle(cornerRadius: 6))
        .overlay(
            RoundedRectangle(cornerRadius: 6)
                .stroke(.primary.opacity(0.08), lineWidth: 0.75)
        )
    }
}

private func drawChartGrid(context: inout GraphicsContext, size: CGSize) {
    for fraction in [0.25, 0.5, 0.75] {
        let y = size.height * fraction
        var line = Path()
        line.move(to: CGPoint(x: 0, y: y))
        line.addLine(to: CGPoint(x: size.width, y: y))
        context.stroke(line, with: .color(.primary.opacity(0.08)), lineWidth: 0.5)
    }
}

private struct PerCoreBarsView: View {
    let cores: [CoreUsage]

    var body: some View {
        HStack(spacing: 3) {
            ForEach(cores) { core in
                GeometryReader { geo in
                    let sysH = max(0, CGFloat(min(1.0, core.system)) * geo.size.height)
                    let userH = max(0, CGFloat(min(1.0 - core.system, core.user)) * geo.size.height)
                    ZStack(alignment: .bottom) {
                        RoundedRectangle(cornerRadius: 2)
                            .fill(.primary.opacity(0.09))
                        VStack(spacing: 0) {
                            Rectangle()
                                .fill(MonitorTheme.cpuUser)
                                .frame(height: userH)
                            Rectangle()
                                .fill(MonitorTheme.cpuSystem)
                                .frame(height: sysH)
                        }
                        .clipShape(RoundedRectangle(cornerRadius: 2))
                    }
                }
                .help("Core \(core.id + 1): \(MetricFormatter.compactPercent(core.total))")
            }
        }
    }
}

private struct MemoryBreakdownBar: View {
    let sample: MemorySample

    var body: some View {
        GeometryReader { geo in
            let total = max(1.0, Double(sample.totalBytes))
            let wiredW = geo.size.width * CGFloat(Double(sample.wiredBytes) / total)
            let appW = geo.size.width * CGFloat(Double(sample.appBytes) / total)
            let compW = geo.size.width * CGFloat(Double(sample.compressedBytes) / total)
            let cachedW = geo.size.width * CGFloat(Double(sample.cachedBytes) / total)

            ZStack(alignment: .leading) {
                Capsule().fill(.primary.opacity(0.09))
                HStack(spacing: 0) {
                    Rectangle().fill(MonitorTheme.memWired).frame(width: wiredW)
                    Rectangle().fill(MonitorTheme.memApp).frame(width: appW)
                    Rectangle().fill(MonitorTheme.memCompressed).frame(width: compW)
                    Rectangle().fill(MonitorTheme.memCached.opacity(0.55)).frame(width: cachedW)
                }
                .clipShape(Capsule())
            }
        }
    }
}
