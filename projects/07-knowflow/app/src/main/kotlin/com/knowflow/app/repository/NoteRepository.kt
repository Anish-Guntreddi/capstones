package com.knowflow.app.repository

import com.knowflow.app.data.FtsQuery
import com.knowflow.app.data.dao.NoteDao
import com.knowflow.app.data.dao.NoteSearchDao
import com.knowflow.app.data.dao.TagDao
import com.knowflow.app.data.entity.Note
import com.knowflow.app.data.entity.NoteTagCrossRef
import com.knowflow.app.data.entity.Tag
import kotlinx.coroutines.flow.Flow

/**
 * Single data-access facade. The only layer that holds DAO references.
 * All other layers (ViewModel, UI) must go through this class.
 */
class NoteRepository(
    private val noteDao: NoteDao,
    private val noteSearchDao: NoteSearchDao,
    private val tagDao: TagDao
) : INoteRepository {

    override fun getAllNotes(): Flow<List<Note>> = noteDao.getAllNotes()

    override fun getNoteById(id: Long): Flow<Note?> = noteDao.getNoteById(id)

    /**
     * Returns FTS results when the query yields usable tokens; otherwise falls
     * back to getAllNotes() (blank query OR input that is only metacharacters).
     *
     * SECURITY/ROBUSTNESS: the raw input is normalised by [FtsQuery.toMatchExpression]
     * into a metacharacter-free, prefix-matched FTS4 expression, then passed as a
     * BOUND parameter — so it can neither inject SQL nor raise a malformed-MATCH
     * parser error on input like a bare quote, `NEAR()`, or unbalanced parens.
     */
    override fun searchNotes(query: String): Flow<List<Note>> {
        val match = FtsQuery.toMatchExpression(query)
        return if (match.isEmpty()) {
            noteDao.getAllNotes()
        } else {
            noteSearchDao.searchNotes(match)
        }
    }

    override suspend fun insertNote(note: Note): Long = noteDao.insert(note)

    override suspend fun updateNote(note: Note) = noteDao.update(note)

    override suspend fun deleteNote(note: Note) = noteDao.delete(note)

    override fun getAllTags(): Flow<List<Tag>> = tagDao.getAllTags()

    override fun getNotesByTag(tagId: Long): Flow<List<Note>> = tagDao.getNotesByTag(tagId)

    override fun getTagsForNote(noteId: Long): Flow<List<Tag>> = tagDao.getTagsForNote(noteId)

    override suspend fun insertTag(tag: Tag): Long = tagDao.insertTag(tag)

    override suspend fun addTagToNote(noteId: Long, tagId: Long) =
        tagDao.insertCrossRef(NoteTagCrossRef(noteId, tagId))
}
