// Mockup: mockups/ios-Shoes.dc.html. Tapping a pair opens PartView with the shoe's wear clock.
import SwiftUI
import GearlogKit

struct ShoesView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Loaded(load: { try await model.repo.shoes() }) { data in
            ShoesContent(data: data)
        }
        .background(Palette.background)
        .navigationTitle("Shoes")
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button {
                    // TODO(M1): Add a pair (name, surface, since, price, target; or import from Strava) → create_shoe RPC
                } label: {
                    Image(systemName: "plus")
                }
                .accessibilityLabel("Add a pair")
            }
        }
        .navigationDestination(for: Route.self) { RouteView(route: $0) }
    }
}

struct ShoesContent: View {
    let data: ShoesData

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                (Text("You retire pairs at about ")
                    + Text("\(Fmt.km(data.suggestedRetireKm)) km").foregroundColor(Palette.primary).fontWeight(.semibold)
                    + Text(data.basedOn >= 3 ? " — the median of \(data.basedOn) retired pairs. New shoes start there." : ". Retire a few pairs and this learns your number."))
                    .foregroundStyle(Palette.secondary)

                GroupCard {
                    DividedRows(items: data.active) { shoe in
                        NavigationLink(value: Route.part(shoe.componentId)) {
                            HStack {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(shoe.name).font(.body.weight(.semibold))
                                    Text(subtitle(shoe)).font(.footnote).foregroundStyle(Palette.secondary)
                                }
                                Spacer()
                                VStack(alignment: .trailing, spacing: 1) {
                                    Text(Fmt.km(shoe.km))
                                        .font(.headline).monospacedDigit()
                                        .foregroundStyle(shoe.status == .overdue ? Palette.over : Palette.primary)
                                    Text("of \(Fmt.km(shoe.targetKm)) km").font(.caption).foregroundStyle(Palette.secondary)
                                }
                            }
                            .frame(minHeight: 68)
                            .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }

                GroupCard {
                    ValueRow(label: "Retired", value: "\(data.retiredCount) pairs · \(Fmt.km(data.retiredKm)) km")
                }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 24)
        }
    }

    private func subtitle(_ shoe: Shoe) -> String {
        let surface = shoe.surface.capitalized
        if shoe.status == .overdue { return "\(surface) · time to retire" }
        if shoe.targetKm != data.suggestedRetireKm { return "\(surface) · own target" }
        return surface
    }
}

#Preview("Shoes") {
    NavigationStack { ShoesView() }
        .environment(AppModel(demo: true))
}
