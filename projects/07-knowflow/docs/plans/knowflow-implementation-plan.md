# Work Plan: KnowFlow — Offline-First Android Notes App with Full-Text Search

Created Date: 2026-06-15
Type: feature
Estimated Duration: 5–7 days
Estimated Impact: ~40 files (new project from scratch)
Related Issue/PR: N/A

## Related Documents

- Spec: `/Users/anishguntreddi/Documents/capstones/docs/specs/07-knowflow.md`
- Design Doc: N/A (spec serves as sole requirements source)
- ADR: N/A

## Objective

Build KnowFlow: a fully offline-first Android notes application with CRUD, full-text search via
Room FTS4, tag filtering, and a Material 3 Compose UI. The project is created from scratch under
`/Users/anishguntreddi/Documents/capstones/projects/07-knowflow/`.

All three verification gates must pass before the project is considered complete:
1. `./gradlew assembleDebug` — builds a debug APK without errors
2. `./gradlew testDebugUnitTest` — all JVM unit tests (Robolectric) pass
3. `./gradlew lint` — no lint errors

## Background

No existing code. This is a greenfield Android project. The implementation follows a
**horizontal-slice (foundation-driven)** strategy: establish the data layer first, then the
domain/business layer, then the presentation layer, then tests, and finally quality assurance.
This order is dictated by strict compile-time dependencies: Room entities must exist before DAOs,
DAOs before repositories, repositories before ViewModels, ViewModels before Compose screens, and
all production code before tests can be written and go green.

## Risks and Countermeasures

### Technical Risks

- **Risk**: FTS4 `MATCH` queries broken by user-supplied metacharacters (e.g. `"`, `*`, `-`)
  - **Impact**: Crash or incorrect results at runtime and in tests
  - **Countermeasure**: Always pass the search term as a bound parameter (`?`) to Room; never
    string-interpolate into the query. Add a parameterized MATCH test with metacharacter inputs.

- **Risk**: Room schema mismatch at runtime (entity fields out of sync with migration version)
  - **Impact**: `IllegalStateException` on app launch or test setup
  - **Countermeasure**: Use `fallbackToDestructiveMigration()` during development (pre-production).
    Bump `version` and add a migration object for every schema change.

- **Risk**: Robolectric not finding Android framework classes (wrong SDK config)
  - **Impact**: `NoClassDefFoundError` or `ShadowApplication` failures in unit tests
  - **Countermeasure**: Pin `robolectric.sdk` in `robolectric.properties` to SDK 33 or 34; add
    `testOptions { unitTests { includeAndroidResources = true } }` in the app `build.gradle.kts`.

- **Risk**: AGP / Kotlin / Compose compiler version mismatches causing build failures
  - **Impact**: Build fails immediately; blocks all downstream phases
  - **Countermeasure**: Use the version combination table from the spec (AGP ~8.5, Kotlin ~2.0,
    Compose BOM 2024.x). Pin all versions in `libs.versions.toml`. Verify with
    `./gradlew assembleDebug` at the end of Phase 1.

- **Risk**: `@Fts4(contentEntity = Note::class)` generating incorrect triggers
  - **Impact**: FTS index not updated when notes are inserted/updated/deleted
  - **Countermeasure**: Confirm trigger creation in the Robolectric FTS golden test by inserting
    a note and immediately searching for a term in its body.

### Schedule Risks

- **Risk**: Gradle wrapper download slow or network unavailable
  - **Impact**: Phase 1 blocked
  - **Countermeasure**: Use a pre-downloaded Gradle distribution or set `distributionUrl` to a
    local file URI in `gradle-wrapper.properties`.

## Phase Structure Diagram

```mermaid
graph TD
    P1[Phase 1: Project Scaffolding] --> P2[Phase 2: Room Data Layer]
    P2 --> P3[Phase 3: Repository + ViewModel]
    P3 --> P4[Phase 4: Compose UI Screens]
    P4 --> P5[Phase 5: First-Run Seed Logic]
    P5 --> P6[Phase 6: JVM Unit Tests — Robolectric]
    P6 --> P7[Phase 7: Lint Fixes and Final Verification]
```

## Task Dependency Diagram

```mermaid
graph LR
    A[Gradle wrapper + build files] --> B[libs.versions.toml]
    B --> C[app build.gradle.kts]
    C --> D[Note entity + NoteDao]
    D --> E[NoteFtsEntity]
    E --> F[NoteDatabase]
    F --> G[NoteRepository]
    G --> H[NoteViewModel]
    H --> I[NoteListScreen + NoteEditorScreen]
    I --> J[SearchBar + TagFilter chips]
    F --> K[DatabaseCallback — seed notes]
    G --> L[Unit tests: DAO CRUD]
    E --> M[Unit tests: FTS golden tests]
    H --> N[Unit tests: ViewModel state]
    L & M & N --> O[lint + assembleDebug + full test run]
```

---

## Implementation Phases

### Phase 1: Project Scaffolding (Estimated commits: 2)

**Objective**: Establish a buildable Android project skeleton with the correct Gradle version
catalog, wrapper, SDK configuration, module structure, and repository hygiene files. The phase
is complete when `./gradlew assembleDebug` compiles an empty app without errors.

#### Files to Create

