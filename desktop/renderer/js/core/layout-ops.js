// layout-ops.js - Everything one can do to pages and keys, as pure functions: each takes a layout and returns a new one
// (the old one is never changed), so the store sees what changed and undo would be easy.
//
// Shapes (as the backend keeps them, see Layout.java):
//   layout = { settings, boards: [board] }
//   board  = { id, name, icon, rows, cols, keys: [key] }
//   key    = { slot, label, icon, imageId, color, soundId, volume, mode, hotkey, fadeOut }

export const MAX_SIDE = 12;
export const PLAY_MODES = ['toggle', 'restart', 'overlap', 'loop', 'hold'];
export const DEFAULT_COLOR = '#ff7a1a';

/** A key as the backend creates it, at {@code slot}. */
export function emptyKey(slot) {
    return { slot, label: '', icon: '', imageId: null, color: DEFAULT_COLOR, soundId: null, volume: 1, mode: 'toggle', hotkey: '', fadeOut: false };
}

export function findBoard(layout, boardId) {
    return layout.boards.find((board) => board.id === boardId) ?? layout.boards[0];
}

export function keyAt(board, slot) {
    return board.keys.find((key) => key.slot === slot) ?? null;
}

/** The first slot without a key, or -1 if the page is full. */
export function firstFreeSlot(board) {
    const taken = new Set(board.keys.map((key) => key.slot));
    for (let slot = 0; slot < board.rows * board.cols; slot++) if (!taken.has(slot)) return slot;
    return -1;
}

/** The layout with {@code board} changed by {@code change(board)}. */
export function updateBoard(layout, boardId, change) {
    return { ...layout, boards: layout.boards.map((board) => (board.id === boardId ? change(board) : board)) };
}

/** The board with the key at {@code slot} changed by {@code patch} - created if the slot was empty. */
export function setKey(board, slot, patch) {
    const existing = keyAt(board, slot);
    const key = { ...(existing ?? emptyKey(slot)), ...patch, slot };
    const keys = existing ? board.keys.map((k) => (k.slot === slot ? key : k)) : [...board.keys, key];
    return { ...board, keys };
}

export function clearKey(board, slot) {
    return { ...board, keys: board.keys.filter((key) => key.slot !== slot) };
}

/** Moves the key at {@code from} to {@code to}; a key there moves to {@code from}. */
export function swapKeys(board, from, to) {
    if (from === to) return board;
    const keys = board.keys.map((key) => {
        if (key.slot === from) return { ...key, slot: to };
        if (key.slot === to) return { ...key, slot: from };
        return key;
    });
    return { ...board, keys };
}

/**
 * A key for a library sound: its name, emoji and color - unless the key has a look of its own. A key that still shows
 * the name of its previous sound ({@code previous}) counts as not customized: it takes the new sound's look.
 */
export function assignSound(board, slot, sound, previous = null) {
    const existing = keyAt(board, slot);
    const fresh = !existing || (!existing.label && !existing.icon && !existing.imageId)
        || (previous !== null && existing.label === previous.name && !existing.imageId);
    return setKey(board, slot, {
        soundId: sound.id,
        ...(fresh ? { label: sound.name, icon: sound.icon || '🔊', color: sound.color || existing?.color || DEFAULT_COLOR } : {})
    });
}

/**
 * Puts the sounds onto the free keys, starting at {@code fromSlot} if that is free. Returns the board and how many did
 * not fit.
 */
export function fillFreeSlots(board, sounds, fromSlot = -1) {
    let next = board;
    let rest = 0;
    sounds.forEach((sound, index) => {
        const slot = index === 0 && fromSlot >= 0 && !keyAt(next, fromSlot) ? fromSlot : firstFreeSlot(next);
        if (slot < 0) rest++;
        else next = assignSound(next, slot, sound);
    });
    return { board: next, rest };
}

/**
 * A page of another size. Keys keep their row and column where they still fit; the others move to free keys, and only
 * if the page is too small for all of them are the last ones dropped.
 */
export function resizeBoard(board, rows, cols) {
    const newRows = clamp(rows, 1, MAX_SIDE);
    const newCols = clamp(cols, 1, MAX_SIDE);
    const placed = [];
    const homeless = [];
    for (const key of [...board.keys].sort((a, b) => a.slot - b.slot)) {
        const row = Math.floor(key.slot / board.cols);
        const col = key.slot % board.cols;
        if (row < newRows && col < newCols) placed.push({ ...key, slot: row * newCols + col });
        else homeless.push(key);
    }
    let next = { ...board, rows: newRows, cols: newCols, keys: placed };
    for (const key of homeless) {
        const slot = firstFreeSlot(next);
        if (slot < 0) break;
        next = { ...next, keys: [...next.keys, { ...key, slot }] };
    }
    return next;
}

export function addBoard(layout, { id, name = 'New page', icon = '✨', rows = 3, cols = 5 }) {
    return { ...layout, boards: [...layout.boards, { id, name, icon, rows, cols, keys: [] }] };
}

/** The layout without that page - the last page can't be removed. */
export function removeBoard(layout, boardId) {
    if (layout.boards.length <= 1) return layout;
    return { ...layout, boards: layout.boards.filter((board) => board.id !== boardId) };
}

export function moveBoard(layout, from, to) {
    if (from === to || from < 0 || to < 0 || from >= layout.boards.length || to >= layout.boards.length) return layout;
    const boards = [...layout.boards];
    const [moved] = boards.splice(from, 1);
    boards.splice(to, 0, moved);
    return { ...layout, boards };
}

/** A copy of a page under a new id; {@code name} makes the copy's name from the original's. */
export function duplicateBoard(layout, boardId, newId, name = (n) => `${n} (copy)`) {
    const source = layout.boards.find((board) => board.id === boardId);
    if (!source) return layout;
    const copy = { ...structuredClone(source), id: newId, name: name(source.name) };
    const index = layout.boards.indexOf(source);
    const boards = [...layout.boards];
    boards.splice(index + 1, 0, copy);
    return { ...layout, boards };
}

export function updateSettings(layout, patch) {
    return { ...layout, settings: { ...layout.settings, ...patch } };
}

/** Every key with that sound, on any page - for "Sound gelöscht". */
export function keysWithSound(layout, soundId) {
    return layout.boards.flatMap((board) => board.keys.filter((key) => key.soundId === soundId).map((key) => ({ board, key })));
}

/** Takes a sound off every key. */
export function forgetSound(layout, soundId) {
    return {
        ...layout,
        boards: layout.boards.map((board) => ({
            ...board,
            keys: board.keys.map((key) => (key.soundId === soundId ? { ...key, soundId: null } : key))
        }))
    };
}

/** The id a key's sound plays under in the audio engine: one id for the same key on the same page. */
export function voiceId(boardId, slot) {
    return `${boardId}:${slot}`;
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, Math.round(Number(value) || min)));
}
