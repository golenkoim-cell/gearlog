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

    // MARK: Setup and activity screens

    /// 9660 s → "2 h 41 min"; 2400 → "40 min"
    public static func duration(seconds: Int) -> String {
        let h = seconds / 3600, m = (seconds % 3600) / 60
        return h > 0 ? "\(h) h \(m) min" : "\(m) min"
    }

    /// Full ISO timestamp → Date (with or without fractional seconds).
    public static func instant(_ iso: String) -> Date? {
        let f = ISO8601DateFormatter()
        f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: iso) { return d }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: iso) ?? day(iso)
    }

    /// "Sun 6 Dec · 07:30" in the rider's time zone.
    public static func activityTime(_ iso: String, timeZone: TimeZone = .current) -> String {
        guard let d = instant(iso) else { return iso }
        let f = DateFormatter()
        f.locale = locale
        f.timeZone = timeZone
        f.dateFormat = "EEE d MMM · HH:mm"
        return f.string(from: d)
    }

    /// "Last sync 4 min ago" / "Not synced yet".
    public static func lastSync(_ iso: String?, now: Date = .now) -> String {
        guard let iso, let d = instant(iso) else { return "Not synced yet" }
        let f = RelativeDateTimeFormatter()
        f.locale = locale
        f.unitsStyle = .short
        return "Last sync " + f.localizedString(for: d, relativeTo: now)
    }

    /// Log sheet footer: "Next reminder at 11,412 km." / "Next reminder on 7 Mar 2027."
    public static func nextDue(_ next: NextDue?) -> String? {
        guard let next else { return nil }
        if let date = next.date { return "Next reminder on \(self.date(date))." }
        guard let v = next.value else { return nil }
        return "Next reminder at \(number(v)) \(next.unit == "h" ? "ride hours" : next.unit)."
    }

    public static func bikeType(_ t: BikeType) -> String {
        switch t {
        case .road: return "Road"
        case .gravel: return "Gravel"
        case .mountain: return "Mountain"
        case .commute: return "Commute"
        case .other: return "Other"
        }
    }

    public static func clock(_ c: Clock) -> String {
        switch c {
        case .distance: return "Distance"
        case .movingTime: return "Ride hours"
        case .calendar: return "Time"
        case .either: return "Distance or time"
        }
    }

    /// Calendar limits are edited in months and stored in days, 30.4 days a month (domain/starter-sets.ts).
    public static func monthsToDays(_ months: Int) -> Int { Int((Double(months) * 30.4).rounded()) }
    public static func daysToMonths(_ days: Int) -> Int { Int((Double(days) / 30.4).rounded()) }

    /// "Every 3,000 km", "Every 50 ride hours", "Every 3 months", "3,000 km or 12 months".
    public static func interval(_ r: Rule) -> String {
        var parts: [String] = []
        if let km = r.distanceKm { parts.append("\(number(km)) km") }
        if let h = r.movingHours { parts.append("\(number(h)) ride hours") }
        if let d = r.calendarDays {
            let m = daysToMonths(d)
            parts.append(m == 1 ? "1 month" : "\(m) months")
        }
        return parts.isEmpty ? "No reminder" : (parts.count == 1 ? "Every " + parts[0] : parts.joined(separator: " or "))
    }

    /// Parts bin: "From ENVE Fray · 2,139 km · since Feb 2025" / "New, unused · bought Nov 2026 · €42".
    public static func binDetail(_ p: BinPart) -> String {
        var bits: [String] = []
        if let from = p.fromGearName {
            bits.append("From \(from)")
            bits.append("\(km(p.km)) km")
            if let since = p.since { bits.append("since \(monthYear(since))") }
        } else {
            bits.append(p.km > 0 ? "\(km(p.km)) km" : "New, unused")
            if let since = p.since { bits.append("bought \(monthYear(since))") }
        }
        if let price = p.priceCents { bits.append(euros(cents: price, decimals: 0)) }
        return bits.joined(separator: " · ")
    }

    /// "Fairlight Secan · sold Jun 2026" / "ENVE Fray · scrapped Feb 2026 · lasted 2,962 km".
    public static func goneDetail(_ p: GonePart) -> String {
        var bits: [String] = []
        if let g = p.gearName { bits.append(g) }
        bits.append("\(p.fate.rawValue) \(monthYear(p.date))")
        if p.km > 0 { bits.append("lasted \(km(p.km)) km") }
        return bits.joined(separator: " · ")
    }

    /// "Garmin · Sun 6 Dec · 07:12 · 64 km · 2 h 41 min"
    public static func inboxLine(_ i: InboxItem) -> String {
        [i.source.capitalized, activityTime(i.startedAt), "\(km(i.distanceKm)) km", duration(seconds: i.movingSeconds)]
            .joined(separator: " · ")
    }

    /// "ENVE Fray · aged 5 parts" / "Evo SL · run"
    public static func activityDetail(_ a: ActivityRow) -> String {
        if a.kind != .ride { return "\(a.gearName) · \(a.kind.rawValue)" }
        return a.agedParts == 0 ? a.gearName : "\(a.gearName) · aged \(a.agedParts) part\(a.agedParts == 1 ? "" : "s")"
    }
}