| File | Purpose |
|---|---|
| `settings.gradle.kts` | Root project name, `pluginManagement`, `dependencyResolutionManagement` pointing to `libs.versions.toml` |
| `gradle/libs.versions.toml` | Single source of truth for all dependency versions (AGP, Kotlin, Compose BOM, Room, Robolectric, Hilt if used, Coroutines) |
| `build.gradle.kts` (root) | Root-level build script; apply AGP + Kotlin plugins without `apply false` confusion |
| `app/build.gradle.kts` | App module: `namespace`, `compileSdk 35`, `targetSdk 35`, `minSdk 26`, `buildFeatures { compose = true }`, `composeOptions`, `kotlinOptions { jvmTarget = "17" }`, all dependency declarations |
| `app/src/main/AndroidManifest.xml` | Minimal manifest: `package`, main `Activity`, no exported components beyond the launcher |
| `app/src/main/kotlin/com/knowflow/app/MainActivity.kt` | Single-activity entry point; `setContent {}` placeholder |
| `gradle/wrapper/gradle-wrapper.properties` | Gradle 8.7+ distribution URL |
| `gradle/wrapper/gradle-wrapper.jar` | Binary wrapper (generated by `gradle wrapper` or copied) |
| `gradlew` / `gradlew.bat` | Wrapper scripts (executable) |
| `local.properties` | `sdk.dir=/Users/anishguntreddi/Library/Android/sdk` (machine-local, gitignored) |
| `.gitignore` | Ignores: `.gradle/`, `build/`, `local.properties`, `*.jks`, `*.keystore`, `captures/`, `.idea/`, `*.iml` |

#### Dependency Versions (libs.versions.toml anchors)

```toml
[versions]
agp = "8.5.2"
kotlin = "2.0.21"
compose-bom = "2024.09.03"
room = "2.6.1"
coroutines = "1.8.1"
lifecycle = "2.8.6"
robolectric = "4.13"
junit = "4.13.2"
```

These are the versions to target. Adjust patch numbers only if a resolver conflict arises.

#### Tasks

- [ ] **1.1** Create directory tree: `07-knowflow/`, `app/src/main/kotlin/com/knowflow/app/`,
  `app/src/main/res/`, `app/src/test/kotlin/com/knowflow/app/`, `gradle/wrapper/`, `docs/plans/`
- [ ] **1.2** Write `settings.gradle.kts` with `pluginManagement` block and
  `dependencyResolutionManagement` using `versionCatalogs { libs { from(files("gradle/libs.versions.toml")) } }`
- [ ] **1.3** Write `gradle/libs.versions.toml` with all versions, libraries, and plugin aliases
  needed for the full project (Room, Compose BOM, Lifecycle, Coroutines, Robolectric, JUnit4).
  Define them all now so later phases only add `implementation(libs.xxx)` lines.
- [ ] **1.4** Write root `build.gradle.kts` (plugins block, no top-level dependencies)
- [ ] **1.5** Write `app/build.gradle.kts` with the full configuration:
  - `android { compileSdk 35; defaultConfig { minSdk 26; targetSdk 35 } }`
  - `buildFeatures { compose = true }`
  - `composeOptions { kotlinCompilerExtensionVersion = libs.versions.composeCompiler.get() }`
  - `testOptions { unitTests { includeAndroidResources = true } }` (required for Robolectric)
  - Dependency blocks: Compose BOM + UI + Material3, Room + Room KTX + Room compiler (kapt/ksp),
    Lifecycle ViewModel + Compose, Coroutines Android, Robolectric (testImplementation),
    JUnit4 (testImplementation), Room testing (testImplementation)
- [ ] **1.6** Write `app/src/main/AndroidManifest.xml` — minimal, no exported activities beyond
  the launcher intent-filter
- [ ] **1.7** Write `MainActivity.kt` placeholder (`setContent { Text("KnowFlow") }`)
- [ ] **1.8** Write `local.properties` with correct `sdk.dir`
- [ ] **1.9** Write `.gitignore`
- [ ] **1.10** Generate or copy Gradle wrapper files (`gradle-wrapper.properties` pointing to
  Gradle 8.7+, `gradle-wrapper.jar`, `gradlew`, `gradlew.bat`)

#### Phase 1 Completion Criteria

- [ ] `./gradlew assembleDebug` exits 0 and produces `app/build/outputs/apk/debug/app-debug.apk`
- [ ] No unresolved dependency errors in the Gradle sync output
- [ ] `local.properties` and `.gradle/` are not tracked by git (`git status` shows them as
  ignored or untracked-ignored)
- [ ] `AndroidManifest.xml` contains no exported components beyond the main launcher activity

#### Operational Verification

1. Run `./gradlew assembleDebug 2>&1 | tail -20` — last lines must include `BUILD SUCCESSFUL`.
2. Confirm APK exists: `ls -lh app/build/outputs/apk/debug/app-debug.apk`
3. Run `./gradlew dependencies --configuration debugRuntimeClasspath 2>&1 | grep room` — Room
   libraries should appear in the resolved dependency tree.
4. Check `.gitignore` coverage: `git check-ignore -v local.properties .gradle/ build/` — all
   three should be reported as ignored.

---

### Phase 2: Room Data Layer (Estimated commits: 3)

**Objective**: Define all Room entities (Note, NoteFtsEntity, Tag, NoteTagCrossRef), DAOs, the
database class, and type converters. The FTS4 content entity must be wired correctly so Room
generates the required SQLite triggers. The phase is complete when the database class compiles
without kapt/ksp errors and Room's generated code is present in `build/generated/`.

#### Package Structure

```
app/src/main/kotlin/com/knowflow/app/
└── data/
    ├── entity/
    │   ├── Note.kt
    │   ├── NoteFtsEntity.kt
    │   ├── Tag.kt
    │   └── NoteTagCrossRef.kt
    ├── dao/
    │   ├── NoteDao.kt
    │   ├── NoteSearchDao.kt
    │   └── TagDao.kt
    └── database/
        └── NoteDatabase.kt
```

#### Files to Create

**`Note.kt`**

```
@Entity(tableName = "notes")
data class Note(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val title: String,
    val body: String,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis()
)
```

**`NoteFtsEntity.kt`**

```
@Fts4(contentEntity = Note::class)
@Entity(tableName = "notes_fts")
data class NoteFtsEntity(
    @PrimaryKey @ColumnInfo(name = "rowid") val rowId: Long,
    val title: String,
    val body: String
)
```

Key constraint: `@Fts4(contentEntity = Note::class)` — Room auto-generates INSERT/UPDATE/DELETE
triggers that keep `notes_fts` in sync with `notes`. No manual trigger SQL is needed.

**`Tag.kt`**

```
@Entity(tableName = "tags")
data class Tag(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val name: String
)
```

