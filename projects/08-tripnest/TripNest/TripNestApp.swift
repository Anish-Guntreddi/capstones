import SwiftUI
import SwiftData

@main
struct TripNestApp: App {
    var body: some Scene {
        WindowGroup {
            ContentView()
                .modelContainer(for: [Trip.self, Place.self])
        }
    }
}
