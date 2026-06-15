# KnowFlow — build spec (delegation brief)

An offline-first Android notes app with full-text search. Kotlin + Jetpack Compose + Room (+ FTS).

## Vertical slice 1 (build first, E2E)
Create a note → it appears in the list → full-text search finds it by a word in its body.

## Full v1 scope
1. Notes CRUD (title, body markdown, created/updated timestamps), stored in Room (offline-first).
2. Full-text search via Room FTS4 (an `@Fts4` entity mirroring notes), returning matches ranked,
   with the matching snippet/highlight.
3. Tags/folders for organization; filter by tag.
4. Compose UI: note list, editor, search bar with live results, tag filter. Material 3.
5. (stretch) markdown preview, export to file.

## Architecture
- Kotlin, Jetpack Compose (Material 3), Room with an FTS4 content table synced to the notes
  table via triggers (or Room's `@Fts4(contentEntity=...)`). MVVM: Repository → ViewModel
  (StateFlow) → Compose. Coroutines/Flow for reactive queries.
- Gradle (Kotlin DSL) with the wrapper (`./gradlew`). `compileSdk`/`targetSdk` recent (34/35),
  `minSdk` ~26. Use the installed Android SDK (ANDROID_HOME is set).

## Toolchain notes (this machine)
- JDK 17, Android SDK at `$ANDROID_HOME`, emulator + system images available.
- Build: `./gradlew assembleDebug`. Unit tests on JVM: `./gradlew testDebugUnitTest`.
- Room DAO + FTS tests run on the JVM via **Robolectric** (provides Android SQLite), so the
  FTS search behavior is testable WITHOUT an emulator. Prefer Robolectric for the DAO/FTS/
  repository/ViewModel tests so verification is fast and deterministic.
- An instrumented `connectedAndroidTest` on an emulator is a nice-to-have but optional/heavy.

## Verification gates
- `./gradlew assembleDebug` succeeds (APK builds).
- `./gradlew testDebugUnitTest` passes, including:
  * Room DAO CRUD round-trip (insert → query → update → delete).
  * **FTS search golden test**: seed N notes, assert a query returns exactly the expected note
    ids/snippets (e.g. searching "kotlin" returns the 2 notes containing it, ranked).
  * Repository/ViewModel state logic (search updates results; empty query shows all).
- `./gradlew lint` (Android lint) passes (or only acceptable warnings).
- Report the gradle test summary.

## Security audit focus
SQL injection in FTS queries (use Room parameterized queries / `MATCH` with bound args, never
string-concatenate the search term), no exported components leaking data, no secrets, no
cleartext traffic config issues. Run semgrep over the Kotlin sources.
