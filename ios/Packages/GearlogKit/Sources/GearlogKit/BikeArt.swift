// The line-drawn bike used on cards until the user adds a photo (same geometry as the mockups'
// 340 × 170 SVG). Also used, simplified, in the app icon.
#if canImport(SwiftUI)
import SwiftUI

public struct BikeArt: View {
    var lineWidth: CGFloat

    public init(lineWidth: CGFloat = 3.5) {
        self.lineWidth = lineWidth
    }

    public var body: some View {
        ZStack {
            BikeShape(part: .wheels)
                .stroke(Palette.wheel, style: StrokeStyle(lineWidth: lineWidth))
            BikeShape(part: .frame)
                .stroke(Palette.frame, style: StrokeStyle(lineWidth: lineWidth, lineCap: .round, lineJoin: .round))
            BikeShape(part: .cockpit)
                .stroke(Palette.primary, style: StrokeStyle(lineWidth: lineWidth * 0.85, lineCap: .round, lineJoin: .round))
        }
        .aspectRatio(2, contentMode: .fit)
        .accessibilityHidden(true)
    }
}

public struct BikeShape: Shape {
    public enum Part: Sendable { case wheels, frame, cockpit }
    public let part: Part

    public init(part: Part) {
        self.part = part
    }

    public func path(in rect: CGRect) -> Path {
        var p = Path()
        switch part {
        case .wheels:
            p.addEllipse(in: CGRect(x: 28, y: 60, width: 104, height: 104))
            p.addEllipse(in: CGRect(x: 210, y: 60, width: 104, height: 104))
        case .frame:
            p.move(to: CGPoint(x: 80, y: 112))
            p.addLine(to: CGPoint(x: 162, y: 116))
            p.addLine(to: CGPoint(x: 146, y: 48))
            p.closeSubpath()
            p.move(to: CGPoint(x: 146, y: 48))
            p.addLine(to: CGPoint(x: 234, y: 42))
            p.addLine(to: CGPoint(x: 162, y: 116))
            p.move(to: CGPoint(x: 234, y: 42))
            p.addLine(to: CGPoint(x: 262, y: 112))
        case .cockpit:
            p.move(to: CGPoint(x: 146, y: 48))
            p.addLine(to: CGPoint(x: 141, y: 34))
            p.move(to: CGPoint(x: 128, y: 32))
            p.addLine(to: CGPoint(x: 156, y: 32))
            p.move(to: CGPoint(x: 234, y: 42))
            p.addLine(to: CGPoint(x: 240, y: 28))
            p.addLine(to: CGPoint(x: 256, y: 26))
            p.addCurve(to: CGPoint(x: 256, y: 42), control1: CGPoint(x: 265, y: 27), control2: CGPoint(x: 265, y: 41))
            p.addEllipse(in: CGRect(x: 152, y: 106, width: 20, height: 20))
        }
        let scale = min(rect.width / 340, rect.height / 170)
        let dx = rect.minX + (rect.width - 340 * scale) / 2
        let dy = rect.minY + (rect.height - 170 * scale) / 2
        return p.applying(CGAffineTransform(a: scale, b: 0, c: 0, d: scale, tx: dx, ty: dy))
    }
}
#endif
