import AppKit
import Foundation
import MacMonitorCore

@MainActor
enum MenuBarRenderer {
    struct Palette {
        let cpuSystem: NSColor
        let cpuUser: NSColor
        let memWired: NSColor
        let memApp: NSColor
        let memCompressed: NSColor
        let labelText: NSColor
        let subLabelText: NSColor
        let frameFill: NSColor
        let frameStroke: NSColor
        let midLine: NSColor

        static func resolved(for colorMode: GraphColorMode) -> Palette {
            switch colorMode {
            case .color:
                return Palette(
                    cpuSystem: NSColor(calibratedRed: 1.0, green: 0.35, blue: 0.37, alpha: 1.0),
                    cpuUser: NSColor(calibratedRed: 0.18, green: 0.68, blue: 1.0, alpha: 1.0),
                    memWired: NSColor(calibratedRed: 1.0, green: 0.68, blue: 0.18, alpha: 1.0),
                    memApp: NSColor(calibratedRed: 0.22, green: 0.84, blue: 0.48, alpha: 1.0),
                    memCompressed: NSColor(calibratedRed: 0.72, green: 0.44, blue: 1.0, alpha: 1.0),
                    labelText: NSColor.labelColor,
                    subLabelText: NSColor.labelColor.withAlphaComponent(0.68),
                    frameFill: NSColor.labelColor.withAlphaComponent(0.09),
                    frameStroke: NSColor.labelColor.withAlphaComponent(0.28),
                    midLine: NSColor.labelColor.withAlphaComponent(0.10)
                )
            case .monochrome:
                return Palette(
                    cpuSystem: NSColor.black.withAlphaComponent(0.95),
                    cpuUser: NSColor.black.withAlphaComponent(0.55),
                    memWired: NSColor.black.withAlphaComponent(0.95),
                    memApp: NSColor.black.withAlphaComponent(0.62),
                    memCompressed: NSColor.black.withAlphaComponent(0.36),
                    labelText: NSColor.black,
                    subLabelText: NSColor.black.withAlphaComponent(0.75),
                    frameFill: NSColor.black.withAlphaComponent(0.08),
                    frameStroke: NSColor.black.withAlphaComponent(0.45),
                    midLine: NSColor.black.withAlphaComponent(0.14)
                )
            }
        }
    }

    private static let height: CGFloat = 22
    private static let graphWidth: CGFloat = 42
    private static let graphHeight: CGFloat = 18
    private static let percentBlockWidth: CGFloat = 25
    private static let memTextBlockWidth: CGFloat = 52
    private static let memSubGap: CGFloat = 4.5
    private static let labelGap: CGFloat = 3.5
    private static let moduleGap: CGFloat = 8.0
    private static let horizontalPadding: CGFloat = 2.5
    private static let visibleSamples: Int = 34

    private static let rightParagraphStyle: NSParagraphStyle = {
        let style = NSMutableParagraphStyle()
        style.alignment = .right
        style.lineBreakMode = .byClipping
        return style
    }()

    private static let cpuTitleFont = NSFont.systemFont(ofSize: 7.5, weight: .semibold)
    private static let cpuValueFont = NSFont.monospacedDigitSystemFont(ofSize: 9.5, weight: .semibold)
    private static let memValueFont = NSFont.monospacedDigitSystemFont(ofSize: 8.0, weight: .semibold)
    private static let memSuffixFont = NSFont.systemFont(ofSize: 7.2, weight: .medium)

