// REFERENCE SCREEN — mockup: mockups/ios-Part.dc.html. Works for bike parts and shoes alike.
import SwiftUI
import GearlogKit

struct PartView: View {
    @Environment(AppModel.self) private var model
    let componentId: String

    var body: some View {
        Loaded(load: { try await model.repo.part(id: componentId) }) { part in
            PartContent(part: part)
        }
        .background(Palette.background)
        .navigationBarTitleDisplayMode(.inline)
    }
}

struct PartContent: View {
    @Environment(AppModel.self) private var model
    let part: PartDetail

    var body: some View {
        let hero = Fmt.remainingHero(remaining: part.remaining, unit: part.unit)
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                VStack(alignment: .leading, spacing: 4) {
                    Text("\(part.name) · \(part.gearName)")
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(Palette.secondary)
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(hero.value).font(Typeface.numeral(96)).tracking(-4)
                        Text(hero.caption).font(.title2.weight(.semibold)).foregroundStyle(Palette.secondary)
                    }
                    if let due = Fmt.dueLine(part.dueDate, status: part.status) {
                        Text(due).font(.callout.weight(.semibold)).foregroundStyle(Palette.status(part.status))
                    }
                    if let pace = part.paceKmPerWeek, part.unit == .km, part.status != .overdue {
                        Text("At your recent \(Fmt.km(pace)) km a week")
                            .font(.subheadline)
                            .foregroundStyle(Palette.secondary)
                    }
                }

                VStack(spacing: 8) {
                    ProgressView(value: min(part.progress, 1))
                        .tint(part.status.needsAttention ? Palette.status(part.status) : Palette.primary)
                        .accessibilityLabel("\(Fmt.km(part.used)) of \(Fmt.km(part.limit)) \(Fmt.unit(part.unit)) used")
                    HStack {
                        Text("\(Fmt.km(part.used)) \(Fmt.unit(part.unit))")
                        Spacer()
                        Text("\(Fmt.km(part.limit)) \(Fmt.unit(part.unit))")
                    }
                    .font(.footnote)
                    .monospacedDigit()
                    .foregroundStyle(Palette.secondary)
                }

                GroupCard {
                    ValueRow(label: "Installed", value: Fmt.date(part.installedAt))
                    RowDivider()
                    ValueRow(label: "Replace every", value: "\(Fmt.km(part.limit)) \(Fmt.unit(part.unit))")
                    if let check = part.lastCheck {
                        RowDivider()
                        ValueRow(label: "Last wear check", value: "\(Fmt.number(check.value, decimals: 1))% · \(Fmt.shortDay(check.date))")
                    }
                    if let cost = part.costCents {
                        RowDivider()
                        ValueRow(label: "Cost", value: Fmt.euros(cents: cost, decimals: 0))
                    }
                }

                if !part.previous.isEmpty {
                    VStack(spacing: 6) {
                        GroupLabel(text: "Previous \(part.name.lowercased())s")
                        GroupCard {
                            DividedRows(items: part.previous) { life in
                                ValueRow(label: "\(Fmt.monthYear(life.from)) – \(Fmt.monthYear(life.to))", value: "\(Fmt.km(life.km)) km")
                            }
                        }
                    }
                }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 100)
        }
        .safeAreaInset(edge: .bottom) {
            HStack(spacing: 10) {
                Menu {
                    Button("Remind in 50 km") { Task { try? await model.repo.snooze(partId: part.id, km: 50, days: nil) } }
                    Button("Remind in a week") { Task { try? await model.repo.snooze(partId: part.id, km: nil, days: 7) } }
                } label: {
                    Text("Snooze")
                        .font(.headline)
                        .padding(.horizontal, 22)
                        .frame(height: 56)
                        .background(.regularMaterial, in: Capsule())
                }
                Button {
                    model.replacing = ReplaceTarget(id: part.id, name: part.name, gearId: part.gearId, gearName: part.gearName)
                } label: {
                    Text("Replace \(part.name.lowercased())")
                        .font(.headline)
                        .frame(maxWidth: .infinity)
                        .frame(height: 56)
                        .foregroundStyle(Palette.onPrimary)
                        .background(Palette.primary, in: Capsule())
                }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 8)
        }
    }
}

#Preview("Part — chain") {
    NavigationStack { PartView(componentId: "c-chain-3") }
        .environment(AppModel(demo: true))
}
