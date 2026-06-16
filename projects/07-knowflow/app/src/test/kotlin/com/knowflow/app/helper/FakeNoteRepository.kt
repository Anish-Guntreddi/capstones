package com.knowflow.app.helper

import com.knowflow.app.data.entity.Note
import com.knowflow.app.data.entity.Tag
import com.knowflow.app.repository.INoteRepository
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.map

class FakeNoteRepository : INoteRepository {

    val insertedNotes = mutableListOf<Note>()
    val updatedNotes = mutableListOf<Note>()
    val deletedNotes = mutableListOf<Note>()

    private val notesFlow = MutableStateFlow<List<Note>>(emptyList())
    private val tagsFlow = MutableStateFlow<List<Tag>>(emptyList())
    private var nextId = 1L

    fun emitNotes(notes: List<Note>) {
        notesFlow.value = notes
    }

    fun emitTags(tags: List<Tag>) {
        tagsFlow.value = tags
    }

    override fun getAllNotes(): Flow<List<Note>> = notesFlow

    override fun getNoteById(id: Long): Flow<Note?> =
        notesFlow.map { notes -> notes.find { it.id == id } }

    override fun searchNotes(query: String): Flow<List<Note>> =
        if (query.isBlank()) {
            notesFlow
        } else {
            val term = query.trimEnd('*').lowercase()
            notesFlow.map { notes ->
                notes.filter { note ->
                    note.title.lowercase().contains(term) || note.body.lowercase().contains(term)
                }
            }
        }

    override suspend fun insertNote(note: Note): Long {
        val withId = note.copy(id = nextId++)
        insertedNotes += withId
        notesFlow.value = notesFlow.value + withId
        return withId.id
    }

    override suspend fun updateNote(note: Note) {
        updatedNotes += note
        notesFlow.value = notesFlow.value.map { if (it.id == note.id) note else it }
    }

    override suspend fun deleteNote(note: Note) {
        deletedNotes += note
        notesFlow.value = notesFlow.value.filter { it.id != note.id }
    }

    override fun getAllTags(): Flow<List<Tag>> = tagsFlow

    override fun getNotesByTag(tagId: Long): Flow<List<Note>> =
        notesFlow.map { notes -> notes.filter { it.id % 2 == tagId % 2 } }

    override fun getTagsForNote(noteId: Long): Flow<List<Tag>> =
        tagsFlow.map { tags -> tags.take(1) }

    override suspend fun insertTag(tag: Tag): Long = nextId++

    override suspend fun addTagToNote(noteId: Long, tagId: Long) { /* no-op in fake */ }
}