**`NoteTagCrossRef.kt`**

```
@Entity(
    tableName = "note_tag_cross_ref",
    primaryKeys = ["noteId", "tagId"],
    foreignKeys = [
        ForeignKey(entity = Note::class, parentColumns = ["id"], childColumns = ["noteId"], onDelete = CASCADE),
        ForeignKey(entity = Tag::class,  parentColumns = ["id"], childColumns = ["tagId"],  onDelete = CASCADE)
    ]
)
data class NoteTagCrossRef(val noteId: Long, val tagId: Long)
```

**`NoteDao.kt`** — CRUD + reactive queries

```
@Dao
interface NoteDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(note: Note): Long

    @Update
    suspend fun update(note: Note)

    @Delete
    suspend fun delete(note: Note)

    @Query("SELECT * FROM notes ORDER BY updatedAt DESC")
    fun getAllNotes(): Flow<List<Note>>

    @Query("SELECT * FROM notes WHERE id = :id")
    fun getNoteById(id: Long): Flow<Note?>
}
```

**`NoteSearchDao.kt`** — FTS queries (parameterized MATCH — never string-concatenated)

```
@Dao
interface NoteSearchDao {
    // SECURITY: search term is always a bound arg, never interpolated.
    @Query("SELECT notes.* FROM notes JOIN notes_fts ON notes.rowid = notes_fts.rowid WHERE notes_fts MATCH :query ORDER BY notes.updatedAt DESC")
    fun searchNotes(query: String): Flow<List<Note>>
}
```

Note on caller responsibility: callers must append `*` for prefix search (e.g. `"kotlin*"`) if
prefix matching is desired. The DAO itself does not mutate the query string.

**`TagDao.kt`**

```
@Dao
interface TagDao {
    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertTag(tag: Tag): Long

    @Insert(onConflict = OnConflictStrategy.IGNORE)
    suspend fun insertCrossRef(ref: NoteTagCrossRef)

    @Query("SELECT * FROM tags")
    fun getAllTags(): Flow<List<Tag>>

    @Query("""
        SELECT notes.* FROM notes
        INNER JOIN note_tag_cross_ref ON notes.id = note_tag_cross_ref.noteId
        WHERE note_tag_cross_ref.tagId = :tagId
        ORDER BY notes.updatedAt DESC
    """)
    fun getNotesByTag(tagId: Long): Flow<List<Note>>

    @Query("SELECT tags.* FROM tags INNER JOIN note_tag_cross_ref ON tags.id = note_tag_cross_ref.tagId WHERE note_tag_cross_ref.noteId = :noteId")
    fun getTagsForNote(noteId: Long): Flow<List<Tag>>
}
```

**`NoteDatabase.kt`**

```
@Database(
    entities = [Note::class, NoteFtsEntity::class, Tag::class, NoteTagCrossRef::class],
    version = 1,
    exportSchema = false
)
abstract class NoteDatabase : RoomDatabase() {
    abstract fun noteDao(): NoteDao
    abstract fun noteSearchDao(): NoteSearchDao
    abstract fun tagDao(): TagDao

    companion object {
        @Volatile private var INSTANCE: NoteDatabase? = null

        fun getInstance(context: Context): NoteDatabase =
            INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(context, NoteDatabase::class.java, "knowflow.db")
                    .fallbackToDestructiveMigration()
                    .build()
                    .also { INSTANCE = it }
            }
    }
}
```

`exportSchema = false` keeps the project clean during development. Set to `true` and provide a
schema export directory once the schema is stabilized.

#### Tasks

- [ ] **2.1** Create `Note.kt` with all five fields and correct Room annotations
- [ ] **2.2** Create `NoteFtsEntity.kt` with `@Fts4(contentEntity = Note::class)` and the
  `rowid` primary key — verify no compilation error from Room KSP/kapt
- [ ] **2.3** Create `Tag.kt` and `NoteTagCrossRef.kt` with foreign key constraints
- [ ] **2.4** Create `NoteDao.kt` — all five operations, returning `Flow` for queries
- [ ] **2.5** Create `NoteSearchDao.kt` — parameterized `MATCH :query` only; add a KDoc comment
  explicitly stating this query must never be converted to string interpolation
- [ ] **2.6** Create `TagDao.kt`
- [ ] **2.7** Create `NoteDatabase.kt` — list all four entities, all three DAO accessors,
  `fallbackToDestructiveMigration()`, and the singleton `getInstance` helper
- [ ] **2.8** Add `room.schemaLocation` annotation processor argument in `app/build.gradle.kts`
  if schema export is desired, or confirm `exportSchema = false` suppresses the warning

#### Phase 2 Completion Criteria

- [ ] `./gradlew compileDebugKotlin` exits 0 (Room code generation completes without error)
- [ ] Generated Room implementation files exist under
  `app/build/generated/source/kapt/debug/` (kapt) or `app/build/generated/ksp/debug/` (KSP)
- [ ] `NoteSearchDao.searchNotes` has no string interpolation of the query parameter anywhere in
  the DAO or its generated implementation
- [ ] All four entity classes are listed in `@Database(entities = [...])`

#### Operational Verification

1. `./gradlew compileDebugKotlin 2>&1 | grep -i error` — must produce no output.
2. `find app/build/generated -name "NoteDatabase_Impl.kt" 2>/dev/null` — file must exist.
3. Inspect `NoteDatabase_Impl.kt` and confirm trigger creation SQL contains
   `INSERT INTO notes_fts` referencing `notes` — confirms FTS content entity wiring is correct.
4. Grep for string concatenation security: `grep -r 'MATCH.*\$\|MATCH.*+' app/src/` — must
   return no results.

---

### Phase 3: Repository and ViewModel Layer (Estimated commits: 2)

**Objective**: Implement `NoteRepository` (single data-access façade) and `NoteViewModel`
(UI-facing state holder using `StateFlow`). The ViewModel exposes a unified search/filter
observable so the Compose UI needs no direct Room awareness.

#### Package Structure

