// Hand-off between the app and the widget extension through the shared App Group.
// The app saves after every successful load; the widget reads on each timeline refresh.
import Foundation

public enum WidgetStore {
    /// Must match the App Group in both targets' entitlements (ios/project.yml).
    public static let appGroup = "group.app.gearlog.Gearlog"
    static let key = "widget-data.v1"

    public static func save(_ data: WidgetData) {
        guard let defaults = UserDefaults(suiteName: appGroup),
              let json = try? JSONEncoder().encode(data) else { return }
        defaults.set(json, forKey: key)
    }

    public static func load() -> WidgetData? {
        guard let defaults = UserDefaults(suiteName: appGroup),
              let json = defaults.data(forKey: key) else { return nil }
        return try? JSONDecoder().decode(WidgetData.self, from: json)
    }
}
