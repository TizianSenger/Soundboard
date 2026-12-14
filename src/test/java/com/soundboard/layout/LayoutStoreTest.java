package com.soundboard.layout;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.soundboard.DataDirectory;
import com.soundboard.TestFiles;
import com.soundboard.library.LibraryService;
import com.soundboard.model.Board;
import com.soundboard.model.Key;
import com.soundboard.model.Layout;
import com.soundboard.model.LibrarySound;
import com.soundboard.model.PlayMode;
import com.soundboard.model.Settings;

class LayoutStoreTest {

    @TempDir
    Path dir;
    DataDirectory data;
    LibraryService library;

    @BeforeEach
    void setUp() throws Exception {
        data = new DataDirectory(dir.resolve("data"), TestFiles.bundledLibrary(dir));
        library = new LibraryService(data);
    }

    @Test
    void firstStartFillsThePageFromTheLibrary() {
        Layout layout = new LayoutStore(data, library).get();
        assertEquals(2, layout.boards.size());
        Board main = layout.boards.get(0);
        assertEquals(3, main.keys.size());
        Key horn = main.keys.stream().filter(k -> k.label.equals("Air Horn")).findFirst().orElseThrow();
        assertEquals("📯", horn.icon);
        assertEquals("#ff3d71", horn.color);
        assertEquals(PlayMode.RESTART.id(), horn.mode);
        Key loose = main.keys.stream().filter(k -> k.label.equals("loose")).findFirst().orElseThrow();
        assertEquals("🔊", loose.icon, "a sound without emoji gets a speaker");
        assertEquals(LayoutStore.DEFAULT_COLOR, loose.color);
    }

    @Test
    void firstStartTakesAtMostAPageOfSounds() {
        List<LibrarySound> many = new ArrayList<>();
        for (int i = 0; i < 30; i++) {
            LibrarySound sound = new LibrarySound();
            sound.id = "s" + i;
            sound.name = "S" + i;
            many.add(sound);
        }
        many.get(25).featured = true;
        Layout layout = LayoutStore.firstStart(many);
        assertEquals(LayoutStore.STARTER_KEYS, layout.boards.get(0).keys.size());
        assertEquals("s25", layout.boards.get(0).keys.get(0).soundId, "featured sounds come first");
    }

    @Test
    void savesCleansAndSurvivesARestart() {
        LayoutStore store = new LayoutStore(data, library);
        Board board = new Board();
        board.id = null;
        board.name = "  ";
        board.rows = 99;
        board.cols = 2;
        Key inside = new Key();
        inside.slot = 3;
        inside.mode = "nonsense";
        inside.volume = 7;
        inside.color = "blue";
        Key twice = new Key();
        twice.slot = 3;
        Key outside = new Key();
        outside.slot = 500;
        board.keys = Arrays.asList(inside, twice, outside, null);
        Settings settings = new Settings();
        settings.masterVolume = Double.NaN;
        settings.accent = "nope";
        settings.outputDeviceId = null;
        settings.language = "klingon";
        Layout changed = new Layout();
        changed.settings = settings;
        changed.boards = Arrays.asList(board, null);
        store.save(changed);

        Layout reloaded = new LayoutStore(data, library).get();
        Board saved = reloaded.boards.get(0);
        assertEquals(1, reloaded.boards.size());
        assertEquals("Page", saved.name);
        assertEquals(LayoutStore.MAX_SIDE, saved.rows);
        assertEquals(1, saved.keys.size());
        assertEquals("toggle", saved.keys.get(0).mode);
        assertEquals(1.5, saved.keys.get(0).volume);
        assertEquals(LayoutStore.DEFAULT_COLOR, saved.keys.get(0).color);
        assertEquals(0.8, reloaded.settings.masterVolume);
        assertEquals(LayoutStore.DEFAULT_COLOR, reloaded.settings.accent);
        assertEquals("en", reloaded.settings.language);
        assertEquals("", reloaded.settings.outputDeviceId);
    }

    @Test
    void partialSavesKeepTheRest() {
        LayoutStore store = new LayoutStore(data, library);
        Layout onlySettings = new Layout();
        onlySettings.boards = List.of();
        onlySettings.settings.masterVolume = 0.3;
        Layout saved = store.save(onlySettings);
        assertEquals(2, saved.boards.size(), "an empty page list is ignored");
        assertEquals(0.3, saved.settings.masterVolume);

        Layout onlyBoards = new Layout();
        onlyBoards.settings = null;
        onlyBoards.boards = List.of(saved.boards.get(1));
        assertEquals(0.3, store.save(onlyBoards).settings.masterVolume);
    }

    @Test
    void duplicatePageIdsAreMadeUnique() {
        Board a = new Board();
        a.id = "same";
        Board b = new Board();
        b.id = "same";
        Layout layout = new Layout();
        layout.boards = List.of(a, b);
        Layout clean = LayoutStore.clean(layout);
        assertNotEquals(clean.boards.get(0).id, clean.boards.get(1).id);
    }

    @Test
    void nothingAtAllStillGivesAPage() {
        Layout empty = new Layout();
        empty.settings = null;
        empty.boards = null;
        assertEquals(1, LayoutStore.clean(empty).boards.size());
        Board noKeys = new Board();
        noKeys.keys = null;
        assertTrue(LayoutStore.clean(noKeys).keys.isEmpty());
    }

    @Test
    void forgetsDeletedSoundsAndPictures() {
        LayoutStore store = new LayoutStore(data, library);
        Key key = store.get().boards.get(0).keys.get(0);
        key.imageId = "img";
        store.forgetSound(key.soundId);
        store.forgetImage("img");
        store.forgetImage("unknown");
        Key reloaded = new LayoutStore(data, library).get().boards.get(0).keys.get(0);
        assertNull(reloaded.soundId);
        assertNull(reloaded.imageId);
    }

    @Test
    void playModes() {
        assertEquals(PlayMode.LOOP, PlayMode.of("loop"));
        assertEquals(PlayMode.TOGGLE, PlayMode.of(null));
        assertEquals(List.of("toggle", "restart", "overlap", "loop", "hold"), PlayMode.ids());
    }
}
