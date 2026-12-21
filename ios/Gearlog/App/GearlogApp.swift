import SwiftUI
import GearlogKit

@main
struct GearlogApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @State private var model = AppModel()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                .task { await model.start() }
                .onOpenURL { url in Task { await model.handle(url: url) } }
        }
    }
}

struct RootView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        switch model.phase {
        case .loading:
            ProgressView()
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(Palette.background)
        case .signedOut:
            WelcomeView()
        case .signedIn:
            MainTabs()
        }
    }
}

/// Four tabs as in the mockups. On iOS 26 the system tab bar renders as the floating glass bar.
struct MainTabs: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        TabView(selection: $model.tab) {
            Tab("Garage", systemImage: "house", value: AppTab.garage) {
                NavigationStack(path: $model.garagePath) { GarageView() }
            }
            Tab("Service", systemImage: "wrench.and.screwdriver", value: AppTab.service) {
                NavigationStack { ServiceView() }
            }
            Tab("Activity", systemImage: "waveform.path", value: AppTab.activity) {
                NavigationStack { ActivityView() }
            }
            Tab("Shoes", systemImage: "figure.run", value: AppTab.shoes) {
                NavigationStack { ShoesView() }
            }
        }
        .tint(Palette.primary)
        .sheet(item: $model.replacing) { target in
            ReplaceSheet(target: target)
        }
        .sheet(item: $model.sheet) { sheet in
            switch sheet {
            case .addBike: AddBikeSheet()
            case .addShoe: AddShoeSheet()
            case .addPart(let gearId): AddPartSheet(gearId: gearId)
            case .profile: ProfileSheet()
            }
        }
    }
}
