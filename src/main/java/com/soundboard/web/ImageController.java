package com.soundboard.web;

import java.io.IOException;
import java.util.List;

import org.springframework.core.io.Resource;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.soundboard.images.ImageStore;
import com.soundboard.layout.LayoutStore;
import com.soundboard.model.ImageInfo;

/** Pictures for keys. */
@RestController
@RequestMapping("/api/images")
public class ImageController {

    private final ImageStore images;
    private final LayoutStore layouts;

    public ImageController(ImageStore images, LayoutStore layouts) {
        this.images = images;
        this.layouts = layouts;
    }

    @GetMapping
    public List<ImageInfo> list() {
        return images.list();
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ImageInfo add(@RequestParam("file") MultipartFile file) throws IOException {
        return images.add(file.getOriginalFilename(), file.getInputStream());
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable String id) {
        if (!images.delete(id)) return ResponseEntity.notFound().build();
        layouts.forgetImage(id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id}/file")
    public ResponseEntity<Resource> file(@PathVariable String id) {
        return Files.serve(images.file(id));
    }
}
