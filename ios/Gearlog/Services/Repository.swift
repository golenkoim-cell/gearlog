import Foundation
import GearlogKit
import Supabase

/// Everything screens read or change. Screens talk to this protocol only.
protocol Repository: Sendable {
    func garage() async throws -> GarageData
    func bike(id: String) async throws -> BikeData
    func part(id: String) async throws -> PartDetail
    func cost(gearId: String) async throws -> CostData
    func shoes() async throws -> ShoesData
    func service() async throws -> ServiceData
    func widget() async throws -> WidgetData

    func activity() async throws -> ActivityData
    func partsBin() async throws -> PartsBinData
    func profile() async throws -> ProfileData
    func addBikeOptions() async throws -> AddBikeData
    func addPartOptions(gearId: String) async throws -> AddPartData
    func log(componentId: String) async throws -> LogData

    func snooze(partId: String, km: Double?, days: Int?) async throws
    func swapPart(_ swap: PartSwap) async throws
    func logService(_ entry: ServiceEntry) async throws
    func createBike(_ bike: NewBike) async throws
    func addPart(_ part: NewPart) async throws
    func createShoe(_ shoe: NewShoe) async throws
    func installFromBin(componentId: String, gearId: String) async throws
    func assignActivity(id: String, gearId: String) async throws
    func mapGear(mappingId: String, gearId: String?, indoor: Bool) async throws
    func updateSettings(_ settings: ProfileSettings) async throws
}

/// Service (counter reset, e.g. sealant top-up) or Check (wear reading) from the Log sheet → log_service.
struct ServiceEntry: Sendable {
    enum Kind: String, Sendable { case serviced, inspected }
    var componentId: String
    var gearId: String
    var kind: Kind
    var date: Date
    var odometerKm: Double?
    var priceCents: Int?
    var reset: Bool
    var reading: Double?
    var unit: String?
    var notes: String?
}

struct NewBike: Sendable {
    enum Odometer: String, Sendable { case strava, history, manual }
    var name: String
    var type: BikeType
    var purchasedAt: Date
    var priceCents: Int?
    var stravaGearId: String?
    var odometer: Odometer
    var odometerKm: Double
    var parts: [StarterPart]
}

struct NewPart: Sendable {
    var gearId: String
    var category: String
    var name: String
    var rule: Rule
    var installedAt: Date
    var usedKm: Double
}

struct NewShoe: Sendable {
    var name: String
    var brand: String?
    var surface: String
    var since: Date
    var priceCents: Int?
    var targetKm: Double
    var startingKm: Double
    var stravaGearId: String?
}

enum OldPartFate: String, CaseIterable, Identifiable, Sendable {
    case bin, sold, scrapped
    var id: String { rawValue }
    var label: String {
        switch self {
        case .bin: return "Parts bin"
        case .sold: return "Sold"
        case .scrapped: return "Scrap"
        }
    }
}

struct PartSwap: Sendable {
    enum Action: String, Sendable { case replaced, upgraded }
    var componentId: String
    var gearId: String
    var action: Action
    var newName: String
    var priceCents: Int?
    var oldGoes: OldPartFate
    var saleCents: Int?
    var date: Date = .now
    var odometerKm: Double?
}

// MARK: - Live (Supabase)

/// Reads go through the `app-data` edge function, which runs the tested domain engine and returns
/// exactly the GearlogKit models. Writes go through RPCs (one transaction each), then `recompute`.
struct LiveRepository: Repository {
    let client: SupabaseClient

    private struct ViewRequest: Encodable {
        let view: String
        let id: String?
    }

    private func view<T: Decodable>(_ name: String, id: String? = nil) async throws -> T {
        try await client.functions.invoke(
            "app-data",
            options: FunctionInvokeOptions(body: ViewRequest(view: name, id: id))
        )
    }

    func garage() async throws -> GarageData { try await view("garage") }
    func bike(id: String) async throws -> BikeData { try await view("bike", id: id) }
    func part(id: String) async throws -> PartDetail { try await view("part", id: id) }
    func cost(gearId: String) async throws -> CostData { try await view("cost", id: gearId) }
    func shoes() async throws -> ShoesData { try await view("shoes") }
    func service() async throws -> ServiceData { try await view("service") }
    func widget() async throws -> WidgetData { try await view("widget") }
    func activity() async throws -> ActivityData { try await view("activity") }
    func partsBin() async throws -> PartsBinData { try await view("partsBin") }
    func profile() async throws -> ProfileData { try await view("profile") }
    func addBikeOptions() async throws -> AddBikeData { try await view("addBike") }
    func addPartOptions(gearId: String) async throws -> AddPartData { try await view("addPart", id: gearId) }
    func log(componentId: String) async throws -> LogData { try await view("log", id: componentId) }

