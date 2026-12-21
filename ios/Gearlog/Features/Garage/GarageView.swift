// REFERENCE SCREEN — mockup: mockups/ios-Garage.dc.html (dark: ios-GarageDark.dc.html).
// Patterns every other screen follows: Loaded {} for data, Route values for navigation,
// Palette/Typeface/Fmt for every colour, number and word, one status cue per row.
import SwiftUI
import GearlogKit

struct GarageView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Loaded(load: { try await model.repo.garage() }) { data in
            GarageContent(data: data)
                .task { await model.refreshWidget() }
        }
        .background(Palette.background)
        .navigationTitle("Garage")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    // TODO(M1): Add bike / add shoes sheet (mockups/web/AddBike.dc.html for fields)
                } label: {
                    Image(systemName: "plus")
                }
                .accessibilityLabel("Add bike or shoes")
            }
        }
        .navigationDestination(for: Route.self) { RouteView(route: $0) }
    }
}

struct GarageContent: View {
    let data: GarageData

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text(Fmt.longDay(data.asOf))
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(Palette.secondary)

                TabView {
                    ForEach(data.bikes) { bike in
                        NavigationLink(value: Route.bike(bike.id)) {
                            BikeHeroCard(bike: bike)
                        }
                        .buttonStyle(.plain)
                        .padding(.bottom, 28) // room for the page dots
                    }
                }
                .tabViewStyle(.page(indexDisplayMode: data.bikes.count > 1 ? .always : .never))
                .indexViewStyle(.page(backgroundDisplayMode: .never))
                .frame(height: 350)

                if !data.upNext.isEmpty {
                    Text("Up next")
                        .font(.title2.bold())
                    GroupCard {
                        DividedRows(items: data.upNext) { item in
                            NavigationLink(value: item.route) {
                                StatusRow(
                                    title: item.name,
                                    subtitle: item.subtitle,
                                    status: Fmt.listStatus(item),
                                    statusColor: Palette.status(item.status)
                                )
                            }
                            .buttonStyle(.plain)
                        }
                    }
                } else {
                    Text("Nothing due. Ride on.")
                        .foregroundStyle(Palette.secondary)
                }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 24)
        }
    }
}

struct BikeHeroCard: View {
    let bike: BikeCard

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack(alignment: .firstTextBaseline) {
                Text(bike.name).font(.headline)
                Spacer()
                Text(bike.type.capitalized).font(.footnote).foregroundStyle(Palette.secondary)
            }
            HStack(alignment: .firstTextBaseline, spacing: 6) {
                Text(Fmt.km(bike.odometerKm))
                    .font(Typeface.numeral(56))
                    .tracking(-2)
                Text("km")
                    .font(.title3.weight(.semibold))
                    .foregroundStyle(Palette.secondary)
            }
            BikeArt()
                .frame(height: 124)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 4)
            RowDivider()
            HStack {
                Text("\(bike.health)% life left in parts")
                    .foregroundStyle(Palette.secondary)
                Spacer()
                if let headline = bike.headline {
                    Text(Fmt.headline(headline))
                        .fontWeight(.semibold)
                        .foregroundStyle(Palette.status(headline.status))
                }
            }
            .font(.subheadline)
            .padding(.top, 10)
        }
        .padding(22)
        .background(Palette.card, in: RoundedRectangle(cornerRadius: 28, style: .continuous))
        .accessibilityElement(children: .combine)
    }
}

/// One place that maps routes to screens.
struct RouteView: View {
    let route: Route

    var body: some View {
        switch route {
        case .bike(let id): BikeView(bikeId: id)
        case .part(let id): PartView(componentId: id)
        case .cost(let id): CostView(gearId: id)
        }
    }
}

#Preview("Garage") {
    NavigationStack { GarageView() }
        .environment(AppModel(demo: true))
}

#Preview("Garage · dark") {
    NavigationStack { GarageView() }
        .environment(AppModel(demo: true))
        .preferredColorScheme(.dark)
}
