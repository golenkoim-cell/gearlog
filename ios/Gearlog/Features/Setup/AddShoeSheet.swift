// Add a pair (docs/01 Shoes): name, surface, since, price, retire target. The target starts at the rider's learned
// retirement distance (ShoesData.suggestedRetireKm). Picking a Strava pair fills the name and its km so far.
// One call: create_shoe, then recompute.
import SwiftUI
import GearlogKit

struct AddShoeSheet: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Loaded(load: { try await model.repo.shoes() }) { data in
            AddShoeForm(data: data)
        }
        .background(Palette.background)
    }
}

private struct AddShoeForm: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let data: ShoesData

    static let surfaces = ["road", "trail", "track", "mixed"]

    @State private var stravaGearId: String?
    @State private var name = ""
    @State private var brand = ""
    @State private var surface = "road"
    @State private var since = Date()
    @State private var price = ""
    @State private var targetKm: Double
    @State private var saving = false
    @State private var error: String?

    init(data: ShoesData) {
        self.data = data
        _targetKm = State(initialValue: data.suggestedRetireKm)
    }

    private var strava: StravaGear? { data.importable.first { $0.gearId == stravaGearId } }

    var body: some View {
        NavigationStack {
            Form {
                if !data.importable.isEmpty {
                    Section {
                        Picker("From Strava", selection: $stravaGearId) {
                            Text("None").tag(String?.none)
                            ForEach(data.importable) { g in
                                Text("\(g.name) · \(Fmt.km(g.distanceKm)) km").tag(Optional(g.gearId))
                            }
                        }
                        .onChange(of: stravaGearId) { _, _ in if let strava { name = strava.name } }
                    } footer: {
                        if let strava { Text("Starts at \(Fmt.km(strava.distanceKm)) km; new runs add on top.") }
                    }
                }

                Section {
                    TextField("Name", text: $name).textInputAutocapitalization(.words)
                    TextField("Brand (optional)", text: $brand).textInputAutocapitalization(.words)
                    Picker("Surface", selection: $surface) {
                        ForEach(Self.surfaces, id: \.self) { Text($0.capitalized).tag($0) }
                    }
                    DatePicker("In use since", selection: $since, in: ...Date(), displayedComponents: .date)
                    TextField("Price (€, optional)", text: $price).keyboardType(.decimalPad)
                }

                Section {
                    Stepper(value: $targetKm, in: 200...5_000, step: 50) {
                        LabeledContent("Retire at", value: "\(Fmt.km(targetKm)) km")
                    }
                } footer: {
                    Text(data.basedOn >= 3
                         ? "Your usual: about \(Fmt.km(data.suggestedRetireKm)) km, from \(data.basedOn) retired pairs."
                         : "A common starting point. It learns your number as you retire pairs.")
                }

                if let error {
                    Section { Text(error).foregroundStyle(Palette.over) }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Palette.background)
            .navigationTitle("New pair")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Add") { Task { await save() } }
                        .fontWeight(.semibold)
                        .disabled(saving || name.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
        .tint(Palette.primary)
    }

    private func save() async {
        saving = true
        defer { saving = false }
        let trimmedBrand = brand.trimmingCharacters(in: .whitespaces)
        let shoe = NewShoe(
            name: name.trimmingCharacters(in: .whitespaces),
            brand: trimmedBrand.isEmpty ? nil : trimmedBrand,
            surface: surface,
            since: since,
            priceCents: Double(price.replacingOccurrences(of: ",", with: ".")).map { Int(($0 * 100).rounded()) },
            targetKm: targetKm,
            startingKm: strava?.distanceKm ?? 0,
            stravaGearId: stravaGearId
        )
        let repo = model.repo
        do {
            try await model.write { try await repo.createShoe(shoe) }
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

#Preview("Add shoes") {
    Text("Shoes")
        .sheet(isPresented: .constant(true)) { AddShoeSheet() }
        .environment(AppModel(demo: true))
}
