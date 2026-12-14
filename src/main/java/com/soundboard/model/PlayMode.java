package com.soundboard.model;

import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/** How a key plays its sound. The window implements them (audio-engine.js); the backend only checks the name. */
public enum PlayMode {
    /** Press plays, press again stops. */
    TOGGLE,
    /** Every press starts from the beginning. */
    RESTART,
    /** Every press starts another copy, on top of those still playing. */
    OVERLAP,
    /** Plays in a loop until pressed again. */
    LOOP,
    /** Plays while the key is held down. */
    HOLD;

    public String id() {
        return name().toLowerCase(Locale.ROOT);
    }

    public static List<String> ids() {
        return Arrays.stream(values()).map(PlayMode::id).toList();
    }

    /** The mode with this id, or TOGGLE for anything unknown. */
    public static PlayMode of(String id) {
        return Arrays.stream(values()).filter(m -> m.id().equals(id)).findFirst().orElse(TOGGLE);
    }
}
