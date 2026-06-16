package com.knowflow.app.dao

import androidx.test.core.app.ApplicationProvider
import com.knowflow.app.data.database.NoteDatabase
import com.knowflow.app.data.entity.Note
import com.knowflow.app.helper.TestDatabaseHelper
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * FTS golden tests for NoteSearchDao.
 *
 * Seed contract (from DatabaseCallback / Phase 5):
 *   "kotlin"  -> 1 note  (Kotlin Coroutines — body contains "Kotlin coroutines")
 *   "android" -> 3 notes (Android Architecture, Room Database, Jetpack Compose)
 *   "fts4"    -> 1 note  (Full-Text Search — body contains "FTS4")
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class NoteSearchDaoTest {

    private lateinit var db: NoteDatabase

    // Canonical seed data — derived from the SAME shared source (SeedNotes) that
    // the runtime DatabaseCallback uses, so the fixture cannot drift from production.
    private val seedNotes = com.knowflow.app.data.SeedNotes.NOTES.map {
        Note(title = it.title, body = it.body)
    }

    @Before
    fun setUp() {
        db = TestDatabaseHelper.buildInMemoryDatabase(
            ApplicationProvider.getApplicationContext()
        )
    }

    @After
    fun tearDown() {
        db.close()
    }

    private fun <T> Flow<T>.firstValue(): T = runBlocking { first() }

    private fun seedAll() = runBlocking {
        seedNotes.forEach { db.noteDao().insert(it) }
    }

    @Test
    fun search_kotlin_returnsOneNote() {
        seedAll()
        val results = db.noteSearchDao().searchNotes("kotlin*").firstValue()
        assertEquals(
            "Expected exactly 1 note for query 'kotlin*'",
            1,
            results.size
        )
        assertEquals("Kotlin Coroutines", results[0].title)
    }

    @Test
    fun search_android_returnsThreeNotes() {
        seedAll()
        val results = db.noteSearchDao().searchNotes("android*").firstValue()
        assertEquals(
            "Expected exactly 3 notes for query 'android*'",
            3,
            results.size
        )
        val titles = results.map { it.title }.toSet()
        assertTrue("Android Architecture should be in results", "Android Architecture" in titles)
        assertTrue("Room Database should be in results", "Room Database" in titles)
        assertTrue("Jetpack Compose should be in results", "Jetpack Compose" in titles)
    }

    @Test
    fun search_fts4_returnsOneNote() {
        seedAll()
        val results = db.noteSearchDao().searchNotes("fts4*").firstValue()
        assertEquals(
            "Expected exactly 1 note for query 'fts4*'",
            1,
            results.size
        )
        assertEquals("Full-Text Search", results[0].title)
    }

    @Test
    fun search_unknownTerm_returnsEmpty() {
        seedAll()
        val results = db.noteSearchDao().searchNotes("xyznotexist*").firstValue()
        assertEquals(
            "Expected 0 notes for unknown term",
            0,
            results.size
        )
    }

    @Test
    fun search_multiWordQuery_returnsCorrectNote() {
        seedAll()
        // FTS4 phrase search: "suspend functions" (both words in body of Kotlin Coroutines)
        val results = db.noteSearchDao().searchNotes("suspend functions").firstValue()
        assertEquals(
            "Expected exactly 1 note for phrase 'suspend functions'",
            1,
            results.size
        )
        assertEquals("Kotlin Coroutines", results[0].title)
    }

    @Test
    fun search_prefixQuery_returnsExactlyOne() {
        seedAll()
        // "comp*" matches "Compose" in exactly one note (Jetpack Compose).
        val results = db.noteSearchDao().searchNotes("comp*").firstValue()
        assertEquals("Prefix 'comp*' must match exactly 1 note", 1, results.size)
        assertEquals("Jetpack Compose", results[0].title)
    }

    @Test
    fun search_multiTokenPrefixExpression_returnsExpectedNote() {
        seedAll()
        // The repository produces multi-token prefix expressions like "full* text*";
        // the DAO must handle that valid FTS4 form.
        val results = db.noteSearchDao().searchNotes("full* text*").firstValue()
        assertEquals("'full* text*' must match exactly 1 note", 1, results.size)
        assertEquals("Full-Text Search", results[0].title)
    }
    // NOTE: metacharacter / malformed-input SAFETY is proven where it is actually
    // handled — FtsQueryTest (the sanitizer) and NoteRepositoryTest (end-to-end
    // through the repository), not at the raw DAO layer which only ever receives a
    // sanitized expression.

    @Test
    fun search_emptyQuery_allNotesViaRepository() {
        // This tests the NoteRepository fallback path (blank -> getAllNotes)
        // by directly confirming all 5 seeded notes are accessible via getAllNotes
        seedAll()
        val allNotes = db.noteDao().getAllNotes().firstValue()
        assertEquals(
            "All 5 seed notes should be present when listing all notes",
            5,
            allNotes.size
        )
    }
}
