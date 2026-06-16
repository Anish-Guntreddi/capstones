# TripNest — build spec (delegation brief)

An offline-first iOS trip planner: trips with places/itinerary, shown on a MapKit map, persisted
locally with SwiftData. Swift + SwiftUI + SwiftData + MapKit.

## Vertical slice 1 (build first, E2E)
Create a trip → it appears in the trip list → add a place to the trip → the place shows on the map.

## Full v1 scope
1. SwiftData models: `Trip` (title, startDate, endDate, notes) and `Place` (name, latitude,
   longitude, day, order) with a relationship Trip ⟷ [Place]. Offline-first (local store).
2. Trip list + trip detail (itinerary grouped by day, reorderable).
3. MapKit map showing a trip's places (annotations), region fit to the places.
4. Add/edit place (name + coordinate), assign to a day.
5. Distance/util logic: total trip distance, places-per-day, simple search/filter of places.

## Toolchain (confirmed available on this machine)
- Xcode 26.2, Swift 6.2, iPhone 16 Pro simulator available. `xcodegen` 2.45.4 is installed.
- Generate the Xcode project from a `project.yml` via `xcodegen generate` (CLI-friendly), with an
  app target (iOS 17+ for SwiftData) and a unit-test target.
- Build/test from CLI:
  * `xcodebuild build -scheme TripNest -destination 'platform=iOS Simulator,name=iPhone 16 Pro'`
  * `xcodebuild test -scheme TripNest -destination 'platform=iOS Simulator,name=iPhone 16 Pro'`
- Keep pure model/util logic separable so it's unit-testable without UI.

## Verification gates (run, capture, report)
- `xcodegen generate` produces `TripNest.xcodeproj`.
- `xcodebuild build ...` for the iPhone 16 Pro simulator SUCCEEDS (report `** BUILD SUCCEEDED **`).
- `xcodebuild test ...` runs the unit tests on the simulator and they PASS, including:
  * SwiftData CRUD: insert a Trip + Places into an in-memory ModelContainer, fetch, update, delete.
  * Relationship integrity: deleting a Trip cascades / handles its Places per the chosen rule.
  * Itinerary logic: places grouped by day in the right order; total-distance computation against
    a hand-computed golden value (e.g. two known coordinates → known distance within tolerance).
  * Search/filter returns the expected places.
  Report the test summary (tests passed).
- Use an in-memory `ModelContainer(isStoredInMemoryOnly: true)` for tests so they're deterministic.

## Security / quality focus
No secrets/API keys committed (MapKit needs none for basic annotations). No force-unwraps on
untrusted data paths. `xcuserdata/`, `*.xcworkspace/xcshareddata/`, build output gitignored
(repo root .gitignore covers these). Generated `.xcodeproj` may be committed or regenerated from
project.yml — document which.
