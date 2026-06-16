package com.knowflow.app.data

/**
 * Builds a SAFE SQLite FTS4 MATCH expression from raw user input.
 *
 * Passing user text straight into `MATCH` (even as a bound parameter) does not
 * prevent FTS *parser* errors: a bare double-quote, an unbalanced paren, or an
 * operator like `NEAR()` raises "malformed MATCH expression" at runtime. This
 * normalises the input to word tokens only (letters/digits/underscore), lower-
 * cases them, and prefix-matches each (`token*`), which is always a valid FTS4
 * expression and cannot inject or crash.
 *
 * Returns an empty string when the input contains no usable tokens; callers
 * treat that the same as a blank query (show all notes).
 */
object FtsQuery {
    private val TOKEN = Regex("[\\p{L}\\p{N}_]+")

    fun toMatchExpression(raw: String): String =
        TOKEN.findAll(raw)
            .map { it.value.lowercase() }
            .joinToString(" ") { "$it*" }
}
