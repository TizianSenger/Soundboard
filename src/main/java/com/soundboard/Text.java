package com.soundboard;

import java.nio.file.Path;
import java.util.Locale;

/** Small helpers for the names and values users type in. */
public final class Text {

    private Text() {
    }

    /** Trimmed and cut to {@code max} characters; null becomes "". */
    public static String limit(String text, int max) {
        String trimmed = text == null ? "" : text.strip();
        return trimmed.length() > max ? trimmed.substring(0, max) : trimmed;
    }

    /** The extension of a file name, lower case, without the dot ("" if none). */
    public static String extension(String fileName) {
        int dot = fileName == null ? -1 : fileName.lastIndexOf('.');
        return dot < 0 ? "" : fileName.substring(dot + 1).toLowerCase(Locale.ROOT);
    }

    /** "C:\music\My Clip.mp3" -> "My Clip": the file name of an upload without folders and extension. */
    public static String baseName(String fileName) {
        if (fileName == null || fileName.isBlank()) return "";
        String name = Path.of(fileName.replace('\\', '/')).getFileName().toString();
        String extension = extension(name);
        return extension.isEmpty() ? name : name.substring(0, name.length() - extension.length() - 1);
    }

    public static boolean isColor(String value) {
        return value != null && value.matches("#[0-9a-fA-F]{6}");
    }

    public static int clamp(int value, int min, int max) {
        return Math.max(min, Math.min(max, value));
    }

    /** Clamped; NaN becomes {@code fallback}. */
    public static double clamp(double value, double min, double max, double fallback) {
        return Double.isNaN(value) ? fallback : Math.max(min, Math.min(max, value));
    }
}