```
app/src/main/kotlin/com/knowflow/app/
├── repository/
│   └── NoteRepository.kt
└── ui/
    └── viewmodel/
        └── NoteViewModel.kt
```

#### Files to Create

**`NoteRepository.kt`**

The repository merges the three DAOs into a single API surface. It is the only layer allowed to
hold DAO references.

```
class NoteRepository(
    private val noteDao: NoteDao,
    private val noteSearchDao: NoteSearchDao,
    private val tagDao: TagDao
) {
    fun getAllNotes(): Flow<List<Note>> = noteDao.getAllNotes()
    fun getNoteById(id: Long): Flow<Note?> = noteDao.getNoteById(id)

    // Returns FTS results when query is non-blank; falls back to getAllNotes() otherwise.
    // The query appended with '*' enables prefix matching for live search.
    fun searchNotes(query: String): Flow<List<Note>> =
        if (query.isBlank()) noteDao.getAllNotes()
        else noteSearchDao.searchNotes("${query.trim()}*")

    suspend fun insertNote(note: Note): Long = noteDao.insert(note)
    suspend fun updateNote(note: Note) = noteDao.update(note)
    suspend fun deleteNote(note: Note) = noteDao.delete(note)

    fun getAllTags(): Flow<List<Tag>> = tagDao.getAllTags()
    fun getNotesByTag(tagId: Long): Flow<List<Note>> = tagDao.getNotesByTag(tagId)
    fun getTagsForNote(noteId: Long): Flow<List<Tag>> = tagDao.getTagsForNote(noteId)
    suspend fun insertTag(tag: Tag): Long = tagDao.insertTag(tag)
    suspend fun addTagToNote(noteId: Long, tagId: Long) =
        tagDao.insertCrossRef(NoteTagCrossRef(noteId, tagId))
}
```

**`NoteViewModel.kt`**

```
class NoteViewModel(private val repository: NoteRepository) : ViewModel() {

    private val _searchQuery = MutableStateFlow("")
    val searchQuery: StateFlow<String> = _searchQuery.asStateFlow()

    private val _selectedTagId = MutableStateFlow<Long?>(null)
    val selectedTagId: StateFlow<Long?> = _selectedTagId.asStateFlow()

    // Reactive: re-evaluates whenever searchQuery or selectedTagId changes.
    val notes: StateFlow<List<Note>> =
        combine(_searchQuery, _selectedTagId) { query, tagId -> Pair(query, tagId) }
            .flatMapLatest { (query, tagId) ->
                when {
                    tagId != null -> repository.getNotesByTag(tagId)
                    else          -> repository.searchNotes(query)
                }
            }
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    val allTags: StateFlow<List<Tag>> =
        repository.getAllTags()
            .stateIn(viewModelScope, SharingStarted.WhileSubscribed(5_000), emptyList())

    fun onSearchQueryChange(query: String) { _searchQuery.value = query }
    fun onTagSelected(tagId: Long?) { _selectedTagId.value = tagId }

    suspend fun saveNote(note: Note): Long = repository.insertNote(note)
    suspend fun updateNote(note: Note) = repository.updateNote(note)
    suspend fun deleteNote(note: Note) = repository.deleteNote(note)
}

class NoteViewModelFactory(private val repository: NoteRepository) : ViewModelProvider.Factory {
    override fun <T : ViewModel> create(modelClass: Class<T>): T {
        @Suppress("UNCHECKED_CAST")
        return NoteViewModel(repository) as T
    }
}
```

`NoteViewModelFactory` is used instead of Hilt to keep the dependency surface minimal. If the
project later adopts Hilt, the factory is replaced by `@HiltViewModel`.

#### Tasks

- [ ] **3.1** Create `NoteRepository.kt` with all DAO calls routed through it; ensure
  `searchNotes` appends `*` for prefix matching and falls back to `getAllNotes()` on blank input
- [ ] **3.2** Create `NoteViewModel.kt` with `_searchQuery` and `_selectedTagId` as
  `MutableStateFlow`, and `notes` as a derived `StateFlow` using `combine` + `flatMapLatest`
- [ ] **3.3** Create `NoteViewModelFactory.kt` (can be in the same file as ViewModel)
- [ ] **3.4** Wire `NoteRepository` instantiation in `MainActivity.kt` using `NoteDatabase
  .getInstance(applicationContext)` so the factory can be constructed and passed to
  `viewModels { NoteViewModelFactory(repo) }`

#### Phase 3 Completion Criteria

- [ ] `./gradlew compileDebugKotlin` exits 0
- [ ] `NoteViewModel.notes` emits `emptyList()` as initial value (confirmed by StateFlow default)
- [ ] `NoteRepository.searchNotes("")` delegates to `noteDao.getAllNotes()` — not to FTS DAO
- [ ] No direct DAO access exists outside `NoteRepository`

#### Operational Verification

1. `./gradlew compileDebugKotlin 2>&1 | grep -i error` — no output.
2. Code review: grep `app/src/main/kotlin` for `NoteDao\|NoteSearchDao\|TagDao` — references
   must appear only in `NoteRepository.kt` and `NoteDatabase.kt`.
3. Review `NoteViewModel` for any direct database or DAO imports — there should be none.

---

### Phase 4: Compose UI Screens (Estimated commits: 3)

**Objective**: Build all user-visible screens using Jetpack Compose and Material 3. Screens
consume only `NoteViewModel` state; they never touch Room directly. Navigation is handled with
the Compose Navigation component.

#### Package Structure

```
app/src/main/kotlin/com/knowflow/app/
└── ui/
    ├── theme/
    │   ├── Theme.kt
    │   ├── Color.kt
    │   └── Type.kt
    ├── navigation/
    │   └── KnowFlowNavGraph.kt
    ├── screen/
    │   ├── NoteListScreen.kt
    │   ├── NoteEditorScreen.kt
    │   └── components/
    │       ├── SearchBar.kt
    │       └── TagFilterChips.kt
    └── viewmodel/
        └── NoteViewModel.kt   (already created in Phase 3)
```

