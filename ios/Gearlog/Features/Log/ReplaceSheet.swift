// Mockup: mockups/ios-Log.dc.html. Replace and Upgrade are wired to log_part_swap.
// TODO(M1): Service (counter reset for sealant / fork lowers), Check (wear_measurements), receipt scan
// (VisionKit DataScannerViewController → model + price).
import SwiftUI
import GearlogKit

struct ReplaceSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let target: ReplaceTarget

    enum Mode: String, CaseIterable, Identifiable {
        case replace = "Replace", upgrade = "Upgrade", service = "Service", check = "Check"
        var id: String { rawValue }
    }

    @State private var mode: Mode = .replace
    @State private var date = Date()
    @State private var newName = ""
    @State private var price = ""
    @State private var oldGoes: OldPartFate = .scrapped
    @State private var salePrice = ""
    @State private var resetCounter = true
    @State private var saving = false
    @State private var error: String?

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("What did you do", selection: $mode) {
                        ForEach(Mode.allCases) { Text($0.rawValue).tag($0) }
                    }
                    .pickerStyle(.segmented)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
                }

                Section {
                    DatePicker("Date", selection: $date, displayedComponents: .date)
                    LabeledContent("Bike", value: target.gearName)
                }

                if mode == .replace || mode == .upgrade {
                    Section {
                        TextField("New \(target.name.lowercased())", text: $newName)
                        TextField("Cost (€)", text: $price).keyboardType(.decimalPad)
                    }
                    Section {
                        Picker("Old \(target.name.lowercased())", selection: $oldGoes) {
                            ForEach(OldPartFate.allCases) { Text($0.label).tag($0) }
                        }
                        if oldGoes == .sold {
                            TextField("Sold for (€)", text: $salePrice).keyboardType(.decimalPad)
                        }
                        Toggle("Reset wear counter", isOn: $resetCounter).disabled(true) // always on for a new part
                    } footer: {
                        Text(mode == .upgrade
                             ? "Counts as an upgrade in the bike’s cost of ownership."
                             : "Counts as a wear part in the bike’s cost of ownership.")
                    }
                } else {
                    Section {
                        Text(mode == .service ? "Service logging is next (M1)." : "Wear checks are next (M1).")
                            .foregroundStyle(Palette.secondary)
                    }
                }

                if let error {
                    Section { Text(error).foregroundStyle(Palette.over) }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Palette.background)
            .navigationTitle("\(mode.rawValue) \(target.name.lowercased())")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { Task { await save() } }
                        .fontWeight(.semibold)
                        .disabled(saving || !(mode == .replace || mode == .upgrade) || newName.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            }
        }
        .tint(Palette.primary)
    }

    private func cents(_ text: String) -> Int? {
        let normalized = text.replacingOccurrences(of: ",", with: ".").trimmingCharacters(in: .whitespaces)
        guard let value = Double(normalized) else { return nil }
        return Int((value * 100).rounded())
    }

    private func save() async {
        saving = true
        defer { saving = false }
        do {
            try await model.repo.swapPart(PartSwap(
                componentId: target.id,
                gearId: target.gearId,
                action: mode == .upgrade ? .upgraded : .replaced,
                newName: newName,
                priceCents: cents(price),
                oldGoes: oldGoes,
                saleCents: oldGoes == .sold ? cents(salePrice) : nil
            ))
            await model.refreshWidget()
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

#Preview("Replace chain") {
    Text("Part")
        .sheet(isPresented: .constant(true)) {
            ReplaceSheet(target: ReplaceTarget(id: "c-chain-3", name: "Chain", gearId: "bike-fray", gearName: "ENVE Fray"))
        }
        .environment(AppModel(demo: true))
}
