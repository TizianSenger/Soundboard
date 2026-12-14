package com.soundboard.model;

/** One key of a page, at {@link #slot} (row * cols + col). */
public class Key {
    public int slot;
    public String label = "";
    /** An emoji shown on the key - not shown when {@link #imageId} is set. */
    public String icon = "";
    /** A picture of the image store, or null. */
    public String imageId;
    public String color = "#ff7a1a";
    /** A sound of the library, or null. */
    public String soundId;
    public double volume = 1.0;
    /** One of {@link PlayMode#ids()}. */
    public String mode = PlayMode.TOGGLE.id();
    /** Global hotkey (Electron accelerator, e.g. "Ctrl+Alt+1"), "" = none. */
    public String hotkey = "";
    /** Fade out instead of cutting off when stopped. */
    public boolean fadeOut = false;
}
