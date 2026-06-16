import XCTest
import SwiftData
@testable import TripNest

@MainActor
final class TripNestTests: XCTestCase {

    // MARK: - Helpers

    private func makeContainer() throws -> ModelContainer {
        let config = ModelConfiguration(isStoredInMemoryOnly: true)
        return try ModelContainer(for: Trip.self, Place.self, configurations: config)
    }

    private func makeTrip(in ctx: ModelContext) -> Trip {
        let trip = Trip(
            title: "Japan 2025",
            startDate: Date(),
            endDate: Date().addingTimeInterval(86_400 * 14)
        )
        ctx.insert(trip)
        return trip
    }

    private func makePlace(name: String, lat: Double, lon: Double, day: Int, order: Int, trip: Trip, in ctx: ModelContext) -> Place {
        let place = Place(name: name, latitude: lat, longitude: lon, day: day, order: order, trip: trip)
        ctx.insert(place)
        trip.places.append(place)
        return place
    }

    // MARK: - SwiftData CRUD

    func testInsertAndFetchTrip() throws {
        let container = try makeContainer()
        let ctx = container.mainContext

        let trip = Trip(title: "Test Trip", startDate: Date(), endDate: Date())
        ctx.insert(trip)
        try ctx.save()

        let descriptor = FetchDescriptor<Trip>()
        let fetched = try ctx.fetch(descriptor)
        XCTAssertEqual(fetched.count, 1)
        XCTAssertEqual(fetched[0].title, "Test Trip")
    }

    func testUpdateTrip() throws {
        let container = try makeContainer()
        let ctx = container.mainContext

        let trip = Trip(title: "Old Name", startDate: Date(), endDate: Date())
        ctx.insert(trip)
        try ctx.save()

        trip.title = "New Name"
        try ctx.save()

        let descriptor = FetchDescriptor<Trip>()
        let fetched = try ctx.fetch(descriptor)
        XCTAssertEqual(fetched[0].title, "New Name")
    }

    func testDeleteTrip() throws {
        let container = try makeContainer()
        let ctx = container.mainContext

        let trip = Trip(title: "Delete Me", startDate: Date(), endDate: Date())
        ctx.insert(trip)
        try ctx.save()

        ctx.delete(trip)
        try ctx.save()

        let descriptor = FetchDescriptor<Trip>()
        let fetched = try ctx.fetch(descriptor)
        XCTAssertEqual(fetched.count, 0)
    }

    func testInsertTripWithPlaces() throws {
        let container = try makeContainer()
        let ctx = container.mainContext

        let trip = makeTrip(in: ctx)
        _ = makePlace(name: "Shinjuku", lat: 35.6895, lon: 139.6917, day: 1, order: 1, trip: trip, in: ctx)
        _ = makePlace(name: "Shibuya",  lat: 35.6580, lon: 139.7016, day: 1, order: 2, trip: trip, in: ctx)
        try ctx.save()

        let descriptor = FetchDescriptor<Trip>()
        let fetched = try ctx.fetch(descriptor)
        XCTAssertEqual(fetched[0].places.count, 2)
    }

    // MARK: - Cascade delete

    func testDeletingTripDeletesPlaces() throws {
        let container = try makeContainer()
        let ctx = container.mainContext

        let trip = makeTrip(in: ctx)
        _ = makePlace(name: "Tokyo Tower", lat: 35.6586, lon: 139.7454, day: 1, order: 1, trip: trip, in: ctx)
        _ = makePlace(name: "Asakusa",    lat: 35.7148, lon: 139.7967, day: 2, order: 1, trip: trip, in: ctx)
        try ctx.save()

        ctx.delete(trip)
        try ctx.save()

        let placeDescriptor = FetchDescriptor<Place>()
        let remainingPlaces = try ctx.fetch(placeDescriptor)
        XCTAssertEqual(remainingPlaces.count, 0, "Cascade delete should remove all child places")
    }

    // MARK: - Itinerary grouping

    func testGroupByDay() throws {
        let container = try makeContainer()
        let ctx = container.mainContext

        let trip = makeTrip(in: ctx)
        let p1 = makePlace(name: "A", lat: 0, lon: 0, day: 1, order: 2, trip: trip, in: ctx)
        let p2 = makePlace(name: "B", lat: 0, lon: 0, day: 1, order: 1, trip: trip, in: ctx)
        let p3 = makePlace(name: "C", lat: 0, lon: 0, day: 2, order: 1, trip: trip, in: ctx)

        let grouped = TripLogic.placesByDay(places: trip.places)

        XCTAssertEqual(grouped.keys.count, 2, "Should have 2 days")
        XCTAssertEqual(grouped[1]?.count, 2, "Day 1 should have 2 places")
        XCTAssertEqual(grouped[2]?.count, 1, "Day 2 should have 1 place")

        // Day 1 places sorted by order: B(1) before A(2)
        XCTAssertEqual(grouped[1]?.first?.name, p2.name)
        XCTAssertEqual(grouped[1]?.last?.name,  p1.name)
        XCTAssertEqual(grouped[2]?.first?.name, p3.name)
    }

