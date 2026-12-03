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
                    frameFill: NSColor.labelColor.withAlphaComponent(0.08),
                    frameStroke: NSColor.labelColor.withAlphaComponent(0.24)
                )
            case .monochrome:
                return Palette(
                    cpuSystem: NSColor.black.withAlphaComponent(0.95),
                    cpuUser: NSColor.black.withAlphaComponent(0.55),
                    memWired: NSColor.black.withAlphaComponent(0.95),
                    memApp: NSColor.black.withAlphaComponent(0.60),
                    memCompressed: NSColor.black.withAlphaComponent(0.35),
                    labelText: NSColor.black,
                    subLabelText: NSColor.black.withAlphaComponent(0.75),
                    frameFill: NSColor.black.withAlphaComponent(0.08),
                    frameStroke: NSColor.black.withAlphaComponent(0.42)
                )
            }
        }
    }

    private static let height: CGFloat = 22
    private static let graphWidth: CGFloat = 34
    private static let graphHeight: CGFloat = 15
    private static let textBlockWidth: CGFloat = 24
    private static let labelGap: CGFloat = 3
    private static let moduleGap: CGFloat = 7
    private static let horizontalPadding: CGFloat = 3
    private static let visibleSamples: Int = 28

    static func renderImage(
        store: MonitorStore,
        appearance: NSAppearance?
    ) -> NSImage {
        let showCPU = store.showCPU
        let showMemory = store.showMemory
        let showPercentages = store.showPercentages
        let colorMode = store.colorMode

        let moduleWidth = (showPercentages ? (textBlockWidth + labelGap) : 0) + graphWidth
        let activeModules = (showCPU ? 1 : 0) + (showMemory ? 1 : 0)
        let totalWidth = max(
            24,
            horizontalPadding * 2
                + CGFloat(activeModules) * moduleWidth
                + CGFloat(max(0, activeModules - 1)) * moduleGap
        )

        let cpuSamples = Array(store.cpuHistory.suffix(visibleSamples))
        let memSamples = Array(store.memoryHistory.suffix(visibleSamples))
        let latestCPU = store.latestCPU
        let latestMem = store.latestMemory

        let image = NSImage(size: NSSize(width: totalWidth, height: height), flipped: false) { _ in
            let draw = {
                let palette = Palette.resolved(for: colorMode)
                var cursorX = horizontalPadding

                if showCPU {
                    if showPercentages {
                        drawStackedLabel(
                            title: "CPU",
                            value: MetricFormatter.compactPercent(latestCPU.total),
                            x: cursorX,
                            width: textBlockWidth,
                            palette: palette
                        )
                        cursorX += textBlockWidth + labelGap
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
                    if showPercentages {
                        drawStackedLabel(
                            title: "MEM",
                            value: MetricFormatter.compactPercent(latestMem.usedFraction),
                            x: cursorX,
                            width: textBlockWidth,
                            palette: palette
                        )
                        cursorX += textBlockWidth + labelGap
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
        let paragraph = NSMutableParagraphStyle()
        paragraph.alignment = .right
        paragraph.lineBreakMode = .byClipping

        let titleAttrs: [NSAttributedString.Key: Any] = [
            .font: NSFont.systemFont(ofSize: 7.5, weight: .semibold),
            .foregroundColor: palette.subLabelText,
            .paragraphStyle: paragraph,
        ]
        let valueAttrs: [NSAttributedString.Key: Any] = [
            .font: NSFont.monospacedDigitSystemFont(ofSize: 9.0, weight: .semibold),
            .foregroundColor: palette.labelText,
            .paragraphStyle: paragraph,
        ]

        NSString(string: title).draw(
            in: NSRect(x: x, y: 11.0, width: width, height: 9.0),
            withAttributes: titleAttrs
        )
        NSString(string: value).draw(
            in: NSRect(x: x, y: 1.5, width: width, height: 10.5),
            withAttributes: valueAttrs
        )
    }

    private static func drawGraphFrame(in rect: NSRect, palette: Palette) -> NSRect {
        let outerPath = NSBezierPath(roundedRect: rect.insetBy(dx: 0.5, dy: 0.5), xRadius: 2.5, yRadius: 2.5)
        palette.frameFill.setFill()
        outerPath.fill()

        palette.frameStroke.setStroke()
        outerPath.lineWidth = 0.75
        outerPath.stroke()

        return rect.insetBy(dx: 1.5, dy: 1.5)
    }

    private static func drawCPUMiniGraph(
        in rect: NSRect,
        samples: [CPUSample],
        palette: Palette
    ) {
        let inner = drawGraphFrame(in: rect, palette: palette)
        guard !samples.isEmpty else { return }

        NSGraphicsContext.saveGraphicsState()
        NSBezierPath(roundedRect: inner, xRadius: 1.5, yRadius: 1.5).addClip()

        let step = inner.width / CGFloat(visibleSamples)
        let barWidth = max(1.0, step)
        let startIndex = visibleSamples - samples.count

        for (idx, sample) in samples.enumerated() {
            let slot = startIndex + idx
            let x = inner.minX + CGFloat(slot) * step
            let systemHeight = CGFloat(min(1.0, max(0.0, sample.system))) * inner.height
            let userHeight = CGFloat(min(1.0 - sample.system, max(0.0, sample.user))) * inner.height

            if systemHeight > 0.25 {
                palette.cpuSystem.setFill()
                NSRect(x: x, y: inner.minY, width: barWidth, height: systemHeight).fill()
            }
            if userHeight > 0.25 {
                palette.cpuUser.setFill()
                NSRect(x: x, y: inner.minY + systemHeight, width: barWidth, height: userHeight).fill()
            }
        }

        NSGraphicsContext.restoreGraphicsState()
    }

    private static func drawMemoryMiniGraph(
        in rect: NSRect,
        samples: [MemorySample],
        palette: Palette
    ) {
        let inner = drawGraphFrame(in: rect, palette: palette)
        guard !samples.isEmpty else { return }

        NSGraphicsContext.saveGraphicsState()
        NSBezierPath(roundedRect: inner, xRadius: 1.5, yRadius: 1.5).addClip()

        let step = inner.width / CGFloat(visibleSamples)
        let barWidth = max(1.0, step)
        let startIndex = visibleSamples - samples.count

        for (idx, sample) in samples.enumerated() {
            let slot = startIndex + idx
            let x = inner.minX + CGFloat(slot) * step

            let wiredH = CGFloat(sample.wiredFraction) * inner.height
            let appH = CGFloat(sample.appFraction) * inner.height
            let compressedH = CGFloat(sample.compressedFraction) * inner.height

            var y = inner.minY
            if wiredH > 0.25 {
                palette.memWired.setFill()
                NSRect(x: x, y: y, width: barWidth, height: wiredH).fill()
                y += wiredH
            }
            if appH > 0.25 {
                palette.memApp.setFill()
                NSRect(x: x, y: y, width: barWidth, height: appH).fill()
                y += appH
            }
            if compressedH > 0.25 {
                palette.memCompressed.setFill()
                NSRect(x: x, y: y, width: barWidth, height: min(inner.maxY - y, compressedH)).fill()
            }
        }

        NSGraphicsContext.restoreGraphicsState()
    }
}