#### Files to Create

**`ui/theme/Color.kt`** — Material 3 color seed (a calm indigo/teal palette suits a notes app)

**`ui/theme/Type.kt`** — `Typography` with default `MaterialTheme` type scale

**`ui/theme/Theme.kt`**

```
@Composable
fun KnowFlowTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit
) {
    val colorScheme = if (darkTheme) darkColorScheme(...) else lightColorScheme(...)
    MaterialTheme(colorScheme = colorScheme, typography = Typography, content = content)
}
```

**`ui/navigation/KnowFlowNavGraph.kt`**

Defines two routes: `"note_list"` and `"note_editor/{noteId}"` (noteId = -1L for new notes).
Uses `NavHost` and `composable(...)` from `androidx.navigation.compose`.

**`ui/screen/NoteListScreen.kt`**

- Receives `NoteViewModel` via `viewModel(factory = ...)`.
- Displays `SearchBar` at the top (delegates to `viewModel.onSearchQueryChange`).
- Displays `TagFilterChips` row below the search bar.
- Shows a `LazyColumn` of note cards; each card shows title, body preview (first 80 chars),
  and updated timestamp.
- FAB navigates to `note_editor/-1`.
- Long-press or swipe-to-dismiss on a card calls `viewModel.deleteNote`.

**`ui/screen/NoteEditorScreen.kt`**

- Accepts `noteId: Long` from nav argument.
- Loads existing note via `viewModel` when `noteId >= 0`; starts with blank fields when `-1`.
- Two `OutlinedTextField`s: Title and Body.
- Toolbar with a Save action that calls `viewModel.saveNote` or `viewModel.updateNote`.
- Back navigation discards unsaved changes (shows a confirmation dialog if text is non-empty
  and was not yet saved).

**`ui/screen/components/SearchBar.kt`**

- Wraps Material 3 `SearchBar` or `OutlinedTextField` with a leading search icon.
- Emits text changes immediately (no debounce in the composable — debouncing happens in
  ViewModel if needed in future).

**`ui/screen/components/TagFilterChips.kt`**

- Receives `List<Tag>` and the currently selected `tagId: Long?`.
- Renders a horizontal `LazyRow` of `FilterChip`s.
- "All" chip clears the selection; per-tag chips call `onTagSelected(tag.id)`.

**`MainActivity.kt`** — update to use `KnowFlowTheme` and `KnowFlowNavGraph`

#### Tasks

- [ ] **4.1** Create `ui/theme/Color.kt`, `Type.kt`, `Theme.kt` — Material 3 dynamic color
  disabled (static seed palette) for compatibility with `minSdk 26`
- [ ] **4.2** Create `KnowFlowNavGraph.kt` with two routes and correct argument types
- [ ] **4.3** Create `NoteListScreen.kt` with FAB, `LazyColumn`, delete gesture
- [ ] **4.4** Create `NoteEditorScreen.kt` with title/body fields and save logic;
  use `LaunchedEffect(noteId)` to load existing note into local `mutableStateOf` fields
- [ ] **4.5** Create `SearchBar.kt` composable
- [ ] **4.6** Create `TagFilterChips.kt` composable
- [ ] **4.7** Update `MainActivity.kt` to wrap `KnowFlowNavGraph` inside `KnowFlowTheme`;
  construct `NoteRepository` and pass to `NoteViewModelFactory`
- [ ] **4.8** Add `androidx.navigation:navigation-compose` to `app/build.gradle.kts`
  (already in `libs.versions.toml` from Phase 1 if pre-populated; otherwise add now)

#### Phase 4 Completion Criteria

- [ ] `./gradlew assembleDebug` exits 0 with all Compose screens present
- [ ] No hardcoded dimension literals (use `MaterialTheme.spacing` or `Dp` constants in a
  `Dimens.kt` file); no hardcoded color literals outside `Color.kt`
- [ ] `SearchBar` delegates query changes to `NoteViewModel` — no local state for the search
  text (single source of truth in ViewModel)
- [ ] `TagFilterChips` shows an "All" chip that clears the tag filter

#### Operational Verification

1. `./gradlew assembleDebug 2>&1 | tail -5` — `BUILD SUCCESSFUL`.
2. Install on emulator or device and perform manual vertical-slice smoke test:
   a. Launch app — empty note list appears.
   b. Tap FAB — editor opens.
   c. Enter title "Hello Kotlin" and body "Learning Kotlin today".
   d. Tap Save — return to list, note appears.
   e. Tap the search field, type "kotlin" — note remains visible.
   f. Clear search — all notes shown.
3. Verify no crash on configuration change (rotate screen while editor is open).

---

### Phase 5: First-Run Seed Logic (Estimated commits: 1)

**Objective**: Pre-populate the database with at least 5 diverse example notes on first install
using `RoomDatabase.Callback`. The seed notes must contain distinct vocabulary so that FTS
golden tests in Phase 6 can assert precise result sets.

#### Files to Create / Modify

**`data/database/DatabaseCallback.kt`** (new file)

```kotlin
class DatabaseCallback(private val scope: CoroutineScope) : RoomDatabase.Callback() {
    override fun onCreate(db: SupportSQLiteDatabase) {
        super.onCreate(db)
        // Offload to the provided coroutine scope; the DB is open at this point.
        INSTANCE?.let { database ->
            scope.launch(Dispatchers.IO) {
                populateDatabase(database.noteDao(), database.tagDao())
            }
        }
    }
}
```

**`data/database/NoteDatabase.kt`** (modify `getInstance`)

Add `.addCallback(DatabaseCallback(scope))` where `scope` is `CoroutineScope(SupervisorJob())`.

**Seed data contract** (the FTS tests depend on these exact strings):

| id | title | body | tags |
|---|---|---|---|
| (auto) | Kotlin Coroutines | "Kotlin coroutines simplify async programming with suspend functions" | kotlin |
| (auto) | Android Architecture | "MVVM with ViewModel and StateFlow keeps UI and logic separated" | android |
| (auto) | Room Database | "Room provides an abstraction layer over SQLite for Android" | android, room |
| (auto) | Jetpack Compose | "Compose is a modern declarative UI toolkit for Android" | android |
| (auto) | Full-Text Search | "FTS4 in SQLite enables fast full-text search across notes bodies" | room |

