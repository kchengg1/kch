import WidgetKit
import SwiftUI

private let perksAppGroup = "group.com.kchengg1.perks"
private let perksSnapshotKey = "perks_widget_snapshot"

struct PerksWidgetCreditItem: Codable, Identifiable {
    let id: String
    let name: String
    let cardName: String
    let leftCents: Int
    let daysLeft: Int
}

struct PerksWidgetSnapshot: Codable {
    let monthLabel: String
    let remainingCents: Int
    let remainingCount: Int
    let streakMonths: Int
    let updatedAt: String
    let topCredits: [PerksWidgetCreditItem]

    static let placeholder = PerksWidgetSnapshot(
        monthLabel: "This month",
        remainingCents: 6500,
        remainingCount: 3,
        streakMonths: 3,
        updatedAt: "",
        topCredits: [
            PerksWidgetCreditItem(
                id: "sample-1",
                name: "Uber Cash",
                cardName: "Amex Platinum",
                leftCents: 1500,
                daysLeft: 4
            ),
            PerksWidgetCreditItem(
                id: "sample-2",
                name: "Dining Credit",
                cardName: "Amex Gold",
                leftCents: 1000,
                daysLeft: 4
            )
        ]
    )
}

func loadPerksSnapshot() -> PerksWidgetSnapshot {
    guard
        let defaults = UserDefaults(suiteName: perksAppGroup),
        let raw = defaults.string(forKey: perksSnapshotKey),
        let data = raw.data(using: .utf8),
        let decoded = try? JSONDecoder().decode(PerksWidgetSnapshot.self, from: data)
    else {
        return .placeholder
    }
    return decoded
}

func formatDollars(_ cents: Int) -> String {
    let absCents = abs(cents)
    let whole = absCents / 100
    let rem = absCents % 100
    let formattedWhole = NumberFormatter.localizedString(from: NSNumber(value: whole), number: .decimal)
    let body = rem == 0 ? "$\(formattedWhole)" : String(format: "$%@.%02d", formattedWhole, rem)
    return cents < 0 ? "-\(body)" : body
}

struct PerksWidgetEntry: TimelineEntry {
    let date: Date
    let snapshot: PerksWidgetSnapshot
}

struct PerksWidgetProvider: TimelineProvider {
    func placeholder(in context: Context) -> PerksWidgetEntry {
        PerksWidgetEntry(date: Date(), snapshot: .placeholder)
    }

    func getSnapshot(in context: Context, completion: @escaping (PerksWidgetEntry) -> Void) {
        completion(PerksWidgetEntry(date: Date(), snapshot: loadPerksSnapshot()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<PerksWidgetEntry>) -> Void) {
        let now = Date()
        let entry = PerksWidgetEntry(date: now, snapshot: loadPerksSnapshot())
        let nextRefresh = Calendar.current.date(byAdding: .hour, value: 2, to: now) ?? now.addingTimeInterval(7200)
        completion(Timeline(entries: [entry], policy: .after(nextRefresh)))
    }
}

struct PerksSmallWidgetView: View {
    let snapshot: PerksWidgetSnapshot

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 4) {
                Text("THIS MONTH LEFT")
                    .font(.system(size: 10, weight: .semibold))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
                Spacer()
                if snapshot.streakMonths > 0 {
                    Text("🔥\(snapshot.streakMonths)")
                        .font(.system(size: 11, weight: .bold).monospacedDigit())
                        .foregroundStyle(.orange)
                }
            }

            Text(formatDollars(snapshot.remainingCents))
                .font(.system(size: 28, weight: .bold, design: .rounded).monospacedDigit())
                .foregroundStyle(snapshot.remainingCount > 0 ? .primary : .green)
                .minimumScaleFactor(0.75)
                .lineLimit(1)

            Text(
                snapshot.remainingCount == 0
                    ? "All caught up ✓"
                    : "\(snapshot.remainingCount) credit\(snapshot.remainingCount == 1 ? "" : "s") remaining"
            )
            .font(.system(size: 12, weight: .medium))
            .foregroundStyle(.secondary)
            .lineLimit(1)

            Spacer(minLength: 2)

            Link(destination: URL(string: "perks://pick")!) {
                HStack(spacing: 4) {
                    Image(systemName: "magnifyingglass")
                        .font(.system(size: 11, weight: .semibold))
                    Text("Which Card?")
                        .font(.system(size: 12, weight: .semibold))
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, 6)
                .background(Color.accentColor.opacity(0.14))
                .foregroundStyle(Color.accentColor)
                .clipShape(Capsule())
            }
        }
        .padding(2)
        .widgetURL(URL(string: "perks://overview"))
    }
}

struct PerksMediumWidgetView: View {
    let snapshot: PerksWidgetSnapshot

