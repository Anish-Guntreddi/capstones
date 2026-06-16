package com.knowflow.app.data

/** Title/body content of a first-run seed note. */
data class SeedNote(val title: String, val body: String)

/**
 * The canonical first-run seed content — the SINGLE source of truth shared by
 * [com.knowflow.app.data.database.DatabaseCallback] and the FTS golden tests, so
 * the search-count contract below cannot drift between runtime and tests.
 *
 * Search-count contract (asserted in tests):
 *   "kotlin"  -> 1  (Kotlin Coroutines)
 *   "android" -> 3  (Android Architecture, Room Database, Jetpack Compose)
 *   "fts4"    -> 1  (Full-Text Search)
 */
object SeedNotes {
    val NOTES: List<SeedNote> = listOf(
        SeedNote("Kotlin Coroutines", "Kotlin coroutines simplify async programming with suspend functions"),
        SeedNote("Android Architecture", "MVVM with ViewModel and StateFlow keeps UI and logic separated"),
        SeedNote("Room Database", "Room provides an abstraction layer over SQLite for Android"),
        SeedNote("Jetpack Compose", "Compose is a modern declarative UI toolkit for Android"),
        SeedNote("Full-Text Search", "FTS4 in SQLite enables fast full-text search across notes bodies"),
    )
}
