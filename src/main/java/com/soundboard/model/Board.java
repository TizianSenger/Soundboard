package com.soundboard.model;

import java.util.ArrayList;
import java.util.List;

/** A page of keys, like a profile page on a stream deck. */
public class Board {
    public String id;
    public String name = "Page";
    public String icon = "🎛️";
    public int rows = 3;
    public int cols = 5;
    public List<Key> keys = new ArrayList<>();
}