These titles and bodies are the canonical seed so Phase 6 tests can assert exact results for
queries like `"kotlin"` (expect 1 result), `"android"` (expect 3), `"fts4"` (expect 1).

#### Tasks

- [ ] **5.1** Create `DatabaseCallback.kt` implementing `RoomDatabase.Callback`; override
  `onCreate` only (not `onOpen`) so seeding runs exactly once
- [ ] **5.2** Define the five seed `Note` objects and two seed `Tag` objects plus cross-refs as
  private constants in `DatabaseCallback.kt`
- [ ] **5.3** Modify `NoteDatabase.getInstance` to accept a `CoroutineScope` parameter and
  chain `.addCallback(DatabaseCallback(scope))` before `.build()`
- [ ] **5.4** Update `MainActivity.kt` to pass `lifecycleScope` (or a dedicated application
  scope) to `NoteDatabase.getInstance`

#### Phase 5 Completion Criteria

- [ ] `./gradlew assembleDebug` still exits 0
- [ ] Fresh install (uninstall then install) shows exactly 5 seeded notes in the list
- [ ] Searching "kotlin" in the UI returns exactly the "Kotlin Coroutines" note
- [ ] Searching "android" returns the three Android-tagged notes

#### Operational Verification

1. Uninstall the app from the device/emulator: `adb uninstall com.knowflow.app`
2. `./gradlew installDebug` — installs fresh APK
3. Launch app — confirm 5 notes appear immediately without any user action
4. Type "kotlin" in the search bar — confirm exactly 1 result
5. Type "android" — confirm exactly 3 results
6. Confirm no `RoomDatabase.Callback` fires again on subsequent cold starts (add log or test)

---

### Phase 6: JVM Unit Tests with Robolectric (Estimated commits: 3)

**Objective**: Write and make green all required JVM unit tests using Robolectric. Tests run
entirely on the JVM — no emulator required. This is the largest phase by code volume.

**Strategy**: Implementation-first (Strategy B) since no prior test skeleton exists. Tests are
written after Phase 2–5 production code is stable. All tests must be green before Phase 7.

#### Test File Layout

```
app/src/test/kotlin/com/knowflow/app/
├── dao/
│   ├── NoteDaoTest.kt
│   └── NoteSearchDaoTest.kt
└── viewmodel/
    └── NoteViewModelTest.kt
```

A shared test helper file is also needed:

```
app/src/test/kotlin/com/knowflow/app/
└── helper/
    └── TestDatabaseHelper.kt
```

#### Required Robolectric Configuration

`app/src/test/resources/robolectric.properties`:
```properties
sdk=34
```

This pins Robolectric to Android SDK 34, which has a stable shadow set. Without this file
Robolectric may pick a different SDK and produce `ClassNotFoundException`.

#### Test Helper

**`TestDatabaseHelper.kt`**

```kotlin
object TestDatabaseHelper {
    fun buildInMemoryDatabase(context: Context): NoteDatabase =
        Room.inMemoryDatabaseBuilder(context, NoteDatabase::class.java)
            .allowMainThreadQueries()   // acceptable in tests
            .build()
}
```

#### 6A — DAO CRUD Round-Trip Tests (`NoteDaoTest.kt`)

All tests use `@RunWith(RobolectricTestRunner::class)` and `@Config(sdk = [34])`.
Setup: build in-memory `NoteDatabase`; teardown: `db.close()`.

Required test cases:

| Test name | What it asserts |
|---|---|
| `insertNote_andQueryById_returnsNote` | Insert one Note; collect `getNoteById`; assert all five fields match |
| `updateNote_reflectsChange` | Insert, then update `title`; re-query; assert new title |
| `deleteNote_removesFromAllNotes` | Insert two notes, delete one; collect `getAllNotes`; assert only one remains |
| `getAllNotes_emptyDatabase_returnsEmptyList` | Fresh DB; collect `getAllNotes`; assert empty list |
| `getAllNotes_returnsMostRecentFirst` | Insert two notes with different `updatedAt`; assert ordering |

Flow collection pattern for Robolectric:
```kotlin
private fun <T> Flow<T>.firstValue(): T = runBlocking { first() }
```

#### 6B — FTS Golden Tests (`NoteSearchDaoTest.kt`)

These are the most critical tests per the spec. Each test seeds the in-memory DB with a known
set of notes and asserts exact result sets.

Required test cases:

| Test name | Seed | Query | Expected result |
|---|---|---|---|
| `search_kotlin_returnsTwoNotes` | Seed all 5 notes from Phase 5 data | `"kotlin*"` | Exactly the "Kotlin Coroutines" note (id-only assertion) |
| `search_android_returnsThreeNotes` | Seed all 5 notes | `"android*"` | Exactly the 3 Android notes |
| `search_fts4_returnsOneNote` | Seed all 5 notes | `"fts4*"` | Exactly the "Full-Text Search" note |
| `search_unknownTerm_returnsEmpty` | Seed all 5 notes | `"xyznotexist*"` | Empty list |
| `search_emptyQuery_returnsAllNotes` | Seed all 5 notes | `""` (blank) | All 5 notes (exercises `NoteRepository.searchNotes` fallback) |
| `search_multiWordQuery_returnsCorrectNote` | Seed all 5 notes | `"suspend functions"` (FTS phrase) | "Kotlin Coroutines" note |
| `search_metacharacterInQuery_doesNotCrash` | Seed 1 note | `'"bad*query"'` (contains quotes) | Does not throw; returns 0 or 1 results gracefully |
| `search_prefixQuery_returnsCorrectResults` | Seed all 5 notes | `"comp*"` | "Jetpack Compose" note (body contains "Compose") |