    private struct SnoozeParams: Encodable {
        let p_component: String
        let p_km: Double?
        let p_days: Int?
    }

    func snooze(partId: String, km: Double?, days: Int?) async throws {
        _ = try await client.rpc("snooze_part", params: SnoozeParams(p_component: partId, p_km: km, p_days: days)).execute()
    }

    private struct SwapParams: Encodable {
        let p_old_component: String
        let p_action: String
        let p_new_name: String
        let p_price_cents: Int?
        let p_old_goes: String
        let p_sale_cents: Int?
        let p_at: String
        let p_odometer_km: Double?
    }

    private struct RecomputeRequest: Encodable {
        let bikeId: String
        var importHistory: Bool? = nil
    }

    private func recompute(_ gearId: String, importHistory: Bool = false) async throws {
        try await client.functions.invoke(
            "recompute",
            options: FunctionInvokeOptions(body: RecomputeRequest(bikeId: gearId, importHistory: importHistory ? true : nil))
        )
    }

    private static func iso(_ date: Date) -> String { ISO8601DateFormatter().string(from: date) }
    private static func day(_ date: Date) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.dateFormat = "yyyy-MM-dd"
        return f.string(from: date)
    }

    func swapPart(_ swap: PartSwap) async throws {
        _ = try await client.rpc(
            "log_part_swap",
            params: SwapParams(
                p_old_component: swap.componentId,
                p_action: swap.action.rawValue,
                p_new_name: swap.newName,
                p_price_cents: swap.priceCents,
                p_old_goes: swap.oldGoes.rawValue,
                p_sale_cents: swap.saleCents,
                p_at: Self.iso(swap.date),
                p_odometer_km: swap.odometerKm
            )
        ).execute()
        try await recompute(swap.gearId)
    }

    private struct ServiceParams: Encodable {
        let p_component: String
        let p_action: String
        let p_at: String
        let p_odometer_km: Double?
        let p_price_cents: Int?
        let p_reset: Bool
        let p_reading: Double?
        let p_unit: String
        let p_notes: String?
    }

    func logService(_ e: ServiceEntry) async throws {
        _ = try await client.rpc("log_service", params: ServiceParams(
            p_component: e.componentId, p_action: e.kind.rawValue, p_at: Self.iso(e.date), p_odometer_km: e.odometerKm,
            p_price_cents: e.priceCents, p_reset: e.reset, p_reading: e.reading, p_unit: e.unit ?? "%", p_notes: e.notes
        )).execute()
        try await recompute(e.gearId)
    }

    private struct StarterParam: Encodable {
        let category: String
        let name: String
        let rule_distance_km: Double?
        let rule_moving_hours: Double?
        let rule_calendar_days: Int?
    }

    private struct BikeParams: Encodable {
        let p_name: String
        let p_type: String
        let p_purchased_at: String
        let p_price_cents: Int?
        let p_gear_id: String?
        let p_odometer: String
        let p_odometer_km: Double
        let p_parts: [StarterParam]
    }

    func createBike(_ b: NewBike) async throws {
        let id: String = try await client.rpc("create_bike", params: BikeParams(
            p_name: b.name, p_type: b.type.rawValue, p_purchased_at: Self.day(b.purchasedAt), p_price_cents: b.priceCents,
            p_gear_id: b.stravaGearId, p_odometer: b.odometer.rawValue, p_odometer_km: b.odometerKm,
            p_parts: b.parts.map {
                StarterParam(category: $0.category, name: $0.name, rule_distance_km: $0.rule.distanceKm,
                             rule_moving_hours: $0.rule.movingHours, rule_calendar_days: $0.rule.calendarDays)
            }
        )).execute().value
        try await recompute(id, importHistory: b.odometer == .history)
    }

    private struct PartParams: Encodable {
        let p_bike: String
        let p_category: String
        let p_name: String
        let p_rule_distance_km: Double?
        let p_rule_moving_hours: Double?
        let p_rule_calendar_days: Int?
        let p_notify_at: Double
        let p_installed_at: String
        let p_initial_distance_km: Double
    }

    func addPart(_ p: NewPart) async throws {
        _ = try await client.rpc("add_component", params: PartParams(
            p_bike: p.gearId, p_category: p.category, p_name: p.name, p_rule_distance_km: p.rule.distanceKm,
            p_rule_moving_hours: p.rule.movingHours, p_rule_calendar_days: p.rule.calendarDays, p_notify_at: p.rule.notifyAt,
            p_installed_at: Self.iso(p.installedAt), p_initial_distance_km: p.usedKm
        )).execute()
        try await recompute(p.gearId)
    }

    private struct ShoeParams: Encodable {
        let p_name: String
        let p_retire_at_km: Double
        let p_brand: String?
        let p_surface: String
        let p_since: String
        let p_price_cents: Int?
        let p_starting_km: Double
        let p_strava_gear_id: String?
    }

    func createShoe(_ s: NewShoe) async throws {
        let id: String = try await client.rpc("create_shoe", params: ShoeParams(
            p_name: s.name, p_retire_at_km: s.targetKm, p_brand: s.brand, p_surface: s.surface, p_since: Self.day(s.since),
            p_price_cents: s.priceCents, p_starting_km: s.startingKm, p_strava_gear_id: s.stravaGearId
        )).execute().value
        try await recompute(id)
    }

    private struct BinParams: Encodable {
        let p_component: String
        let p_bike: String
    }

    func installFromBin(componentId: String, gearId: String) async throws {
        _ = try await client.rpc("install_from_bin", params: BinParams(p_component: componentId, p_bike: gearId)).execute()
        try await recompute(gearId)
    }

    private struct RideAssignment: Encodable {
        let bike_id: String
        let bike_locked: Bool
    }

    /// One row, one statement: pick the gear for an inbox activity and lock it against gear reconciliation.
    func assignActivity(id: String, gearId: String) async throws {
        try await client.from("rides").update(RideAssignment(bike_id: gearId, bike_locked: true)).eq("id", value: id).execute()
        try await recompute(gearId)
    }

    private struct MappingUpdate: Encodable {
        let bike_id: String?
        let is_indoor: Bool

        enum CodingKeys: String, CodingKey { case bike_id, is_indoor }

        func encode(to encoder: Encoder) throws {
            var c = encoder.container(keyedBy: CodingKeys.self)
            try c.encode(bike_id, forKey: .bike_id) // explicit null = ignore this gear
            try c.encode(is_indoor, forKey: .is_indoor)
        }
    }

    func mapGear(mappingId: String, gearId: String?, indoor: Bool) async throws {
        try await client.from("gear_mappings").update(MappingUpdate(bike_id: gearId, is_indoor: indoor)).eq("id", value: mappingId).execute()
        if let gearId { try await recompute(gearId) }
    }

    private struct SettingsUpdate: Encodable {
        let indoor_drivetrain_only: Bool
        let backfill_past_rides: Bool
        let walks_wear_shoes: Bool
    }

    func updateSettings(_ s: ProfileSettings) async throws {
        let user = try await client.auth.session.user.id
        try await client.from("profiles").update(SettingsUpdate(
            indoor_drivetrain_only: s.indoorDrivetrainOnly, backfill_past_rides: s.backfillPastRides, walks_wear_shoes: s.walksWearShoes
        )).eq("user_id", value: user).execute()
    }
}

