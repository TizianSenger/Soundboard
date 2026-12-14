package com.soundboard.images;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import org.springframework.stereotype.Service;

import com.soundboard.DataDirectory;
import com.soundboard.Text;
import com.soundboard.json.JsonFiles;
import com.soundboard.model.ImageIndex;
import com.soundboard.model.ImageInfo;

/** Pictures for keys: kept as {@code images/<id>.<ext>}, listed in images/images.json. */
@Service
public class ImageStore {

    public static final Set<String> IMAGE_TYPES = Set.of("png", "jpg", "jpeg", "gif", "webp", "svg", "bmp");

    private final DataDirectory data;
    private final ImageIndex index;

    public ImageStore(DataDirectory data) {
        this.data = data;
        this.index = JsonFiles.read(indexFile(), ImageIndex.class, ImageIndex::new);
    }

    public synchronized List<ImageInfo> list() {
        return List.copyOf(index.images);
    }

    public synchronized ImageInfo add(String originalName, InputStream content) throws IOException {
        String extension = Text.extension(originalName);
        if (!IMAGE_TYPES.contains(extension)) {
            throw new IllegalArgumentException("Image type ." + extension + " is not supported");
        }
        ImageInfo image = new ImageInfo();
        image.id = UUID.randomUUID().toString();
        image.name = Text.limit(Text.baseName(originalName), 80);
        image.fileName = image.id + "." + extension;
        image.createdAt = System.currentTimeMillis();
        image.size = Files.copy(content, data.images().resolve(image.fileName), StandardCopyOption.REPLACE_EXISTING);
        index.images.add(image);
        JsonFiles.write(indexFile(), index);
        return image;
    }

    public synchronized boolean delete(String id) {
        Optional<ImageInfo> image = index.images.stream().filter(i -> i.id.equals(id)).findFirst();
        if (image.isEmpty()) return false;
        index.images.remove(image.get());
        try {
            Files.deleteIfExists(data.images().resolve(image.get().fileName));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        JsonFiles.write(indexFile(), index);
        return true;
    }

    public synchronized Optional<Path> file(String id) {
        return index.images.stream().filter(i -> i.id.equals(id)).findFirst()
                .map(i -> data.images().resolve(i.fileName)).filter(Files::isRegularFile);
    }

    private Path indexFile() {
        return data.images().resolve("images.json");
    }
}
