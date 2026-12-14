package com.soundboard.model;

import java.util.ArrayList;
import java.util.List;

/** Pages, keys and settings - layout.json, and what the window saves. */
public class Layout {
    public Settings settings = new Settings();
    public List<Board> boards = new ArrayList<>();
}