For the metacharacter test: the point is no exception is thrown. Room parameterized queries
handle escaping; the test asserts `assertDoesNotThrow { ... }` pattern.

#### 6C — Repository and ViewModel State Tests (`NoteViewModelTest.kt`)

Uses `@RunWith(RobolectricTestRunner::class)`, `@Config(sdk = [34])`, and `kotlinx-coroutines-test`.

Required test cases:

| Test name | What it asserts |
|---|---|
| `initialState_notesIsEmpty` | Fresh ViewModel; `notes.value` is `emptyList()` |
| `onSearchQueryChange_updatesSearchQuery` | Call `onSearchQueryChange("kotlin")`; assert `searchQuery.value == "kotlin"` |
| `onSearchQueryChange_nonBlank_triggersFtsSearch` | Call query change; collect `notes`; assert FTS DAO was invoked (use test double for repository) |
| `onSearchQueryChange_blank_returnsAllNotes` | Set query to `""`; collect `notes`; assert `getAllNotes()` path taken |
| `onTagSelected_filtersNotesByTag` | Call `onTagSelected(tagId)`; assert `notes` reflects tag-filtered results |
| `onTagSelected_null_clearsTagFilter` | Set tag, then `onTagSelected(null)`; assert notes revert to search-based list |
| `saveNote_delegatesToRepository` | Call `viewModel.saveNote(note)`; assert repository `insertNote` called once |
| `deleteNote_delegatesToRepository` | Call `viewModel.deleteNote(note)`; assert repository `deleteNote` called once |

ViewModel tests use a `FakeNoteRepository` test double (implementing a minimal interface or using
Kotlin delegation to override only the relevant functions).

**`FakeNoteRepository.kt`** (in `app/src/test/kotlin/com/knowflow/app/helper/`):

```kotlin
class FakeNoteRepository : NoteRepository(/* ... */) {
    val insertedNotes = mutableListOf<Note>()
    val deletedNotes = mutableListOf<Note>()
    private val notesFlow = MutableStateFlow<List<Note>>(emptyList())

    fun emitNotes(notes: List<Note>) { notesFlow.value = notes }

    override fun getAllNotes(): Flow<List<Note>> = notesFlow
    override fun searchNotes(query: String): Flow<List<Note>> =
        if (query.isBlank()) notesFlow else notesFlow.map { it.filter { n -> n.body.contains(query, ignoreCase = true) } }
    override suspend fun insertNote(note: Note): Long { insertedNotes += note; return insertedNotes.size.toLong() }
    override suspend fun deleteNote(note: Note) { deletedNotes += note }
}
```

Note: if `NoteRepository` is a concrete class (not an interface), extract an interface
`INoteRepository` in Phase 3 and have `NoteRepository` implement it. `NoteViewModel` then
depends on `INoteRepository`. This is the only refactor Phase 3 → Phase 6 may require.

#### Tasks

- [ ] **6.1** Add `robolectric.properties` to `app/src/test/resources/` pinning `sdk=34`
- [ ] **6.2** Add `kotlinx-coroutines-test` to `testImplementation` dependencies if not already
  present in `libs.versions.toml`
- [ ] **6.3** Create `TestDatabaseHelper.kt` with in-memory database builder
- [ ] **6.4** Create `NoteDaoTest.kt` with all 5 CRUD test cases (RED → GREEN)
- [ ] **6.5** Create `NoteSearchDaoTest.kt` with all 8 FTS golden test cases (RED → GREEN);
  use the exact seed data from Phase 5 so expected result sets are deterministic
- [ ] **6.6** If `NoteRepository` is a concrete class, extract `INoteRepository` interface and
  update `NoteViewModel` to depend on `INoteRepository`
- [ ] **6.7** Create `FakeNoteRepository.kt` test double
- [ ] **6.8** Create `NoteViewModelTest.kt` with all 8 state test cases (RED → GREEN)
- [ ] **6.9** Run `./gradlew testDebugUnitTest` — all tests must be green; record test count

#### Phase 6 Completion Criteria

- [ ] `./gradlew testDebugUnitTest` exits 0
- [ ] Test count: minimum 21 tests (5 CRUD + 8 FTS + 8 ViewModel)
- [ ] FTS golden tests assert exact note counts, not just "non-empty"
- [ ] Metacharacter test asserts no exception is thrown (not just non-null result)
- [ ] No tests use `Thread.sleep()` — use `runBlocking` or `runTest` with `advanceUntilIdle()`
- [ ] Test summary printed by Gradle: 0 failures, 0 skipped

#### Operational Verification

1. `./gradlew testDebugUnitTest 2>&1 | tail -30` — look for `BUILD SUCCESSFUL` and the test
   summary line (e.g. `Tests run: 21, Failures: 0, Errors: 0, Skipped: 0`).
2. Open `app/build/reports/tests/testDebugUnitTest/index.html` to review the HTML test report.
3. Specifically verify the FTS golden test `search_metacharacterInQuery_doesNotCrash` is listed
   as passed — this is the critical security-relevant test.
4. `grep -r 'MATCH.*\$\|MATCH.*+\|".*\+.*query\|query.*+' app/src/main/` — must return
   nothing (confirms no FTS injection surface).

---

### Phase 7: Lint Fixes and Final Verification (Estimated commits: 1–2)

**Objective**: All three verification gates pass cleanly. Lint runs with no errors; warnings
are reviewed and suppressed only with documented justification. The project is ready for
handoff or further iteration.

#### Files to Create / Modify

**`app/lint.xml`** (create only if lint suppressions are needed)

```xml
<?xml version="1.0" encoding="UTF-8"?>
<lint>
    <!-- Example: suppress ObsoleteSdkInt if a minSdk check is intentional -->
    <!-- <issue id="ObsoleteSdkInt" severity="ignore" /> -->
</lint>
```

Suppressions must be accompanied by a comment explaining why they are acceptable.

**Common lint issues to pre-empt**:

