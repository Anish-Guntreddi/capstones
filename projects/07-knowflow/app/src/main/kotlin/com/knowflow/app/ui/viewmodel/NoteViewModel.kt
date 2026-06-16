package com.knowflow.app.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewModelScope
import com.knowflow.app.data.entity.Note
import com.knowflow.app.data.entity.Tag
import com.knowflow.app.repository.INoteRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.flatMapLatest
import kotlinx.coroutines.flow.stateIn

class NoteViewModel(private val repository: INoteRepository) : ViewModel() {

    private val _searchQuery = MutableStateFlow("")
    val searchQuery: StateFlow<String> = _searchQuery.asStateFlow()

    private val _selectedTagId = MutableStateFlow<Long?>(null)
    val selectedTagId: StateFlow<Long?> = _selectedTagId.asStateFlow()

    /**
     * Reactive notes list. Re-evaluates whenever searchQuery or selectedTagId changes.
     * Tag filter takes priority over search when a tag is selected.
     */
    val notes: StateFlow<List<Note>> =
        combine(_searchQuery, _selectedTagId) { query, tagId -> Pair(query, tagId) }
            .flatMapLatest { (query, tagId) ->
                when {
                    tagId != null -> repository.getNotesByTag(tagId)
                    else -> repository.searchNotes(query)
                }
            }
            .stateIn(
                scope = viewModelScope,
                started = SharingStarted.WhileSubscribed(5_000),
                initialValue = emptyList()
            )

    val allTags: StateFlow<List<Tag>> =
        repository.getAllTags()
            .stateIn(
                scope = viewModelScope,
                started = SharingStarted.WhileSubscribed(5_000),
                initialValue = emptyList()
            )

    fun onSearchQueryChange(query: String) {
        _searchQuery.value = query
    }

    fun onTagSelected(tagId: Long?) {
        _selectedTagId.value = tagId
    }

    suspend fun saveNote(note: Note): Long = repository.insertNote(note)

    suspend fun updateNote(note: Note) = repository.updateNote(note)

    suspend fun deleteNote(note: Note) = repository.deleteNote(note)
}

class NoteViewModelFactory(private val repository: INoteRepository) : ViewModelProvider.Factory {
    @Suppress("UNCHECKED_CAST")
    override fun <T : ViewModel> create(modelClass: Class<T>): T {
        return NoteViewModel(repository) as T
    }
}
