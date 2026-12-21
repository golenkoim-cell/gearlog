// Mockup: mockups/web/Rides.dc.html, restyled for iOS. Tab 3.
// Inbox: activities without a bike or shoe ("Which bike was this?") — one tap assigns (rides.bike_id, locked).
// Recent: last 30 days with the gear they wore and how many parts they aged. Gear mapping: Strava gear → bike/shoe.
import SwiftUI
import GearlogKit

struct ActivityView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Loaded(load: { try await model.repo.activity() }) { data in
            ActivityContent(data: data)
        }
        .background(Palette.background)
        .navigationTitle("Activity")
    }
}

private struct ActivityContent: View {
    @Environment(AppModel.self) private var model
    let data: ActivityData
    @State private var error: String?

    var body: some View {
        List {
            Section {
                Text(Fmt.lastSync(data.lastSyncAt))
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(Palette.secondary)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets(top: 0, leading: 4, bottom: 0, trailing: 0))
            }

            if !data.inbox.isEmpty {
                Section("Which bike was this?") {
                    ForEach(data.inbox) { item in
                        InboxRow(item: item, choices: data.choices.filter { $0.kind == (item.kind == .ride ? .bike : .shoe) }) { gearId in
                            await assign(item, to: gearId)
                        }
                    }
                }
            }

            Section("Last 30 days") {
                if data.recent.isEmpty {
                    Text("No rides or runs yet. They appear here a minute after Strava has them.")
                        .foregroundStyle(Palette.secondary)
                }
                ForEach(data.recent) { a in
                    HStack(spacing: 10) {
                        VStack(alignment: .leading, spacing: 2) {
                            Text(a.name).font(.body.weight(.semibold))
                            Text("\(Fmt.activityTime(a.startedAt)) · \(Fmt.activityDetail(a))")
                                .font(.footnote).foregroundStyle(Palette.secondary)
                        }
                        Spacer(minLength: 8)
                        Text("\(Fmt.km(a.distanceKm)) km")
                            .font(.subheadline.weight(.semibold)).monospacedDigit()
                    }
                    .frame(minHeight: 50)
                    .accessibilityElement(children: .combine)
                }
            }

            if !data.mappings.isEmpty {
                Section {
                    ForEach(data.mappings) { m in
                        MappingRow(mapping: m, choices: data.choices.filter { $0.kind == m.kind }) { gearId, indoor in
                            await map(m, to: gearId, indoor: indoor)
                        }
                    }
                } header: {
                    Text("Gear mapping")
                } footer: {
                    Text("New activities with this Strava gear land on the chosen bike or pair by themselves.")
                }
            }

            if let error {
                Section { Text(error).foregroundStyle(Palette.over) }
            }
        }
        .scrollContentBackground(.hidden)
    }

    private func assign(_ item: InboxItem, to gearId: String) async {
        let repo = model.repo
        do {
            try await model.write { try await repo.assignActivity(id: item.id, gearId: gearId) }
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func map(_ m: GearMappingRow, to gearId: String?, indoor: Bool) async {
        let repo = model.repo
        do {
            try await model.write { try await repo.mapGear(mappingId: m.id, gearId: gearId, indoor: indoor) }
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// One unassigned activity with a button per bike (or pair); the server's best guess is filled.
private struct InboxRow: View {
    let item: InboxItem
    let choices: [GearChoice]
    let assign: (String) async -> Void
    @State private var busy = false

    var body: some View {
        VStack(alignment: .leading, spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text(item.name).font(.body.weight(.semibold))
                Text(Fmt.inboxLine(item)).font(.footnote).foregroundStyle(Palette.secondary)
            }
            .accessibilityElement(children: .combine)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(choices) { g in
                        let suggested = g.id == item.suggestedGearId
                        Button {
                            Task {
                                busy = true
                                await assign(g.id)
                                busy = false
                            }
                        } label: {
                            Text(g.name)
                                .font(.subheadline.weight(.semibold))
                                .padding(.horizontal, 14)
                                .frame(minHeight: 44)
                                .foregroundStyle(suggested ? Palette.onPrimary : Palette.primary)
                                .background(suggested ? Palette.primary : Palette.separator, in: Capsule())
                        }
                        .buttonStyle(.plain)
                        .disabled(busy)
                        .accessibilityLabel(suggested ? "\(g.name), suggested" : g.name)
                        .accessibilityHint("Assigns this activity")
                    }
                }
            }
        }
        .padding(.vertical, 6)
    }
}

/// Strava gear → bike/pair (or ignore), plus "indoor trainer" for bikes.
private struct MappingRow: View {
    let mapping: GearMappingRow
    let choices: [GearChoice]
    let save: (String?, Bool) async -> Void

    var body: some View {
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text(mapping.name).font(.body.weight(.semibold))
                Text(mapping.indoor ? "Indoor trainer" : (mapping.kind == .shoe ? "Strava shoes" : "Strava bike"))
                    .font(.footnote).foregroundStyle(Palette.secondary)
            }
            Spacer(minLength: 8)
            Menu {
                ForEach(choices) { g in
                    Button(g.name) { Task { await save(g.id, mapping.indoor) } }
                }
                Button("Ignore this gear") { Task { await save(nil, mapping.indoor) } }
                if mapping.kind == .bike {
                    Divider()
                    Button(mapping.indoor ? "Not an indoor trainer" : "This is an indoor trainer") {
                        Task { await save(mapping.gearId, !mapping.indoor) }
                    }
                }
            } label: {
                Text(mapping.gearName ?? "Not mapped")
                    .font(.subheadline)
                    .foregroundStyle(mapping.gearName == nil ? Palette.due : Palette.secondary)
                    .frame(minHeight: 44)
            }
            .accessibilityLabel("\(mapping.name) maps to \(mapping.gearName ?? "nothing")")
        }
    }
}

#Preview("Activity") {
    NavigationStack { ActivityView() }
        .environment(AppModel(demo: true))
}
