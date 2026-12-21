import AuthenticationServices
import CryptoKit
import Foundation
import Supabase

enum AuthError: LocalizedError {
    case apple
    case strava(String)

    var errorDescription: String? {
        switch self {
        case .apple: return "Sign in with Apple didn’t complete."
        case .strava(let reason): return "Strava sign-in failed (\(reason))."
        }
    }
}

/// Three ways in, all ending in a Supabase session:
///  - Sign in with Apple → native credential → auth.signInWithIdToken (Apple provider enabled in Supabase)
///  - Strava → ASWebAuthenticationSession on strava-auth/start?client=ios → gearlog://auth/callback?token_hash=…
///  - Email magic link → gearlog://auth/callback → auth.session(from:)
@MainActor
final class AuthService {
    let client: SupabaseClient
    private var currentNonce: String?

    init(client: SupabaseClient) {
        self.client = client
    }

    /// Emits whether a session exists, now and on every change.
    func sessionChanges() -> AsyncStream<Bool> {
        AsyncStream { continuation in
            let task = Task {
                for await (_, session) in client.auth.authStateChanges {
                    continuation.yield(session != nil)
                }
                continuation.finish()
            }
            continuation.onTermination = { _ in task.cancel() }
        }
    }

    // MARK: Apple

    func prepare(_ request: ASAuthorizationAppleIDRequest) {
        let nonce = Self.randomNonce()
        currentNonce = nonce
        request.requestedScopes = [.fullName, .email]
        request.nonce = Self.sha256(nonce)
    }

    func completeApple(_ result: Result<ASAuthorization, Error>) async throws {
        guard case .success(let authorization) = result,
              let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let tokenData = credential.identityToken,
              let idToken = String(data: tokenData, encoding: .utf8),
              let nonce = currentNonce else { throw AuthError.apple }
        _ = try await client.auth.signInWithIdToken(
            credentials: OpenIDConnectCredentials(provider: .apple, idToken: idToken, nonce: nonce)
        )
    }

    // MARK: Strava

    var stravaStartURL: URL {
        Backend.function("strava-auth/start").appending(queryItems: [URLQueryItem(name: "client", value: "ios")])
    }

    /// Called with the gearlog://auth/callback URL the web session returned.
    func completeStrava(callback: URL) async throws {
        let items = URLComponents(url: callback, resolvingAgainstBaseURL: false)?.queryItems ?? []
        if let error = items.first(where: { $0.name == "error" })?.value { throw AuthError.strava(error) }
        guard let tokenHash = items.first(where: { $0.name == "token_hash" })?.value else {
            throw AuthError.strava("missing token")
        }
        _ = try await client.auth.verifyOTP(tokenHash: tokenHash, type: .magiclink)
    }

    // MARK: Email

    func sendEmailLink(to email: String) async throws {
        try await client.auth.signInWithOTP(email: email, redirectTo: URL(string: "gearlog://auth/callback"))
    }

    func completeEmailLink(_ url: URL) async throws {
        guard url.scheme == "gearlog", url.host == "auth" else { return }
        _ = try await client.auth.session(from: url)
    }

    func signOut() async {
        try? await client.auth.signOut()
    }

    // MARK: Connect Strava (already signed in with Apple or email)

    private struct ConnectStart: Encodable { let client = "ios" }
    private struct ConnectURL: Decodable { let url: URL }

    /// The Strava authorize URL for this user; open it in ASWebAuthenticationSession, which catches gearlog://connect.
    func stravaConnectURL() async throws -> URL {
        let r: ConnectURL = try await client.functions.invoke(
            "strava-oauth/start",
            options: FunctionInvokeOptions(body: ConnectStart())
        )
        return r.url
    }

    /// gearlog://connect?strava=connected | denied | missing_scope | expired | linked_elsewhere | error
    static func connectResult(_ callback: URL) throws {
        let status = URLComponents(url: callback, resolvingAgainstBaseURL: false)?
            .queryItems?.first { $0.name == "strava" }?.value ?? "error"
        if status != "connected" { throw AuthError.strava(status) }
    }

    // MARK: Nonce helpers (Apple requires the SHA-256 of the nonce in the request, the raw nonce for Supabase)

    private static func randomNonce(length: Int = 32) -> String {
        let charset = Array("0123456789ABCDEFGHIJKLMNOPQRSTUVXYZabcdefghijklmnopqrstuvwxyz-._")
        var generator = SystemRandomNumberGenerator()
        return String((0..<length).map { _ in charset.randomElement(using: &generator)! })
    }

    private static func sha256(_ input: String) -> String {
        SHA256.hash(data: Data(input.utf8)).map { String(format: "%02x", $0) }.joined()
    }
}
