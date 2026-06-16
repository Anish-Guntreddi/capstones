package com.knowflow.app.data

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * Unit tests for the FTS query sanitizer. Pure JVM (no Robolectric).
 * Proves that arbitrary user input is normalised to a SAFE FTS4 expression.
 */
class FtsQueryTest {
    @Test fun singleToken_isPrefixMatched() =
        assertEquals("kotlin*", FtsQuery.toMatchExpression("kotlin"))

    @Test fun multipleTokens_eachPrefixMatched() =
        assertEquals("bad* query*", FtsQuery.toMatchExpression("bad query"))

    @Test fun tokens_areLowercased() =
        assertEquals("near*", FtsQuery.toMatchExpression("NEAR"))

    @Test fun bareDoubleQuote_yieldsNoTokens() =
        assertEquals("", FtsQuery.toMatchExpression("\""))

    @Test fun onlyMetacharacters_yieldEmpty() =
        assertEquals("", FtsQuery.toMatchExpression("()\"*^:-"))

    @Test fun blank_yieldsEmpty() =
        assertEquals("", FtsQuery.toMatchExpression("   "))

    @Test fun embeddedMetacharacters_areStripped() =
        assertEquals("foo* bar*", FtsQuery.toMatchExpression("foo() \"bar\""))

    @Test fun ftsOperators_becomeHarmlessLiterals() =
        assertEquals("near* and*", FtsQuery.toMatchExpression("NEAR() AND"))
}
