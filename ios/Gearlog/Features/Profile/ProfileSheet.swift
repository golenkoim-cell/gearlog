// Mockup: mockups/web/Connect.dc.html, as a sheet from the Garage avatar.
// Strava connection (connect via strava-oauth for Apple/email accounts), last sync, how rides count, parts bin,
// sign out. Account deletion lands here in M5 (App Review requirement).
import AuthenticationServices
import SwiftUI
import GearlogKit

struct ProfileSheet: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        Loaded(load: { try await model.repo.profile() }) { data in
            ProfileForm(data: data)
        }
        .background(Palette.background)
    }
}

private struct ProfileForm: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @Environment(\.webAuthenticationSession) private var webAuthenticationSession
    let data: ProfileData

    @State private var settings: ProfileSettings
    @State private var busy = false
    @State private var error: String?

    init(data: ProfileData) {
        self.data = data
        _settings = State(initialValue: data.settings)
    }

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack(spacing: 12) {
                        Circle().fill(Palette.strava).frame(width: 12, height: 12).accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("Strava").font(.body.weight(.semibold))
                            Text(stravaLine).font(.footnote).foregroundStyle(Palette.secondary)
                        }
                        Spacer()
                        if data.strava.connected {
                            Text("Connected").font(.subheadline).foregroundStyle(Palette.secondary)
                        } else {
                            Button("Connect") { Task { await connectStrava() } }
                                .fontWeight(.semibold)
                                .disabled(busy || model.isDemo)
                        }
                    }
                    .frame(minHeight: 50)
                    .accessibilityElement(children: .combine)
                } header: {
                    Text("Connections")
                } footer: {
                    Text("Read-only. Gearlog never posts to Strava.")
                }

                Section {
                    Toggle(isOn: $settings.indoorDrivetrainOnly) {
                        label("Indoor rides wear drivetrain only", "Trainer km skip tyres, brakes and sealant")
                    }
                    Toggle(isOn: $settings.walksWearShoes) {
                        label("Walks and hikes wear shoes", "Count them toward a pair’s km")
                    }
                    Toggle(isOn: $settings.backfillPastRides) {
                        label("Backfill past rides", "Age parts from their install date")
                    }
                } header: {
                    Text("How activities count")
                }
                .onChange(of: settings) { _, new in Task { await save(new) } }

                Section {
                    Button {
                        dismiss()
                        model.tab = .garage
                        model.garagePath = [.partsBin]
                    } label: {
                        LabeledContent("Parts bin", value: "\(data.partsBinCount)")
                    }
                    .foregroundStyle(Palette.primary)
                }

                if model.auth != nil {
                    Section {
                        Button("Sign out", role: .destructive) {
                            Task {
                                await model.auth?.signOut()
                                dismiss()
                            }
                        }
                    }
                } else {
                    Section {
                        Text("Demo mode: fixture data, nothing is saved. Add Secrets.xcconfig to use your account.")
                            .font(.footnote).foregroundStyle(Palette.secondary)
                    }
                }

                if let error {
                    Section { Text(error).foregroundStyle(Palette.over) }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Palette.background)
            .navigationTitle("Profile")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() }.fontWeight(.semibold) }
            }
        }
        .tint(Palette.primary)
        .toggleStyle(SwitchToggleStyle(tint: Palette.switchOn))
    }

    private var stravaLine: String {
        guard data.strava.connected else { return "Rides and runs age your parts automatically" }
        return "\(data.strava.gearFound) gear · \(Fmt.km(Double(data.strava.activitiesImported))) activities · \(Fmt.lastSync(data.strava.lastSyncAt))"
    }

    private func label(_ title: String, _ detail: String) -> some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title)
            Text(detail).font(.footnote).foregroundStyle(Palette.secondary)
        }
    }

    private func save(_ s: ProfileSettings) async {
        let repo = model.repo
        do {
            try await model.write { try await repo.updateSettings(s) }
            error = nil
        } catch {
            self.error = error.localizedDescription
        }
    }

    private func connectStrava() async {
        guard let auth = model.auth else { return }
        busy = true
        defer { busy = false }
        do {
            let url = try await auth.stravaConnectURL()
            let callback = try await webAuthenticationSession.authenticate(
                using: url, callbackURLScheme: "gearlog", preferredBrowserSession: .ephemeral
            )
            try AuthService.connectResult(callback)
            model.dataVersion += 1
            error = nil
        } catch let err as ASWebAuthenticationSessionError where err.code == .canceledLogin {
            // closed the sheet
        } catch {
            self.error = error.localizedDescription
        }
    }
}

#Preview("Profile") {
    Text("Garage")
        .sheet(isPresented: .constant(true)) { ProfileSheet() }
        .environment(AppModel(demo: true))
}