| Lint ID | Likely cause | Fix |
|---|---|---|
| `MissingClass` | AndroidManifest references a class not yet created | Create the class or remove the reference |
| `UnusedResources` | Placeholder string resources | Remove unused resources |
| `HardcodedText` | String literals in Compose (`Text("Hello")`) | Move to `res/values/strings.xml` |
| `InvalidPackage` | Non-Android class used in main source set | Move to test source set |
| `ObsoleteSdkInt` | `Build.VERSION.SDK_INT >= 21` when `minSdk 26` | Remove redundant version check |
| `NewApi` | API above `minSdk 26` used without check | Wrap in `if (Build.VERSION.SDK_INT >= X)` or use backport |

#### Tasks

- [ ] **7.1** Run `./gradlew lint` and capture the report:
  `./gradlew lint 2>&1 | tee /tmp/knowflow-lint.txt`
- [ ] **7.2** Triage each reported error (not warning): fix root cause in source code. Do not
  suppress errors — fix them.
- [ ] **7.3** Review warnings: suppress only those with documented justification in `lint.xml`
- [ ] **7.4** Move all user-visible string literals to `res/values/strings.xml` (fixes
  `HardcodedText` warnings from Compose `Text(...)` calls)
- [ ] **7.5** Run the full three-gate verification sequence:

```bash
./gradlew clean
./gradlew assembleDebug
./gradlew testDebugUnitTest
./gradlew lint
```

- [ ] **7.6** Record the Gradle test summary output and the lint result in the Progress Tracking
  section of this plan
- [ ] **7.7** Security audit: run `grep -rn 'MATCH' app/src/main/kotlin/` and confirm every
  occurrence uses `:parameterName` or `?` binding, never string interpolation or concatenation

#### Phase 7 Completion Criteria

- [ ] `./gradlew assembleDebug` — exits 0, APK produced
- [ ] `./gradlew testDebugUnitTest` — exits 0, 0 failures, 0 skipped
- [ ] `./gradlew lint` — exits 0 with no ERROR-level findings; warnings documented
- [ ] Security: no `MATCH` query in the codebase concatenates user input
- [ ] No exported Android components beyond the main launcher activity
- [ ] `local.properties`, `.gradle/`, and `build/` are confirmed gitignored
- [ ] `app-debug.apk` is present at `app/build/outputs/apk/debug/app-debug.apk`

#### Operational Verification (Final Gate)

Execute in order; each must succeed before the next:

```bash
# Gate 1
./gradlew assembleDebug
echo "Gate 1 exit: $?"

# Gate 2
./gradlew testDebugUnitTest
echo "Gate 2 exit: $?"

# Gate 3
./gradlew lint
echo "Gate 3 exit: $?"
```

All three `echo` lines must print `0`.

Additionally:
1. Lint HTML report at `app/build/reports/lint-results-debug.html` — open and confirm no red
   ERROR rows.
2. Test HTML report at `app/build/reports/tests/testDebugUnitTest/index.html` — confirm 100%
   pass rate.
3. APK size sanity check: `ls -lh app/build/outputs/apk/debug/app-debug.apk` — expect 3–8 MB
   for a Compose app with no large assets.

---

## Overall Completion Criteria

- [ ] All 7 phases completed (checkboxes above fully checked)
- [ ] Three verification gates all exit 0 in sequence (Phase 7 final gate)
- [ ] No MATCH query uses string interpolation or concatenation anywhere in production code
- [ ] No exported components beyond the main launcher activity
- [ ] `local.properties` is gitignored and contains the correct `sdk.dir`
- [ ] Seed data produces deterministic FTS golden test results
- [ ] All unit tests explicitly named in Phase 6 exist and pass

## Progress Tracking

### Phase 1: Project Scaffolding
- Start: ___
- Complete: ___
- Notes:

### Phase 2: Room Data Layer
- Start: ___
- Complete: ___
- Notes:

### Phase 3: Repository + ViewModel
- Start: ___
- Complete: ___
- Notes:

### Phase 4: Compose UI Screens
- Start: ___
- Complete: ___
- Notes:

### Phase 5: First-Run Seed Logic
- Start: ___
- Complete: ___
- Notes:

### Phase 6: JVM Unit Tests (Robolectric)
- Start: ___
- Complete: ___
- Test summary (paste from Gradle output):
  ```
  Tests run: ___, Failures: ___, Errors: ___, Skipped: ___
  ```

### Phase 7: Lint + Final Verification
- Start: ___
- Complete: ___
- Gate 1 (assembleDebug): exit ___
- Gate 2 (testDebugUnitTest): exit ___
- Gate 3 (lint): exit ___

## Notes

**Toolchain versions in use on this machine**:
- JDK 17 at system default (`java -version`)
- Android SDK at `/Users/anishguntreddi/Library/Android/sdk`
- `ANDROID_HOME` must be set before running Gradle outside an IDE
- Gradle wrapper downloads automatically on first `./gradlew` invocation (requires internet)

**Room KSP vs KAPT**:
The plan uses KSP throughout (via `id("com.google.devtools.ksp")` plugin and
`ksp(libs.room.compiler)` dependency). KSP is significantly faster than KAPT and is the
recommended approach for AGP 8.x + Kotlin 2.x. If KSP causes any unexpected issue, fall back
to KAPT (`id("kotlin-kapt")` and `kapt(libs.room.compiler)`).

**Coroutines test dependency**:
`kotlinx-coroutines-test` must match the `coroutines` version in `libs.versions.toml`.
Do not mix versions.

**FTS4 MATCH syntax quick reference**:
- Single word: `"kotlin"` — matches notes containing the word "kotlin"
- Prefix: `"kotlin*"` — matches "kotlin", "kotlinx", etc.
- Phrase: `"suspend functions"` — matches the exact phrase
- Boolean: `"kotlin AND android"` — both terms must appear
- Exclusion: `"kotlin NOT coroutines"` — "kotlin" present, "coroutines" absent

All of these are safe when the entire query string is passed as a bound parameter.

**Skill constraints confirmed**: No emojis, no abbreviations, no secrets in files, no
cleartext traffic configuration, parameterized queries only for FTS.
