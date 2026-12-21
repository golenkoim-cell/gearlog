// Design tokens from the iOS mockups (canvas page "iOS app"). Monochrome; colour only for due / over.
// Every colour adapts to light and dark mode. Use these, never literal colours in views.
#if canImport(SwiftUI)
import SwiftUI
#if canImport(UIKit)
import UIKit
#endif

extension Color {
    public init(hex: UInt32) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xFF) / 255,
            green: Double((hex >> 8) & 0xFF) / 255,
            blue: Double(hex & 0xFF) / 255,
            opacity: 1
        )
    }

    static func dynamic(light: UInt32, dark: UInt32) -> Color {
        #if canImport(UIKit)
        return Color(uiColor: UIColor { traits in
            UIColor(Color(hex: traits.userInterfaceStyle == .dark ? dark : light))
        })
        #else
        return Color(hex: light)
        #endif
    }
}

public enum Palette {
    /// Screen background behind grouped cards.
    public static let background = Color.dynamic(light: 0xF4F4F2, dark: 0x000000)
    /// Cards, grouped lists.
    public static let card = Color.dynamic(light: 0xFFFFFF, dark: 0x1C1C1E)
    /// Primary text, filled buttons (with `onPrimary` text).
    public static let primary = Color.dynamic(light: 0x0B0B0C, dark: 0xF5F5F7)
    public static let onPrimary = Color.dynamic(light: 0xFFFFFF, dark: 0x000000)
    /// Secondary text — passes 4.5:1 on both card and background.
    public static let secondary = Color.dynamic(light: 0x6B6B70, dark: 0x98989F)
    public static let separator = Color.dynamic(light: 0xEFEFEC, dark: 0x2C2C2E)
    /// Bike drawing: wheels and frame.
    public static let wheel = Color.dynamic(light: 0xDADAD6, dark: 0x3A3A3C)
    public static let frame = Color.dynamic(light: 0x0B0B0C, dark: 0xD4FF3A)
    /// Switch track when on. Neutral like everything else; in dark a mid grey so the white knob stays visible.
    public static let switchOn = Color.dynamic(light: 0x0B0B0C, dark: 0x8E8E93)
    /// Status — the only colours in the UI.
    public static let due = Color.dynamic(light: 0xA85A00, dark: 0xF0A43A)
    public static let over = Color.dynamic(light: 0xC42B20, dark: 0xFF6B60)
    /// Brand lime: app icon, dark-mode bike frame. Never for text on light backgrounds.
    public static let lime = Color(hex: 0xD4FF3A)
    public static let strava = Color(hex: 0xFC4C02)

    /// Colour for a status phrase. ok and watch stay neutral.
    public static func status(_ status: WearStatus) -> Color {
        switch status {
        case .dueSoon: return due
        case .overdue: return over
        case .ok, .watch: return secondary
        }
    }
}

public enum Typeface {
    /// Big tabular numerals: 8,412 · 60 · €7.47
    public static func numeral(_ size: CGFloat) -> Font {
        .system(size: size, weight: .bold).monospacedDigit()
    }
}
#endif