    static func renderImage(
        store: MonitorStore,
        appearance: NSAppearance?
    ) -> NSImage {
        let showCPU = store.showCPU
        let showMemory = store.showMemory
        let showLabels = store.showPercentages
        let colorMode = store.colorMode

        let cpuModuleWidth = showCPU
            ? (showLabels ? (percentBlockWidth + labelGap) : 0) + graphWidth
            : 0
        let memModuleWidth = showMemory
            ? (showLabels ? (percentBlockWidth + memSubGap + memTextBlockWidth + labelGap) : 0) + graphWidth
            : 0
        let gapWidth = (showCPU && showMemory) ? moduleGap : 0
        let totalWidth = max(24, horizontalPadding * 2 + cpuModuleWidth + gapWidth + memModuleWidth)

        let cpuSamples = store.menuBarCPUSamples(limit: visibleSamples)
        let memSamples = store.menuBarMemorySamples(limit: visibleSamples)
        let latestCPU = store.menuBarLatestCPU
        let latestMem = store.menuBarLatestMemory

        let image = NSImage(size: NSSize(width: totalWidth, height: height), flipped: false) { _ in
            let draw = {
                let palette = Palette.resolved(for: colorMode)
                var cursorX = horizontalPadding

                if showCPU {
                    if showLabels {
                        drawStackedLabel(
                            title: "CPU",
                            value: MetricFormatter.compactPercent(latestCPU.total),
                            x: cursorX,
                            width: percentBlockWidth,
                            palette: palette
                        )
                        cursorX += percentBlockWidth + labelGap
                    }
                    let graphRect = NSRect(
                        x: cursorX,
                        y: (height - graphHeight) / 2,
                        width: graphWidth,
                        height: graphHeight
                    )
                    drawCPUMiniGraph(in: graphRect, samples: cpuSamples, palette: palette)
                    cursorX += graphWidth

                    if showMemory {
                        cursorX += moduleGap
                    }
                }

                if showMemory {
                    if showLabels {
                        drawStackedLabel(
                            title: "MEM",
                            value: MetricFormatter.compactPercent(latestMem.usedFraction),
                            x: cursorX,
                            width: percentBlockWidth,
                            palette: palette
                        )
                        cursorX += percentBlockWidth + memSubGap

                        drawMemoryReadout(
                            used: MetricFormatter.compactGB(latestMem.usedBytes),
                            free: MetricFormatter.compactGB(latestMem.freeBytes),
                            x: cursorX,
                            width: memTextBlockWidth,
                            palette: palette
                        )
                        cursorX += memTextBlockWidth + labelGap
                    }
                    let graphRect = NSRect(
                        x: cursorX,
                        y: (height - graphHeight) / 2,
                        width: graphWidth,
                        height: graphHeight
                    )
                    drawMemoryMiniGraph(in: graphRect, samples: memSamples, palette: palette)
                }
            }

            if let appearance {
                appearance.performAsCurrentDrawingAppearance(draw)
            } else {
                draw()
            }
            return true
        }

        image.isTemplate = (colorMode == .monochrome)
        return image
    }

    private static func drawStackedLabel(
        title: String,
        value: String,
        x: CGFloat,
        width: CGFloat,
        palette: Palette
    ) {
        let titleAttrs: [NSAttributedString.Key: Any] = [
            .font: cpuTitleFont,
            .foregroundColor: palette.subLabelText,
            .paragraphStyle: rightParagraphStyle,
        ]
        let valueAttrs: [NSAttributedString.Key: Any] = [
            .font: cpuValueFont,
            .foregroundColor: palette.labelText,
            .paragraphStyle: rightParagraphStyle,
        ]

        NSString(string: title).draw(
            in: NSRect(x: x, y: 11.2, width: width, height: 9.0),
            withAttributes: titleAttrs
        )
        NSString(string: value).draw(
            in: NSRect(x: x, y: 1.2, width: width, height: 11.0),
            withAttributes: valueAttrs
        )
    }

    private static func drawMemoryReadout(
        used: String,
        free: String,
        x: CGFloat,
        width: CGFloat,
        palette: Palette
    ) {
        let usedLine = NSMutableAttributedString(
            string: used,
            attributes: [
                .font: memValueFont,
                .foregroundColor: palette.labelText,
                .paragraphStyle: rightParagraphStyle,
            ]
        )
        usedLine.append(
            NSAttributedString(
                string: " used",
                attributes: [
                    .font: memSuffixFont,
                    .foregroundColor: palette.subLabelText,
                    .paragraphStyle: rightParagraphStyle,
                ]
            )
        )

        let freeLine = NSMutableAttributedString(
            string: free,
            attributes: [
                .font: memValueFont,
                .foregroundColor: palette.labelText.withAlphaComponent(0.86),
                .paragraphStyle: rightParagraphStyle,
            ]
        )
        freeLine.append(
            NSAttributedString(
                string: " free",
                attributes: [
                    .font: memSuffixFont,
                    .foregroundColor: palette.subLabelText,
                    .paragraphStyle: rightParagraphStyle,
                ]
            )
        )

        usedLine.draw(in: NSRect(x: x, y: 11.0, width: width, height: 9.5))
        freeLine.draw(in: NSRect(x: x, y: 1.5, width: width, height: 9.5))
    }

