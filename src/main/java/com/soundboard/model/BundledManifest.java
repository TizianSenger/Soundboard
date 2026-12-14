package com.soundboard.model;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * library/library.json (optional): nicer names, emojis, colors and tags for files of the shipped library, by their path
 * below it ("Effekte/airhorn.wav"). A file without an entry shows with its file name, in the category of its folder.
 */
public class BundledManifest {
    public Map<String, Entry> sounds = new LinkedHashMap<>();

    public static class Entry {
        public String name;
        public String icon;
        public String color;
        public List<String> tags;
        /** Put on the first page on the very first start. */
        public boolean featured;
    }
}
