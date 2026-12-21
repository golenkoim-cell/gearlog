// Mockup: mockups/web/PartsBin.dc.html. Pushed from Garage and Profile (Route.partsBin).
// On the shelf: Install → pick a bike → install_from_bin (the part keeps its km). Sold & scrapped: history.
import SwiftUI
import GearlogKit

struct PartsBinView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Loaded(load: { try await model.repo.partsBin() }) { data in
            PartsBinContent(data: data)
        }
        .background(Palette.background)
        .navigationTitle("Parts bin")
    }
}

private struct PartsBinContent: View {
    @Environment(AppModel.self) private var model
    let data: PartsBinData
    @State private var error: String?

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                Text("Removed parts keep their kilometres. Put one back on any bike and it picks up where it left off.")
                    .foregroundStyle(Palette.secondary)

                if data.onShelf.isEmpty && data.gone.isEmpty {
                    ContentUnavailableView(
                        "Bin is empty",
                        systemImage: "shippingbox",
                        description: Text("Parts you take off a bike land here when you choose “Parts bin”.")
                    )
                }

                if !data.onShelf.isEmpty {
                    GroupLabel(text: "On the shelf")
                    GroupCard {
                        DividedRows(items: data.onShelf) { part in
                            HStack(spacing: 10) {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(part.name).font(.body.weight(.semibold))
                                    Text(Fmt.binDetail(part)).font(.footnote).foregroundStyle(Palette.secondary)
                                }
                                Spacer(minLength: 8)
                                installMenu(part)
                            }
                            .frame(minHeight: 62)
                        }
                    }
                }

                if !data.gone.isEmpty {
                    GroupLabel(text: "Sold & scrapped")
                    GroupCard {
                        DividedRows(items: data.gone) { part in
                            HStack(spacing: 10) {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(part.name).font(.body.weight(.semibold))
                                    Text(Fmt.goneDetail(part)).font(.footnote).foregroundStyle(Palette.secondary)
                                }
                                Spacer(minLength: 8)
                                if let sale = part.saleCents {
                                    Text("+" + Fmt.euros(cents: sale, decimals: 0))
                                        .font(.subheadline.weight(.semibold)).monospacedDigit()
                                        .accessibilityLabel("Sold for \(Fmt.euros(cents: sale, decimals: 0))")
                                }
                            }
                            .frame(minHeight: 62)
                            .accessibilityElement(children: .combine)
                        }
                    }
                    if data.gone.contains(where: { $0.saleCents != nil }) {
                        Text("Money from a sale comes off that bike’s cost per day and per km.")
                            .font(.footnote).foregroundStyle(Palette.secondary)
                    }
                }

                if let error {
                    Text(error).font(.footnote).foregroundStyle(Palette.over)
                }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 24)
        }
    }

    private func installMenu(_ part: BinPart) -> some View {
        Menu {
            ForEach(data.choices) { bike in
                Button(bike.name) { Task { await install(part, on: bike.id) } }
            }
        } label: {
            Text("Install")
                .font(.subheadline.weight(.semibold))
                .padding(.horizontal, 14)
                .frame(minHeight: 44)
                .background(Palette.separator, in: Capsule())
        }
        .disabled(data.choices.isEmpty)
        .accessibilityLabel("Install \(part.name) on a bike")
    }

    private func install(_ part: BinPart, on gearId: String) async {
        let repo = model.repo
        do {
            try await model.write { try await repo.installFromBin(componentId: part.id, gearId: gearId) }
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }
}

#Preview("Parts bin") {
    NavigationStack { PartsBinView() }
        .environment(AppModel(demo: true))
}
