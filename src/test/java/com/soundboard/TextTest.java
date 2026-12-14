package com.soundboard;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class TextTest {

    @Test
    void limitTrimsAndCuts() {
        assertEquals("", Text.limit(null, 5));
        assertEquals("abc", Text.limit("  abc  ", 5));
        assertEquals("abcde", Text.limit("abcdefgh", 5));
    }

    @Test
    void extensionAndBaseName() {
        assertEquals("mp3", Text.extension("A.B.MP3"));
        assertEquals("", Text.extension("noext"));
        assertEquals("", Text.extension(null));
        assertEquals("My Clip", Text.baseName("C:\\music\\My Clip.mp3"));
        assertEquals("plain", Text.baseName("plain"));
        assertEquals("", Text.baseName(null));
        assertEquals("", Text.baseName(" "));
    }

    @Test
    void colorsAndClamping() {
        assertTrue(Text.isColor("#a1B2c3"));
        assertFalse(Text.isColor("red"));
        assertFalse(Text.isColor(null));
        assertEquals(3, Text.clamp(9, 1, 3));
        assertEquals(1, Text.clamp(-2, 1, 3));
        assertEquals(0.5, Text.clamp(Double.NaN, 0, 1, 0.5));
        assertEquals(1.0, Text.clamp(4.0, 0, 1, 0.5));
    }
}
