// Screen models. These mirror supabase/functions/_shared/viewmodels.ts EXACTLY — the app-data function
// returns them and Resources/preview-data.json is generated from the same builders (npm run previews).
// Change both sides together; GearlogKitTests decodes the preview file to catch drift.
import Foundation

public enum WearStatus: String, Codable, Sendable, Hashable {
    case ok
    case watch
    case dueSoon = "due_soon"
    case overdue

    public var needsAttention: Bool { self == .dueSoon || self == .overdue }
}

public enum WearUnit: String, Codable, Sendable, Hashable {
    case km, h, days
}

/// One row in "Up next", Service, and the widget: a part on a bike, or a pair of shoes.
public struct UpNextItem: Codable, Identifiable, Hashable, Sendable {
    public enum Kind: String, Codable, Sendable { case part, shoe }
    public let id: String
    public let kind: Kind
    public let name: String
    public let gearId: String
    public let gearName: String
    public let status: WearStatus
    public let progress: Double
    /// Remaining on the limiting clock; negative = over.
    public let remaining: Double
    public let unit: WearUnit
    /// ISO date (yyyy-MM-dd) the part is forecast to be due, if known.
    public let dueDate: String?
}

public struct BikeCard: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let type: String
    public let odometerKm: Double
    public let health: Int
    public let attentionCount: Int
    public let perDayCents: Double?
    public let headline: UpNextItem?
}

public struct GarageData: Codable, Hashable, Sendable {
    public let asOf: String
    public let lastSyncAt: String?
    public let bikes: [BikeCard]
    public let upNext: [UpNextItem]
    public let partsBinCount: Int
    public let shoesToRetire: Int
}

public struct PartRow: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let group: String
    public let status: WearStatus
    public let progress: Double
    public let used: Double
    public let limit: Double
    public let unit: WearUnit
}

public struct PartGroup: Identifiable, Hashable, Sendable {
    public var id: String { name }
    public let name: String
    public let parts: [PartRow]
}

public struct BikeData: Codable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let type: String
    public let since: String
    public let odometerKm: Double
    public let movingHours: Double
    public let perDayCents: Double?
    public let parts: [PartRow]

    /// Parts in display order of their groups (Drivetrain first).
    public var groups: [PartGroup] {
        let order = ["Drivetrain", "Wheels", "Brakes", "Suspension", "Cockpit", "Other"]
        return order.compactMap { name in
            let rows = parts.filter { $0.group == name }
            return rows.isEmpty ? nil : PartGroup(name: name, parts: rows)
        }
    }
}

public struct WearCheck: Codable, Hashable, Sendable {
    public let value: Double
    public let date: String
}

public struct PreviousLife: Codable, Identifiable, Hashable, Sendable {
    public var id: String { from }
    public let from: String
    public let to: String
    public let km: Double
}

public struct PartDetail: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let gearId: String
    public let gearName: String
    public let status: WearStatus
    public let progress: Double
    public let used: Double
    public let limit: Double
    public let unit: WearUnit
    public let remaining: Double
    public let dueDate: String?
    public let paceKmPerWeek: Double?
    public let installedAt: String
    public let lastCheck: WearCheck?
    public let costCents: Double?
    public let previous: [PreviousLife]
}

public struct YearAgo: Codable, Hashable, Sendable {
    public let perDayCents: Double
    public let perKmCents: Double?
}

public struct CostSummary: Codable, Hashable, Sendable {
    public let totalCents: Double
    public let purchaseCents: Double
    public let upgradesCents: Double
    public let wearAndServiceCents: Double
    public let salesCents: Double
    public let daysOwned: Int
    public let kmRidden: Double
    public let perDayCents: Double
    public let perKmCents: Double?
    public let yearAgo: YearAgo?
}

public struct CostPoint: Codable, Identifiable, Hashable, Sendable {
    public var id: String { date }
    public let date: String
    public let perKmCents: Double?
}

public struct CostData: Codable, Hashable, Sendable {
    public let gearId: String
    public let gearName: String
    public let all: CostSummary
    public let bikeAndUpgrades: CostSummary
    public let series: [CostPoint]
}

public struct Shoe: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let componentId: String
    public let name: String
    public let surface: String
    public let km: Double
    public let targetKm: Double
    public let status: WearStatus
}

public struct ShoesData: Codable, Hashable, Sendable {
    public let suggestedRetireKm: Double
    public let basedOn: Int
    public let active: [Shoe]
    public let retiredCount: Int
    public let retiredKm: Double
    /// Strava shoes not added yet, with Strava's km.
    public let importable: [StravaGear]
}

/// A piece of Strava gear the app can add (bike or shoes), with Strava's running total.
public struct StravaGear: Codable, Identifiable, Hashable, Sendable {
    public var id: String { gearId }
    public let gearId: String
    public let name: String
    public let distanceKm: Double
}

public struct ServiceData: Codable, Hashable, Sendable {
    public let overdue: [UpNextItem]
    public let thisWeek: [UpNextItem]
    public let later: [UpNextItem]
}

/// What the Lock Screen / Home Screen widget shows: the single most urgent item.
public struct WidgetData: Codable, Hashable, Sendable {
    public let updatedAt: String
    public let item: UpNextItem?

    public init(updatedAt: String, item: UpNextItem?) {
        self.updatedAt = updatedAt
        self.item = item
    }

    public static let empty = WidgetData(updatedAt: "", item: nil)
}

public enum GearKind: String, Codable, Sendable, Hashable { case bike, shoe }
public enum ActivityKind: String, Codable, Sendable, Hashable { case ride, run, walk }

