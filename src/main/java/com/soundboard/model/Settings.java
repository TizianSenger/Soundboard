package com.soundboard.model;

/** Global settings: volumes, where sound goes, the look. */
public class Settings {
    public double masterVolume = 0.8;
    /** The main output (e.g. a virtual cable into the stream or call); "" = Windows default. */
    public String outputDeviceId = "";
    /** Hear yourself: a second output (headphones) playing the same sounds. */
    public boolean monitorEnabled = false;
    public String monitorDeviceId = "";
    public double monitorVolume = 0.6;
    /** Global hotkey (Electron accelerator) that stops every sound. */
    public String stopAllHotkey = "";
    public String accent = "#ff7a1a";
    /** The UI language: "en" or "de". */
    public String language = "en";
    public boolean showLabels = true;
    /** The particle burst when a key is pressed. */
    public boolean particles = true;
    /** Whether the library panel on the right is shown. */
    public boolean libraryOpen = true;
}
