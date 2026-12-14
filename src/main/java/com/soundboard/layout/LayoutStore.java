package com.soundboard.layout;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.function.Predicate;

import org.springframework.stereotype.Service;

import com.soundboard.DataDirectory;
import com.soundboard.Text;
import com.soundboard.json.JsonFiles;
import com.soundboard.library.LibraryService;
import com.soundboard.model.Board;
import com.soundboard.model.Key;
import com.soundboard.model.Layout;
import com.soundboard.model.LibrarySound;
import com.soundboard.model.PlayMode;
import com.soundboard.model.Settings;

/**
 * Pages, keys and settings (layout.json). The window sends the whole layout when something changed; it is cleaned up here
 * (sizes, colors, modes, keys outside the grid) so a bad request can't break the next start.
 */
@Service
public class LayoutStore {

    /** The largest page: rows and columns. */
    public static final int MAX_SIDE = 12;
    static final String DEFAULT_COLOR = "#ff7a1a";
    /** The UI languages the window has. */
    static final Set<String> LANGUAGES = Set.of("en", "de");
    /** How many keys the first page gets from the library on the very first start. */
    static final int STARTER_KEYS = 10;

    private final DataDirectory data;
    private Layout layout;

    public LayoutStore(DataDirectory data, LibraryService library) {
        this.data = data;
        Layout loaded = JsonFiles.read(data.layoutFile(), Layout.class, () -> null);
        this.layout = loaded == null ? firstStart(library.list()) : clean(loaded);
        save();
    }

    public synchronized Layout get() {
        return layout;
    }

    /** Takes the window's settings and pages (cleaned up). An empty page list is ignored - there is always a page. */
    public synchronized Layout save(Layout changed) {
        Layout merged = new Layout();
        merged.settings = changed.settings != null ? changed.settings : layout.settings;
        merged.boards = changed.boards != null && !changed.boards.isEmpty() ? changed.boards : layout.boards;
        layout = clean(merged);
        save();
        return layout;
    }

    /** Takes a deleted sound off every key. */
    public synchronized void forgetSound(String soundId) {
        forget(key -> soundId.equals(key.soundId), key -> key.soundId = null);
    }

    /** Takes a deleted picture off every key. */
    public synchronized void forgetImage(String imageId) {
        forget(key -> imageId.equals(key.imageId), key -> key.imageId = null);
    }

    private void forget(Predicate<Key> uses, Consumer<Key> clear) {
        boolean changed = false;
        for (Board board : layout.boards) {
            for (Key key : board.keys) {
                if (uses.test(key)) {
                    clear.accept(key);
                    changed = true;
                }
            }
        }
        if (changed) save();
    }

    private void save() {
        JsonFiles.write(data.layoutFile(), layout);
    }

    // ---- first start ----

    /** A first page with sounds of the library - the featured ones first - and an empty second page. */
    static Layout firstStart(List<LibrarySound> library) {
        Layout fresh = new Layout();
        Board main = board("Main", "🔥");
        int slot = 0;
        List<LibrarySound> ordered = new ArrayList<>(library);
        ordered.sort(java.util.Comparator.comparing((LibrarySound sound) -> !sound.featured));
        for (LibrarySound sound : ordered) {
            if (slot >= STARTER_KEYS) break;
            Key key = new Key();
            key.slot = slot++;
            key.label = sound.name;
            key.icon = sound.icon.isEmpty() ? "🔊" : sound.icon;
            key.color = sound.color.isEmpty() ? DEFAULT_COLOR : sound.color;
            key.soundId = sound.id;
            key.mode = PlayMode.RESTART.id();
            main.keys.add(key);
        }
        fresh.boards.add(main);
        fresh.boards.add(board("Stream", "🎙️"));
        return fresh;
    }

    private static Board board(String name, String icon) {
        Board board = new Board();
        board.id = UUID.randomUUID().toString();
        board.name = name;
        board.icon = icon;
        return board;
    }

    // ---- cleaning up ----

    static Layout clean(Layout layout) {
        Layout clean = new Layout();
        clean.settings = clean(layout.settings == null ? new Settings() : layout.settings);
        clean.boards = new ArrayList<>();
        Set<String> ids = new HashSet<>();
        for (Board board : layout.boards == null ? List.<Board>of() : layout.boards) {
            if (board == null) continue;
            Board cleaned = clean(board);
            if (!ids.add(cleaned.id)) cleaned.id = UUID.randomUUID().toString();
            clean.boards.add(cleaned);
        }
        if (clean.boards.isEmpty()) clean.boards.add(board("Main", "🔥"));
        return clean;
    }

    static Board clean(Board board) {
        if (board.id == null || board.id.isBlank()) board.id = UUID.randomUUID().toString();
        board.name = Text.limit(board.name, 40);
        if (board.name.isEmpty()) board.name = "Page";
        board.icon = Text.limit(board.icon, 16);
        board.rows = Text.clamp(board.rows, 1, MAX_SIDE);
        board.cols = Text.clamp(board.cols, 1, MAX_SIDE);
        List<Key> keys = new ArrayList<>();
        Set<Integer> taken = new HashSet<>();
        for (Key key : board.keys == null ? List.<Key>of() : board.keys) {
            if (key == null || key.slot < 0 || key.slot >= board.rows * board.cols || !taken.add(key.slot)) continue;
            keys.add(clean(key));
        }
        board.keys = keys;
        return board;
    }

    static Key clean(Key key) {
        key.label = Text.limit(key.label, 40);
        key.icon = Text.limit(key.icon, 16);
        key.color = Text.isColor(key.color) ? key.color : DEFAULT_COLOR;
        key.volume = Text.clamp(key.volume, 0, 1.5, 1);
        key.mode = PlayMode.of(key.mode).id();
        key.hotkey = Text.limit(key.hotkey, 60);
        return key;
    }

    static Settings clean(Settings settings) {
        settings.masterVolume = Text.clamp(settings.masterVolume, 0, 1, 0.8);
        settings.monitorVolume = Text.clamp(settings.monitorVolume, 0, 1, 0.6);
        settings.outputDeviceId = Text.limit(settings.outputDeviceId, 200);
        settings.monitorDeviceId = Text.limit(settings.monitorDeviceId, 200);
        settings.stopAllHotkey = Text.limit(settings.stopAllHotkey, 60);
        if (!Text.isColor(settings.accent)) settings.accent = DEFAULT_COLOR;
        if (!LANGUAGES.contains(settings.language)) settings.language = "en";
        return settings;
    }
}
