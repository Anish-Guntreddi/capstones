package com.knowflow.app.data.dao

import androidx.room.Dao
import androidx.room.Query
import com.knowflow.app.data.entity.Note
import kotlinx.coroutines.flow.Flow

/**
 * DAO for full-text search queries against the notes_fts virtual table.
 *
 * SECURITY INVARIANT: The search term is ALWAYS passed as a bound parameter (:query).
 * It must NEVER be string-interpolated or concatenated into the query string.
 * Callers are responsible for appending '*' for prefix matching (e.g. "kotlin*").
 */
@Dao
interface NoteSearchDao {

    @Query(
        """
        SELECT notes.* FROM notes
        JOIN notes_fts ON notes.rowid = notes_fts.rowid
        WHERE notes_fts MATCH :query
        ORDER BY notes.updatedAt DESC
        """
    )
    fun searchNotes(query: String): Flow<List<Note>>
}
