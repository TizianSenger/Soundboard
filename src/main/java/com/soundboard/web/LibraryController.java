package com.soundboard.web;

import java.io.IOException;
import java.util.List;

import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.soundboard.layout.LayoutStore;
import com.soundboard.library.LibraryService;
import com.soundboard.library.LibraryService.SoundChanges;
import com.soundboard.library.UrlImporter;
import com.soundboard.model.LibrarySound;

/** The sound library: list, import, rename/tag/favorite, delete, and the audio files themselves. */
@RestController
@RequestMapping("/api/library")
public class LibraryController {

    private final LibraryService library;
    private final LayoutStore layouts;
    private final UrlImporter importer;

    public LibraryController(LibraryService library, LayoutStore layouts, UrlImporter importer) {
        this.library = library;
        this.layouts = layouts;
        this.importer = importer;
    }

    /** What the window sends to import a sound from a link. */
    public record LinkImport(String url, String category) {
    }

    /** Downloads the sound behind a link (a file, or a page with a sound on it) into the user's library. */
    @PostMapping("/import-url")
    public LibrarySound importUrl(@RequestBody LinkImport request) throws IOException, InterruptedException {
        UrlImporter.Download download = importer.fetch(request.url());
        return library.add(download.fileName(), request.category(), download.stream());
    }

    @GetMapping
    public List<LibrarySound> list() {
        return library.list();
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public LibrarySound add(@RequestParam("file") MultipartFile file,
                            @RequestParam(name = "category", required = false) String category) throws IOException {
        return library.add(file.getOriginalFilename(), category, file.getInputStream());
    }

    @PatchMapping("/{id}")
    public ResponseEntity<LibrarySound> update(@PathVariable String id, @RequestBody SoundChanges changes) {
        return ResponseEntity.of(library.update(id, changes));
    }

    /** Deletes one of the user's own sounds and takes it off every key. */
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable String id) {
        if (!library.delete(id)) return ResponseEntity.notFound().build();
        layouts.forgetSound(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id}/file")
    public ResponseEntity<Resource> file(@PathVariable String id) {
        return Files.serve(library.file(id));
    }
}
