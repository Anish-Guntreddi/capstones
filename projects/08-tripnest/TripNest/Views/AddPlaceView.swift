import SwiftUI
import SwiftData

struct AddPlaceView: View {
    @Environment(\.modelContext) private var modelContext
    @Environment(\.dismiss) private var dismiss

    let trip: Trip

    @State private var name = ""
    @State private var latText = ""
    @State private var lonText = ""
    @State private var day = 1
    @State private var order = 1

    var body: some View {
        NavigationStack {
            Form {
                Section("Place") {
                    TextField("Name", text: $name)
                    TextField("Latitude",  text: $latText)
                        .keyboardType(.numbersAndPunctuation)
                    TextField("Longitude", text: $lonText)
                        .keyboardType(.numbersAndPunctuation)
                }
                Section("Itinerary") {
                    Stepper("Day \(day)",   value: $day,   in: 1...30)
                    Stepper("Order \(order)", value: $order, in: 1...100)
                }
            }
            .navigationTitle("Add Place")
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") { save() }
                        .disabled(!canSave)
                }
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { dismiss() }
                }
            }
        }
    }

    private var canSave: Bool {
        !name.trimmingCharacters(in: .whitespaces).isEmpty
        && Double(latText) != nil
        && Double(lonText) != nil
    }

    private func save() {
        guard let lat = Double(latText), let lon = Double(lonText) else { return }
        let place = Place(name: name, latitude: lat, longitude: lon, day: day, order: order, trip: trip)
        modelContext.insert(place)
        trip.places.append(place)
        dismiss()
    }
}
