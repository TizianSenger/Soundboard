package com.soundboard.audio;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.Set;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.soundboard.json.JsonFiles;
import com.soundboard.model.BundledManifest;

class DemoSoundsTest {

    @TempDir
    Path dir;

    @Test
    void everySoundIsAValidAudibleWav() {
        Set<String> files = new HashSet<>();
        for (DemoSounds.Demo demo : DemoSounds.all()) {
            assertTrue(files.add(demo.file()), "file names are unique: " + demo.file());
            assertTrue(demo.color().matches("#[0-9a-f]{6}"), demo.name());
            byte[] wav = demo.wav();
            ByteBuffer header = ByteBuffer.wrap(wav).order(ByteOrder.LITTLE_ENDIAN);
            assertEquals("RIFF", new String(wav, 0, 4));
            assertEquals("WAVE", new String(wav, 8, 4));
            assertEquals(DemoSounds.RATE, header.getInt(24));
            assertEquals(wav.length - 8, header.getInt(4));
            int peak = 0;
            for (int i = 44; i < wav.length; i += 2) peak = Math.max(peak, Math.abs(header.getShort(i)));
            assertTrue(peak > 20000, demo.name() + " is loud enough: " + peak);
        }
        assertEquals(17, files.size());
    }

    @Test
    void silenceDoesNotDivideByZero() {
        assertEquals(64, DemoSounds.wav(new double[10]).length);
    }

    @Test
    void generatorWritesFilesAndKeepsOtherManifestEntries() throws Exception {
        Path library = dir.resolve("library");
        Files.createDirectories(library);
        Files.writeString(library.resolve("library.json"), "{\"sounds\":{\"Mine/x.mp3\":{\"name\":\"Mine\"}}}");
        LibraryGenerator.main(new String[]{library.toString()});
        assertTrue(Files.isRegularFile(library.resolve("Effects/airhorn.wav")));
        BundledManifest manifest = JsonFiles.read(library.resolve("library.json"), BundledManifest.class, BundledManifest::new);
        assertEquals("Mine", manifest.sounds.get("Mine/x.mp3").name);
        assertEquals("Air Horn", manifest.sounds.get("Effects/airhorn.wav").name);
        assertEquals(18, manifest.sounds.size());
    }
}
