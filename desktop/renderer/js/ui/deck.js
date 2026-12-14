// deck.js - The device with its keys in the middle. Press a key to play it; in edit mode a click opens it in the editor.
// Drop a library sound or audio files on a key to put them there; drag keys onto each other (edit mode) to swap them.

import { h, linkOf, replaceChildren } from './dom.js';
import { icon, playModes } from './icons.js';
import { showMenu } from './overlays.js';
import { keyAt, voiceId } from '../core/layout-ops.js';
import { hexToRgb } from '../core/format.js';
import { displayParts } from '../core/hotkeys.js';
import { t } from '../core/i18n.js';

/** Drag-and-drop types between the panels. */
export const DRAG_SOUND = 'application/x-soundboard-sound';
export const DRAG_SLOT = 'application/x-soundboard-slot';

const MIN_KEY = 40;
const MAX_KEY = 156;

/**
 * A key's element - used by the deck and by the editor's preview.
 * @param {object|null} key
 * @param {{ slot: number, index?: number, imageUrl?: (id: string) => string, missing?: boolean }} options
 */
export function renderKey(key, { slot, index = 0, imageUrl, missing = false }) {
    if (!key) {
        return h('button', { class: 'key key--empty', dataset: { slot, testid: `key-${slot}` }, style: { '--i': index }, 'aria-label': t('key.empty', { number: slot + 1 }) },
            h('span', { class: 'key__body' }), icon('plus'));
    }
    const mode = playModes().find((m) => m.id === key.mode);
    const hotkey = displayParts(key.hotkey).join('+');
    return h('button', {
        class: ['key', key.label && 'has-label', missing && 'is-missing'],
        dataset: { slot, testid: `key-${slot}` },
        style: { '--key': key.color, '--key-rgb': hexToRgb(key.color).join(', '), '--i': index },
        title: [key.label, hotkey && t('key.hotkey', { keys: hotkey }), mode && t('key.mode', { mode: mode.name })].filter(Boolean).join('\n'),
        'aria-label': key.label || t('key.number', { number: slot + 1 })
    },
    h('span', { class: 'key__body' }),
    h('span', { class: 'key__screen' }),
    key.imageId && imageUrl ? h('img', { class: 'key__image', src: imageUrl(key.imageId), alt: '', draggable: false }) : null,
    !key.imageId && key.icon ? h('span', { class: 'key__icon' }, key.icon) : null,
    key.label ? h('span', { class: 'key__label' }, key.label) : null,
    h('span', { class: 'key__badges' },
        h('span', { class: 'key__badge', title: mode?.name }, icon(key.mode)),
        key.hotkey ? h('span', { class: 'key__badge' }, hotkey) : null),
    h('span', { class: 'key__eq' }, h('i'), h('i'), h('i')),
    h('span', { class: 'key__progress' }));
}

/** The size of a key so that the page fits into {@code width} x {@code height}. */
export function keySizeFor(width, height, rows, cols) {
    // The chassis adds about 0.16 key per gap and some padding around.
    const byWidth = width / (cols + (cols - 1) * 0.16 + 0.55);
    const byHeight = height / (rows + (rows - 1) * 0.16 + 0.95);
    return Math.round(Math.max(MIN_KEY, Math.min(MAX_KEY, byWidth, byHeight)));
}