    func testSortedDays() throws {
        let container = try makeContainer()
        let ctx = container.mainContext

        let trip = makeTrip(in: ctx)
        _ = makePlace(name: "X", lat: 0, lon: 0, day: 3, order: 1, trip: trip, in: ctx)
        _ = makePlace(name: "Y", lat: 0, lon: 0, day: 1, order: 1, trip: trip, in: ctx)
        _ = makePlace(name: "Z", lat: 0, lon: 0, day: 2, order: 1, trip: trip, in: ctx)

        let grouped = TripLogic.placesByDay(places: trip.places)
        let days = TripLogic.sortedDays(from: grouped)
        XCTAssertEqual(days, [1, 2, 3])
    }

    // MARK: - Total distance (haversine)
    //
    // Golden value:
    //   New York (40.7128 N, 74.0060 W) → London (51.5074 N, 0.1278 W)
    //   Hand-computed / well-known: ~5570 km
    //   (WolframAlpha/geocalc gives ~5,570 km great-circle distance)
    //
    // We assert within ±20 km tolerance.

    func testHaversineDistance() {
        let newYork = (lat: 40.7128, lon: -74.0060)
        let london  = (lat: 51.5074, lon: -0.1278)

        let place1 = Place(name: "New York", latitude: newYork.lat, longitude: newYork.lon, day: 1, order: 1)
        let place2 = Place(name: "London",   latitude: london.lat,  longitude: london.lon,  day: 1, order: 2)

        let dist = TripLogic.totalDistance(places: [place1, place2])

        // Expected: ~5570 km  (tolerance ±20 km)
        XCTAssertEqual(dist, 5570.0, accuracy: 20.0,
            "NY→London should be ~5570 km, got \(dist) km")
    }

    func testTotalDistanceWithMultipleLegs() {
        // NY → London → Paris (48.8566 N, 2.3522 E)
        // NY→London ~5570 km, London→Paris ~340 km, total ~5910 km
        let p1 = Place(name: "New York", latitude: 40.7128,  longitude: -74.0060, day: 1, order: 1)
        let p2 = Place(name: "London",   latitude: 51.5074,  longitude: -0.1278,  day: 1, order: 2)
        let p3 = Place(name: "Paris",    latitude: 48.8566,  longitude:  2.3522,  day: 2, order: 1)

        let dist = TripLogic.totalDistance(places: [p1, p2, p3])
        XCTAssertEqual(dist, 5910.0, accuracy: 50.0,
            "NY→London→Paris should be ~5910 km, got \(dist) km")
    }

    func testTotalDistanceSinglePlace() {
        let p = Place(name: "Solo", latitude: 35.0, longitude: 139.0, day: 1, order: 1)
        XCTAssertEqual(TripLogic.totalDistance(places: [p]), 0.0)
    }

    func testTotalDistanceNoPlaces() {
        XCTAssertEqual(TripLogic.totalDistance(places: []), 0.0)
    }

    // MARK: - Search / filter

    func testFilterPlacesMatchingQuery() throws {
        let container = try makeContainer()
        let ctx = container.mainContext

        let trip = makeTrip(in: ctx)
        _ = makePlace(name: "Eiffel Tower",     lat: 48.858, lon: 2.294, day: 1, order: 1, trip: trip, in: ctx)
        _ = makePlace(name: "Louvre Museum",    lat: 48.860, lon: 2.337, day: 1, order: 2, trip: trip, in: ctx)
        _ = makePlace(name: "Notre-Dame",       lat: 48.853, lon: 2.349, day: 2, order: 1, trip: trip, in: ctx)

        let results = TripLogic.filterPlaces(trip.places, query: "louvre")
        XCTAssertEqual(results.count, 1)
        XCTAssertEqual(results[0].name, "Louvre Museum")
    }

    func testFilterPlacesCaseInsensitive() throws {
        let container = try makeContainer()
        let ctx = container.mainContext

        let trip = makeTrip(in: ctx)
        _ = makePlace(name: "Eiffel Tower", lat: 0, lon: 0, day: 1, order: 1, trip: trip, in: ctx)

        let results = TripLogic.filterPlaces(trip.places, query: "EIFFEL")
        XCTAssertEqual(results.count, 1)
    }

    func testFilterPlacesEmptyQueryReturnsAll() throws {
        let container = try makeContainer()
        let ctx = container.mainContext

        let trip = makeTrip(in: ctx)
        _ = makePlace(name: "Place A", lat: 0, lon: 0, day: 1, order: 1, trip: trip, in: ctx)
        _ = makePlace(name: "Place B", lat: 0, lon: 0, day: 1, order: 2, trip: trip, in: ctx)

        let results = TripLogic.filterPlaces(trip.places, query: "")
        XCTAssertEqual(results.count, 2)
    }

    func testFilterPlacesNoMatch() throws {
        let container = try makeContainer()
        let ctx = container.mainContext

        let trip = makeTrip(in: ctx)
        _ = makePlace(name: "Eiffel Tower", lat: 0, lon: 0, day: 1, order: 1, trip: trip, in: ctx)

        let results = TripLogic.filterPlaces(trip.places, query: "colosseum")
        XCTAssertEqual(results.count, 0)
    }
}
