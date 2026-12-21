// Run on a Mac: cd ios/Packages/GearlogKit && swift test
import XCTest
@testable import GearlogKit

final class PreviewDataTests: XCTestCase {
    /// Fails when viewmodels.ts and Models.swift drift apart (re-run `npm run previews` after TS changes).
    func testPreviewFileDecodes() {
        let g = PreviewData.garage
        XCTAssertEqual(g.bikes.first?.name, "ENVE Fray")
        XCTAssertEqual(g.bikes.first?.health, 48)
        XCTAssertEqual(PreviewData.part.previous.count, 2)
        XCTAssertEqual(PreviewData.shoes.suggestedRetireKm, 800)
        XCTAssertEqual(PreviewData.bike.groups.first?.name, "Drivetrain")
    }
}

final class FormatTests: XCTestCase {
    func testNumbers() {
        XCTAssertEqual(Fmt.km(8412.000000004), "8,412")
        XCTAssertEqual(Fmt.euros(cents: 747.0942), "€7.47")
        XCTAssertEqual(Fmt.euros(cents: 745600, decimals: 0), "€7,456")
        XCTAssertEqual(Fmt.percent(0.98), "98%")
    }

    func testDates() {
        XCTAssertEqual(Fmt.longDay("2026-12-07"), "Monday, 7 December")
        XCTAssertEqual(Fmt.weekday("2026-12-09T00:00:00Z"), "Wednesday")
        XCTAssertEqual(Fmt.date("2026-02-09"), "9 Feb 2026")
    }

    func testStatusPhrases() {
        let chain = PreviewData.part
        XCTAssertEqual(Fmt.remainingHero(remaining: chain.remaining, unit: chain.unit).value, "60")
        XCTAssertEqual(Fmt.dueLine(chain.dueDate, status: chain.status), "Due around Wednesday, 9 December")

        let upNext = PreviewData.garage.upNext
        XCTAssertEqual(upNext.map(Fmt.listStatus), ["60 km", "22 days over", "Retire"])
        XCTAssertEqual(Fmt.headline(upNext[0]), "Chain in 60 km")
    }
}
