import Foundation

public enum MetricFormatter {
    public static func bytes(_ value: UInt64) -> String {
        let kb = 1024.0
        let mb = kb * 1024.0
        let gb = mb * 1024.0
        let tb = gb * 1024.0
        let bytes = Double(value)

        if bytes >= tb {
            return String(format: "%.2f TB", bytes / tb)
        } else if bytes >= gb {
            return String(format: "%.1f GB", bytes / gb)
        } else if bytes >= mb {
            if bytes >= 100 * mb {
                return String(format: "%.0f MB", bytes / mb)
            }
            return String(format: "%.1f MB", bytes / mb)
        } else if bytes >= kb {
            return String(format: "%.0f KB", bytes / kb)
        } else {
            return "\(value) B"
        }
    }

    public static func compactGB(_ value: UInt64) -> String {
        let gb = Double(value) / (1024.0 * 1024.0 * 1024.0)
        if gb >= 100 {
            return String(format: "%.0fGB", gb)
        }
        return String(format: "%.1fGB", gb)
    }

    public static func compactPercent(_ fraction: Double) -> String {
        let clamped = min(100, max(0, Int((fraction * 100.0).rounded())))
        return "\(clamped)%"
    }

    public static func detailedPercent(_ fraction: Double) -> String {
        let clamped = min(100.0, max(0.0, fraction * 100.0))
        return String(format: "%.1f%%", clamped)
    }

    public static func processCPU(_ percent: Double) -> String {
        if percent >= 100 {
            return String(format: "%.0f%%", percent)
        }
        return String(format: "%.1f%%", max(0, percent))
    }

    public static func uptime(_ seconds: TimeInterval) -> String {
        let totalMinutes = max(0, Int(seconds) / 60)
        let days = totalMinutes / (60 * 24)
        let hours = (totalMinutes % (60 * 24)) / 60
        let minutes = totalMinutes % 60

        if days > 0 {
            return "\(days)d \(hours)h \(minutes)m"
        } else if hours > 0 {
            return "\(hours)h \(minutes)m"
        } else {
            return "\(minutes)m"
        }
    }
}
