package com.soundboard.library;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;

import org.springframework.stereotype.Service;

import com.soundboard.DataDirectory;
import com.soundboard.Text;
import com.soundboard.json.JsonFiles;
import com.soundboard.model.BundledManifest;
import com.soundboard.model.LibrarySound;
import com.soundboard.model.UserLibraryIndex;

/**
 * The sound library - the "database" of sounds the keys pick from. Two parts, shown as one list:
 *
 * <ul>
 * <li><b>Bundled</b>: every audio file below the shipped library folder (the repository's {@code library\}). Its first
 * folder is the category. Read-only; it is scanned once at start. Ids are derived from the path, so keys keep their
 * sound across updates.</li>
 * <li><b>User</b>: sounds imported in the app. Copied into the user's data folder and listed in user-library.json -
 * kept for good, per Windows user.</li>
 * </ul>
 */
@Service
public class LibraryService {

    /** File types the library accepts - what Chromium's audio decoder plays. */
    public static final Set<String> AUDIO_TYPES = Set.of("mp3", "wav", "ogg", "oga", "flac", "m4a", "aac", "opus", "webm");
    /** Where imported sounds go when no category is given. */
    public static final String DEFAULT_CATEGORY = "My Sounds";
    /** The category of shipped files that are in no folder. */
    public static final String GENERAL_CATEGORY = "General";
    static final String MANIFEST = "library.json";

    private final DataDirectory data;
    private final List<LibrarySound> bundled;
    private final UserLibraryIndex user;

    public LibraryService(DataDirectory data) {
        this.data = data;
        this.bundled = data.bundledLibrary().map(LibraryService::scanBundled).orElse(List.of());
        this.user = JsonFiles.read(data.userLibraryIndex(), UserLibraryIndex.class, UserLibraryIndex::new);
        bundled.forEach(sound -> sound.favorite = user.bundledFavorites.contains(sound.id));
    }

    /** Every sound, sorted by category, then name. */
    public synchronized List<LibrarySound> list() {
        List<LibrarySound> all = new ArrayList<>(bundled);
        all.addAll(user.sounds);
        all.sort(Comparator.comparing((LibrarySound s) -> s.category.toLowerCase())
                .thenComparing(s -> s.name.toLowerCase()));
        return all;
    }

    public synchronized Optional<LibrarySound> find(String id) {
        return Stream.concat(bundled.stream(), user.sounds.stream()).filter(s -> s.id.equals(id)).findFirst();
    }

    /** Copies an uploaded file into the user library. */
    public synchronized LibrarySound add(String originalName, String category, InputStream content) throws IOException {
        String extension = Text.extension(originalName);
        if (!AUDIO_TYPES.contains(extension)) {
            throw new IllegalArgumentException("File type ." + extension + " is not supported - allowed: "
                    + String.join(", ", AUDIO_TYPES.stream().sorted().toList()));
        }
        LibrarySound sound = new LibrarySound();
        sound.id = UUID.randomUUID().toString();
        sound.name = Text.limit(Text.baseName(originalName), 80);
        if (sound.name.isEmpty()) sound.name = "Sound";
        sound.category = categoryOrDefault(category);
        sound.source = LibrarySound.USER;
        sound.fileName = sound.id + "." + extension;
        sound.createdAt = System.currentTimeMillis();
        sound.size = Files.copy(content, data.userLibrary().resolve(sound.fileName), StandardCopyOption.REPLACE_EXISTING);
        user.sounds.add(sound);
        save();
        return sound;
    }

