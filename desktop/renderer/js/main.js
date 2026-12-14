// main.js - The page's entry point: waits for the backend, loads layout and library, builds the views.
//
//   main.js ─► app.js (state + actions) ─► core/* (pure logic, unit tested)
//          └─► ui/*  (views: chrome, deck, inspector, library panel, dialogs, effects)

import { App } from './app.js';
import { createApi } from './core/api.js';
import { AudioEngine } from './core/audio-engine.js';
import { createSoundCache } from './core/sound-cache.js';
import { createDeck } from './ui/deck.js';
import { createInspector } from './ui/inspector.js';
import { createLibraryPanel } from './ui/library-panel.js';
import { createMiniBar, createRail, createTitlebar, createToolbar } from './ui/chrome.js';
import { Particles, Visualizer } from './ui/effects.js';
import { Starfield } from './ui/starfield.js';
import { setLanguage, t } from './core/i18n.js';
import { h } from './ui/dom.js';

const bridge = window.soundboard;
const $ = (id) => document.getElementById(id);

function showStartError(error) {
    const text = String(error?.message ?? error).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    const [headline, ...details] = text.split('\n\n');
    $('boot-status').replaceWith(h('div', { class: 'boot__error', dataset: { testid: 'boot-error' } },
        h('strong', {}, headline),
        h('pre', {}, details.join('\n\n'))));
}

/**
 * Fades the boot screen out and then removes it: it is a drag region (the window can be moved while it starts), and
 * Windows would keep treating its area - the whole window - as "move the window", so no click would reach the app.
 */
function hideBootScreen() {
    const boot = $('boot');
    boot.classList.add('is-done');
    const remove = () => boot.remove();
    boot.addEventListener('transitionend', remove, { once: true });
    setTimeout(remove, 1500);
}

async function start() {
    // Warp speed while the backend starts.
    const starfield = new Starfield($('stars'));
    starfield.setWarp(true);
    let connection;
    try {
        connection = await bridge.connection();
    } catch (error) {
        showStartError(error);
        return;
    }
    const api = createApi(connection);
    const [layout, library, images, info] = await Promise.all([api.getLayout(), api.listLibrary(), api.listImages(), bridge.appInfo()]);
    document.documentElement.lang = setLanguage(layout.settings.language);
    $('boot-status').textContent = t('boot.loading');

    const engine = new AudioEngine({ createContext: () => new AudioContext({ latencyHint: 'interactive' }) });
    const sounds = createSoundCache(api.soundData, (bytes) => engine.decode(bytes));
    const app = new App({ api, bridge, engine, sounds, initial: { layout, library, images, info } });

    createTitlebar($('titlebar'), app);
    createRail($('rail'), app);
    const { canvas } = createToolbar($('toolbar'), app);
    createDeck($('deck-area'), app);
    createInspector($('inspector'), app);
    createLibraryPanel($('library'), app);
    createMiniBar($('mini-bar'), app);
    app.particles = new Particles($('fx'));
    const visualizer = new Visualizer(canvas, engine.analyser);
    app.store.subscribe((state) => {
        visualizer.accent = state.layout.settings.accent;
    });
    visualizer.accent = layout.settings.accent;

    // Files dropped outside the drop targets would open in the window - never.
    document.addEventListener('dragover', (event) => event.preventDefault());
    document.addEventListener('drop', (event) => event.preventDefault());
    window.addEventListener('beforeunload', () => app.saveSoon.flush());

    await app.start();
    starfield.setWarp(false);
    hideBootScreen();
    $('shell').classList.add('is-ready');
    document.body.dataset.ready = 'true';
}

start().catch(showStartError);
