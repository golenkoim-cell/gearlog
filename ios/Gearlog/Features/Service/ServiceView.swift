// Mockup: mockups/ios-Service.dc.html — swipe a row for Snooze / Done.
import SwiftUI
import GearlogKit

struct ServiceView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Loaded(load: { try await model.repo.service() }) { data in
            ServiceList(data: data)
        }
        .navigationTitle("Service")
        .navigationDestination(for: Route.self) { RouteView(route: $0) }
    }
}

struct ServiceList: View {
    @Environment(AppModel.self) private var model
    let data: ServiceData

    var body: some View {
        List {
            section("Overdue", data.overdue, color: Palette.over)
            section("This week", data.thisWeek, color: Palette.secondary)
            section("Later", data.later, color: Palette.secondary)
        }
        .listStyle(.insetGrouped)
        .scrollContentBackground(.hidden)
        .background(Palette.background)
        .overlay {
            if data.overdue.isEmpty && data.thisWeek.isEmpty && data.later.isEmpty {
                ContentUnavailableView("All caught up", systemImage: "checkmark.circle", description: Text("Nothing needs service soon."))
            }
        }
    }

    @ViewBuilder
    private func section(_ title: String, _ items: [UpNextItem], color: Color) -> some View {
        if !items.isEmpty {
            Section {
                ForEach(items) { item in
                    NavigationLink(value: item.route) {
                        StatusRow(
                            title: item.kind == .shoe && item.status == .overdue ? "Retire \(item.name)" : item.name,
                            subtitle: dueSubtitle(item),
                            status: Fmt.listStatus(item),
                            statusColor: Palette.status(item.status),
                            minHeight: 52
                        )
                    }
                    .listRowBackground(Palette.card)
                    .swipeActions(edge: .trailing) {
                        Button("Done") {
                            model.replacing = ReplaceTarget(id: item.id, name: item.name, gearId: item.gearId, gearName: item.gearName)
                        }
                        .tint(Palette.primary)
                        Button("Snooze") {
                            Task { try? await model.repo.snooze(partId: item.id, km: nil, days: 7) }
                        }
                        .tint(Palette.secondary)
                    }
                }
            } header: {
                Text(title).foregroundStyle(color)
            }
        }
    }

    private func dueSubtitle(_ item: UpNextItem) -> String {
        guard let due = item.dueDate, item.status != .overdue, item.unit != .days else { return item.subtitle }
        return "\(item.subtitle) · around \(Fmt.shortDay(due))"
    }
}

#Preview("Service") {
    NavigationStack { ServiceView() }
        .environment(AppModel(demo: true))
}
