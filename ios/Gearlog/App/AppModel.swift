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
    var lastError: String?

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
        }
        AppModel.shared = self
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
