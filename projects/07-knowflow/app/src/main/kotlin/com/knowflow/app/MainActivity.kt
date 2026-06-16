package com.knowflow.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.lifecycle.lifecycleScope
import com.knowflow.app.data.database.NoteDatabase
import com.knowflow.app.repository.NoteRepository
import com.knowflow.app.ui.navigation.KnowFlowNavGraph
import com.knowflow.app.ui.theme.KnowFlowTheme
import com.knowflow.app.ui.viewmodel.NoteViewModelFactory

class MainActivity : ComponentActivity() {

    private val viewModel by viewModels<com.knowflow.app.ui.viewmodel.NoteViewModel> {
        val db = NoteDatabase.getInstance(applicationContext, lifecycleScope)
        val repository = NoteRepository(db.noteDao(), db.noteSearchDao(), db.tagDao())
        NoteViewModelFactory(repository)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            KnowFlowTheme {
                KnowFlowNavGraph(viewModel = viewModel)
            }
        }
    }
}
