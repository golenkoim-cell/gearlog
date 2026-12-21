import SwiftUI
import GearlogKit

/// Loads data for a screen with loading / error / content states and pull to refresh.
/// Reloads whenever `AppModel.dataVersion` bumps (after any write), so screens behind a sheet stay current.
struct Loaded<Value, Content: View>: View {
    @Environment(AppModel.self) private var model
    let load: () async throws -> Value
    @ViewBuilder let content: (Value) -> Content

    @State private var value: Value?
    @State private var error: String?

    var body: some View {
        // ZStack (not Group) so .task/.refreshable attach once to a stable container, not to each state.
        ZStack {
            if let value {
                content(value)
            } else if let error {
                ContentUnavailableView {
                    Label("Couldn’t load", systemImage: "exclamationmark.triangle")
                } description: {
                    Text(error)
                } actions: {
                    Button("Try again") { Task { await reload() } }
                }
            } else {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .task(id: model.dataVersion) { await reload() }
        .refreshable { await reload() }
    }

    private func reload() async {
        do {
            value = try await load()
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// White rounded group (inset grouped list look) for custom rows.
struct GroupCard<Content: View>: View {
    @ViewBuilder var content: Content

    var body: some View {
        VStack(spacing: 0) { content }
            .padding(.horizontal, 18)
            .background(Palette.card, in: RoundedRectangle(cornerRadius: 22, style: .continuous))
    }
}

/// Thin separator between rows inside a GroupCard.
struct RowDivider: View {
    var body: some View {
        Rectangle().fill(Palette.separator).frame(height: 1)
    }
}

/// Small grey label above a group ("Drivetrain", "Previous chains").
struct GroupLabel: View {
    let text: String
    var color: Color = Palette.secondary

    var body: some View {
        Text(text)
            .font(.footnote.weight(.medium))
            .foregroundStyle(color)
            .padding(.leading, 18)
            .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// Title + subtitle on the left, ONE status phrase on the right (the minimal rule).
struct StatusRow: View {
    let title: String
    let subtitle: String
    let status: String
    let statusColor: Color
    var minHeight: CGFloat = 62

    var body: some View {
        HStack(spacing: 10) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title).font(.body.weight(.semibold)).foregroundStyle(Palette.primary)
                Text(subtitle).font(.footnote).foregroundStyle(Palette.secondary)
            }
            Spacer(minLength: 8)
            Text(status)
                .font(.subheadline.weight(.semibold))
                .monospacedDigit()
                .foregroundStyle(statusColor)
        }
        .frame(minHeight: minHeight)
        .contentShape(Rectangle())
        .accessibilityElement(children: .combine)
    }
}

/// Plain key / value row ("Installed — 9 Feb 2026").
struct ValueRow: View {
    let label: String
    let value: String

    var body: some View {
        HStack {
            Text(label).foregroundStyle(Palette.primary)
            Spacer()
            Text(value).foregroundStyle(Palette.secondary).monospacedDigit()
        }
        .frame(minHeight: 50)
        .accessibilityElement(children: .combine)
    }
}

extension UpNextItem {
    var subtitle: String { kind == .shoe ? "Running shoes" : gearName }
    var route: Route { .part(id) }
}

/// Rows separated by dividers, without the last one.
struct DividedRows<Item: Identifiable, Row: View>: View {
    let items: [Item]
    @ViewBuilder let row: (Item) -> Row

    var body: some View {
        ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
            row(item)
            if index < items.count - 1 { RowDivider() }
        }
    }
}
