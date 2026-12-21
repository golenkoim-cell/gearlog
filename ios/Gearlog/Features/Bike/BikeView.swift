// Mockup: mockups/ios-Bike.dc.html
import SwiftUI
import GearlogKit

struct BikeView: View {
    @Environment(AppModel.self) private var model
    let bikeId: String

    var body: some View {
        Loaded(load: { try await model.repo.bike(id: bikeId) }) { bike in
            BikeContent(bike: bike)
        }
        .background(Palette.background)
        .navigationBarTitleDisplayMode(.inline)
    }
}

struct BikeContent: View {
    @Environment(AppModel.self) private var model
    let bike: BikeData

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                BikeArt(lineWidth: 3)
                    .frame(height: 146)
                    .frame(maxWidth: .infinity)

                VStack(alignment: .leading, spacing: 2) {
                    Text(bike.name).font(.largeTitle.bold())
                    Text("\(bike.type.capitalized) · since \(Fmt.monthYear(bike.since))")
                        .foregroundStyle(Palette.secondary)
                }

                HStack(spacing: 0) {
                    stat(Fmt.km(bike.odometerKm), "km")
                    Rectangle().fill(Palette.separator).frame(width: 1, height: 36)
                    stat(Fmt.km(bike.movingHours), "hours")
                    Rectangle().fill(Palette.separator).frame(width: 1, height: 36)
                    if let perDay = bike.perDayCents {
                        NavigationLink(value: Route.cost(bike.id)) { stat(Fmt.euros(cents: perDay), "per day ›") }
                            .buttonStyle(.plain)
                    } else {
                        stat("—", "per day")
                    }
                }
                .padding(.vertical, 14)
                .background(Palette.card, in: RoundedRectangle(cornerRadius: 22, style: .continuous))

                if bike.parts.isEmpty {
                    ContentUnavailableView {
                        Label("No parts tracked", systemImage: "gearshape.2")
                    } description: {
                        Text("Add the chain, tyres and pads, and rides start ageing them.")
                    } actions: {
                        Button("Add part") { model.sheet = .addPart(gearId: bike.id) }
                            .buttonStyle(.borderedProminent)
                            .tint(Palette.primary)
                    }
                }

                ForEach(bike.groups) { group in
                    VStack(spacing: 6) {
                        GroupLabel(text: group.name)
                        GroupCard {
                            DividedRows(items: group.parts) { part in
                                NavigationLink(value: Route.part(part.id)) {
                                    HStack(spacing: 10) {
                                        VStack(alignment: .leading, spacing: 1) {
                                            Text(part.name).font(.body.weight(.semibold))
                                            Text("\(Fmt.km(part.used)) of \(Fmt.km(part.limit)) \(Fmt.unit(part.unit))")
                                                .font(.footnote).foregroundStyle(Palette.secondary)
                                        }
                                        Spacer()
                                        Text(Fmt.percent(part.progress))
                                            .font(.subheadline.weight(.semibold)).monospacedDigit()
                                            .foregroundStyle(Palette.status(part.status))
                                        Image(systemName: "chevron.right")
                                            .font(.footnote.weight(.semibold))
                                            .foregroundStyle(Palette.wheel)
                                    }
                                    .frame(minHeight: 60)
                                    .contentShape(Rectangle())
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 24)
        }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    model.sheet = .addPart(gearId: bike.id)
                } label: {
                    Image(systemName: "plus")
                }
                .accessibilityLabel("Add part")
            }
            ToolbarItem(placement: .topBarTrailing) {
                // Pick the part; most worn first (the order the server sends).
                if !bike.parts.isEmpty {
                    Menu("Log service") {
                        ForEach(bike.parts.sorted { $0.progress > $1.progress }) { part in
                            Button("\(part.name) · \(Fmt.percent(part.progress))") {
                                model.replacing = ReplaceTarget(id: part.id, name: part.name, gearId: bike.id, gearName: bike.name)
                            }
                        }
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Palette.primary)
                }
            }
        }
    }

    private func stat(_ value: String, _ label: String) -> some View {
        VStack(spacing: 1) {
            Text(value).font(Typeface.numeral(22)).tracking(-0.5)
            Text(label).font(.caption).foregroundStyle(Palette.secondary)
        }
        .frame(maxWidth: .infinity)
    }
}

#Preview("Bike") {
    NavigationStack { BikeView(bikeId: "bike-fray") }
        .environment(AppModel(demo: true))
}
