#!/usr/bin/env swift
import AppKit
import Foundation

guard CommandLine.arguments.count >= 2 else {
    fputs("Usage: generate-icon.swift <output-iconset-dir>\n", stderr)
    exit(1)
}

let iconsetDir = URL(fileURLWithPath: CommandLine.arguments[1])
try FileManager.default.createDirectory(at: iconsetDir, withIntermediateDirectories: true)

func renderIcon(pixelSize: Int) -> Data? {
    let size = CGFloat(pixelSize)
    guard let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil,
        pixelsWide: pixelSize,
        pixelsHigh: pixelSize,
        bitsPerSample: 8,
        samplesPerPixel: 4,
        hasAlpha: true,
        isPlanar: false,
        colorSpaceName: .deviceRGB,
        bytesPerRow: 0,
        bitsPerPixel: 0
    ) else {
        return nil
    }
    rep.size = NSSize(width: size, height: size)

    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)

    let inset = size * 0.08
    let cardRect = NSRect(x: inset, y: inset, width: size - inset * 2, height: size - inset * 2)
    let cornerRadius = cardRect.width * 0.225
    let cardPath = NSBezierPath(roundedRect: cardRect, xRadius: cornerRadius, yRadius: cornerRadius)

    // Subtle dark slate gradient background
    if let bgGradient = NSGradient(
        starting: NSColor(calibratedRed: 0.16, green: 0.19, blue: 0.24, alpha: 1.0),
        ending: NSColor(calibratedRed: 0.08, green: 0.09, blue: 0.12, alpha: 1.0)
    ) {
        bgGradient.draw(in: cardPath, angle: -90)
    }

    // Inner rim highlight
    NSColor.white.withAlphaComponent(0.16).setStroke()
    cardPath.lineWidth = max(1.0, size * 0.014)
    cardPath.stroke()

    let padX = cardRect.width * 0.13
    let panelW = cardRect.width - padX * 2
    let panelGap = cardRect.height * 0.08
    let panelH = (cardRect.height - padX * 2 - panelGap) / 2.0
    let panelR = panelH * 0.22

    // Top panel: CPU waveform
    let cpuRect = NSRect(
        x: cardRect.minX + padX,
        y: cardRect.minY + padX + panelH + panelGap,
        width: panelW,
        height: panelH
    )
    drawPanel(in: cpuRect, radius: panelR) { inner in
        let userPoints: [CGFloat] = [0.42, 0.56, 0.72, 0.50, 0.38, 0.62, 0.84, 0.68, 0.54, 0.74]
        let sysPoints: [CGFloat] = [0.16, 0.20, 0.26, 0.18, 0.15, 0.22, 0.30, 0.24, 0.18, 0.25]

        let userPath = areaPath(in: inner, values: userPoints)
        NSColor(calibratedRed: 0.18, green: 0.68, blue: 1.0, alpha: 0.92).setFill()
        userPath.fill()

        let sysPath = areaPath(in: inner, values: sysPoints)
        NSColor(calibratedRed: 1.0, green: 0.35, blue: 0.37, alpha: 0.96).setFill()
        sysPath.fill()

        let strokePath = linePath(in: inner, values: userPoints)
        NSColor(calibratedRed: 0.58, green: 0.88, blue: 1.0, alpha: 1.0).setStroke()
        strokePath.lineWidth = max(1.0, size * 0.018)
        strokePath.lineJoinStyle = .round
        strokePath.stroke()
    }

    // Bottom panel: Memory stacked wave
    let memRect = NSRect(
        x: cardRect.minX + padX,
        y: cardRect.minY + padX,
        width: panelW,
        height: panelH
    )
    drawPanel(in: memRect, radius: panelR) { inner in
        let compPoints: [CGFloat] = [0.66, 0.68, 0.70, 0.69, 0.72, 0.75, 0.77, 0.76, 0.78, 0.80]
        let appPoints: [CGFloat] = [0.54, 0.56, 0.58, 0.57, 0.60, 0.62, 0.64, 0.63, 0.65, 0.66]
        let wiredPoints: [CGFloat] = [0.22, 0.23, 0.23, 0.22, 0.24, 0.24, 0.25, 0.24, 0.25, 0.25]

        NSColor(calibratedRed: 0.72, green: 0.44, blue: 1.0, alpha: 0.94).setFill()
        areaPath(in: inner, values: compPoints).fill()

        NSColor(calibratedRed: 0.22, green: 0.84, blue: 0.48, alpha: 0.96).setFill()
        areaPath(in: inner, values: appPoints).fill()

        NSColor(calibratedRed: 1.0, green: 0.68, blue: 0.18, alpha: 0.98).setFill()
        areaPath(in: inner, values: wiredPoints).fill()
    }

    NSGraphicsContext.restoreGraphicsState()
    return rep.representation(using: .png, properties: [:])
}

func drawPanel(in rect: NSRect, radius: CGFloat, drawContent: (NSRect) -> Void) {
    let path = NSBezierPath(roundedRect: rect, xRadius: radius, yRadius: radius)
    NSColor.white.withAlphaComponent(0.08).setFill()
    path.fill()

    NSGraphicsContext.saveGraphicsState()
    path.addClip()
    drawContent(rect)
    NSGraphicsContext.restoreGraphicsState()

    NSColor.white.withAlphaComponent(0.24).setStroke()
    path.lineWidth = max(0.75, rect.height * 0.03)
    path.stroke()
}

func areaPath(in rect: NSRect, values: [CGFloat]) -> NSBezierPath {
    let path = NSBezierPath()
    guard values.count >= 2 else { return path }
    let step = rect.width / CGFloat(values.count - 1)
    path.move(to: NSPoint(x: rect.minX, y: rect.minY))
    for (i, v) in values.enumerated() {
        path.line(to: NSPoint(x: rect.minX + CGFloat(i) * step, y: rect.minY + rect.height * v))
    }
    path.line(to: NSPoint(x: rect.maxX, y: rect.minY))
    path.close()
    return path
}

func linePath(in rect: NSRect, values: [CGFloat]) -> NSBezierPath {
    let path = NSBezierPath()
    guard values.count >= 2 else { return path }
    let step = rect.width / CGFloat(values.count - 1)
    for (i, v) in values.enumerated() {
        let pt = NSPoint(x: rect.minX + CGFloat(i) * step, y: rect.minY + rect.height * v)
        if i == 0 {
            path.move(to: pt)
        } else {
            path.line(to: pt)
        }
    }
    return path
}

let sizes: [(name: String, px: Int)] = [
    ("icon_16x16.png", 16),
    ("icon_16x16@2x.png", 32),
    ("icon_32x32.png", 32),
    ("icon_32x32@2x.png", 64),
    ("icon_128x128.png", 128),
    ("icon_128x128@2x.png", 256),
    ("icon_256x256.png", 256),
    ("icon_256x256@2x.png", 512),
    ("icon_512x512.png", 512),
    ("icon_512x512@2x.png", 1024),
]

for entry in sizes {
    guard let data = renderIcon(pixelSize: entry.px) else {
        fputs("Failed to render \(entry.name)\n", stderr)
        exit(1)
    }
    try data.write(to: iconsetDir.appendingPathComponent(entry.name))
}
