import SwiftUI
import MapKit

struct TripMapView: View {
    let trip: Trip

    @State private var position: MapCameraPosition = .automatic

    private var annotations: [PlaceAnnotation] {
        trip.places.map {
            PlaceAnnotation(
                id: $0.persistentModelID.hashValue.description,
                name: $0.name,
                coordinate: CLLocationCoordinate2D(latitude: $0.latitude, longitude: $0.longitude)
            )
        }
    }

    var body: some View {
        Map(position: $position) {
            ForEach(annotations) { ann in
                Annotation(ann.name, coordinate: ann.coordinate) {
                    Image(systemName: "mappin.circle.fill")
                        .foregroundStyle(.red)
                        .font(.title)
                }
            }
        }
        .navigationTitle("Map")
        .navigationBarTitleDisplayMode(.inline)
        .onAppear { fitRegion() }
    }

    private func fitRegion() {
        guard !annotations.isEmpty else { return }
        if annotations.count == 1 {
            position = .region(MKCoordinateRegion(
                center: annotations[0].coordinate,
                latitudinalMeters: 5_000,
                longitudinalMeters: 5_000
            ))
            return
        }
        let lats = annotations.map(\.coordinate.latitude)
        let lons = annotations.map(\.coordinate.longitude)
        let minLat = lats.min()!
        let maxLat = lats.max()!
        let minLon = lons.min()!
        let maxLon = lons.max()!
        let center = CLLocationCoordinate2D(
            latitude:  (minLat + maxLat) / 2,
            longitude: (minLon + maxLon) / 2
        )
        let span = MKCoordinateSpan(
            latitudeDelta:  (maxLat - minLat) * 1.4 + 0.01,
            longitudeDelta: (maxLon - minLon) * 1.4 + 0.01
        )
        position = .region(MKCoordinateRegion(center: center, span: span))
    }
}

private struct PlaceAnnotation: Identifiable {
    let id: String
    let name: String
    let coordinate: CLLocationCoordinate2D
}
