package com.soundboard.model;

import java.util.ArrayList;
import java.util.List;

/** A sound of the library - shipped with the app ({@link #BUNDLED}) or the user's own ({@link #USER}). */
public class LibrarySound {
    public static final String BUNDLED = "bundled";
    public static final String USER = "user";

    public String id;
    public String name;
    public String category = "";
    public List<String> tags = new ArrayList<>();
    /** Suggested emoji and color for a key that gets this sound. */
    public String icon = "";
    public String color = "";
    public String source = USER;
    public boolean favorite;
    /** A shipped sound the first page starts with (library.json "featured"). */
    public boolean featured;
    public long size;
    public long createdAt;
    /** Where the file is: below the user library, or below the bundled library (forward slashes). */
    public String fileName;
}
