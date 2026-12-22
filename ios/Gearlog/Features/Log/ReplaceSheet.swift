// Mockup: mockups/ios-Log.dc.html. One sheet, four modes:
//   Replace / Upgrade → log_part_swap (new part, old part to bin / sold / scrap)
//   Service           → log_service 'serviced' (sealant top-up, fork lowers: same part, counter reset)
//   Check             → log_service 'inspected' with a reading (chain checker %, pad mm); never resets
// Opens on the mode the server picks (LogData.defaultMode). Receipt scan (VisionKit) is M5.
import SwiftUI
import GearlogKit

struct ReplaceSheet: View {
    @Environment(AppModel.self) private var model
    let target: ReplaceTarget

    var body: some View {
        Loaded(load: { try await model.repo.log(componentId: target.id) }) { data in
            LogForm(data: data)
        }
        .background(Palette.background)
    }
}

private struct LogForm: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let data: LogData

    @State private var mode: LogMode
    @State private var date = Date()
    @State private var newName = ""
    @State private var price = ""
    @State private var oldGoes: OldPartFate = .scrapped
    @State private var salePrice = ""
    @State private var resetCounter = true
    @State private var reading = ""
    @State private var notes = ""
    @State private var saving = false
    @State private var error: String?

    init(data: LogData) {
        self.data = data
        _mode = State(initialValue: data.defaultMode)
    }

    private var partName: String { data.name.lowercased() }
    private var modes: [LogMode] { data.check == nil ? [.replace, .upgrade, .service] : LogMode.allCases }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    Picker("What did you do", selection: $mode) {
                        ForEach(modes) { Text(title($0)).tag($0) }
                    }
                    .pickerStyle(.segmented)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
                }

                Section {
                    DatePicker("Date", selection: $date, in: ...Date(), displayedComponents: .date)
                    LabeledContent("Odometer") {
                        Text("\(Fmt.km(data.odometerKm)) km · \(data.gearName)").monospacedDigit()
                    }
                    .accessibilityLabel("Odometer \(Fmt.km(data.odometerKm)) kilometres on the \(data.gearName)")
                }

                switch mode {
                case .replace, .upgrade: swapSections
                case .service: serviceSections
                case .check: checkSections
                }

                if let error {
                    Section { Text(error).foregroundStyle(Palette.over) }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Palette.background)
            .navigationTitle("\(title(mode)) \(partName)")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Cancel") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { Task { await save() } }
                        .fontWeight(.semibold)
                        .disabled(saving || !canSave)
                }
            }
        }
        .tint(Palette.primary)
        .toggleStyle(SwitchToggleStyle(tint: Palette.switchOn))
    }

    // MARK: Sections

    @ViewBuilder private var swapSections: some View {
        Section {
            TextField("New \(partName)", text: $newName)
                .textInputAutocapitalization(.words)
            TextField(data.lastPriceCents.map { "Cost (last time \(Fmt.euros(cents: $0, decimals: 0)))" } ?? "Cost (€)", text: $price)
                .keyboardType(.decimalPad)
        }
        Section {
            Picker("Old \(partName)", selection: $oldGoes) {
                ForEach(OldPartFate.allCases) { Text($0.label).tag($0) }
            }
            if oldGoes == .sold {
                TextField("Sold for (€)", text: $salePrice).keyboardType(.decimalPad)
            }
        } footer: {
            Text(swapFooter)
        }
    }

    @ViewBuilder private var serviceSections: some View {
        Section {
            TextField("Cost (€, optional)", text: $price).keyboardType(.decimalPad)
            Toggle("Reset wear counter", isOn: $resetCounter)
            TextField("Notes", text: $notes, axis: .vertical)
        } footer: {
            Text(resetCounter ? (Fmt.nextDue(data.nextDue) ?? "The wear counter starts again today.")
                              : "Logged without resetting the counter.")
        }
    }

    @ViewBuilder private var checkSections: some View {
        if let check = data.check {
            Section {
                HStack {
                    TextField("Reading", text: $reading).keyboardType(.decimalPad)
                    Text(check.unit).foregroundStyle(Palette.secondary)
                }
                TextField("Notes", text: $notes, axis: .vertical)
            } footer: {
                Text("Replace at \(Fmt.number(check.replaceAt, decimals: check.unit == "%" ? 2 : 1)) \(check.unit). A check doesn’t reset the counter.")
            }
        }
    }

    private var swapFooter: String {
        var lines: [String] = []
        if let next = Fmt.nextDue(data.nextDue) { lines.append(next) }
        let cost = cents(price).map { Fmt.euros(cents: Double($0), decimals: 0) }
        switch (mode, cost) {
        case (.upgrade, let c?): lines.append("\(c) is added to the \(data.gearName)’s upgrades.")
        case (_, let c?): lines.append("\(c) is added to the \(data.gearName)’s running cost.")
        case (.upgrade, nil): lines.append("Counts as an upgrade in the bike’s cost of ownership.")
        default: lines.append("Counts as a wear part in the bike’s cost of ownership.")
        }
        return lines.joined(separator: " ")
    }

    // MARK: Save

    private func title(_ m: LogMode) -> String {
        switch m {
        case .replace: return "Replace"
        case .upgrade: return "Upgrade"
        case .service: return "Service"
        case .check: return "Check"
        }
    }

    private var canSave: Bool {
        switch mode {
        case .replace, .upgrade: return !newName.trimmingCharacters(in: .whitespaces).isEmpty
        case .service: return true
        case .check: return number(reading) != nil
        }
    }

    private func number(_ text: String) -> Double? {
        Double(text.replacingOccurrences(of: ",", with: ".").trimmingCharacters(in: .whitespaces))
    }

    private func cents(_ text: String) -> Int? {
        number(text).map { Int(($0 * 100).rounded()) }
    }

    private func save() async {
        saving = true
        defer { saving = false }
        let repo = model.repo
        let trimmedNotes = notes.trimmingCharacters(in: .whitespacesAndNewlines)
        do {
            try await model.write {
                switch mode {
                case .replace, .upgrade:
                    try await repo.swapPart(PartSwap(
                        componentId: data.componentId,
                        gearId: data.gearId,
                        action: mode == .upgrade ? .upgraded : .replaced,
                        newName: newName.trimmingCharacters(in: .whitespaces),
                        priceCents: cents(price),
                        oldGoes: oldGoes,
                        saleCents: oldGoes == .sold ? cents(salePrice) : nil,
                        date: date,
                        odometerKm: Calendar.current.isDateInToday(date) ? data.odometerKm : nil
                    ))
                case .service, .check:
                    try await repo.logService(ServiceEntry(
                        componentId: data.componentId,
                        gearId: data.gearId,
                        kind: mode == .check ? .inspected : .serviced,
                        date: date,
                        odometerKm: Calendar.current.isDateInToday(date) ? data.odometerKm : nil,
                        priceCents: mode == .service ? cents(price) : nil,
                        reset: mode == .service && resetCounter,
                        reading: mode == .check ? number(reading) : nil,
                        unit: data.check?.unit,
                        notes: trimmedNotes.isEmpty ? nil : trimmedNotes
                    ))
                }
            }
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

#Preview("Service sealant") {
    Text("Part")
        .sheet(isPresented: .constant(true)) {
            ReplaceSheet(target: ReplaceTarget(id: "c-sealant", name: "Tubeless sealant", gearId: "bike-fray", gearName: "ENVE Fray"))
        }
        .environment(AppModel(demo: true))
}
