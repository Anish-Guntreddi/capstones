package com.knowflow.app.repository

import com.knowflow.app.data.entity.Note
import com.knowflow.app.data.entity.Tag
import kotlinx.coroutines.flow.Flow

/**
 * Interface for the note repository. Extracted so that NoteViewModel can be tested
 * against a fake implementation (FakeNoteRepository) without needing Room.
 */
interface INoteRepository {
    fun getAllNotes(): Flow<List<Note>>
    fun getNoteById(id: Long): Flow<Note?>

    /**
     * Returns FTS search results when query is non-blank.
     * Falls back to getAllNotes() when query is blank.
     * Appends '*' internally for prefix matching — callers pass the raw term.
     */
    fun searchNotes(query: String): Flow<List<Note>>

    suspend fun insertNote(note: Note): Long
    suspend fun updateNote(note: Note)
    suspend fun deleteNote(note: Note)

    fun getAllTags(): Flow<List<Tag>>
    fun getNotesByTag(tagId: Long): Flow<List<Note>>
    fun getTagsForNote(noteId: Long): Flow<List<Tag>>
    suspend fun insertTag(tag: Tag): Long
    suspend fun addTagToNote(noteId: Long, tagId: Long)
}