// MARK: - Preview / demo

/// Fixture data from GearlogKit. Every id opens the one fixture screen of its kind.
struct PreviewRepository: Repository {
    func garage() async throws -> GarageData { PreviewData.garage }
    func bike(id: String) async throws -> BikeData { PreviewData.bike }
    func part(id: String) async throws -> PartDetail { PreviewData.part }
    func cost(gearId: String) async throws -> CostData { PreviewData.cost }
    func shoes() async throws -> ShoesData { PreviewData.shoes }
    func service() async throws -> ServiceData { PreviewData.service }
    func widget() async throws -> WidgetData { PreviewData.widget }
    func activity() async throws -> ActivityData { PreviewData.activity }
    func partsBin() async throws -> PartsBinData { PreviewData.partsBin }
    func profile() async throws -> ProfileData { PreviewData.profile }
    func addBikeOptions() async throws -> AddBikeData { PreviewData.addBike }
    func addPartOptions(gearId: String) async throws -> AddPartData { PreviewData.addPart }
    func log(componentId: String) async throws -> LogData {
        componentId == PreviewData.logService.componentId ? PreviewData.logService : PreviewData.log
    }

    // Demo mode saves nothing: the sheets close as if it worked, fixture numbers stay put.
    func snooze(partId: String, km: Double?, days: Int?) async throws {}
    func swapPart(_ swap: PartSwap) async throws {}
    func logService(_ entry: ServiceEntry) async throws {}
    func createBike(_ bike: NewBike) async throws {}
    func addPart(_ part: NewPart) async throws {}
    func createShoe(_ shoe: NewShoe) async throws {}
    func installFromBin(componentId: String, gearId: String) async throws {}
    func assignActivity(id: String, gearId: String) async throws {}
    func mapGear(mappingId: String, gearId: String?, indoor: Bool) async throws {}
    func updateSettings(_ settings: ProfileSettings) async throws {}
}
