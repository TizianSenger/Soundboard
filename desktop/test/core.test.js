// The small core modules: store, library filter, hotkeys, formatting, timing, sound cache, API client.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../renderer/js/core/store.js';
import { ALL, FAVORITES, categoriesOf, filterSounds, groupByCategory, normalize, rankSounds, replaceSound } from '../renderer/js/core/library-filter.js';
import {
    STOP_ALL_ID, acceleratorFromEvent, collectHotkeys, displayParts, duplicates, needsModifier, parseKeyId
} from '../renderer/js/core/hotkeys.js';
import { formatBytes, formatDuration, formatPercent, hexToRgb, readableTextColor, shade, withAlpha } from '../renderer/js/core/format.js';
import { debounce, newId } from '../renderer/js/core/timing.js';
import { createSoundCache } from '../renderer/js/core/sound-cache.js';
import { ApiError, createApi } from '../renderer/js/core/api.js';
import { EMOJI_GROUPS, KEY_COLORS, PAGE_ICONS } from '../renderer/js/core/emoji.js';
import { fakeFetch } from './fakes.js';

test('store tells subscribers what changed', () => {
    const store = createStore({ a: 1, b: 2 });
    const seen = [];
    const unsubscribe = store.subscribe((state, changed) => seen.push([state.a, [...changed]]));
    store.set({ a: 2, b: 2 });
    store.set((state) => ({ a: state.a + 1 }));
    store.set({ a: 3 });
    assert.deepEqual(seen, [[2, ['a']], [3, ['a']]]);
    unsubscribe();
    store.set({ a: 9 });
    assert.equal(seen.length, 2);
    assert.equal(store.get().a, 9);
});

const sounds = [
    { id: '1', name: 'Läuft bei dir', category: 'Sprüche', tags: ['jugendwort'], favorite: true },
    { id: '2', name: 'Air Horn', category: 'Effekte', tags: ['hype'] },
    { id: '3', name: 'Bruh', category: 'Sprüche' }
];

test('library search: words, accents, categories, favorites', () => {
    assert.equal(normalize('Läuft'), 'lauft');
    assert.deepEqual(filterSounds(sounds, { query: 'lauft' }).map((s) => s.id), ['1']);
    assert.deepEqual(filterSounds(sounds, { query: 'HYPE air' }).map((s) => s.id), ['2']);
    assert.deepEqual(filterSounds(sounds, { category: 'Sprüche' }).map((s) => s.id), ['1', '3']);
    assert.deepEqual(filterSounds(sounds, { category: FAVORITES }).map((s) => s.id), ['1']);
    assert.equal(filterSounds(sounds).length, 3);
    assert.equal(filterSounds(sounds, { category: ALL, query: 'nothing' }).length, 0);
    assert.equal(normalize(undefined), '');
});

test('search results best first', () => {
    const list = [
        { name: 'Explosion', tags: ['boom'] },
        { name: 'Taboo' },
        { name: 'Booing' }
    ];
    assert.deepEqual(rankSounds(list, 'boo').map((s) => s.name), ['Booing', 'Taboo', 'Explosion']);
    assert.equal(rankSounds(list, ' '), list);
});

test('library categories and groups', () => {
    assert.deepEqual(categoriesOf(sounds), [{ name: 'Effekte', count: 1 }, { name: 'Sprüche', count: 2 }]);
    assert.deepEqual(groupByCategory(sounds).map((g) => [g.category, g.sounds.length]), [['Effekte', 1], ['Sprüche', 2]]);
    assert.equal(replaceSound(sounds, '2', { id: '2', name: 'New' })[1].name, 'New');
    assert.equal(replaceSound(sounds, '2', null).length, 2);
});

const press = (code, key = code, mods = {}) => ({ code, key, ctrlKey: false, altKey: false, shiftKey: false, metaKey: false, ...mods });