    private static func drawGraphBackground(in rect: NSRect, palette: Palette) -> NSRect {
        let outerPath = NSBezierPath(roundedRect: rect.insetBy(dx: 0.5, dy: 0.5), xRadius: 2.5, yRadius: 2.5)
        palette.frameFill.setFill()
        outerPath.fill()

        let inner = rect.insetBy(dx: 0.75, dy: 0.75)
        let midY = inner.midY
        palette.midLine.setStroke()
        let guide = NSBezierPath()
        guide.move(to: NSPoint(x: inner.minX, y: midY))
        guide.line(to: NSPoint(x: inner.maxX, y: midY))
        guide.lineWidth = 0.5
        guide.stroke()

        return inner
    }

    private static func drawGraphBorder(in rect: NSRect, palette: Palette) {
        let outerPath = NSBezierPath(roundedRect: rect.insetBy(dx: 0.5, dy: 0.5), xRadius: 2.5, yRadius: 2.5)
        palette.frameStroke.setStroke()
        outerPath.lineWidth = 0.75
        outerPath.stroke()
    }

    private static func drawCPUMiniGraph(
        in rect: NSRect,
        samples: [CPUSample],
        palette: Palette
    ) {
        let inner = drawGraphBackground(in: rect, palette: palette)

        if !samples.isEmpty {
            NSGraphicsContext.saveGraphicsState()
            NSBezierPath(roundedRect: inner, xRadius: 2.0, yRadius: 2.0).addClip()

            let step = inner.width / CGFloat(visibleSamples)
            let barWidth = step + 0.35
            let startIndex = visibleSamples - samples.count

            for (idx, sample) in samples.enumerated() {
                let slot = startIndex + idx
                let x = inner.minX + CGFloat(slot) * step
                let rawSysH = CGFloat(min(1.0, max(0.0, sample.system))) * inner.height
                let rawUserH = CGFloat(min(1.0 - sample.system, max(0.0, sample.user))) * inner.height
                let totalH = rawSysH + rawUserH

                var systemHeight = rawSysH
                var userHeight = rawUserH
                if totalH > 0.05 && totalH < 1.25 {
                    if userHeight >= systemHeight {
                        userHeight = max(userHeight, 1.25 - systemHeight)
                    } else {
                        systemHeight = max(systemHeight, 1.25 - userHeight)
                    }
                }

                if systemHeight > 0.1 {
                    palette.cpuSystem.setFill()
                    NSRect(x: x, y: inner.minY, width: barWidth, height: systemHeight).fill()
                }
                if userHeight > 0.1 {
                    palette.cpuUser.setFill()
                    NSRect(x: x, y: inner.minY + systemHeight, width: barWidth, height: min(inner.maxY - (inner.minY + systemHeight), userHeight)).fill()
                }
            }

            NSGraphicsContext.restoreGraphicsState()
        }

        drawGraphBorder(in: rect, palette: palette)
    }

    private static func drawMemoryMiniGraph(
        in rect: NSRect,
        samples: [MemorySample],
        palette: Palette
    ) {
        let inner = drawGraphBackground(in: rect, palette: palette)

        if !samples.isEmpty {
            NSGraphicsContext.saveGraphicsState()
            NSBezierPath(roundedRect: inner, xRadius: 2.0, yRadius: 2.0).addClip()

            let step = inner.width / CGFloat(visibleSamples)
            let barWidth = step + 0.35
            let startIndex = visibleSamples - samples.count

            for (idx, sample) in samples.enumerated() {
                let slot = startIndex + idx
                let x = inner.minX + CGFloat(slot) * step

                let wiredH = CGFloat(sample.wiredFraction) * inner.height
                let appH = CGFloat(sample.appFraction) * inner.height
                let compressedH = CGFloat(sample.compressedFraction) * inner.height

                var y = inner.minY
                if wiredH > 0.1 {
                    palette.memWired.setFill()
                    NSRect(x: x, y: y, width: barWidth, height: wiredH).fill()
                    y += wiredH
                }
                if appH > 0.1 {
                    palette.memApp.setFill()
                    NSRect(x: x, y: y, width: barWidth, height: min(inner.maxY - y, appH)).fill()
                    y += appH
                }
                if compressedH > 0.1 && y < inner.maxY {
                    palette.memCompressed.setFill()
                    NSRect(x: x, y: y, width: barWidth, height: min(inner.maxY - y, compressedH)).fill()
                }
            }

            NSGraphicsContext.restoreGraphicsState()
        }

        drawGraphBorder(in: rect, palette: palette)
    }
}
