// app.js - The window's controller: holds the state (core/store.js) and does everything the views ask for - play keys,
// change pages and keys, import sounds, save. Views only read the state and call these methods; they never talk to the
// backend or the audio engine themselves.
//
// State (store):
//   layout       pages, keys and settings - saved to the backend shortly after each change
//   library      the sound library (bundled + own sounds)
//   images       pictures for keys
//   boardId      the page shown
//   selectedSlot the key open in the editor (edit mode), or null
//   editMode     whether clicks edit keys instead of playing them
//   query, category   the library panel's search
//   playing      voice ids that are playing ("<page>:<slot>", "preview:<sound>")
//   loading      voice ids whose sound is being loaded
//   clipboard    a copied key
//   miniMode     only the deck, always on top - for playing, nothing else

import { createStore } from './core/store.js';
import * as ops from './core/layout-ops.js';
import { ALL, replaceSound } from './core/library-filter.js';
import { STOP_ALL_ID, collectHotkeys, parseKeyId } from './core/hotkeys.js';
import { hexToRgb } from './core/format.js';
import { debounce, newId } from './core/timing.js';
import { t } from './core/i18n.js';
import { confirmDialog, promptDialog, toast } from './ui/overlays.js';

/** How long after the last change the layout is saved. */
export const SAVE_DELAY_MS = 400;
const PREVIEW_PREFIX = 'preview:';

export class App {
    /**
     * @param {object} deps
     * @param {ReturnType<import('./core/api.js').createApi>} deps.api
     * @param {object} deps.bridge   window.soundboard (preload.cjs)
     * @param {import('./core/audio-engine.js').AudioEngine} deps.engine
     * @param {ReturnType<import('./core/sound-cache.js').createSoundCache>} deps.sounds
     * @param {{ layout: object, library: object[], images: object[], info: object }} deps.initial
     */
    constructor({ api, bridge, engine, sounds, initial }) {
        this.api = api;
        this.bridge = bridge;
        this.engine = engine;
        this.sounds = sounds;
        /** Set by main.js: the particle effect, and a way to find a key's element for it. */
        this.particles = null;
        this.findKeyElement = () => null;
        this.store = createStore({
            layout: initial.layout,
            library: initial.library,
            images: initial.images,
            info: initial.info,
            boardId: initial.layout.boards[0].id,
            selectedSlot: null,
            editMode: false,
            query: '',
            category: ALL,
            playing: [],
            loading: [],
            clipboard: null,
            miniMode: false
        });
        this.saveSoon = debounce(() => this.save(), SAVE_DELAY_MS);
        this.lastHotkeys = '';
        engine.onChange((ids) => this.store.set({ playing: ids }));
        bridge.onHotkey((id) => this.onHotkey(id));
        bridge.onBackendStopped?.((code) => toast(t('error.backendStopped', { code }), { type: 'error', ms: 10000 }));
        this.store.subscribe((state, changed) => {
            if (changed.has('layout')) {
                this.syncHotkeys();
                this.applySettings();
            }
        });
    }

    get state() {
        return this.store.get();
    }

    /** The page shown. */
    board() {
        return ops.findBoard(this.state.layout, this.state.boardId);
    }

    soundById(id) {
        return this.state.library.find((sound) => sound.id === id) ?? null;
    }

    /** Applies the loaded settings and hotkeys once, after the views are there. */
    async start() {
        this.lastSettings = null;
        await this.applySettings();
        await this.syncHotkeys();
        this.preloadBoard();
    }

    // ---------- saving ----------

    /** Changes the layout with {@code change(layout)} and saves it soon. */
    changeLayout(change) {
        this.store.set({ layout: change(this.state.layout) });
        this.saveSoon();
    }

    /** Changes the shown page with {@code change(board)}. */
    changeBoard(change) {
        const { id } = this.board();
        this.changeLayout((layout) => ops.updateBoard(layout, id, change));
    }

    async save() {
        try {
            await this.api.saveLayout(this.state.layout);
        } catch (error) {
            toast(t('error.save', { error: error.message }), { type: 'error' });
        }
    }

    // ---------- settings & hotkeys ----------

    /** Volumes and devices to the engine; accent color, labels and particles to the page - when they changed. */
    async applySettings() {
        const { settings } = this.state.layout;
        if (settings === this.lastSettings) return;
        this.lastSettings = settings;
        const root = document.documentElement;
        root.style.setProperty('--accent', settings.accent);
        root.style.setProperty('--accent-rgb', hexToRgb(settings.accent).join(', '));
        document.body.classList.toggle('no-labels', !settings.showLabels);
        document.getElementById('shell')?.classList.toggle('library-closed', !settings.libraryOpen);
        if (this.particles) this.particles.enabled = settings.particles;
        const problems = await this.engine.configure(settings);
        problems.forEach((problem) => toast(problem, { type: 'error' }));
    }

