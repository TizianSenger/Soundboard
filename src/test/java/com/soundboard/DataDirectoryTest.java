package com.soundboard;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

class DataDirectoryTest {

    @TempDir
    Path dir;

    @Test
    void createsItsFolders() {
        DataDirectory data = new DataDirectory(dir.toString(), "");
        assertTrue(Files.isDirectory(data.images()));
        assertTrue(Files.isDirectory(data.userLibrary()));
        assertEquals(dir.toAbsolutePath(), data.root());
        assertEquals(dir.resolve("layout.json").toAbsolutePath(), data.layoutFile());
        assertEquals(dir.resolve("user-library.json").toAbsolutePath(), data.userLibraryIndex());
        assertTrue(data.bundledLibrary().isEmpty());
    }

    @Test
    void bundledLibraryOnlyWhenTheFolderExists() throws Exception {
        String data = dir.resolve("data").toString();
        assertTrue(new DataDirectory(data, dir.resolve("missing").toString()).bundledLibrary().isEmpty());
        Files.createDirectories(dir.resolve("lib"));
        assertEquals(dir.resolve("lib").toAbsolutePath(),
                new DataDirectory(data, dir.resolve("lib").toString()).bundledLibrary().orElseThrow());
    }

    @Test
    void failsClearlyWhenTheFolderCantBeMade() throws Exception {
        Path file = Files.writeString(dir.resolve("a-file"), "x");
        assertThrows(UncheckedIOException.class, () -> new DataDirectory(file, null));
    }
}
