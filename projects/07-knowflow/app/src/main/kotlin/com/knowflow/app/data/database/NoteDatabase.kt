package com.knowflow.app.data.database

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase
import com.knowflow.app.data.dao.NoteDao
import com.knowflow.app.data.dao.NoteSearchDao
import com.knowflow.app.data.dao.TagDao
import com.knowflow.app.data.entity.Note
import com.knowflow.app.data.entity.NoteFtsEntity
import com.knowflow.app.data.entity.NoteTagCrossRef
import com.knowflow.app.data.entity.Tag
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob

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
        @Volatile
        private var INSTANCE: NoteDatabase? = null

        fun getInstance(
            context: Context,
            scope: CoroutineScope = CoroutineScope(SupervisorJob())
        ): NoteDatabase =
            INSTANCE ?: synchronized(this) {
                INSTANCE ?: buildDatabase(context, scope).also { INSTANCE = it }
            }

        private fun buildDatabase(context: Context, scope: CoroutineScope): NoteDatabase {
            // Use a lazy provider so the callback can reference INSTANCE after it is assigned
            var db: NoteDatabase? = null
            val callback = DatabaseCallback(scope) { db }
            return Room.databaseBuilder(
                context.applicationContext,
                NoteDatabase::class.java,
                "knowflow.db"
            )
                .fallbackToDestructiveMigration()
                .addCallback(callback)
                .build()
                .also { db = it }
        }
    }
}
