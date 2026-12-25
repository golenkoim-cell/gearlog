// Mockup: mockups/ios-Welcome.dc.html — Sign in with Apple first, Strava second, email as fallback.
// Sign in with Apple is postponed (25 Dec 2026): hidden behind `appleSignInEnabled`. Strava and email only for now.
import AuthenticationServices
import SwiftUI
import GearlogKit

struct WelcomeView: View {
    /// Postponed — flip to true to bring back Sign in with Apple (AuthService.completeApple is kept).
    static let appleSignInEnabled = false

    @Environment(AppModel.self) private var model
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.webAuthenticationSession) private var webAuthenticationSession
    @State private var error: String?
    @State private var showEmail = false

    var body: some View {
        VStack(spacing: 0) {
            Spacer(minLength: 60)
            AppMark().frame(width: 96, height: 96)
            Text("Gearlog")
                .font(.system(size: 40, weight: .bold))
                .padding(.top, 28)
            Text("Every part of your bikes and shoes, on the right clock.")
                .font(.body)
                .foregroundStyle(Palette.secondary)
                .multilineTextAlignment(.center)
                .frame(maxWidth: 290)
                .padding(.top, 10)
            Spacer()

            VStack(spacing: 12) {
                if Self.appleSignInEnabled {
                    SignInWithAppleButton(.signIn) { request in
                        model.auth?.prepare(request)
                    } onCompletion: { result in
                        Task { await run { try await model.auth?.completeApple(result) } }
                    }
                    .signInWithAppleButtonStyle(colorScheme == .dark ? .white : .black)
                    .frame(height: 54)
                    .clipShape(RoundedRectangle(cornerRadius: 16, style: .continuous))
                }

                Button {
                    Task { await signInWithStrava() }
                } label: {
                    HStack(spacing: 10) {
                        Circle().fill(Palette.strava).frame(width: 10, height: 10)
                        Text("Continue with Strava")
                    }
                    .font(.headline)
                    .frame(maxWidth: .infinity, minHeight: 54)
                    .overlay(RoundedRectangle(cornerRadius: 16, style: .continuous).stroke(Palette.wheel))
                }
                .foregroundStyle(Palette.primary)

                Button("Use email instead") { showEmail = true }
                    .font(.subheadline)
                    .foregroundStyle(Palette.secondary)
                    .frame(minHeight: 44)

                Text("Strava access is read-only. Rides and runs sync in the background.")
                    .font(.caption)
                    .foregroundStyle(Palette.secondary)
                    .multilineTextAlignment(.center)

                if let error {
                    Text(error).font(.footnote).foregroundStyle(Palette.over).multilineTextAlignment(.center)
                }
            }
        }
        .padding(.horizontal, 28)
        .padding(.bottom, 16)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Palette.card)
        .sheet(isPresented: $showEmail) { EmailSignInSheet() }
    }

    private func signInWithStrava() async {
        guard let auth = model.auth else { return }
        await run {
            let callback = try await webAuthenticationSession.authenticate(
                using: auth.stravaStartURL,
                callbackURLScheme: "gearlog",
                preferredBrowserSession: .ephemeral
            )
            try await auth.completeStrava(callback: callback)
        }
    }

    private func run(_ work: () async throws -> Void) async {
        do {
            try await work()
            error = nil
        } catch let err as ASWebAuthenticationSessionError where err.code == .canceledLogin {
            // User closed the sheet — not an error.
        } catch {
            self.error = error.localizedDescription
        }
    }
}

/// App icon mark: black tile, grey wheels, lime frame.
struct AppMark: View {
    var body: some View {
        RoundedRectangle(cornerRadius: 24, style: .continuous)
            .fill(Color(hex: 0x0B0B0C))
            .overlay(
                ZStack {
                    BikeShape(part: .wheels).stroke(Color(hex: 0x5A5A5E), lineWidth: 4)
                    BikeShape(part: .frame).stroke(Palette.lime, style: StrokeStyle(lineWidth: 4, lineCap: .round, lineJoin: .round))
                }
                .padding(14)
            )
            .shadow(color: .black.opacity(0.18), radius: 15, y: 12)
            .accessibilityHidden(true)
    }
}

struct EmailSignInSheet: View {
    @Environment(AppModel.self) private var model
    @Environment(\.dismiss) private var dismiss
    @State private var email = ""
    @State private var sent = false

    var body: some View {
        NavigationStack {
            Form {
                if sent {
                    Text("Check your inbox — the link opens Gearlog.")
                } else {
                    TextField("Email", text: $email)
                        .keyboardType(.emailAddress)
                        .textContentType(.emailAddress)
                        .textInputAutocapitalization(.never)
                }
            }
            .navigationTitle("Sign in with email")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Close") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Send link") {
                        Task {
                            try? await model.auth?.sendEmailLink(to: email)
                            sent = true
                        }
                    }
                    .disabled(sent || !email.contains("@"))
                }
            }
        }
        .presentationDetents([.medium])
    }
}

#Preview("Welcome") {
    WelcomeView().environment(AppModel(demo: true))
}