    /** Registers the layout's global hotkeys with the main process, when they changed. */
    async syncHotkeys() {
        const list = collectHotkeys(this.state.layout);
        const signature = JSON.stringify(list);
        if (signature === this.lastHotkeys) return;
        this.lastHotkeys = signature;
        const failed = await this.bridge.setHotkeys(list);
        if (failed?.length) {
            toast(t('hotkey.taken', { keys: failed.join(', ') }), { type: 'error' });
        }
    }

    onHotkey(id) {
        if (id === STOP_ALL_ID) {
            this.stopAll();
            return;
        }
        const { boardId, slot } = parseKeyId(id);
        // A global hotkey has no "let go": a hold key behaves like start/stop there.
        this.pressKey(boardId, slot, { fromHotkey: true });
    }

    // ---------- playing ----------

    #setLoading(id, on) {
        const loading = this.state.loading.filter((other) => other !== id);
        this.store.set({ loading: on ? [...loading, id] : loading });
    }

    /** Loads the sounds of the shown page ahead, so the first press plays at once. */
    preloadBoard() {
        const ids = this.board().keys.map((key) => key.soundId).filter((id) => id && this.soundById(id));
        return this.sounds.preload(ids);
    }

    /**
     * Plays (or stops) a key as its mode says.
     * @returns {Promise<'started'|'stopped'|'empty'|'failed'>}
     */
    async pressKey(boardId, slot, { fromHotkey = false } = {}) {
        const board = ops.findBoard(this.state.layout, boardId);
        const key = ops.keyAt(board, slot);
        if (!key?.soundId) return 'empty';
        if (!this.soundById(key.soundId)) {
            toast(t('sound.gone', { name: key.label || t('key.fallbackName') }), { type: 'error' });
            return 'failed';
        }
        const id = ops.voiceId(board.id, slot);
        const mode = fromHotkey && key.mode === 'hold' ? 'toggle' : key.mode;
        let buffer;
        try {
            this.#setLoading(id, true);
            buffer = await this.sounds.get(key.soundId);
        } catch (error) {
            toast(t('sound.cannotPlay', { name: key.label || t('sound.fallbackName'), error: error.message }), { type: 'error' });
            return 'failed';
        } finally {
            this.#setLoading(id, false);
        }
        const result = this.engine.press(id, buffer, { mode, volume: key.volume, fadeOut: key.fadeOut });
        if (result === 'started' && board.id === this.state.boardId) {
            const element = this.findKeyElement(slot);
            if (element) this.particles?.burst(element, key.color);
        }
        return result;
    }

    releaseKey(boardId, slot) {
        const key = ops.keyAt(ops.findBoard(this.state.layout, boardId), slot);
        if (key) this.engine.release(ops.voiceId(boardId, slot), key);
    }

    stopAll() {
        this.engine.stopAll();
    }

    /** Plays a library sound to listen to it (again: stops it). */
    async previewSound(soundId) {
        const id = PREVIEW_PREFIX + soundId;
        try {
            this.#setLoading(id, true);
            const buffer = await this.sounds.get(soundId);
            return this.engine.press(id, buffer, { mode: 'toggle' });
        } catch (error) {
            toast(t('sound.cannotPreview', { error: error.message }), { type: 'error' });
            return 'failed';
        } finally {
            this.#setLoading(id, false);
        }
    }

    isPreviewing(soundId) {
        return this.state.playing.includes(PREVIEW_PREFIX + soundId);
    }

    // ---------- editing keys ----------

    setEditMode(on) {
        this.store.set({ editMode: on, selectedSlot: on ? this.state.selectedSlot : null });
    }

    selectKey(slot) {
        this.store.set({ editMode: true, selectedSlot: slot });
    }

    closeEditor() {
        this.store.set({ selectedSlot: null });
    }

    updateKey(slot, patch) {
        this.changeBoard((board) => ops.setKey(board, slot, patch));
    }

    assignSound(slot, soundId) {
        const sound = this.soundById(soundId);
        if (!sound) return;
        const previous = this.soundById(ops.keyAt(this.board(), slot)?.soundId);
        this.changeBoard((board) => ops.assignSound(board, slot, sound, previous));
        this.sounds.preload([soundId]);
    }

    clearKey(slot) {
        this.engine.stop(ops.voiceId(this.board().id, slot));
        this.changeBoard((board) => ops.clearKey(board, slot));
        if (this.state.selectedSlot === slot) this.closeEditor();
    }

    swapKeys(from, to) {
        this.changeBoard((board) => ops.swapKeys(board, from, to));
        if (this.state.selectedSlot === from) this.store.set({ selectedSlot: to });
    }

    copyKey(slot) {
        const key = ops.keyAt(this.board(), slot);
        if (key) {
            this.store.set({ clipboard: { ...key } });
            toast(t('key.copied'));
        }
    }

    pasteKey(slot) {
        const { clipboard } = this.state;
        if (!clipboard) return;
        this.changeBoard((board) => ops.setKey(board, slot, { ...clipboard, slot }));
    }

    async uploadImage(slot, file) {
        try {
            const image = await this.api.uploadImage(file);
            this.store.set({ images: [...this.state.images, image] });
            this.updateKey(slot, { imageId: image.id });
        } catch (error) {
            toast(t('error.image', { error: error.message }), { type: 'error' });
        }
    }

    // ---------- library ----------

    /**
     * Imports audio files into the library (kept for good, per Windows user). With {@code slot}, they are put on the keys
     * from there on.
     */
    async importFiles(files, { slot = -1, category } = {}) {
        const imported = [];
        for (const file of files) {
            try {
                imported.push(await this.api.importSound(file, category));
            } catch (error) {
                toast(`${file.name}: ${error.message}`, { type: 'error' });
            }
        }
        if (!imported.length) return imported;
        this.store.set({ library: [...this.state.library, ...imported] });
        if (slot >= 0) {
            let rest = 0;
            this.changeBoard((board) => {
                const result = ops.fillFreeSlots(board, imported, slot);
                rest = result.rest;
                return result.board;
            });
            if (rest) toast(t('sound.didNotFit', { count: rest }));
        }
        toast(imported.length === 1 ? t('sound.imported', { name: imported[0].name }) : t('sound.importedMany', { count: imported.length }), { type: 'success' });
        return imported;
    }

    /** Downloads the sound behind a link into the library; with {@code slot}, it goes onto that key (or the next free). */
    async importFromUrl(url, { slot = -1, category } = {}) {
        const waiting = toast(t('library.linkLoading'));
        let sound;
        try {
            sound = await this.api.importUrl(url, category);
        } catch (error) {
            toast(error.message, { type: 'error' });
            return null;
        } finally {
            waiting.remove();
        }
        this.store.set({ library: [...this.state.library, sound] });
        if (slot >= 0) this.changeBoard((board) => ops.fillFreeSlots(board, [sound], slot).board);
        toast(t('sound.imported', { name: sound.name }), { type: 'success' });
        return sound;
    }

    async #updateSound(id, changes) {
        try {
            const changed = await this.api.updateSound(id, changes);
            this.store.set({ library: replaceSound(this.state.library, id, changed) });
            return changed;
        } catch (error) {
            toast(error.message, { type: 'error' });
            return null;
        }
    }

    toggleFavorite(id) {
        const sound = this.soundById(id);
        return sound ? this.#updateSound(id, { favorite: !sound.favorite }) : null;
    }

    async renameSound(id) {
        const sound = this.soundById(id);
        const name = await promptDialog({ title: t('sound.renameTitle'), label: t('pages.name'), value: sound.name });
        if (name) await this.#updateSound(id, { name });
    }

    async moveSoundToCategory(id) {
        const sound = this.soundById(id);
        const category = await promptDialog({ title: t('sound.categoryTitle'), label: t('sound.categoryLabel'), value: sound.category });
        if (category) await this.#updateSound(id, { category });
    }

    async deleteSound(id) {
        const sound = this.soundById(id);
        const used = ops.keysWithSound(this.state.layout, id).length;
        const ok = await confirmDialog({
            title: t('sound.deleteTitle', { name: sound.name }),
            text: used ? t('sound.deleteUsed', { count: used }) : t('sound.deleteUnused'),
            confirm: t('dialog.delete'),
            danger: true
        });
        if (!ok) return false;
        try {
            await this.api.deleteSound(id);
        } catch (error) {
            toast(error.message, { type: 'error' });
            return false;
        }
        this.engine.stop(PREVIEW_PREFIX + id);
        this.sounds.forget(id);
        // The backend took it off the keys already; the same here, without saving again.
        this.store.set({ library: replaceSound(this.state.library, id, null), layout: ops.forgetSound(this.state.layout, id) });
        toast(t('sound.deleted', { name: sound.name }));
        return true;
    }

    setLibraryFilter(patch) {
        this.store.set(patch);
    }

    // ---------- pages ----------

    selectBoard(boardId) {
        this.store.set({ boardId, selectedSlot: null });
        this.preloadBoard();
    }

    async addBoard() {
        const name = await promptDialog({ title: t('pages.newTitle'), label: t('pages.name'), value: t('pages.new'), confirm: t('pages.create') });
        if (!name) return null;
        const id = newId();
        this.changeLayout((layout) => ops.addBoard(layout, { id, name }));
        this.selectBoard(id);
        return id;
    }

    async renameBoard(boardId) {
        const board = ops.findBoard(this.state.layout, boardId);
        const name = await promptDialog({ title: t('pages.renameTitle'), label: t('pages.name'), value: board.name });
        if (name) this.changeLayout((layout) => ops.updateBoard(layout, boardId, (b) => ({ ...b, name })));
    }

    setBoardIcon(boardId, icon) {
        this.changeLayout((layout) => ops.updateBoard(layout, boardId, (b) => ({ ...b, icon })));
    }

    resizeBoard(boardId, rows, cols) {
        this.changeLayout((layout) => ops.updateBoard(layout, boardId, (b) => ops.resizeBoard(b, rows, cols)));
    }

    duplicateBoard(boardId) {
        const id = newId();
        this.changeLayout((layout) => ops.duplicateBoard(layout, boardId, id, (name) => t('pages.copyName', { name })));
        this.selectBoard(id);
    }

    moveBoard(boardId, step) {
        const index = this.state.layout.boards.findIndex((b) => b.id === boardId);
        this.changeLayout((layout) => ops.moveBoard(layout, index, index + step));
    }

    async deleteBoard(boardId) {
        const { boards } = this.state.layout;
        if (boards.length <= 1) {
            toast(t('pages.lastOne'));
            return false;
        }
        const board = ops.findBoard(this.state.layout, boardId);
        const ok = await confirmDialog({
            title: t('pages.deleteTitle', { name: board.name }),
            text: t('pages.deleteText', { count: board.keys.length }),
            confirm: t('dialog.delete'),
            danger: true
        });
        if (!ok) return false;
        const index = boards.indexOf(board);
        this.changeLayout((layout) => ops.removeBoard(layout, boardId));
        if (this.state.boardId === boardId) this.selectBoard(this.state.layout.boards[Math.max(0, index - 1)].id);
        return true;
    }

    // ---------- settings ----------

    updateSettings(patch) {
        this.changeLayout((layout) => ops.updateSettings(layout, patch));
    }

    /** Shows or hides the library panel (remembered). */
    toggleLibrary() {
        this.updateSettings({ libraryOpen: !this.state.layout.settings.libraryOpen });
    }

    /**
     * Mini mode: the window becomes just the deck - no frame, always on top, keys only (no editing, no settings). The
     * window starts at a size that fits the page with keys of {@code keySize} pixels.
     */
    async setMiniMode(on, keySize = 84) {
        const board = this.board();
        const gap = keySize * 0.16;
        const width = board.cols * keySize + (board.cols - 1) * gap + keySize * 0.9;
        // + the mini bar at the top (34 px)
        const height = board.rows * keySize + (board.rows - 1) * gap + keySize * 1.25 + 34;
        this.store.set({ miniMode: on, editMode: false, selectedSlot: null });
        document.body.classList.toggle('is-mini', on);
        await this.bridge.window.setMini({ on, width, height });
    }

    /** In mini mode: the page before or after the shown one (wrapping around). */
    stepBoard(step) {
        const { boards } = this.state.layout;
        const index = boards.findIndex((board) => board.id === this.state.boardId);
        this.selectBoard(boards[(index + step + boards.length) % boards.length].id);
    }

    /** Saves the language and reloads the page in it (every view is built in one language). */
    async setLanguage(id) {
        if (id === this.state.layout.settings.language) return;
        this.updateSettings({ language: id });
        this.saveSoon.cancel();
        await this.save();
        this.reload();
    }

    /** Reloads the page - replaced in tests. */
    reload() {
        window.location.reload();
    }

    /** The audio outputs of this PC (names need the media permission, which main.js grants). */
    async outputDevices() {
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            return devices
                .filter((device) => device.kind === 'audiooutput' && device.deviceId !== 'default' && device.deviceId !== 'communications')
                .map((device) => ({ id: device.deviceId, name: device.label }));
        } catch {
            return [];
        }
    }
}