    var body: some View {
        HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 6) {
                HStack(spacing: 6) {
                    Text("THIS MONTH LEFT")
                        .font(.system(size: 10, weight: .semibold))
                        .foregroundStyle(.secondary)
                    if snapshot.streakMonths > 0 {
                        Text("🔥 \(snapshot.streakMonths)-mo")
                            .font(.system(size: 11, weight: .bold).monospacedDigit())
                            .foregroundStyle(.orange)
                    }
                }

                Text(formatDollars(snapshot.remainingCents))
                    .font(.system(size: 30, weight: .bold, design: .rounded).monospacedDigit())
                    .foregroundStyle(snapshot.remainingCount > 0 ? .primary : .green)
                    .minimumScaleFactor(0.75)
                    .lineLimit(1)

                Text(
                    snapshot.remainingCount == 0
                        ? "Month closed out!"
                        : "\(snapshot.remainingCount) credit\(snapshot.remainingCount == 1 ? "" : "s") to use"
                )
                .font(.system(size: 12, weight: .medium))
                .foregroundStyle(.secondary)

                Spacer(minLength: 2)

                Link(destination: URL(string: "perks://pick")!) {
                    HStack(spacing: 4) {
                        Image(systemName: "magnifyingglass")
                            .font(.system(size: 11, weight: .semibold))
                        Text("Which Card?")
                            .font(.system(size: 12, weight: .semibold))
                    }
                    .padding(.horizontal, 12)
                    .padding(.vertical, 6)
                    .background(Color.accentColor.opacity(0.14))
                    .foregroundStyle(Color.accentColor)
                    .clipShape(Capsule())
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)

            if !snapshot.topCredits.isEmpty {
                Divider()
                VStack(alignment: .leading, spacing: 6) {
                    Text("UP NEXT")
                        .font(.system(size: 10, weight: .semibold))
                        .foregroundStyle(.secondary)

                    ForEach(snapshot.topCredits.prefix(3)) { item in
                        HStack(spacing: 6) {
                            VStack(alignment: .leading, spacing: 1) {
                                Text(item.name)
                                    .font(.system(size: 12, weight: .semibold))
                                    .lineLimit(1)
                                Text(item.cardName)
                                    .font(.system(size: 10))
                                    .foregroundStyle(.secondary)
                                    .lineLimit(1)
                            }
                            Spacer(minLength: 4)
                            Text(formatDollars(item.leftCents))
                                .font(.system(size: 12, weight: .bold).monospacedDigit())
                        }
                    }
                    Spacer(minLength: 0)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
        .padding(2)
        .widgetURL(URL(string: "perks://overview"))
    }
}

@available(iOSApplicationExtension 16.0, *)
struct PerksAccessoryRectangularView: View {
    let snapshot: PerksWidgetSnapshot

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            HStack(spacing: 4) {
                Image(systemName: "creditcard.fill")
                    .font(.system(size: 10))
                Text("PERKS LEFT")
                    .font(.system(size: 10, weight: .semibold))
                Spacer()
                if snapshot.streakMonths > 0 {
                    Text("🔥\(snapshot.streakMonths)")
                        .font(.system(size: 10, weight: .bold).monospacedDigit())
                }
            }
            .foregroundStyle(.secondary)

            Text(
                snapshot.remainingCount == 0
                    ? "$0 · All clear"
                    : "\(formatDollars(snapshot.remainingCents)) (\(snapshot.remainingCount) left)"
            )
            .font(.system(size: 15, weight: .bold).monospacedDigit())
            .lineLimit(1)

            if let first = snapshot.topCredits.first {
                Text("\(first.name) · \(first.daysLeft)d left")
                    .font(.system(size: 11))
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
        }
        .widgetURL(URL(string: "perks://overview"))
    }
}

@available(iOSApplicationExtension 16.0, *)
struct PerksAccessoryCircularView: View {
    let snapshot: PerksWidgetSnapshot

    var body: some View {
        VStack(spacing: 1) {
            Image(systemName: "creditcard.fill")
                .font(.system(size: 11, weight: .semibold))
            Text(formatDollars(snapshot.remainingCents))
                .font(.system(size: 13, weight: .bold).monospacedDigit())
                .minimumScaleFactor(0.6)
                .lineLimit(1)
            Text("\(snapshot.remainingCount) left")
                .font(.system(size: 9))
                .foregroundStyle(.secondary)
        }
        .widgetURL(URL(string: "perks://overview"))
    }
}

struct PerksWidgetEntryView: View {
    @Environment(\.widgetFamily) private var family
    let entry: PerksWidgetEntry

    var body: some View {
        switch family {
        case .systemMedium:
            PerksMediumWidgetView(snapshot: entry.snapshot)
        case .accessoryRectangular:
            if #available(iOSApplicationExtension 16.0, *) {
                PerksAccessoryRectangularView(snapshot: entry.snapshot)
            } else {
                PerksSmallWidgetView(snapshot: entry.snapshot)
            }
        case .accessoryCircular:
            if #available(iOSApplicationExtension 16.0, *) {
                PerksAccessoryCircularView(snapshot: entry.snapshot)
            } else {
                PerksSmallWidgetView(snapshot: entry.snapshot)
            }
        default:
            PerksSmallWidgetView(snapshot: entry.snapshot)
        }
    }
}

@main
struct PerksWidgetBundle: WidgetBundle {
    var body: some Widget {
        PerksMonthlyCreditsWidget()
    }
}

struct PerksMonthlyCreditsWidget: Widget {
    let kind = "PerksMonthlyCreditsWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: PerksWidgetProvider()) { entry in
            if #available(iOSApplicationExtension 17.0, *) {
                PerksWidgetEntryView(entry: entry)
                    .containerBackground(.fill.tertiary, for: .widget)
            } else {
                PerksWidgetEntryView(entry: entry)
                    .padding()
                    .background(Color(.systemBackground))
            }
        }
        .configurationDisplayName("Perks Monthly Credits")
        .description("See remaining monthly credits, your closeout streak, and jump straight to Which Card.")
        .supportedFamilies(supportedFamilies)
    }

    private var supportedFamilies: [WidgetFamily] {
        if #available(iOSApplicationExtension 16.0, *) {
            return [.systemSmall, .systemMedium, .accessoryRectangular, .accessoryCircular]
        }
        return [.systemSmall, .systemMedium]
    }
}