public struct GearChoice: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let kind: GearKind
}

// MARK: Activity

public struct InboxItem: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let source: String
    public let startedAt: String
    public let distanceKm: Double
    public let movingSeconds: Int
    public let kind: ActivityKind
    public let suggestedGearId: String?
}

public struct GearMappingRow: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let kind: GearKind
    public let gearId: String?
    public let gearName: String?
    public let indoor: Bool
}

public struct ActivityRow: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let startedAt: String
    public let distanceKm: Double
    public let movingSeconds: Int
    public let kind: ActivityKind
    public let gearId: String
    public let gearName: String
    public let agedParts: Int
}

public struct ActivityData: Codable, Hashable, Sendable {
    public let lastSyncAt: String?
    public let inbox: [InboxItem]
    public let choices: [GearChoice]
    public let mappings: [GearMappingRow]
    public let recent: [ActivityRow]
}

// MARK: Parts bin

public struct BinPart: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let name: String
    public let category: String
    public let fromGearName: String?
    public let km: Double
    public let since: String?
    public let priceCents: Double?
}

public struct GonePart: Codable, Identifiable, Hashable, Sendable {
    public enum Fate: String, Codable, Sendable { case sold, scrapped }
    public let id: String
    public let name: String
    public let gearName: String?
    public let fate: Fate
    public let date: String
    public let km: Double
    public let saleCents: Double?
}

public struct PartsBinData: Codable, Hashable, Sendable {
    public let onShelf: [BinPart]
    public let gone: [GonePart]
    public let choices: [GearChoice]
}

// MARK: Profile

public struct ProfileSettings: Codable, Hashable, Sendable {
    public var indoorDrivetrainOnly: Bool
    public var backfillPastRides: Bool
    public var walksWearShoes: Bool

    public init(indoorDrivetrainOnly: Bool, backfillPastRides: Bool, walksWearShoes: Bool) {
        self.indoorDrivetrainOnly = indoorDrivetrainOnly
        self.backfillPastRides = backfillPastRides
        self.walksWearShoes = walksWearShoes
    }
}

public struct StravaStatus: Codable, Hashable, Sendable {
    public let connected: Bool
    public let lastSyncAt: String?
    public let gearFound: Int
    public let activitiesImported: Int
}

public struct ProfileData: Codable, Hashable, Sendable {
    public let strava: StravaStatus
    public let settings: ProfileSettings
    public let partsBinCount: Int
}

// MARK: Add bike / Add part

/// A wear rule as the server produced it. The app only edits the numbers, never which clocks are on.
public struct Rule: Codable, Hashable, Sendable {
    public var distanceKm: Double?
    public var movingHours: Double?
    public var calendarDays: Int?
    public var notifyAt: Double
}

public struct StarterPart: Codable, Identifiable, Hashable, Sendable {
    public var id: String { name }
    public let templateId: String
    public let category: String
    public let name: String
    public let rule: Rule
}

public enum BikeType: String, Codable, CaseIterable, Identifiable, Sendable, Hashable {
    case road, gravel, mountain, commute, other
    public var id: String { rawValue }
}

public struct AddBikeData: Codable, Hashable, Sendable {
    public let types: [BikeType]
    public let starterSets: [String: [StarterPart]]
    public let stravaGear: [StravaGear]

    public func starter(for type: BikeType) -> [StarterPart] { starterSets[type.rawValue] ?? [] }
}

public enum Clock: String, Codable, CaseIterable, Identifiable, Sendable, Hashable {
    case distance, movingTime = "moving_time", calendar, either
    public var id: String { rawValue }
}

public struct PartTemplate: Codable, Identifiable, Hashable, Sendable {
    public let id: String
    public let category: String
    public let name: String
    public let defaultClock: Clock
    public let rules: [String: Rule]

    public func rule(for clock: Clock) -> Rule? { rules[clock.rawValue] }
}

public struct AddPartData: Codable, Hashable, Sendable {
    public let gearId: String
    public let gearName: String
    public let odometerKm: Double
    public let templates: [PartTemplate]
}

// MARK: Log sheet

public enum LogMode: String, Codable, CaseIterable, Identifiable, Sendable, Hashable {
    case replace, upgrade, service, check
    public var id: String { rawValue }
}

/// Where the clock lands after a replace or reset today: a km / hour figure, or a date.
public struct NextDue: Codable, Hashable, Sendable {
    public let value: Double?
    public let date: String?
    /// km | h | days | date
    public let unit: String
}

public struct WearCheckSpec: Codable, Hashable, Sendable {
    public let unit: String
    public let replaceAt: Double
    public let higherIsWorse: Bool
}

public struct LogData: Codable, Hashable, Sendable {
    public let componentId: String
    public let name: String
    public let category: String
    public let gearId: String
    public let gearName: String
    public let odometerKm: Double
    public let defaultMode: LogMode
    public let nextDue: NextDue?
    public let lastPriceCents: Double?
    public let check: WearCheckSpec?
}

/// The whole preview file (Resources/preview-data.json).
public struct PreviewBundle: Codable, Sendable {
    public let garage: GarageData
    public let bike: BikeData
    public let part: PartDetail
    public let cost: CostData
    public let shoes: ShoesData
    public let service: ServiceData
    public let widget: WidgetData
    public let activity: ActivityData
    public let partsBin: PartsBinData
    public let profile: ProfileData
    public let addBike: AddBikeData
    public let addPart: AddPartData
    public let log: LogData
    public let logService: LogData
}