test('hotkeys from key presses', () => {
    assert.equal(acceleratorFromEvent(press('KeyK', 'k', { ctrlKey: true, altKey: true })), 'Ctrl+Alt+K');
    assert.equal(acceleratorFromEvent(press('Digit1', '!', { shiftKey: true, metaKey: true })), 'Shift+Super+1');
    assert.equal(acceleratorFromEvent(press('F13')), 'F13');
    assert.equal(acceleratorFromEvent(press('Numpad7')), 'num7');
    assert.equal(acceleratorFromEvent(press('ArrowUp')), 'Up');
    assert.equal(acceleratorFromEvent(press('ControlLeft', 'Control', { ctrlKey: true })), null);
    assert.equal(acceleratorFromEvent(press('IntlBackslash', '<')), null);
    assert.equal(acceleratorFromEvent(press('', 'k', { altKey: true })), 'Alt+K', 'no code: the key itself');
    assert.equal(acceleratorFromEvent(press('', 'F9', { ctrlKey: true })), 'Ctrl+F9');
});

test('hotkeys: modifiers, display, collection, duplicates', () => {
    assert.equal(needsModifier('A'), true);
    assert.equal(needsModifier('F5'), false);
    assert.equal(needsModifier('num1'), false);
    assert.equal(needsModifier('Ctrl+A'), false);
    assert.deepEqual(displayParts('Ctrl+Shift+Up'), ['Ctrl', '⇧', '↑']);
    assert.deepEqual(displayParts('num1'), ['Num 1']);
    assert.deepEqual(displayParts(''), []);
    const layout = {
        settings: { stopAllHotkey: 'Ctrl+0' },
        boards: [{ id: 'b', keys: [{ slot: 1, hotkey: 'Ctrl+1', soundId: 's' }, { slot: 2, hotkey: 'Ctrl+2', soundId: null }, { slot: 3, hotkey: '' }] }]
    };
    assert.deepEqual(collectHotkeys(layout), [{ id: STOP_ALL_ID, accelerator: 'Ctrl+0' }, { id: 'b:1', accelerator: 'Ctrl+1' }]);
    assert.deepEqual(collectHotkeys({ settings: {}, boards: [] }), []);
    assert.deepEqual(duplicates([{ accelerator: 'A' }, { accelerator: 'B' }, { accelerator: 'A' }]), ['A']);
    assert.deepEqual(parseKeyId('p-1:2:14'), { boardId: 'p-1:2', slot: 14 });
});

test('formatting', () => {
    assert.equal(formatDuration(83), '1:23');
    assert.equal(formatDuration(-1), '0:00');
    assert.equal(formatDuration(NaN), '0:00');
    assert.equal(formatBytes(500), '500 B');
    assert.equal(formatBytes(1536), '1.5 KB');
    assert.equal(formatBytes(50 * 1024 * 1024), '50 MB');
    assert.equal(formatBytes(5 * 1024 ** 4), '5120 GB');
    assert.equal(formatBytes(undefined), '0 B');
    assert.equal(formatPercent(0.756), '76 %');
    assert.equal(formatPercent('x'), '0 %');
    assert.deepEqual(hexToRgb('#ff0080'), [255, 0, 128]);
    assert.deepEqual(hexToRgb('red'), [124, 92, 255]);
    assert.equal(readableTextColor('#ffffff'), '#0b0c10');
    assert.equal(readableTextColor('#000000'), '#ffffff');
    assert.equal(shade('#808080', 1), '#ffffff');
    assert.equal(shade('#808080', -1), '#000000');
    assert.equal(withAlpha('#ff0000', 0.5), 'rgba(255, 0, 0, 0.5)');
});

test('debounce runs once, after the last call; flush and cancel', () => {
    const timers = fakeTimers();
    const calls = [];
    const save = debounce((x) => calls.push(x), 100, timers);
    save(1);
    save(2);
    assert.equal(save.pending(), true);
    timers.runAll();
    assert.deepEqual(calls, [2]);
    save(3);
    save.flush();
    save.flush();
    assert.deepEqual(calls, [2, 3]);
    save(4);
    save.cancel();
    save.cancel();
    timers.runAll();
    assert.deepEqual(calls, [2, 3]);
    assert.match(newId(() => 0.5), /^p-[a-z0-9]+-[a-z0-9]+$/);
});

function fakeTimers() {
    const pending = new Map();
    let next = 1;
    return {
        setTimeout: (fn) => {
            pending.set(next, fn);
            return next++;
        },
        clearTimeout: (id) => pending.delete(id),
        runAll: () => {
            for (const [id, fn] of [...pending]) {
                pending.delete(id);
                fn();
            }
        }
    };
}

