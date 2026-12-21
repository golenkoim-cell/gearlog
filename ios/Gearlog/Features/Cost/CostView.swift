// REFERENCE SCREEN — mockup: mockups/ios-Cost.dc.html. Rules: docs/05-cost-logic.md (computed on the server).
import Charts
import SwiftUI
import GearlogKit

struct CostView: View {
    @Environment(AppModel.self) private var model
    let gearId: String

    var body: some View {
        Loaded(load: { try await model.repo.cost(gearId: gearId) }) { data in
            CostContent(data: data)
        }
        .background(Palette.background)
        .navigationTitle("Cost of ownership")
        .navigationBarTitleDisplayMode(.inline)
    }
}

struct CostContent: View {
    let data: CostData
    @State private var bikeOnly = false

    private var s: CostSummary { bikeOnly ? data.bikeAndUpgrades : data.all }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(alignment: .firstTextBaseline, spacing: 8) {
                        Text(Fmt.euros(cents: s.perDayCents)).font(Typeface.numeral(72)).tracking(-3)
                        Text("a day").font(.title2.weight(.semibold)).foregroundStyle(Palette.secondary)
                    }
                    if let perKm = s.perKmCents {
                        Text("\(Fmt.euros(cents: perKm)) a km").font(.headline).monospacedDigit()
                    }
                    Text("Day \(s.daysOwned) · \(Fmt.perDayComparison(cents: s.perDayCents))")
                        .font(.subheadline)
                        .foregroundStyle(Palette.secondary)
                }

                Picker("Costs included", selection: $bikeOnly) {
                    Text("All costs").tag(false)
                    Text("Bike + upgrades").tag(true)
                }
                .pickerStyle(.segmented)

                VStack(alignment: .leading, spacing: 8) {
                    HStack(alignment: .firstTextBaseline) {
                        Text("Cost per km").font(.subheadline.weight(.semibold))
                        Spacer()
                        if let ago = s.yearAgo?.perKmCents {
                            Text("a year ago \(Fmt.euros(cents: ago))").font(.footnote).foregroundStyle(Palette.secondary)
                        }
                    }
                    Chart(data.series.filter { $0.perKmCents != nil }) { point in
                        LineMark(
                            x: .value("Month", Fmt.day(point.date) ?? .now),
                            y: .value("€ per km", (point.perKmCents ?? 0) / 100)
                        )
                        .interpolationMethod(.monotone)
                        .foregroundStyle(Palette.primary)
                    }
                    .chartYAxis {
                        AxisMarks(position: .trailing, values: .automatic(desiredCount: 3)) { _ in
                            AxisGridLine().foregroundStyle(Palette.separator)
                            AxisValueLabel(format: .currency(code: "EUR").precision(.fractionLength(0)))
                        }
                    }
                    .chartXAxis {
                        AxisMarks(values: .automatic(desiredCount: 3)) { _ in
                            AxisValueLabel(format: .dateTime.month(.abbreviated).year())
                        }
                    }
                    .frame(height: 140)
                    .accessibilityLabel("Cost per km over time, now \(s.perKmCents.map { Fmt.euros(cents: $0) } ?? "not available")")
                }
                .padding(16)
                .background(Palette.card, in: RoundedRectangle(cornerRadius: 22, style: .continuous))

                GroupCard {
                    ValueRow(label: "Purchase", value: Fmt.euros(cents: s.purchaseCents, decimals: 0))
                    RowDivider()
                    ValueRow(label: "Upgrades", value: Fmt.euros(cents: s.upgradesCents, decimals: 0))
                    if !bikeOnly {
                        RowDivider()
                        ValueRow(label: "Parts & service", value: Fmt.euros(cents: s.wearAndServiceCents, decimals: 0))
                    }
                    if s.salesCents > 0 {
                        RowDivider()
                        ValueRow(label: "Sold parts", value: "−" + Fmt.euros(cents: s.salesCents, decimals: 0))
                    }
                    RowDivider()
                    HStack {
                        Text("Total").fontWeight(.semibold)
                        Spacer()
                        Text(Fmt.euros(cents: s.totalCents, decimals: 0)).fontWeight(.semibold).monospacedDigit()
                    }
                    .frame(minHeight: 50)
                }
            }
            .padding(.horizontal, 20)
            .padding(.bottom, 24)
        }
    }
}

#Preview("Cost") {
    NavigationStack { CostView(gearId: "bike-fray") }
        .environment(AppModel(demo: true))
}
