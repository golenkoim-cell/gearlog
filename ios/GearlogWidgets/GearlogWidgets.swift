// Lock Screen + Home Screen widget — mockup: mockups/ios-Lock.dc.html.
// Reads the snapshot the app saves to the App Group (WidgetStore). The app refreshes it after each load,
// after logging service, and (TODO M4) on a silent push when a ride arrives.
import SwiftUI
import WidgetKit
import GearlogKit

struct UpNextEntry: TimelineEntry {
    let date: Date
    let data: WidgetData
}

struct UpNextProvider: TimelineProvider {
    func placeholder(in context: Context) -> UpNextEntry {
        UpNextEntry(date: .now, data: PreviewData.widget)
    }

    func getSnapshot(in context: Context, completion: @escaping (UpNextEntry) -> Void) {
        // The widget gallery shows sample data until the app has saved real data.
        let data = WidgetStore.load() ?? (context.isPreview ? PreviewData.widget : .empty)
        completion(UpNextEntry(date: .now, data: data))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<UpNextEntry>) -> Void) {
        let entry = UpNextEntry(date: .now, data: WidgetStore.load() ?? .empty)
        completion(Timeline(entries: [entry], policy: .after(.now.addingTimeInterval(60 * 60))))
    }
}

struct UpNextWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: UpNextEntry

    var body: some View {
        if let item = entry.data.item {
            switch family {
            case .accessoryCircular:
                Gauge(value: min(item.progress, 1)) {
                    Image(systemName: item.kind == .shoe ? "figure.run" : "link")
                }
                .gaugeStyle(.accessoryCircularCapacity)
                .accessibilityLabel("\(item.name) \(Fmt.percent(item.progress)) worn")

            case .accessoryRectangular:
                VStack(alignment: .leading, spacing: 1) {
                    Text(item.gearName).font(.caption).foregroundStyle(.secondary)
                    Text(Fmt.headline(item)).font(.headline).widgetAccentable()
                    if let due = item.dueDate, item.status != .overdue {
                        Text("around \(Fmt.weekday(due))").font(.caption)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading)

            default:
                let hero = Fmt.remainingHero(remaining: item.remaining, unit: item.unit)
                VStack(alignment: .leading, spacing: 2) {
                    Text(item.gearName).font(.caption).foregroundStyle(.secondary)
                    Spacer(minLength: 0)
                    Text(hero.value).font(Typeface.numeral(40))
                    Text("\(hero.caption) · \(item.name)")
                        .font(.footnote.weight(.semibold))
                        .foregroundStyle(item.status.needsAttention ? Palette.status(item.status) : .primary)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        } else {
            VStack(alignment: .leading) {
                Text("Gearlog").font(.caption).foregroundStyle(.secondary)
                Text("All parts fine").font(.headline)
            }
        }
    }
}

struct UpNextWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "UpNext", provider: UpNextProvider()) { entry in
            UpNextWidgetView(entry: entry)
                .containerBackground(.fill.tertiary, for: .widget)
                .widgetURL(entry.data.item.map { URL(string: "gearlog://part/\($0.id)")! })
        }
        .configurationDisplayName("Up next")
        .description("The part or pair of shoes that needs you soonest.")
        .supportedFamilies([.accessoryCircular, .accessoryRectangular, .systemSmall])
    }
}

@main
struct GearlogWidgets: WidgetBundle {
    var body: some Widget {
        UpNextWidget()
    }
}

#Preview(as: .accessoryRectangular) {
    UpNextWidget()
} timeline: {
    UpNextEntry(date: .now, data: PreviewData.widget)
}