test('sound cache loads once, shares loads and retries failures', async () => {
    let loads = 0;
    let fail = true;
    const cache = createSoundCache(async (id) => {
        loads++;
        if (id === 'bad' && fail) throw new Error('nope');
        return `${id}-bytes`;
    }, async (bytes) => `${bytes}-decoded`);
    const [a, b] = await Promise.all([cache.get('x'), cache.get('x')]);
    assert.equal(a, 'x-bytes-decoded');
    assert.equal(a, b);
    assert.equal(loads, 1);
    await assert.rejects(cache.get('bad'));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(cache.has('bad'), false, 'a failed load is forgotten');
    fail = false;
    assert.equal(await cache.get('bad'), 'bad-bytes-decoded');
    const results = await cache.preload(['x', 'y']);
    assert.equal(results.length, 2);
    assert.equal(cache.size(), 3);
    cache.forget('x');
    assert.equal(cache.has('x'), false);
});

test('API client: token, JSON, uploads, errors', async () => {
    const fetch = fakeFetch({
        'GET api/health': { json: { status: 'ok' } },
        'GET api/layout': { json: { boards: [] } },
        'PUT api/layout': { json: { saved: true } },
        'GET api/library': { json: [] },
        'POST api/library': { status: 400, json: { error: 'Dateityp .exe wird nicht unterstützt' } },
        'PATCH api/library/a%2Fb': { json: { id: 'a/b' } },
        'DELETE api/library/x': { status: 204 },
        'GET api/library/x/file': { bytes: new ArrayBuffer(4) },
        'GET api/images': { json: [] },
        'POST api/images': { status: 500, text: 'boom' },
        'DELETE api/images/i': { status: 204 },
        'POST api/library/import-url': { json: { id: 'u', name: 'bruh' } }
    });
    const api = createApi({ baseUrl: 'http://127.0.0.1:9/', token: 'tok', fetch });
    assert.deepEqual(await api.health(), { status: 'ok' });
    assert.equal(fetch.calls[0].init.headers['X-Soundboard-Token'], 'tok');
    assert.deepEqual(await api.getLayout(), { boards: [] });
    await api.saveLayout({ boards: [1] });
    assert.equal(fetch.calls.at(-1).init.body, '{"boards":[1]}');
    assert.equal(fetch.calls.at(-1).init.headers['Content-Type'], 'application/json');
    await api.listLibrary();
    await assert.rejects(api.importSound(new File([new Uint8Array(1)], 'x.exe'), 'Memes'), (error) => {
        assert.ok(error instanceof ApiError);
        assert.equal(error.status, 400);
        assert.equal(error.message, 'Dateityp .exe wird nicht unterstützt');
        return true;
    });
    const form = fetch.calls.at(-1).init.body;
    assert.equal(form.get('category'), 'Memes');
    assert.equal(form.get('file').name, 'x.exe');
    assert.deepEqual(await api.updateSound('a/b', { favorite: true }), { id: 'a/b' });
    assert.equal(await api.deleteSound('x'), null);
    assert.equal((await api.soundData('x')).byteLength, 4);
    await api.listImages();
    await assert.rejects(api.uploadImage(new File([], 'p.png')), /HTTP 500/);
    await api.deleteImage('i');
    assert.equal(api.imageUrl('i'), 'http://127.0.0.1:9/api/images/i/file?token=tok');
    assert.deepEqual(await api.importUrl('https://x.org/a.mp3', 'Memes'), { id: 'u', name: 'bruh' });
    assert.equal(fetch.calls.at(-1).init.body, '{"url":"https://x.org/a.mp3","category":"Memes"}');
});

test('API client: backend not reachable', async () => {
    const api = createApi({ baseUrl: 'http://127.0.0.1:9/', token: 't', fetch: fakeFetch({ 'GET api/health': new Error('ECONNREFUSED') }) });
    await assert.rejects(api.health(), /Backend not reachable: ECONNREFUSED/);
    const unknown = createApi({ baseUrl: 'http://127.0.0.1:9/', token: 't', fetch: fakeFetch({}) });
    await assert.rejects(unknown.getLayout(), /no route/);
});

test('picker content is there', () => {
    assert.ok(EMOJI_GROUPS.every((group) => group.emojis.length > 5));
    assert.equal(KEY_COLORS.length, 16);
    assert.ok(KEY_COLORS.every((color) => /^#[0-9a-f]{6}$/.test(color)));
    assert.ok(PAGE_ICONS.length > 5);
});
