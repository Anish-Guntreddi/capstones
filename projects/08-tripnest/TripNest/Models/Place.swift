import Foundation
import SwiftData

@Model
final class Place {
    var name: String
    var latitude: Double
    var longitude: Double
    var day: Int
    var order: Int
    var trip: Trip?

    init(
        name: String,
        latitude: Double,
        longitude: Double,
        day: Int,
        order: Int,
        trip: Trip? = nil
    ) {
        self.name = name
        self.latitude = latitude
        self.longitude = longitude
        self.day = day
        self.order = order
        self.trip = trip
    }
}
