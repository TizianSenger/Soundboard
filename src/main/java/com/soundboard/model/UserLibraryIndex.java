package com.soundboard.model;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/** user-library.json: the user's own sounds, and which shipped sounds they marked as favorites. */
public class UserLibraryIndex {
    public List<LibrarySound> sounds = new ArrayList<>();
    public Set<String> bundledFavorites = new LinkedHashSet<>();
}
