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

/// The whole preview file (Resources/preview-data.json).
public struct PreviewBundle: Codable, Sendable {
    public let garage: GarageData
    public let bike: BikeData
    public let part: PartDetail
    public let cost: CostData
    public let shoes: ShoesData
    public let service: ServiceData
    public let widget: WidgetData
}
