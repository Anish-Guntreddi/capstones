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
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class NoteDaoTest {

    private lateinit var db: NoteDatabase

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

    @Test
    fun insertNote_andQueryById_returnsNote() = runBlocking {
        val note = Note(title = "Test Title", body = "Test Body")
        val id = db.noteDao().insert(note)

        val retrieved = db.noteDao().getNoteById(id).firstValue()

        assertEquals(id, retrieved?.id)
        assertEquals("Test Title", retrieved?.title)
        assertEquals("Test Body", retrieved?.body)
    }

    @Test
    fun updateNote_reflectsChange() = runBlocking {
        val note = Note(title = "Original", body = "Body")
        val id = db.noteDao().insert(note)
        val inserted = db.noteDao().getNoteById(id).firstValue()!!

        db.noteDao().update(inserted.copy(title = "Updated Title"))

        val updated = db.noteDao().getNoteById(id).firstValue()
        assertEquals("Updated Title", updated?.title)
    }

    @Test
    fun deleteNote_removesFromAllNotes() = runBlocking {
        val note1 = Note(title = "Keep", body = "Keep body")
        val note2 = Note(title = "Delete", body = "Delete body")

        val id1 = db.noteDao().insert(note1)
        val id2 = db.noteDao().insert(note2)

        val toDelete = db.noteDao().getNoteById(id2).firstValue()!!
        db.noteDao().delete(toDelete)

        val allNotes = db.noteDao().getAllNotes().firstValue()
        assertEquals(1, allNotes.size)
        assertEquals(id1, allNotes[0].id)
    }

    @Test
    fun getAllNotes_emptyDatabase_returnsEmptyList() {
        val notes = db.noteDao().getAllNotes().firstValue()
        assertEquals(emptyList<Note>(), notes)
    }

    @Test
    fun getAllNotes_returnsMostRecentFirst() = runBlocking {
        val older = Note(title = "Older", body = "Older body", updatedAt = 1000L)
        val newer = Note(title = "Newer", body = "Newer body", updatedAt = 2000L)

        db.noteDao().insert(older)
        db.noteDao().insert(newer)

        val notes = db.noteDao().getAllNotes().firstValue()
        assertEquals(2, notes.size)
        assertEquals("Newer", notes[0].title)
        assertEquals("Older", notes[1].title)
    }
}