export function createDeck(root, app) {
    const grid = h('div', { class: 'device__grid', dataset: { testid: 'deck' } });
    const device = h('div', { class: 'device' }, grid,
        h('div', { class: 'device__brand' }, h('span', { class: 'device__led' }), t('deck.brand')));
    root.append(device);
    let pressed = null;
    let rendered = null;

    const elementAt = (slot) => grid.querySelector(`[data-slot="${slot}"]`);
    app.findKeyElement = elementAt;
    const slotOf = (target) => {
        const element = target.closest?.('.key');
        return element && grid.contains(element) ? Number(element.dataset.slot) : null;
    };

    function fit() {
        const board = app.board();
        const style = getComputedStyle(root);
        const width = root.clientWidth;
        const height = root.clientHeight - parseFloat(style.paddingBottom || '0');
        device.style.setProperty('--key-size', `${keySizeFor(width, height, board.rows, board.cols)}px`);
    }

    function render() {
        const { editMode, selectedSlot, library } = app.state;
        const board = app.board();
        const known = new Set(library.map((sound) => sound.id));
        grid.style.setProperty('--cols', board.cols);
        const keys = [];
        for (let slot = 0; slot < board.rows * board.cols; slot++) {
            const key = keyAt(board, slot);
            const element = renderKey(key, { slot, index: slot, imageUrl: app.api.imageUrl, missing: Boolean(key?.soundId && !known.has(key.soundId)) });
            element.draggable = Boolean(editMode && key && !app.state.miniMode);
            if (slot === selectedSlot) element.classList.add('is-selected');
            keys.push(element);
        }
        replaceChildren(grid, keys);
        root.classList.toggle('is-editing', editMode);
        if (rendered !== board.id) {
            device.classList.remove('deck-switch');
            void device.offsetWidth; // restart the page-switch animation
            device.classList.add('deck-switch');
            rendered = board.id;
        }
        fit();
        markPlaying();
    }

    // ---------- playing state: glow, ring, LED ----------

    let frame = null;
    function markPlaying() {
        const boardId = app.board().id;
        const { playing, loading } = app.state;
        for (const element of grid.querySelectorAll('.key[data-slot]')) {
            const id = voiceId(boardId, Number(element.dataset.slot));
            element.classList.toggle('is-playing', playing.includes(id));
            element.classList.toggle('is-loading', loading.includes(id));
        }
        device.classList.toggle('is-active', playing.some((id) => id.startsWith(`${boardId}:`)));
        if (!frame && grid.querySelector('.is-playing')) frame = requestAnimationFrame(progressFrame);
    }

    function progressFrame() {
        const boardId = app.board().id;
        const playingKeys = grid.querySelectorAll('.key.is-playing');
        for (const element of playingKeys) {
            element.style.setProperty('--progress', app.engine.progress(voiceId(boardId, Number(element.dataset.slot))).toFixed(4));
        }
        frame = playingKeys.length ? requestAnimationFrame(progressFrame) : null;
    }

    // ---------- pressing ----------

    grid.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        const slot = slotOf(event.target);
        if (slot === null) return;
        const board = app.board();
        const key = keyAt(board, slot);
        // Mini mode is for playing only: an empty key does nothing there.
        if (app.state.miniMode && !key?.soundId) return;
        if (app.state.editMode || !key) {
            app.selectKey(slot);
            return;
        }
        pressed = { boardId: board.id, slot, element: elementAt(slot) };
        pressed.element.classList.add('is-pressed');
        app.pressKey(board.id, slot);
    });

    const release = () => {
        if (!pressed) return;
        pressed.element.classList.remove('is-pressed');
        app.releaseKey(pressed.boardId, pressed.slot);
        pressed = null;
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('blur', release);

    grid.addEventListener('keydown', (event) => {
        const slot = slotOf(event.target);
        if (slot === null || (event.key !== 'Enter' && event.key !== ' ') || event.repeat) return;
        event.preventDefault();
        if (app.state.editMode) app.selectKey(slot);
        else app.pressKey(app.board().id, slot);
    });

    grid.addEventListener('contextmenu', (event) => {
        const slot = slotOf(event.target);
        if (slot === null) return;
        event.preventDefault();
        if (app.state.miniMode) return;
        const key = keyAt(app.board(), slot);
        showMenu([
            { id: 'edit', label: t('menu.edit'), icon: 'edit', action: () => app.selectKey(slot) },
            { id: 'play', label: t('menu.play'), icon: 'play', disabled: !key?.soundId, action: () => app.pressKey(app.board().id, slot) },
            '-',
            { id: 'copy', label: t('menu.copy'), icon: 'copy', disabled: !key, action: () => app.copyKey(slot) },
            { id: 'paste', label: t('menu.paste'), icon: 'paste', disabled: !app.state.clipboard, action: () => app.pasteKey(slot) },
            '-',
            { id: 'clear', label: t('menu.clear'), icon: 'trash', danger: true, disabled: !key, action: () => app.clearKey(slot) }
        ], event.clientX, event.clientY);
    });

    // ---------- drag & drop ----------

    grid.addEventListener('dragstart', (event) => {
        const slot = slotOf(event.target);
        if (slot === null) return;
        event.dataTransfer.setData(DRAG_SLOT, String(slot));
        event.dataTransfer.effectAllowed = 'move';
        elementAt(slot).classList.add('is-dragging');
    });
    grid.addEventListener('dragend', () => grid.querySelectorAll('.is-dragging').forEach((e) => e.classList.remove('is-dragging')));

    const accepts = (event) => ['Files', 'text/uri-list', DRAG_SOUND, DRAG_SLOT].some((type) => event.dataTransfer?.types.includes(type));
    grid.addEventListener('dragover', (event) => {
        const slot = slotOf(event.target);
        if (slot === null || !accepts(event)) return;
        event.preventDefault();
        grid.querySelectorAll('.is-drop-target').forEach((e) => e.classList.remove('is-drop-target'));
        elementAt(slot).classList.add('is-drop-target');
    });
    grid.addEventListener('dragleave', (event) => {
        if (!grid.contains(event.relatedTarget)) grid.querySelectorAll('.is-drop-target').forEach((e) => e.classList.remove('is-drop-target'));
    });
    grid.addEventListener('drop', (event) => {
        const slot = slotOf(event.target);
        grid.querySelectorAll('.is-drop-target').forEach((e) => e.classList.remove('is-drop-target'));
        if (slot === null) return;
        event.preventDefault();
        event.stopPropagation();
        const data = event.dataTransfer;
        if (data.files?.length) app.importFiles([...data.files], { slot });
        else if (linkOf(data)) app.importFromUrl(linkOf(data), { slot });
        else if (data.getData(DRAG_SOUND)) app.assignSound(slot, data.getData(DRAG_SOUND));
        else if (data.getData(DRAG_SLOT) !== '') app.swapKeys(Number(data.getData(DRAG_SLOT)), slot);
    });

    // ---------- updates ----------

    app.store.subscribe((_state, changed) => {
        if (['layout', 'boardId', 'editMode', 'selectedSlot', 'library', 'miniMode'].some((key) => changed.has(key))) render();
        else if (changed.has('playing') || changed.has('loading')) markPlaying();
    });
    // Next frame: resizing the keys inside the observer's callback would make it report again in the same frame.
    new ResizeObserver(() => requestAnimationFrame(fit)).observe(root);
    render();
    return { render, elementAt };
}
