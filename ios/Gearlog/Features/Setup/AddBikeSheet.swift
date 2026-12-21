// Mockup: mockups/web/AddBike.dc.html, restyled as a native Form sheet.
// Name, type, purchase (price + date, starts cost per day/km), odometer (Strava gear total, ride history, or by hand),
// starter parts for the type (server-provided rules; untick any). One call: create_bike, then recompute.
import SwiftUI
import GearlogKit

struct AddBikeSheet: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Loaded(load: { try await model.repo.addBikeOptions() }) { data in
            AddBikeForm(data: data)
        }
        .background(Palette.background)
    }
}

private struct AddBikeForm: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let data: AddBikeData

    @State private var name = ""
    @State private var type: BikeType = .gravel
    @State private var price = ""
    @State private var purchasedAt = Date()
    @State private var stravaGearId: String?
    @State private var odometer: NewBike.Odometer = .manual
    @State private var odometerKm = ""
    @State private var unticked: Set<String> = []
    @State private var saving = false
    @State private var error: String?

    private var starter: [StarterPart] { data.starter(for: type) }
    private var chosenParts: [StarterPart] { starter.filter { !unticked.contains($0.name) } }
    private var stravaGear: StravaGear? { data.stravaGear.first { $0.gearId == stravaGearId } }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Name", text: $name).textInputAutocapitalization(.words)
                    Picker("Type", selection: $type) {
                        ForEach(data.types) { Text(Fmt.bikeType($0)).tag($0) }
                    }
                }

                Section {
                    TextField("Price paid (€)", text: $price).keyboardType(.decimalPad)
                    DatePicker("Date bought", selection: $purchasedAt, in: ...Date(), displayedComponents: .date)
                } header: {
                    Text("Purchase")
                } footer: {
                    Text("Starts your cost per day and per km.")
                }

                Section {
                    if !data.stravaGear.isEmpty {
                        Picker("Strava gear", selection: $stravaGearId) {
                            Text("None").tag(String?.none)
                            ForEach(data.stravaGear) { g in
                                Text("\(g.name) · \(Fmt.km(g.distanceKm)) km").tag(Optional(g.gearId))
                            }
                        }
                        .onChange(of: stravaGearId) { _, id in
                            if let g = data.stravaGear.first(where: { $0.gearId == id }) {
                                if name.isEmpty { name = g.name }
                                odometer = .strava
                            } else if odometer == .strava {
                                odometer = .manual
                            }
                        }
                    }
                    Picker("Odometer", selection: $odometer) {
                        if stravaGear != nil { Text("From Strava").tag(NewBike.Odometer.strava) }
                        Text("Import ride history").tag(NewBike.Odometer.history)
                        Text("Enter by hand").tag(NewBike.Odometer.manual)
                    }
                    if odometer == .manual {
                        HStack {
                            TextField("Km on the bike today", text: $odometerKm).keyboardType(.decimalPad)
                            Text("km").foregroundStyle(Palette.secondary)
                        }
                    }
                } header: {
                    Text("Rides")
                } footer: {
                    Text(odometerFooter)
                }

                Section {
                    ForEach(starter) { part in
                        Toggle(isOn: binding(for: part)) {
                            VStack(alignment: .leading, spacing: 2) {
                                Text(part.name)
                                Text(Fmt.interval(part.rule)).font(.footnote).foregroundStyle(Palette.secondary)
                            }
                        }
                    }
                } header: {
                    Text("Starter parts · \(chosenParts.count) added")
                } footer: {
                    Text("Starting points, not manufacturer specs. Tune each part’s rule later.")
                }

                if let error {
                    Section { Text(error).foregroundStyle(Palette.over) }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Palette.background)
            .navigationTitle("New bike")
            .navigationBarTitleDisplayMode(.inline)
            .onChange(of: type) { _, _ in unticked = [] }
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
        .toggleStyle(SwitchToggleStyle(tint: Palette.switchOn))
    }

    private var odometerFooter: String {
        switch odometer {
        case .strava: return stravaGear.map { "Starts at \(Fmt.km($0.distanceKm)) km from Strava; new rides add on top." } ?? ""
        case .history: return "Imports your Strava rides since the purchase date and ages parts from them."
        case .manual: return "New rides add on top of this number."
        }
    }

    private func binding(for part: StarterPart) -> Binding<Bool> {
        Binding(
            get: { !unticked.contains(part.name) },
            set: { on in if on { unticked.remove(part.name) } else { unticked.insert(part.name) } }
        )
    }

    private func number(_ text: String) -> Double? {
        Double(text.replacingOccurrences(of: ",", with: ".").trimmingCharacters(in: .whitespaces))
    }

    private func save() async {
        saving = true
        defer { saving = false }
        let bike = NewBike(
            name: name.trimmingCharacters(in: .whitespaces),
            type: type,
            purchasedAt: purchasedAt,
            priceCents: number(price).map { Int(($0 * 100).rounded()) },
            stravaGearId: stravaGearId,
            odometer: odometer,
            odometerKm: odometer == .manual ? (number(odometerKm) ?? 0) : 0,
            parts: chosenParts
        )
        let repo = model.repo
        do {
            try await model.write { try await repo.createBike(bike) }
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

#Preview("Add bike") {
    Text("Garage")
        .sheet(isPresented: .constant(true)) { AddBikeSheet() }
        .environment(AppModel(demo: true))
}
