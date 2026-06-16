package com.knowflow.app.repository

import androidx.test.core.app.ApplicationProvider
import com.knowflow.app.data.SeedNotes
import com.knowflow.app.data.database.NoteDatabase
import com.knowflow.app.data.entity.Note
import com.knowflow.app.helper.TestDatabaseHelper
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/**
 * End-to-end search safety tests through the real NoteRepository (sanitizer +
 * DAO + FTS). The key contract: malformed FTS input (a bare quote, operators,
 * parens) must NOT raise "malformed MATCH expression" — it is normalised away.
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class NoteRepositoryTest {
    private lateinit var db: NoteDatabase
    private lateinit var repo: NoteRepository

    @Before
    fun setUp() {
        db = TestDatabaseHelper.buildInMemoryDatabase(ApplicationProvider.getApplicationContext())
        repo = NoteRepository(db.noteDao(), db.noteSearchDao(), db.tagDao())
        runBlocking {
            SeedNotes.NOTES.forEach { db.noteDao().insert(Note(title = it.title, body = it.body)) }
        }
    }

    @After
    fun tearDown() = db.close()

    @Test
    fun normalQuery_returnsExactMatch() = runBlocking {
        val r = repo.searchNotes("kotlin").first()
        assertEquals(1, r.size)
        assertEquals("Kotlin Coroutines", r[0].title)
    }

    @Test
    fun bareQuote_doesNotCrash_andFallsBackToAllNotes() = runBlocking {
        // Passed raw to MATCH this raises a malformed-expression error; the
        // repository sanitizes it to empty -> falls back to all notes.
        val r = repo.searchNotes("\"").first()
        assertEquals(SeedNotes.NOTES.size, r.size)
    }

    @Test
    fun ftsOperatorsAndParens_doNotCrash() = runBlocking {
        // "NEAR() AND *" would be a malformed MATCH; sanitized to "near* and*",
        // a valid expression that simply matches nothing here. The contract is
        // that no exception is raised.
        val r = repo.searchNotes("NEAR() AND *").first()
        assertEquals(0, r.size)
    }

    @Test
    fun blankQuery_returnsAllNotes() = runBlocking {
        assertEquals(SeedNotes.NOTES.size, repo.searchNotes("   ").first().size)
    }
}
