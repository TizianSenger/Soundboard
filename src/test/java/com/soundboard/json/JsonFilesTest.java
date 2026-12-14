package com.soundboard.json;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.stream.Stream;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.soundboard.model.Settings;

class JsonFilesTest {

    @TempDir
    Path dir;

    @Test
    void writesAndReadsBack() {
        Path file = dir.resolve("s.json");
        Settings settings = new Settings();
        settings.accent = "#123456";
        JsonFiles.write(file, settings);
        assertEquals("#123456", JsonFiles.read(file, Settings.class, Settings::new).accent);
        assertFalse(Files.exists(dir.resolve("s.json.tmp")), "no temporary file left");
    }

    @Test
    void missingFileGivesTheFallback() {
        assertEquals(0.8, JsonFiles.read(dir.resolve("none.json"), Settings.class, Settings::new).masterVolume);
    }

    @Test
    void brokenFileIsKeptAsideAndTheFallbackUsed() throws Exception {
        Path file = Files.writeString(dir.resolve("bad.json"), "{ not json");
        assertEquals("#ff7a1a", JsonFiles.read(file, Settings.class, Settings::new).accent);
        assertFalse(Files.exists(file));
        try (Stream<Path> files = Files.list(dir)) {
            assertTrue(files.anyMatch(f -> f.getFileName().toString().startsWith("bad.json.broken-")));
        }
    }

    @Test
    void nullContentGivesTheFallback() throws Exception {
        Path file = Files.writeString(dir.resolve("null.json"), "null");
        assertEquals(0.8, JsonFiles.read(file, Settings.class, Settings::new).masterVolume);
    }

    @Test
    void writingIntoAMissingFolderFails() {
        assertThrows(UncheckedIOException.class, () -> JsonFiles.write(dir.resolve("no/such/file.json"), new Settings()));
    }

    @Test
    void ignoresUnknownFields() {
        Path file = dir.resolve("u.json");
        JsonFiles.write(file, Map.of("accent", "#abcdef", "fromTheFuture", 1));
        assertEquals("#abcdef", JsonFiles.read(file, Settings.class, Settings::new).accent);
        assertNotNull(JsonFiles.mapper());
    }
}
