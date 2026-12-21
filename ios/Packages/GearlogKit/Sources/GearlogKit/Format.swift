// All user-facing wording and number formatting. Screens never format numbers themselves.
// Locale is en_GB for now ("8,412", "Monday, 7 December"); localise here when the app gets German.
import Foundation

public enum Fmt {
    static let locale = Locale(identifier: "en_GB")

    private static var utc: TimeZone { TimeZone(identifier: "UTC")! }

    // MARK: Numbers

    public static func number(_ value: Double, decimals: Int = 0) -> String {
        let f = NumberFormatter()
        f.locale = locale
        f.numberStyle = .decimal
        f.minimumFractionDigits = decimals
        f.maximumFractionDigits = decimals
        return f.string(from: NSNumber(value: value)) ?? String(value)
    }

    /// 8412.0 → "8,412"
    public static func km(_ value: Double) -> String { number(value) }

    /// 747.09 cents → "€7.47"; decimals 0 → "€7"
    public static func euros(cents: Double, decimals: Int = 2) -> String {
        "€" + number(cents / 100, decimals: decimals)
    }

    /// 0.98 → "98%"
    public static func percent(_ progress: Double) -> String { "\(Int((progress * 100).rounded()))%" }

    public static func unit(_ unit: WearUnit) -> String {
        switch unit {
        case .km: return "km"
        case .h: return "h"
        case .days: return "days"
        }
    }

    // MARK: Dates (server sends yyyy-MM-dd or full ISO timestamps; only the day matters)

    public static func day(_ iso: String) -> Date? {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = utc
        f.dateFormat = "yyyy-MM-dd"
        return f.date(from: String(iso.prefix(10)))
    }

    private static func format(_ iso: String, _ pattern: String) -> String {
        guard let date = day(iso) else { return iso }
        let f = DateFormatter()
        f.locale = locale
        f.timeZone = utc
        f.dateFormat = pattern
        return f.string(from: date)
    }

    /// "Monday, 7 December"
    public static func longDay(_ iso: String) -> String { format(iso, "EEEE, d MMMM") }
    /// "Wednesday"
    public static func weekday(_ iso: String) -> String { format(iso, "EEEE") }
    /// "Wed 9 Dec"
    public static func shortDay(_ iso: String) -> String { format(iso, "EEE d MMM") }
    /// "9 Feb 2026"
    public static func date(_ iso: String) -> String { format(iso, "d MMM yyyy") }
    /// "Feb 2026"
    public static func monthYear(_ iso: String) -> String { format(iso, "MMM yyyy") }

    // MARK: Status phrases (one cue per row: this text, coloured by status)

    /// Right-hand text in lists: "60 km", "22 days over", "Retire", "14 Feb".
    public static func listStatus(_ item: UpNextItem) -> String {
        let n = number(abs(item.remaining))
        if item.status == .overdue {
            if item.kind == .shoe { return "Retire" }
            return "\(n) \(unit(item.unit)) over"
        }
        if item.unit == .days, let due = item.dueDate { return format(due, "d MMM") }
        return "\(n) \(unit(item.unit))"
    }

    /// Widget / notification headline: "Chain in 60 km", "Evo SL · retire", "Sealant 22 days over".
    public static func headline(_ item: UpNextItem) -> String {
        let n = number(abs(item.remaining))
        if item.status == .overdue {
            return item.kind == .shoe ? "\(item.name) · retire" : "\(item.name) \(n) \(unit(item.unit)) over"
        }
        return "\(item.name) in \(n) \(unit(item.unit))"
    }

    /// Part screen big number: remaining (never negative) and its caption.
    public static func remainingHero(remaining: Double, unit: WearUnit) -> (value: String, caption: String) {
        if remaining < 0 { return (number(-remaining), "\(self.unit(unit)) over") }
        return (number(remaining), "\(self.unit(unit)) left")
    }

    /// "Due around Wednesday, 9 December" or nil when there is no forecast.
    public static func dueLine(_ dueDate: String?, status: WearStatus) -> String? {
        guard let dueDate else { return nil }
        if status == .overdue { return "Overdue since \(format(dueDate, "d MMMM"))" }
        return "Due around \(format(dueDate, "EEEE, d MMMM"))"
    }

    /// A playful equivalent for cost per day (prices in Germany, 2026). Never shaming.
    public static func perDayComparison(cents: Double) -> String {
        switch cents {
        case ..<400: return "about a coffee a day"
        case ..<800: return "about two cappuccinos a day"
        case ..<1400: return "about one lunch a day"
        default: return "a nice dinner out, every day"
        }
    }
}
