package com.knowflow.app.ui.navigation

import androidx.compose.runtime.Composable
import androidx.navigation.NavType
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.rememberNavController
import androidx.navigation.navArgument
import com.knowflow.app.ui.screen.NoteEditorScreen
import com.knowflow.app.ui.screen.NoteListScreen
import com.knowflow.app.ui.viewmodel.NoteViewModel

private const val ROUTE_NOTE_LIST = "note_list"
private const val ROUTE_NOTE_EDITOR = "note_editor/{noteId}"
private const val ARG_NOTE_ID = "noteId"

@Composable
fun KnowFlowNavGraph(viewModel: NoteViewModel) {
    val navController = rememberNavController()

    NavHost(
        navController = navController,
        startDestination = ROUTE_NOTE_LIST
    ) {
        composable(ROUTE_NOTE_LIST) {
            NoteListScreen(
                viewModel = viewModel,
                onNavigateToEditor = { noteId ->
                    navController.navigate("note_editor/$noteId")
                }
            )
        }

        composable(
            route = ROUTE_NOTE_EDITOR,
            arguments = listOf(
                navArgument(ARG_NOTE_ID) { type = NavType.LongType }
            )
        ) { backStackEntry ->
            val noteId = backStackEntry.arguments?.getLong(ARG_NOTE_ID) ?: -1L
            NoteEditorScreen(
                noteId = noteId,
                viewModel = viewModel,
                onNavigateBack = { navController.popBackStack() }
            )
        }
    }
}
