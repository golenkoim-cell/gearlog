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

    func snooze(partId: String, km: Double?, days: Int?) async throws
    func swapPart(_ swap: PartSwap) async throws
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
    }

    private struct RecomputeRequest: Encodable { let bikeId: String }

    func swapPart(_ swap: PartSwap) async throws {
        _ = try await client.rpc(
            "log_part_swap",
            params: SwapParams(
                p_old_component: swap.componentId,
                p_action: swap.action.rawValue,
                p_new_name: swap.newName,
                p_price_cents: swap.priceCents,
                p_old_goes: swap.oldGoes.rawValue,
                p_sale_cents: swap.saleCents
            )
        ).execute()
        try await client.functions.invoke("recompute", options: FunctionInvokeOptions(body: RecomputeRequest(bikeId: swap.gearId)))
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
    func snooze(partId: String, km: Double?, days: Int?) async throws {}
    func swapPart(_ swap: PartSwap) async throws {}
}
