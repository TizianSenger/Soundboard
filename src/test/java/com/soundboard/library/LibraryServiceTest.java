package com.soundboard.library;

import static com.soundboard.TestFiles.bytes;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.soundboard.DataDirectory;
import com.soundboard.TestFiles;
import com.soundboard.library.LibraryService.SoundChanges;
import com.soundboard.model.LibrarySound;

class LibraryServiceTest {

    @TempDir
    Path dir;
    DataDirectory data;

    @BeforeEach
    void setUp() throws Exception {
        data = new DataDirectory(dir.resolve("data"), TestFiles.bundledLibrary(dir));
    }

    private static LibrarySound named(LibraryService library, String name) {
        return library.list().stream().filter(s -> s.name.equals(name)).findFirst().orElseThrow();
    }

    @Test
    void scansTheBundledLibraryWithItsManifest() {
        LibraryService library = new LibraryService(data);
        List<LibrarySound> all = library.list();
        assertEquals(3, all.size(), "only audio files");
        LibrarySound horn = named(library, "Air Horn");
        assertEquals("Effekte", horn.category);
        assertEquals("📯", horn.icon);
        assertEquals(List.of("hype"), horn.tags);
        assertTrue(horn.featured);
        assertEquals(4, horn.size);
        assertEquals(LibrarySound.BUNDLED, horn.source);
        assertTrue(horn.id.startsWith("b-"));
        assertEquals("Sprüche", named(library, "hi").category);
        assertEquals(LibraryService.GENERAL_CATEGORY, named(library, "loose").category);
        assertEquals("Effekte", all.get(0).category, "sorted by category");
        assertTrue(library.file(horn.id).isPresent());
    }

    @Test
    void bundledIdsStayTheSameAcrossStarts() {
        String first = named(new LibraryService(data), "Air Horn").id;
        assertEquals(first, named(new LibraryService(data), "Air Horn").id);
    }

    @Test
    void worksWithoutABundledLibrary() {
        assertTrue(new LibraryService(new DataDirectory(dir.resolve("other"), null)).list().isEmpty());
    }

    @Test
    void importsKeepsAndDeletesOwnSounds() throws Exception {
        LibraryService library = new LibraryService(data);
        LibrarySound mine = library.add("C:\\Downloads\\Bruh Sound.MP3", " ", bytes(1, 2, 3));
        assertEquals("Bruh Sound", mine.name);
        assertEquals(LibraryService.DEFAULT_CATEGORY, mine.category);
        assertEquals(3, mine.size);
        assertTrue(library.file(mine.id).isPresent());

        LibraryService restarted = new LibraryService(data);
        assertEquals("Bruh Sound", restarted.find(mine.id).orElseThrow().name, "kept for good");
        assertTrue(restarted.delete(mine.id));
        assertFalse(restarted.delete(mine.id));
        assertTrue(restarted.file(mine.id).isEmpty());
        assertFalse(Files.exists(data.userLibrary().resolve(mine.fileName)));
    }

    @Test
    void importWithoutAUsableName() throws Exception {
        LibrarySound sound = new LibraryService(data).add(".wav", "Memes", bytes(1));
        assertEquals("Sound", sound.name);
        assertEquals("Memes", sound.category);
    }

    @Test
    void refusesFilesThatAreNoAudio() {
        LibraryService library = new LibraryService(data);
        assertThrows(IllegalArgumentException.class, () -> library.add("virus.exe", null, bytes()));
    }

    @Test
    void ownSoundsCanBeRenamedTaggedAndFavorited() throws Exception {
        LibraryService library = new LibraryService(data);
        LibrarySound mine = library.add("a.wav", "X", bytes(1));
        library.update(mine.id, new SoundChanges("  New  ", "Memes", List.of("Funny", "funny", "", "LOL"), true));
        LibrarySound changed = new LibraryService(data).find(mine.id).orElseThrow();
        assertEquals("New", changed.name);
        assertEquals("Memes", changed.category);
        assertEquals(List.of("funny", "lol"), changed.tags);
        assertTrue(changed.favorite);

        library.update(mine.id, new SoundChanges(" ", null, null, null));
        assertEquals("New", library.find(mine.id).orElseThrow().name, "a blank name is ignored");
    }

    @Test
    void bundledSoundsCanOnlyBeFavorited() {
        LibraryService library = new LibraryService(data);
        String id = named(library, "Air Horn").id;
        library.update(id, new SoundChanges("Renamed", "Other", List.of("x"), true));
        LibrarySound horn = named(new LibraryService(data), "Air Horn");
        assertTrue(horn.favorite, "favorite kept in the user's index");
        assertEquals("Effekte", horn.category);
        assertFalse(library.delete(id), "shipped sounds can't be deleted");

        library.update(id, new SoundChanges(null, null, null, false));
        assertFalse(named(new LibraryService(data), "Air Horn").favorite);
    }

    @Test
    void unknownIds() {
        LibraryService library = new LibraryService(data);
        assertTrue(library.update("nope", new SoundChanges("x", null, null, null)).isEmpty());
        assertTrue(library.file("nope").isEmpty());
    }

    @Test
    void bundledFileGoneMeansNoFile() throws Exception {
        LibraryService library = new LibraryService(data);
        LibrarySound horn = named(library, "Air Horn");
        Files.delete(dir.resolve("bundled/Effekte/horn.wav"));
        assertTrue(library.file(horn.id).isEmpty());
    }

    @Test
    void shortHashIsStable() {
        assertEquals(16, LibraryService.shortHash("a").length());
        assertEquals(LibraryService.shortHash("Effekte/x.wav"), LibraryService.shortHash("Effekte/x.wav"));
    }
}
