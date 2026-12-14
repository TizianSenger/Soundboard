package com.soundboard;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;

/** Shared test helpers: bytes as a stream, a small bundled library on disk. */
public final class TestFiles {

    private TestFiles() {
    }

    public static InputStream bytes(int... values) {
        byte[] data = new byte[values.length];
        for (int i = 0; i < values.length; i++) data[i] = (byte) values[i];
        return new ByteArrayInputStream(data);
    }

    /**
     * A bundled library below {@code dir}: Effekte/horn.wav (described in library.json), Sprüche/hi.mp3 (not described),
     * loose.ogg (no folder) and notes.txt (not audio).
     */
    public static Path bundledLibrary(Path dir) throws IOException {
        Path root = dir.resolve("bundled");
        Files.createDirectories(root.resolve("Effekte"));
        Files.createDirectories(root.resolve("Sprüche"));
        Files.write(root.resolve("Effekte/horn.wav"), new byte[]{1, 2, 3, 4});
        Files.write(root.resolve("Sprüche/hi.mp3"), new byte[]{5, 6});
        Files.write(root.resolve("loose.ogg"), new byte[]{7});
        Files.writeString(root.resolve("notes.txt"), "not a sound");
        Files.writeString(root.resolve("library.json"), """
                {"sounds": {"Effekte/horn.wav": {"name": "Air Horn", "icon": "📯", "color": "#ff3d71",
                 "tags": ["Hype", "hype", " "], "featured": true}}}""");
        return root;
    }
}
