package com.soundboard.web;

import java.nio.file.Path;
import java.time.Duration;
import java.util.Optional;

import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.MediaTypeFactory;
import org.springframework.http.ResponseEntity;

/** Answers with a file of the library or image store. */
final class Files {

    private Files() {
    }

    /** The file with its media type, cached for long (a file never changes under its id) - or 404. */
    static ResponseEntity<Resource> serve(Optional<Path> path) {
        if (path.isEmpty()) return ResponseEntity.notFound().build();
        Resource resource = new FileSystemResource(path.get());
        MediaType type = MediaTypeFactory.getMediaType(resource).orElse(MediaType.APPLICATION_OCTET_STREAM);
        return ResponseEntity.ok().contentType(type).cacheControl(CacheControl.maxAge(Duration.ofDays(365))).body(resource);
    }
}
