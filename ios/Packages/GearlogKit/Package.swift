// swift-tools-version: 5.9
// Shared by the app and the widget extension: screen models, formatting, design tokens, preview data.
// No third-party dependencies, so `swift test` runs on a Mac without Xcode project setup.
import PackageDescription

let package = Package(
    name: "GearlogKit",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "GearlogKit", targets: ["GearlogKit"]),
    ],
    targets: [
        .target(name: "GearlogKit", resources: [.process("Resources")]),
        .testTarget(name: "GearlogKitTests", dependencies: ["GearlogKit"]),
    ]
)
