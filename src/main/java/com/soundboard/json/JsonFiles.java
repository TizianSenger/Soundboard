package com.soundboard.json;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.AtomicMoveNotSupportedException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.function.Supplier;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;

/**
 * Reading and writing the JSON files the stores keep. Writes go to a temporary file first and replace the old one in one
 * step, so a crash mid-write never leaves half a file. A file that can't be read is kept aside ({@code .broken-<time>})
 * instead of being overwritten.
 */
public final class JsonFiles {

    private static final Logger LOG = LoggerFactory.getLogger(JsonFiles.class);
    private static final ObjectMapper MAPPER = new ObjectMapper()
            .enable(SerializationFeature.INDENT_OUTPUT)
            .disable(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES);

    private JsonFiles() {
    }

    public static ObjectMapper mapper() {
        return MAPPER;
    }

    /** The file's content, or {@code fallback} if it is missing or can't be read. */
    public static <T> T read(Path file, Class<T> type, Supplier<T> fallback) {
        if (!Files.isRegularFile(file)) return fallback.get();
        try {
            T value = MAPPER.readValue(file.toFile(), type);
            return value == null ? fallback.get() : value;
        } catch (IOException e) {
            Path broken = file.resolveSibling(file.getFileName() + ".broken-" + System.currentTimeMillis());
            LOG.error("{} could not be read - kept as {}, starting fresh", file.getFileName(), broken.getFileName(), e);
            try {
                Files.move(file, broken);
            } catch (IOException moveFailed) {
                LOG.warn("Could not keep {} aside: {}", file, moveFailed.getMessage());
            }
            return fallback.get();
        }
    }

    public static void write(Path file, Object value) {
        Path temp = file.resolveSibling(file.getFileName() + ".tmp");
        try {
            MAPPER.writeValue(temp.toFile(), value);
            try {
                Files.move(temp, file, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
            } catch (AtomicMoveNotSupportedException e) {
                Files.move(temp, file, StandardCopyOption.REPLACE_EXISTING);
            }
        } catch (IOException e) {
            throw new UncheckedIOException("Could not save " + file, e);
        }
    }
}
