package com.knowflow.app.data.database

import androidx.sqlite.db.SupportSQLiteDatabase
import com.knowflow.app.data.dao.NoteDao
import com.knowflow.app.data.dao.TagDao
import com.knowflow.app.data.entity.Note
import com.knowflow.app.data.entity.NoteTagCrossRef
import com.knowflow.app.data.entity.Tag
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * Seeds the database with exactly 5 deterministic notes on first creation.
 * These notes are the canonical FTS test fixture — their titles and bodies
 * are the source of truth for all FTS golden tests.
 *
 * Seed contract (do NOT change bodies without updating NoteSearchDaoTest):
 *   "kotlin"  -> 1 note  (Kotlin Coroutines)
 *   "android" -> 3 notes (Android Architecture, Room Database, Jetpack Compose)
 *   "fts4"    -> 1 note  (Full-Text Search)
 */
class DatabaseCallback(
    private val scope: CoroutineScope,
    private val databaseProvider: () -> NoteDatabase?
) : androidx.room.RoomDatabase.Callback() {

    override fun onCreate(db: SupportSQLiteDatabase) {
        super.onCreate(db)
        scope.launch(Dispatchers.IO) {
            databaseProvider()?.let { database ->
                populateDatabase(database.noteDao(), database.tagDao())
            }
        }
    }

    private suspend fun populateDatabase(noteDao: NoteDao, tagDao: TagDao) {
        val now = System.currentTimeMillis()

        // Build seed notes from the shared canonical content (SeedNotes) so the
        // runtime seed and the FTS golden tests share one source of truth.
        val seeds = com.knowflow.app.data.SeedNotes.NOTES
        val noteKotlin = Note(title = seeds[0].title, body = seeds[0].body, createdAt = now, updatedAt = now)
        val noteAndroidArch = Note(title = seeds[1].title, body = seeds[1].body, createdAt = now + 1, updatedAt = now + 1)
        val noteRoom = Note(title = seeds[2].title, body = seeds[2].body, createdAt = now + 2, updatedAt = now + 2)
        val noteCompose = Note(title = seeds[3].title, body = seeds[3].body, createdAt = now + 3, updatedAt = now + 3)
        val noteFts = Note(title = seeds[4].title, body = seeds[4].body, createdAt = now + 4, updatedAt = now + 4)

        val kotlinId = noteDao.insert(noteKotlin)
        val androidArchId = noteDao.insert(noteAndroidArch)
        val roomId = noteDao.insert(noteRoom)
        val composeId = noteDao.insert(noteCompose)
        val ftsId = noteDao.insert(noteFts)

        // Insert tags
        val tagKotlinId = tagDao.insertTag(Tag(name = "kotlin"))
        val tagAndroidId = tagDao.insertTag(Tag(name = "android"))
        val tagRoomId = tagDao.insertTag(Tag(name = "room"))

        // Associate notes with tags
        tagDao.insertCrossRef(NoteTagCrossRef(kotlinId, tagKotlinId))
        tagDao.insertCrossRef(NoteTagCrossRef(androidArchId, tagAndroidId))
        tagDao.insertCrossRef(NoteTagCrossRef(roomId, tagAndroidId))
        tagDao.insertCrossRef(NoteTagCrossRef(roomId, tagRoomId))
        tagDao.insertCrossRef(NoteTagCrossRef(composeId, tagAndroidId))
        tagDao.insertCrossRef(NoteTagCrossRef(ftsId, tagRoomId))
    }
}