    /**
     * Changes what the user may change: for their own sounds name, category and tags; for every sound whether it is a
     * favorite. Null fields stay as they are.
     */
    public synchronized Optional<LibrarySound> update(String id, SoundChanges changes) {
        Optional<LibrarySound> found = find(id);
        found.ifPresent(sound -> {
            boolean own = LibrarySound.USER.equals(sound.source);
            if (own && changes.name() != null && !changes.name().isBlank()) sound.name = Text.limit(changes.name(), 80);
            if (own && changes.category() != null) sound.category = categoryOrDefault(changes.category());
            if (own && changes.tags() != null) sound.tags = cleanTags(changes.tags());
            if (changes.favorite() != null) {
                sound.favorite = changes.favorite();
                // A shipped sound's favorite mark lives in the user's index - the shipped files are read-only.
                if (!own && sound.favorite) user.bundledFavorites.add(sound.id);
                if (!own && !sound.favorite) user.bundledFavorites.remove(sound.id);
            }
            save();
        });
        return found;
    }

    /** Deletes one of the user's own sounds (shipped ones can't be deleted). */
    public synchronized boolean delete(String id) {
        Optional<LibrarySound> sound = user.sounds.stream().filter(s -> s.id.equals(id)).findFirst();
        if (sound.isEmpty()) return false;
        user.sounds.remove(sound.get());
        try {
            Files.deleteIfExists(data.userLibrary().resolve(sound.get().fileName));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        save();
        return true;
    }

    /** The audio file of a sound, if it is there. */
    public synchronized Optional<Path> file(String id) {
        return find(id).map(this::pathOf).filter(Files::isRegularFile);
    }

    private Path pathOf(LibrarySound sound) {
        if (LibrarySound.BUNDLED.equals(sound.source)) {
            return data.bundledLibrary().map(root -> root.resolve(sound.fileName)).orElse(Path.of(""));
        }
        return data.userLibrary().resolve(sound.fileName);
    }

    private void save() {
        JsonFiles.write(data.userLibraryIndex(), user);
    }

    private static String categoryOrDefault(String category) {
        String clean = Text.limit(category, 40);
        return clean.isEmpty() ? DEFAULT_CATEGORY : clean;
    }

    private static List<String> cleanTags(List<String> tags) {
        return tags.stream().map(t -> Text.limit(t, 24).toLowerCase()).filter(t -> !t.isEmpty()).distinct().limit(12).toList();
    }

    // ---- the bundled library ----

    /** Every audio file below {@code root}, with what library.json says about it. */
    static List<LibrarySound> scanBundled(Path root) {
        BundledManifest manifest = JsonFiles.read(root.resolve(MANIFEST), BundledManifest.class, BundledManifest::new);
        try (Stream<Path> files = Files.walk(root)) {
            return files.filter(Files::isRegularFile)
                    .filter(f -> AUDIO_TYPES.contains(Text.extension(f.getFileName().toString())))
                    .map(f -> bundledSound(root, f, manifest))
                    .toList();
        } catch (IOException e) {
            throw new UncheckedIOException("Cannot read the sound library " + root, e);
        }
    }

    private static LibrarySound bundledSound(Path root, Path file, BundledManifest manifest) {
        String relative = root.relativize(file).toString().replace('\\', '/');
        BundledManifest.Entry entry = manifest.sounds.getOrDefault(relative, new BundledManifest.Entry());
        LibrarySound sound = new LibrarySound();
        sound.id = "b-" + shortHash(relative);
        sound.source = LibrarySound.BUNDLED;
        sound.fileName = relative;
        sound.name = entry.name != null ? entry.name : Text.baseName(relative);
        int slash = relative.indexOf('/');
        sound.category = slash > 0 ? relative.substring(0, slash) : GENERAL_CATEGORY;
        sound.icon = entry.icon == null ? "" : entry.icon;
        sound.color = Text.isColor(entry.color) ? entry.color : "";
        sound.tags = entry.tags == null ? new ArrayList<>() : cleanTags(entry.tags);
        sound.featured = entry.featured;
        try {
            sound.size = Files.size(file);
        } catch (IOException e) {
            sound.size = 0;
        }
        return sound;
    }

    static String shortHash(String text) {
        try {
            byte[] digest = MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(digest, 0, 8);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** What {@link #update} may change; null = unchanged. */
    public record SoundChanges(String name, String category, List<String> tags, Boolean favorite) {
    }
}
