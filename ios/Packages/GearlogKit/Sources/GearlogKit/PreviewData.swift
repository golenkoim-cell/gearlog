// Preview data for SwiftUI previews, demo mode (no backend configured) and the widget gallery.
// Generated from the fixtures by the same builders the server uses: `npm run previews` at the repo root.
import Foundation

public enum PreviewData {
    public static let bundle: PreviewBundle = {
        guard let url = Bundle.module.url(forResource: "preview-data", withExtension: "json"),
              let data = try? Data(contentsOf: url) else {
            fatalError("preview-data.json missing — run `npm run previews` at the repo root")
        }
        do {
            return try JSONDecoder().decode(PreviewBundle.self, from: data)
        } catch {
            fatalError("preview-data.json does not match Models.swift: \(error)")
        }
    }()

    public static var garage: GarageData { bundle.garage }
    public static var bike: BikeData { bundle.bike }
    public static var part: PartDetail { bundle.part }
    public static var cost: CostData { bundle.cost }
    public static var shoes: ShoesData { bundle.shoes }
    public static var service: ServiceData { bundle.service }
    public static var widget: WidgetData { bundle.widget }
    public static var activity: ActivityData { bundle.activity }
    public static var partsBin: PartsBinData { bundle.partsBin }
    public static var profile: ProfileData { bundle.profile }
    public static var addBike: AddBikeData { bundle.addBike }
    public static var addPart: AddPartData { bundle.addPart }
    public static var log: LogData { bundle.log }
    public static var logService: LogData { bundle.logService }
}
