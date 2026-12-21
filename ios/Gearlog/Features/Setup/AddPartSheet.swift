// Mockup: mockups/web/AddComponent.dc.html, restyled. Template → "Track wear by" → limits → remind at → installed.
// Which clocks a choice turns on comes from the server (PartTemplate.rules); the form only edits the numbers.
import SwiftUI
import GearlogKit

struct AddPartSheet: View {
    @Environment(AppModel.self) private var model
    let gearId: String

    var body: some View {
        Loaded(load: { try await model.repo.addPartOptions(gearId: gearId) }) { data in
            AddPartForm(data: data)
        }
        .background(Palette.background)
    }
}

private struct AddPartForm: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    let data: AddPartData

    @State private var templateId: String
    @State private var name: String
    @State private var clock: Clock
    @State private var rule: Rule
    @State private var notifyAt = 0.9
    @State private var installedAt = Date()
    @State private var usedKm = ""
    @State private var saving = false
    @State private var error: String?

    init(data: AddPartData) {
        self.data = data
        let first = data.templates[0]
        _templateId = State(initialValue: first.id)
        _name = State(initialValue: first.name)
        _clock = State(initialValue: first.defaultClock)
        _rule = State(initialValue: first.rule(for: first.defaultClock)!)
    }

    private var template: PartTemplate { data.templates.first { $0.id == templateId } ?? data.templates[0] }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    LabeledContent("On bike", value: data.gearName)
                    Picker("Template", selection: $templateId) {
                        ForEach(data.templates) { Text($0.name).tag($0.id) }
                    }
                    TextField("Name", text: $name).textInputAutocapitalization(.words)
                }

                Section {
                    Picker("Track wear by", selection: $clock) {
                        ForEach(Clock.allCases) { Text(Fmt.clock($0)).tag($0) }
                    }
                    if rule.distanceKm != nil {
                        Stepper(value: kmBinding, in: 100...50_000, step: 100) {
                            LabeledContent("Replace every", value: "\(Fmt.km(rule.distanceKm ?? 0)) km")
                        }
                    }
                    if rule.movingHours != nil {
                        Stepper(value: hoursBinding, in: 5...1_000, step: 5) {
                            LabeledContent("Service every", value: "\(Fmt.number(rule.movingHours ?? 0)) ride hours")
                        }
                    }
                    if rule.calendarDays != nil {
                        Stepper(value: monthsBinding, in: 1...60) {
                            let m = Fmt.daysToMonths(rule.calendarDays ?? 0)
                            LabeledContent(rule.distanceKm != nil ? "or every" : "Every", value: m == 1 ? "1 month" : "\(m) months")
                        }
                    }
                    Picker("Remind me at", selection: $notifyAt) {
                        Text("80%").tag(0.8)
                        Text("90%").tag(0.9)
                    }
                    .pickerStyle(.segmented)
                } header: {
                    Text("Reminder rule")
                } footer: {
                    Text(clock == .either ? "Whichever comes first." : Fmt.interval(rule))
                }

                Section {
                    DatePicker("Installed on", selection: $installedAt, in: ...Date(), displayedComponents: .date)
                    HStack {
                        TextField("Already used (km)", text: $usedKm).keyboardType(.decimalPad)
                        Text("km").foregroundStyle(Palette.secondary)
                    }
                } footer: {
                    Text("For a part that came off another bike or was fitted before you started tracking.")
                }

                if let error {
                    Section { Text(error).foregroundStyle(Palette.over) }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Palette.background)
            .navigationTitle("Add part")
            .navigationBarTitleDisplayMode(.inline)
            .onChange(of: templateId) { _, _ in
                name = template.name
                clock = template.defaultClock
                rule = template.rule(for: clock) ?? rule
            }
            .onChange(of: clock) { _, c in rule = template.rule(for: c) ?? rule }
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

    private var kmBinding: Binding<Double> {
        Binding(get: { rule.distanceKm ?? 0 }, set: { rule.distanceKm = $0 })
    }
    private var hoursBinding: Binding<Double> {
        Binding(get: { rule.movingHours ?? 0 }, set: { rule.movingHours = $0 })
    }
    private var monthsBinding: Binding<Int> {
        Binding(get: { Fmt.daysToMonths(rule.calendarDays ?? 0) }, set: { rule.calendarDays = Fmt.monthsToDays($0) })
    }

    private func save() async {
        saving = true
        defer { saving = false }
        var final = rule
        final.notifyAt = notifyAt
        let part = NewPart(
            gearId: data.gearId,
            category: template.category,
            name: name.trimmingCharacters(in: .whitespaces),
            rule: final,
            installedAt: installedAt,
            usedKm: Double(usedKm.replacingOccurrences(of: ",", with: ".")) ?? 0
        )
        let repo = model.repo
        do {
            try await model.write { try await repo.addPart(part) }
            dismiss()
        } catch {
            self.error = error.localizedDescription
        }
    }
}

#Preview("Add part") {
    Text("Bike")
        .sheet(isPresented: .constant(true)) { AddPartSheet(gearId: "bike-fray") }
        .environment(AppModel(demo: true))
}
