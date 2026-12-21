import Foundation
import Observation
import WidgetKit
import GearlogKit

enum AppTab: Hashable { case garage, service, activity, shoes }

/// Push navigation inside the stacks. Every screen opens others only through these values.
enum Route: Hashable {
    case bike(String)
    case part(String)
    case cost(String)
    case partsBin
}

/// Sheets presented from the tab root. One at a time, `.sheet(item:)` on MainTabs.
enum SheetRoute: Identifiable, Hashable {
    case addBike
    case addShoe
    case addPart(gearId: String)
    case profile

    var id: String {
        switch self {
        case .addBike: return "addBike"
        case .addShoe: return "addShoe"
        case .addPart(let g): return "addPart-\(g)"
        case .profile: return "profile"
        }
    }
}

/// What the Replace sheet is about.
struct ReplaceTarget: Identifiable, Hashable {
    let id: String        // component id
    let name: String
    let gearId: String
    let gearName: String
}

@Observable
@MainActor
final class AppModel {
    enum Phase { case loading, signedOut, signedIn }

    /// Lets the notification delegate reach the model (actions arrive outside SwiftUI).
    static weak var shared: AppModel?

    var phase: Phase = .loading
    var tab: AppTab = .garage
    var garagePath: [Route] = []
    var replacing: ReplaceTarget?
    var sheet: SheetRoute?
    var lastError: String?
    /// Bumped after every successful write; `Loaded` reloads on change.
    var dataVersion = 0

    /// Run a write, then refresh every visible screen and the widget.
    func write(_ action: () async throws -> Void) async throws {
        try await action()
        dataVersion += 1
        await refreshWidget()
    }

    let repo: Repository
    let auth: AuthService?
    let push: PushService?

    /// Demo mode (no SUPABASE_HOST configured): preview data, no sign-in. Lets every screen be built and
    /// checked against the mockups before the backend exists.
    var isDemo: Bool { auth == nil }

    /// demo: true forces preview data (SwiftUI previews, screenshots) even when a backend is configured.
    init(demo: Bool = false) {
        if Backend.isConfigured && !demo {
            let client = Backend.client
            repo = LiveRepository(client: client)
            auth = AuthService(client: client)
            push = PushService(client: client)
        } else {
            repo = PreviewRepository()
            auth = nil
            push = nil
            phase = .signedIn
            openDemoScreen()
        }
        AppModel.shared = self
    }

    /// Demo only: `-screen service|activity|shoes|bike|part|cost|replace` as a launch argument opens that screen,
    /// so every screen can be screenshotted from `simctl launch` without tapping.
    private func openDemoScreen() {
        let args = ProcessInfo.processInfo.arguments
        guard let i = args.firstIndex(of: "-screen"), i + 1 < args.count else { return }
        let fray = PreviewData.bike
        switch args[i + 1] {
        case "serviceTab": tab = .service
        case "activity": tab = .activity
        case "shoes": tab = .shoes
        case "bike": garagePath = [.bike(fray.id)]
        case "part": garagePath = [.part(PreviewData.part.id)]
        case "cost": garagePath = [.cost(fray.id)]
        case "replace":
            replacing = ReplaceTarget(id: PreviewData.part.id, name: PreviewData.part.name, gearId: fray.id, gearName: fray.name)
        case "service":
            let s = PreviewData.logService
            tab = .garage
            replacing = ReplaceTarget(id: s.componentId, name: s.name, gearId: s.gearId, gearName: s.gearName)
        case "bin": garagePath = [.partsBin]
        case "addBike": sheet = .addBike
        case "addShoe": tab = .shoes; sheet = .addShoe
        case "addPart": garagePath = [.bike(fray.id)]; sheet = .addPart(gearId: fray.id)
        case "profile": sheet = .profile
        default: break
        }
    }

    func start() async {
        guard let auth else { return }
        for await signedIn in auth.sessionChanges() {
            phase = signedIn ? .signedIn : .signedOut
            if signedIn { await push?.registerIfAllowed() }
        }
    }

    /// gearlog://… links:
    ///   gearlog://part/<componentId>  — widget tap, opens the part
    ///   gearlog://auth/callback?…     — email magic link (Strava sign-in is caught by ASWebAuthenticationSession)
    func handle(url: URL) async {
        guard url.scheme == "gearlog" else { return }
        if url.host == "part", let id = url.pathComponents.dropFirst().first {
            tab = .garage
            garagePath = [.part(id)]
            return
        }
        do { try await auth?.completeEmailLink(url) } catch { lastError = error.localizedDescription }
    }

    /// Keep the widget in step with what the app just loaded.
    func refreshWidget() async {
        guard let data = try? await repo.widget() else { return }
        WidgetStore.save(data)
        WidgetCenter.shared.reloadAllTimelines()
    }

    // MARK: Notification actions (category PART_DUE / SHOE_DUE, see PushService)

    func handleNotificationAction(_ action: String, componentId: String, gearId: String) async {
        switch action {
        case PushService.Action.remindIn50Km:
            try? await repo.snooze(partId: componentId, km: 50, days: nil)
        case PushService.Action.logReplacement, PushService.Action.retireShoe:
            tab = .garage
            garagePath = [.part(componentId)]
        default:
            tab = .garage
            garagePath = [.part(componentId)]
        }
    }
}
