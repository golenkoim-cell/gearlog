import Foundation
import Supabase

/// Supabase connection. Values come from Config/Secrets.xcconfig via Info.plist
/// (SUPABASE_HOST is the bare host, e.g. abcd.supabase.co — xcconfig can't hold "//").
enum Backend {
    static let host = (Bundle.main.object(forInfoDictionaryKey: "SUPABASE_HOST") as? String) ?? ""
    static let anonKey = (Bundle.main.object(forInfoDictionaryKey: "SUPABASE_ANON_KEY") as? String) ?? ""

    static var isConfigured: Bool {
        !host.isEmpty && !anonKey.isEmpty && !host.contains("YOUR_")
    }

    /// Local Supabase (`supabase start`, host 127.0.0.1:54321) is plain http; everything else https.
    static var isLocal: Bool { host.hasPrefix("127.0.0.1") || host.hasPrefix("localhost") }

    static var url: URL { URL(string: "\(isLocal ? "http" : "https")://\(isConfigured ? host : "localhost")")! }

    static let client = SupabaseClient(supabaseURL: url, supabaseKey: anonKey)

    /// Edge function URL, for flows that open in a browser session (Strava sign-in).
    static func function(_ path: String) -> URL {
        url.appending(path: "functions/v1/\(path)")
    }
}
