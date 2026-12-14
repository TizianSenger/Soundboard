package com.soundboard.audio;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;

import com.soundboard.json.JsonFiles;
import com.soundboard.model.BundledManifest;

/**
 * Writes the generated sounds ({@link DemoSounds}) into a library folder as {@code Effects/<file>.wav} and adds them to its
 * library.json (entries of other files there stay). Run by scripts\generate-library.ps1:
 *
 * <pre>java -cp target/classes;... com.soundboard.audio.LibraryGenerator library</pre>
 */
public final class LibraryGenerator {

    public static final String CATEGORY = "Effects";

    private LibraryGenerator() {
    }

    public static void main(String[] args) throws IOException {
        Path root = Path.of(args.length > 0 ? args[0] : "library");
        int written = generate(root);
        System.out.println(written + " sounds written to " + root.resolve(CATEGORY).toAbsolutePath());
    }

    /** Writes every generated sound below {@code root}; returns how many. */
    public static int generate(Path root) throws IOException {
        Path folder = root.resolve(CATEGORY);
        Files.createDirectories(folder);
        Path manifestFile = root.resolve("library.json");
        BundledManifest manifest = JsonFiles.read(manifestFile, BundledManifest.class, BundledManifest::new);
        int count = 0;
        for (DemoSounds.Demo demo : DemoSounds.all()) {
            Files.write(folder.resolve(demo.file() + ".wav"), demo.wav());
            BundledManifest.Entry entry = new BundledManifest.Entry();
            entry.name = demo.name();
            entry.icon = demo.icon();
            entry.color = demo.color();
            entry.tags = new ArrayList<>(demo.tags());
            manifest.sounds.put(CATEGORY + "/" + demo.file() + ".wav", entry);
            count++;
        }
        JsonFiles.write(manifestFile, manifest);
        return count;
    }
}
