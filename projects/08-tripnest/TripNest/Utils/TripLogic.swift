import Foundation
import CoreLocation

/// Pure, testable logic — no SwiftUI / SwiftData imports needed at call sites.
enum TripLogic {

    // MARK: - Haversine distance

    /// Returns the great-circle distance in kilometres between two coordinates.
    static func haversineDistance(
        from: CLLocationCoordinate2D,
        to: CLLocationCoordinate2D
    ) -> Double {
        let earthRadiusKm = 6_371.0

        let dLat = (to.latitude  - from.latitude)  * .pi / 180
        let dLon = (to.longitude - from.longitude) * .pi / 180

        let lat1 = from.latitude * .pi / 180
        let lat2 = to.latitude   * .pi / 180

        let a = sin(dLat / 2) * sin(dLat / 2)
              + cos(lat1) * cos(lat2)
              * sin(dLon / 2) * sin(dLon / 2)

        let c = 2 * atan2(sqrt(a), sqrt(1 - a))
        return earthRadiusKm * c
    }

    /// Total trip distance: sum of haversine distances between consecutive places
    /// sorted by (day, order).
    static func totalDistance(places: [Place]) -> Double {
        let sorted = places.sorted {
            $0.day == $1.day ? $0.order < $1.order : $0.day < $1.day
        }
        guard sorted.count >= 2 else { return 0 }

        var total = 0.0
        for i in 0 ..< sorted.count - 1 {
            let a = CLLocationCoordinate2D(latitude: sorted[i].latitude,     longitude: sorted[i].longitude)
            let b = CLLocationCoordinate2D(latitude: sorted[i + 1].latitude, longitude: sorted[i + 1].longitude)
            total += haversineDistance(from: a, to: b)
        }
        return total
    }

    // MARK: - Grouping

    /// Groups places by day, each group sorted by order.
    static func placesByDay(places: [Place]) -> [Int: [Place]] {
        var result: [Int: [Place]] = [:]
        for place in places {
            result[place.day, default: []].append(place)
        }
        for key in result.keys {
            result[key]?.sort { $0.order < $1.order }
        }
        return result
    }

    /// Sorted day keys from a grouped-by-day dictionary.
    static func sortedDays(from grouped: [Int: [Place]]) -> [Int] {
        grouped.keys.sorted()
    }

    // MARK: - Search / filter

    /// Returns places whose name contains the query (case-insensitive).
    static func filterPlaces(_ places: [Place], query: String) -> [Place] {
        guard !query.trimmingCharacters(in: .whitespaces).isEmpty else { return places }
        let lower = query.lowercased()
        return places.filter { $0.name.lowercased().contains(lower) }
    }
}
