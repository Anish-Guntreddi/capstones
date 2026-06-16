package com.knowflow.app.helper

import android.content.Context
import androidx.room.Room
import com.knowflow.app.data.database.NoteDatabase

object TestDatabaseHelper {
    fun buildInMemoryDatabase(context: Context): NoteDatabase =
        Room.inMemoryDatabaseBuilder(context, NoteDatabase::class.java)
            .allowMainThreadQueries()
            .build()
}
