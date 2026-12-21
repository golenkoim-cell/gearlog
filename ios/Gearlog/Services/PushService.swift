import Foundation
import Supabase
import UIKit
import UserNotifications

/// APNs registration and notification actions. The server sends category PART_DUE or SHOE_DUE with
/// userInfo { componentId, gearId } (supabase/functions/_shared/push.ts).
@MainActor
final class PushService {
    enum Action {
        static let logReplacement = "LOG_REPLACEMENT"
        static let remindIn50Km = "REMIND_50KM"
        static let retireShoe = "RETIRE_SHOE"
    }

    let client: SupabaseClient

    init(client: SupabaseClient) {
        self.client = client
    }

    static func registerCategories() {
        let log = UNNotificationAction(identifier: Action.logReplacement, title: "Log replacement", options: [.foreground])
        let later = UNNotificationAction(identifier: Action.remindIn50Km, title: "Remind in 50 km", options: [])
        let retire = UNNotificationAction(identifier: Action.retireShoe, title: "Retire pair", options: [.foreground])
        UNUserNotificationCenter.current().setNotificationCategories([
            UNNotificationCategory(identifier: "PART_DUE", actions: [log, later], intentIdentifiers: []),
            UNNotificationCategory(identifier: "SHOE_DUE", actions: [retire, later], intentIdentifiers: []),
        ])
    }

    /// Ask once, at a moment that makes sense (after sign-in; better: after the first part is set up).
    func registerIfAllowed() async {
        let center = UNUserNotificationCenter.current()
        let settings = await center.notificationSettings()
        if settings.authorizationStatus == .notDetermined {
            _ = try? await center.requestAuthorization(options: [.alert, .sound, .badge])
        }
        let updated = await center.notificationSettings()
        guard updated.authorizationStatus == .authorized else { return }
        UIApplication.shared.registerForRemoteNotifications()
    }

    private struct Device: Encodable {
        let user_id: UUID
        let token: String
        let environment: String
        let bundle_id: String
        let last_seen_at: Date
    }

    func save(deviceToken: Data) async {
        let token = deviceToken.map { String(format: "%02x", $0) }.joined()
        guard let userId = try? await client.auth.session.user.id else { return }
        #if DEBUG
        let environment = "sandbox"
        #else
        let environment = "production"
        #endif
        let device = Device(
            user_id: userId,
            token: token,
            environment: environment,
            bundle_id: Bundle.main.bundleIdentifier ?? "",
            last_seen_at: Date()
        )
        _ = try? await client.from("apns_devices").upsert(device, onConflict: "token").execute()
    }
}

final class AppDelegate: NSObject, UIApplicationDelegate, UNUserNotificationCenterDelegate {
    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        UNUserNotificationCenter.current().delegate = self
        PushService.registerCategories()
        return true
    }

    func application(_ application: UIApplication, didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data) {
        Task { @MainActor in await AppModel.shared?.push?.save(deviceToken: deviceToken) }
    }

    func application(_ application: UIApplication, didFailToRegisterForRemoteNotificationsWithError error: Error) {
        print("APNs registration failed: \(error)")
    }

    // Show reminders as banners even while the app is open.
    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        [.banner, .sound, .list]
    }

    func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse
    ) async {
        let info = response.notification.request.content.userInfo
        guard let componentId = info["componentId"] as? String else { return }
        let gearId = info["gearId"] as? String ?? ""
        let action = response.actionIdentifier
        await MainActor.run {
            Task { await AppModel.shared?.handleNotificationAction(action, componentId: componentId, gearId: gearId) }
        }
    }
}
