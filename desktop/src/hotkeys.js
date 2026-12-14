// hotkeys.js - Global hotkeys: keys that work while another program (a game, OBS) has the focus. The window sends the
// whole list whenever it changes; they are registered with Electron's globalShortcut and reported back by id.

/**
 * @param {{ register: Function, unregister: Function, isRegistered?: Function }} globalShortcut  Electron's, or a fake
 * @param {(id: string) => void} onPress  called with the id of the hotkey that was pressed
 */
export function createHotkeyRegistry(globalShortcut, onPress) {
    let registered = [];

    /** Unregisters everything this registry registered. */
    function clear() {
        for (const accelerator of registered) {
            try {
                globalShortcut.unregister(accelerator);
            } catch {
                // already gone
            }
        }
        registered = [];
    }

    /**
     * Replaces the hotkeys. The first entry wins when two use the same keys.
     * @param {{ id: string, accelerator: string }[]} list
     * @returns {string[]} the accelerators that could not be registered (taken by another program, or invalid)
     */
    function set(list) {
        clear();
        const failed = [];
        const seen = new Set();
        for (const { id, accelerator } of list) {
            if (!accelerator || seen.has(accelerator)) continue;
            seen.add(accelerator);
            let ok = false;
            try {
                ok = globalShortcut.register(accelerator, () => onPress(id));
            } catch {
                ok = false;
            }
            if (ok) registered.push(accelerator);
            else failed.push(accelerator);
        }
        return failed;
    }

    return { set, clear, registered: () => [...registered] };
}
