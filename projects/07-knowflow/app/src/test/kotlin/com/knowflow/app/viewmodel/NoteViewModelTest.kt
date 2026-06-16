package com.knowflow.app.viewmodel

import com.knowflow.app.data.entity.Note
import com.knowflow.app.data.entity.Tag
import com.knowflow.app.helper.FakeNoteRepository
import com.knowflow.app.ui.viewmodel.NoteViewModel
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceUntilIdle
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@OptIn(ExperimentalCoroutinesApi::class)
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34])
class NoteViewModelTest {

    // UnconfinedTestDispatcher ensures flows are collected eagerly — no manual subscription needed
    private val testDispatcher = UnconfinedTestDispatcher()
    private lateinit var fakeRepo: FakeNoteRepository
    private lateinit var viewModel: NoteViewModel

    @Before
    fun setUp() {
        Dispatchers.setMain(testDispatcher)
        fakeRepo = FakeNoteRepository()
        viewModel = NoteViewModel(fakeRepo)
    }

    @After
    fun tearDown() {
        Dispatchers.resetMain()
    }

    private val sampleNotes = listOf(
        Note(id = 1L, title = "Kotlin Coroutines", body = "Kotlin coroutines simplify async programming with suspend functions"),
        Note(id = 2L, title = "Android Architecture", body = "MVVM with ViewModel and StateFlow keeps UI and logic separated"),
        Note(id = 3L, title = "Room Database", body = "Room provides an abstraction layer over SQLite for Android"),
        Note(id = 4L, title = "Jetpack Compose", body = "Compose is a modern declarative UI toolkit for Android"),
        Note(id = 5L, title = "Full-Text Search", body = "FTS4 in SQLite enables fast full-text search across notes bodies")
    )

    @Test
    fun initialState_notesIsEmpty() = runTest {
        // Start a subscriber so StateFlow is active
        val job = launch { viewModel.notes.collect {} }
        advanceUntilIdle()
        assertEquals(emptyList<Note>(), viewModel.notes.value)
        job.cancel()
    }

    @Test
    fun onSearchQueryChange_updatesSearchQuery() = runTest {
        viewModel.onSearchQueryChange("kotlin")
        advanceUntilIdle()
        assertEquals("kotlin", viewModel.searchQuery.value)
    }

    @Test
    fun onSearchQueryChange_nonBlank_triggersFtsSearch() = runTest {
        val job = launch { viewModel.notes.collect {} }

        fakeRepo.emitNotes(sampleNotes)
        advanceUntilIdle()

        viewModel.onSearchQueryChange("kotlin")
        advanceUntilIdle()

        val notes = viewModel.notes.value
        assertTrue(
            "FTS search for 'kotlin' should return at least 1 note, got: $notes",
            notes.isNotEmpty()
        )
        assertTrue(
            "FTS search should return the Kotlin Coroutines note",
            notes.any { it.title == "Kotlin Coroutines" }
        )
        job.cancel()
    }

    @Test
    fun onSearchQueryChange_blank_returnsAllNotes() = runTest {
        val job = launch { viewModel.notes.collect {} }

        fakeRepo.emitNotes(sampleNotes)
        advanceUntilIdle()

        viewModel.onSearchQueryChange("")
        advanceUntilIdle()

        assertEquals(5, viewModel.notes.value.size)
        job.cancel()
    }

    @Test
    fun onTagSelected_filtersNotesByTag() = runTest {
        val job = launch { viewModel.notes.collect {} }

        fakeRepo.emitNotes(sampleNotes)
        advanceUntilIdle()

        viewModel.onTagSelected(1L)
        advanceUntilIdle()

        assertEquals(1L, viewModel.selectedTagId.value)
        // FakeNoteRepository.getNotesByTag returns notes where id % 2 == tagId % 2
        // tagId=1 -> odd IDs: 1, 3, 5
        val notes = viewModel.notes.value
        assertTrue("Tag filter should return notes, got: $notes", notes.isNotEmpty())
        job.cancel()
    }

    @Test
    fun onTagSelected_null_clearsTagFilter() = runTest {
        val job = launch { viewModel.notes.collect {} }

        fakeRepo.emitNotes(sampleNotes)
        advanceUntilIdle()

        viewModel.onTagSelected(1L)
        advanceUntilIdle()

        viewModel.onTagSelected(null)
        advanceUntilIdle()

        assertEquals(null, viewModel.selectedTagId.value)
        // With no tag and blank query, should show all notes
        assertEquals(5, viewModel.notes.value.size)
        job.cancel()
    }

    @Test
    fun saveNote_delegatesToRepository() = runTest {
        val note = Note(title = "New Note", body = "New body")
        viewModel.saveNote(note)
        advanceUntilIdle()

        assertEquals(1, fakeRepo.insertedNotes.size)
        assertEquals("New Note", fakeRepo.insertedNotes[0].title)
    }

    @Test
    fun deleteNote_delegatesToRepository() = runTest {
        val note = Note(id = 1L, title = "To Delete", body = "Delete me")
        fakeRepo.emitNotes(listOf(note))
        advanceUntilIdle()

        viewModel.deleteNote(note)
        advanceUntilIdle()

        assertEquals(1, fakeRepo.deletedNotes.size)
        assertEquals("To Delete", fakeRepo.deletedNotes[0].title)
    }
}
