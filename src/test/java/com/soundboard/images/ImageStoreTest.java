package com.soundboard.images;

import static com.soundboard.TestFiles.bytes;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.nio.file.Path;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import com.soundboard.DataDirectory;
import com.soundboard.model.ImageInfo;

class ImageStoreTest {

    @TempDir
    Path dir;

    @Test
    void addsListsAndDeletesPictures() throws Exception {
        DataDirectory data = new DataDirectory(dir, null);
        ImageStore store = new ImageStore(data);
        ImageInfo image = store.add("cat.PNG", bytes(1, 2));
        assertEquals("cat", image.name);
        assertTrue(image.fileName.endsWith(".png"));
        assertTrue(store.file(image.id).isPresent());

        ImageStore restarted = new ImageStore(data);
        assertEquals(1, restarted.list().size());
        assertTrue(restarted.delete(image.id));
        assertFalse(restarted.delete(image.id));
        assertTrue(restarted.file(image.id).isEmpty());
        assertTrue(new ImageStore(data).list().isEmpty());
    }

    @Test
    void refusesOtherFiles() {
        ImageStore store = new ImageStore(new DataDirectory(dir, null));
        assertThrows(IllegalArgumentException.class, () -> store.add("x.mp3", bytes()));
    }
}
