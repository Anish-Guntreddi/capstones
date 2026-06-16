import Foundation
import SwiftData

@Model
final class Trip {
    var title: String
    var startDate: Date
    var endDate: Date
    var notes: String

    @Relationship(deleteRule: .cascade, inverse: \Place.trip)
    var places: [Place]

    init(
        title: String,
        startDate: Date,
        endDate: Date,
        notes: String = "",
        places: [Place] = []
    ) {
        self.title = title
        self.startDate = startDate
        self.endDate = endDate
        self.notes = notes
        self.places = places
    }
}
