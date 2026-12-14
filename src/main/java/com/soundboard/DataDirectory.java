package com.soundboard;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Optional;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * Where the soundboard keeps its files.
 *
 * <ul>
 * <li>{@link #root()} - the user's data (per Windows user: {@code %APPDATA%\Soundboard} when installed,
 * {@code data\} when started from the repository): layout.json, images, the user's own sounds.</li>
 * <li>{@link #bundledLibrary()} - the read-only sound library shipped with the app (the repository's {@code library\}
 * folder, copied into the installer by release.bat).</li>
 * </ul>
 *
 * Both are set by the Electron window through the environment ({@code SOUNDBOARD_DATA}, {@code SOUNDBOARD_LIBRARY}),
 * or as Spring properties ({@code soundboard.data}, {@code soundboard.library}) - otherwise the working directory and
 * no bundled library.
 */
@Component
public class DataDirectory {

    private final Path root;
    private final Path bundledLibrary;

    /** From Spring's settings: soundboard.data / soundboard.library, or the environment variables of the same name. */
    @Autowired
    public DataDirectory(@Value("${soundboard.data:${SOUNDBOARD_DATA:}}") String root,
                         @Value("${soundboard.library:${SOUNDBOARD_LIBRARY:}}") String bundledLibrary) {
        this(Path.of(root), bundledLibrary.isBlank() ? null : Path.of(bundledLibrary));
    }

    /** @param bundledLibrary the shipped library, or null for none */
    public DataDirectory(Path root, Path bundledLibrary) {
        this.root = root.toAbsolutePath().normalize();
        this.bundledLibrary = bundledLibrary == null ? null : bundledLibrary.toAbsolutePath().normalize();
        try {
            Files.createDirectories(images());
            Files.createDirectories(userLibrary());
        } catch (IOException e) {
            throw new UncheckedIOException("Cannot create the data folder " + this.root, e);
        }
    }

    public Path root() {
        return root;
    }

    /** Pages, keys and settings. */
    public Path layoutFile() {
        return root.resolve("layout.json");
    }

    /** Pictures for keys, with their index images.json. */
    public Path images() {
        return root.resolve("images");
    }

    /** The user's own sounds (imported in the app), kept for good, with their index user-library.json. */
    public Path userLibrary() {
        return root.resolve("library");
    }

    public Path userLibraryIndex() {
        return root.resolve("user-library.json");
    }

    /** The library shipped with the app, if there is one. */
    public Optional<Path> bundledLibrary() {
        return Optional.ofNullable(bundledLibrary).filter(Files::isDirectory);
    }
}
