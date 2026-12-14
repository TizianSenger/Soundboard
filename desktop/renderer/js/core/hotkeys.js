// hotkeys.js - Turning a key press into an Electron accelerator ("Ctrl+Alt+K"), showing it nicely, and collecting all
// hotkeys of the layout for the main process (which registers them globally, src/hotkeys.js).

import { t } from './i18n.js';

/** The id under which the stop-all hotkey is reported. */
export const STOP_ALL_ID = 'stop-all';

const MODIFIER_KEYS = new Set(['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'OS']);

/** KeyboardEvent.code -> accelerator key, for keys whose code is not simply "KeyX"/"DigitX". */
const CODE_NAMES = {
    Space: 'Space', Enter: 'Enter', Tab: 'Tab', Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert',
    Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown',
    ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
    Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Backquote: '`',
    Backslash: '\\', Comma: ',', Period: '.', Slash: '/',
    NumpadAdd: 'numadd', NumpadSubtract: 'numsub', NumpadMultiply: 'nummult', NumpadDivide: 'numdiv', NumpadDecimal: 'numdec'
};

/**
 * The accelerator for a keydown event, or null while only modifiers are held. Uses {@code code} (the physical key), so a
 * German keyboard layout gives the same hotkey as the key's position suggests.
 * @param {{ key: string, code: string, ctrlKey: boolean, altKey: boolean, shiftKey: boolean, metaKey: boolean }} event
 */
export function acceleratorFromEvent(event) {
    if (MODIFIER_KEYS.has(event.key)) return null;
    const key = keyName(event.code) ?? keyFromName(event.key);
    if (!key) return null;
    const parts = [];
    if (event.ctrlKey) parts.push('Ctrl');
    if (event.altKey) parts.push('Alt');
    if (event.shiftKey) parts.push('Shift');
    if (event.metaKey) parts.push('Super');
    parts.push(key);
    return parts.join('+');
}

/** Without a code (some synthetic events): a letter, digit or F-key from event.key will do. */
function keyFromName(key) {
    if (/^[a-z0-9]$/i.test(key)) return key.toUpperCase();
    return /^F([1-9]|1[0-9]|2[0-4])$/.test(key) ? key : null;
}

function keyName(code) {
    if (/^Key[A-Z]$/.test(code)) return code.slice(3);
    if (/^Digit[0-9]$/.test(code)) return code.slice(5);
    if (/^F([1-9]|1[0-9]|2[0-4])$/.test(code)) return code;
    if (/^Numpad[0-9]$/.test(code)) return `num${code.slice(6)}`;
    return CODE_NAMES[code] ?? null;
}

/** Whether a hotkey without modifiers would block typing ("A" alone) - only F-keys and the numpad are fine alone. */
export function needsModifier(accelerator) {
    const parts = accelerator.split('+');
    if (parts.length > 1) return false;
    return !/^(F\d+|num.+)$/.test(parts[0]);
}

/** "Ctrl+Alt+K" -> ["Ctrl", "Alt", "K"] (German: "Strg"): the parts as shown on key caps. */
export function displayParts(accelerator) {
    if (!accelerator) return [];
    const names = { Ctrl: t('keycap.ctrl'), Shift: '⇧', Super: '⊞', Up: '↑', Down: '↓', Left: '←', Right: '→', Space: t('keycap.space') };
    return accelerator.split('+').map((part) => names[part] ?? part.replace(/^num/, 'Num '));
}

/**
 * Every hotkey of the layout for the main process: the keys' ({@code id} "<boardId>:<slot>") and stop-all.
 * @returns {{ id: string, accelerator: string }[]}
 */
export function collectHotkeys(layout) {
    const list = [];
    if (layout.settings?.stopAllHotkey) list.push({ id: STOP_ALL_ID, accelerator: layout.settings.stopAllHotkey });
    for (const board of layout.boards) {
        for (const key of board.keys) {
            if (key.hotkey && key.soundId) list.push({ id: `${board.id}:${key.slot}`, accelerator: key.hotkey });
        }
    }
    return list;
}

/** The accelerators used more than once in the list. */
export function duplicates(list) {
    const seen = new Set();
    const twice = new Set();
    for (const { accelerator } of list) {
        if (seen.has(accelerator)) twice.add(accelerator);
        seen.add(accelerator);
    }
    return [...twice];
}

/** "<boardId>:<slot>" -> { boardId, slot }. */
export function parseKeyId(id) {
    const at = id.lastIndexOf(':');
    return { boardId: id.slice(0, at), slot: Number(id.slice(at + 1)) };
}
