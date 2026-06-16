import SwiftUI
import SwiftData

struct TripDetailView: View {
    @Bindable var trip: Trip
    @Environment(\.modelContext) private var modelContext

    @State private var showingAddPlace = false
    @State private var searchText = ""

    private var grouped: [Int: [Place]] {
        let filtered = TripLogic.filterPlaces(trip.places, query: searchText)
        return TripLogic.placesByDay(places: filtered)
    }

    private var sortedDays: [Int] {
        TripLogic.sortedDays(from: grouped)
    }

    var body: some View {
        List {
            Section {
                if !trip.notes.isEmpty {
                    Text(trip.notes)
                        .foregroundStyle(.secondary)
                }
                let dist = TripLogic.totalDistance(places: trip.places)
                if dist > 0 {
                    Label(String(format: "%.1f km total", dist), systemImage: "figure.walk")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }

            ForEach(sortedDays, id: \.self) { day in
                Section("Day \(day)") {
                    ForEach(grouped[day] ?? [], id: \.persistentModelID) { place in
                        PlaceRow(place: place)
                    }
                    .onDelete { offsets in deletePlaces(day: day, offsets: offsets) }
                }
            }
        }
        .searchable(text: $searchText, prompt: "Search places")
        .navigationTitle(trip.title)
        .navigationBarTitleDisplayMode(.large)
        .toolbar {
            ToolbarItemGroup(placement: .navigationBarTrailing) {
                NavigationLink(destination: TripMapView(trip: trip)) {
                    Image(systemName: "map")
                }
                Button {
                    showingAddPlace = true
                } label: {
                    Image(systemName: "plus")
                }
            }
        }
        .sheet(isPresented: $showingAddPlace) {
            AddPlaceView(trip: trip)
        }
    }

    private func deletePlaces(day: Int, offsets: IndexSet) {
        let dayPlaces = grouped[day] ?? []
        for i in offsets {
            modelContext.delete(dayPlaces[i])
        }
    }
}

private struct PlaceRow: View {
    let place: Place

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(place.name).font(.body)
            Text(String(format: "%.4f, %.4f", place.latitude, place.longitude))
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
    }
}
