// scenario.js - The UI test's steps, in order: each { name, run(context) }. They build on each other like a user's
// session: start, play, edit a key, hotkeys, library, import, pages, settings.
//
// context: page (page.js), api(path) - the backend's JSON with the token, hotkeys - the main process' registry,
// send(channel, value) - an IPC message to the page (as the main process sends them), outDir.

import path from 'node:path';
import { check } from './page.js';

const key = (slot) => `[data-testid="key-${slot}"]`;
const sound = (name) => `.sound[data-sound="${name}"]`;
/** Switches edit mode on or off, whatever it is now. */
async function editMode(page, on) {
    if ((await page.exists('.deck-area.is-editing')) !== on) await page.click('[data-testid="edit-toggle"]');
}

/** Waits until the debounced save reached the backend, then returns the saved layout. */
async function savedLayout({ page, api }) {
    await page.sleep(700);
    return api('api/layout');
}

export const steps = [
    {
        name: 'starts with the first page filled from the shipped library',
        async run({ page, outDir }) {
            await page.waitFor('body[data-ready="true"]', { timeout: 120000, message: 'the app did not get ready' });
            check(await page.count('.device__grid .key:not(.key--empty)') === 10, 'ten keys with sounds on the first page');
            check(await page.count('.page-btn[data-testid="page"]') === 2, 'two pages');
            check(await page.count('.sound') >= 30, 'the shipped library is listed');
            await page.sleep(900); // the entrance animations
            await page.screenshot(path.join(outDir, 'start.png'));
            // Real mouse clicks go through Windows' hit test: only the title bar may be a drag region, or the app gets
            // no clicks at all (synthetic test clicks would not notice). The boot screen must be gone.
            await page.waitGone('#boot', { message: 'the boot screen is still there' });
            const dragRegions = await page.evaluate(() => [...document.querySelectorAll('body *')]
                .filter((element) => getComputedStyle(element).webkitAppRegion === 'drag' && !element.closest('#titlebar'))
                .map((element) => element.id || element.className));
            check(dragRegions.length === 0, `only the title bar may be a drag region, not: ${dragRegions.join(', ')}`);
            // And a click with the real Windows mouse reaches a key.
            await page.realClick(key(0));
            await page.waitFor(`${key(0)}.is-playing`, { message: 'a real mouse click plays a key' });
            await page.click('[data-testid="stop-all"]');
        }
    },
    {
        name: 'a key plays and "stop all" stops it',
        async run({ page }) {
            await page.click(key(0));
            await page.waitFor(`${key(0)}.is-playing`, { message: 'key 0 does not play' });
            check(await page.exists('.device.is-active'), 'the LED shows playback');
            await page.click('[data-testid="stop-all"]');
            await page.waitGone(`${key(0)}.is-playing`);
        }
    },
    {
        name: 'a key can be played with the keyboard',
        async run({ page }) {
            await page.evaluate((s) => document.querySelector(s).focus(), key(1));
            await page.key('Enter');
            await page.waitFor(`${key(1)}.is-playing`);
            await page.click('[data-testid="stop-all"]');
        }
    },
    {
        name: 'a library sound is dragged with the real mouse onto an empty key',
        async run({ page }) {
            // A real drag and drop through Windows - synthetic drag events would not notice a row that is not draggable.
            await page.realDrag('.sound[data-sound] .sound__name', key(12));
            await page.waitFor(`${key(12)}:not(.key--empty)`, { message: 'the dragged sound lands on the key' });
            await page.rightClick(key(12));
            await page.click('[data-testid="menu-clear"]');
            await page.waitFor(`${key(12)}.key--empty`);
        }
    },
    {
        name: 'edit mode opens the key editor',
        async run({ page }) {
            await page.click('[data-testid="edit-toggle"]');
            await page.waitFor('.deck-area.is-editing');
            await page.click(key(0));
            await page.waitFor('.inspector.is-open');
            check(await page.exists(`${key(0)}.is-selected`), 'key 0 is selected');
            check((await page.value('[data-testid="key-label"]')).length > 0, 'the label is filled in');
        }
    },
    {
        name: 'label, emoji, color, mode, volume and fade-out are changed and saved',
        async run(context) {
            const { page } = context;
            await page.typeInto('[data-testid="key-label"]', 'Testtaste');
            await page.waitFor(async () => (await page.text(`${key(0)} .key__label`)) === 'Testtaste', { message: 'the deck shows the new label' });
            await page.click('[data-testid="emoji-button"]');
            await page.waitFor('[data-testid="emoji-picker"]');
            await page.click('[data-testid="emoji-picker"] [data-emoji="🐐"]');
            await page.click('[data-testid="key-color"] [data-color="#2ee6a6"]');
            await page.click('[data-testid="key-mode"] [data-value="hold"]');
            await page.evaluate(() => {
                const slider = document.querySelector('[data-testid="key-volume"]');
                slider.value = '0.5';
                slider.dispatchEvent(new Event('input'));
            });
            await page.click('[data-testid="key-fade"]');
            const saved = (await savedLayout(context)).boards[0].keys.find((k) => k.slot === 0);
            check(saved.label === 'Testtaste', `label saved (${saved.label})`);
            check(saved.icon === '🐐', 'emoji saved');
            check(saved.color === '#2ee6a6', 'color saved');
            check(saved.mode === 'hold', 'mode saved');
            check(saved.volume === 0.5, 'volume saved');
            check(saved.fadeOut === true, 'fade-out saved');
        }
    },
    {
        name: 'the sound of a key is chosen with the search of the sound picker',
        async run(context) {
            const { page, api } = context;
            await page.click('[data-testid="key-sound-pick"]');
            await page.waitFor('[data-testid="sound-picker"]');
            check(await page.evaluate(() => document.activeElement?.dataset.testid) === 'picker-search', 'the search has the focus');
            page.insertText('nope-nothing');
            await page.waitFor('.picker__empty');
            await page.typeInto('[data-testid="picker-search"]', 'boo');
            await page.waitFor(async () => (await page.count('[data-testid="picker-item"]')) >= 1, { message: 'search finds "boo"' });
            await page.screenshot(path.join(context.outDir, 'picker.png'));
            await page.click('[data-testid="picker-item"] [data-testid="picker-play"]');
            await page.key('Down');
            await page.key('Up');
            await page.key('Enter');
            await page.waitGone('[data-testid="sound-picker"]');
            const saved = (await savedLayout(context)).boards[0].keys.find((k) => k.slot === 0);
            const library = await api('api/library');
            const picked = library.find((s) => s.id === saved.soundId)?.name ?? 'none';
            check(picked.toLowerCase().includes('boo'), `the found sound is on the key, not ${picked}`);
            await page.click('[data-testid="key-sound-pick"]');
            await page.typeInto('[data-testid="picker-search"]', 'applause');
            await page.click('[data-testid="picker-item"] .picker__name');
            await page.waitGone('[data-testid="sound-picker"]');
            await page.waitFor(async () => (await page.text('[data-testid="key-sound"]')) === 'Applause', { message: 'picked with the mouse' });
        }
    },
    {
        name: 'a custom color and the emoji "none" work',
        async run({ page }) {
            await page.evaluate(() => {
                const input = document.querySelector('[data-testid="key-color"] input[type=color]');
                input.value = '#123456';
                input.dispatchEvent(new Event('input'));
                input.dispatchEvent(new Event('change'));
            });
            await page.waitFor(`${key(0)}[style*="--key: #123456"]`);
            await page.click('[data-testid="key-color"] [data-color="#2ee6a6"]');
            await page.click('[data-testid="emoji-button"]');
            await page.click('[data-testid="emoji-picker"] .btn');
            await page.waitGone(`${key(0)} .key__icon`);
            await page.click('[data-testid="emoji-button"]');
            await page.click('[data-testid="emoji-picker"] [data-emoji="🐐"]');
        }
    },
    {
        name: 'a global hotkey is recorded, registered and plays the key',
        async run(context) {
            const { page, hotkeys, send } = context;
            await page.click('[data-testid="key-hotkey"]');
            await page.waitFor('.hotkey-input.is-recording');
            await page.key('A');
            await page.waitFor('[data-testid="toast"]', { message: 'a single letter is refused' });
            await page.key('K', ['control', 'alt']);
            await page.waitFor(async () => (await page.text('[data-testid="key-hotkey"]')).includes('Ctrl'), { message: 'the hotkey shows as key caps' });
            await page.waitFor(async () => hotkeys.registered().includes('Ctrl+Alt+K'), { message: 'Ctrl+Alt+K is registered globally' });
            const boardId = (await savedLayout(context)).boards[0].id;
            send('hotkey:pressed', `${boardId}:0`);
            await page.waitFor(`${key(0)}.is-playing`, { message: 'the hotkey plays the key' });
            send('hotkey:pressed', `${boardId}:0`);
            await page.waitGone(`${key(0)}.is-playing`, { message: 'a hold key toggles by hotkey' });
            // record and remove a second one, cancel a third
            await page.click('[data-testid="key-hotkey-clear"]');
            await page.waitFor(async () => !hotkeys.registered().includes('Ctrl+Alt+K'));
            await page.click('[data-testid="key-hotkey"]');
            await page.key('Escape');
            await page.click('[data-testid="key-hotkey"]');
            await page.key('Backspace');
            await page.click('[data-testid="key-hotkey"]');
            await page.key('F9', ['control', 'shift']);
            await page.waitFor(async () => hotkeys.registered().includes('Ctrl+Shift+F9'));
        }
    },
    {
        name: 'a picture is put on a key and removed',
        async run({ page }) {
            const png = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 207, 192, 240, 31, 0, 5, 0, 1, 255, 137, 153, 61, 29, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130];
            await page.setInputFiles('[data-testid="image-file"]', [{ name: 'pixel.png', bytes: png, type: 'image/png' }]);
            await page.waitFor(`${key(0)} .key__image`, { message: 'the key shows the picture' });
            await page.click('[data-testid="image-remove"]');
            await page.waitGone(`${key(0)} .key__image`);
        }
    },
    {
        name: 'keys are copied, pasted, swapped and cleared',
        async run({ page }) {
            await page.rightClick(key(0));
            await page.click('[data-testid="menu-copy"]');
            await page.rightClick(key(14));
            await page.click('[data-testid="menu-paste"]');
            await page.waitFor(async () => (await page.text(`${key(14)} .key__label`)) === 'Testtaste', { message: 'pasted on key 15' });
            const before = await page.text(`${key(4)} .key__label`);
            await page.drag(key(14), key(4));
            await page.waitFor(async () => (await page.text(`${key(4)} .key__label`)) === 'Testtaste', { message: 'moved to key 5' });
            check(await page.text(`${key(14)} .key__label`) === before, 'the two keys swapped');
            await page.rightClick(key(4));
            await page.click('[data-testid="menu-clear"]');
            await page.waitFor(`${key(4)}.key--empty`);
            await page.click(key(2));
            await page.click('[data-testid="key-clear"]');
            await page.waitFor(`${key(2)}.key--empty`);
        }
    },
    {
        name: 'the library is searched and filtered, favorites are marked',
        async run({ page }) {
            await page.typeInto('[data-testid="library-search"]', 'trombone');
            await page.waitFor(async () => (await page.count('.sound')) === 1, { message: 'one sound for "trombone"' });
            await page.typeInto('[data-testid="library-search"]', 'nichts-gibt-es-hier');
            await page.waitFor('[data-testid="library-empty"]');
            await page.typeInto('[data-testid="library-search"]', '');
            await page.click('[data-category="Animals"]');
            await page.waitFor(async () => (await page.count('.library__group-name')) === 1, { message: 'only the animals' });
            await page.click('[data-category="__favorites__"]');
            await page.waitFor('[data-testid="library-empty"]');
            await page.click('[data-category="__all__"]');
            const first = await page.evaluate(() => document.querySelector('.sound').dataset.sound);
            await page.click(`${sound(first)} [data-testid="sound-favorite"]`);
            await page.waitFor(`${sound(first)} .star.is-on`);
            await page.click('[data-category="__favorites__"]');
            await page.waitFor(async () => (await page.count('.sound')) === 1, { message: 'one favorite' });
            await page.click(`${sound(first)} [data-testid="sound-favorite"]`);
            await page.waitFor('[data-testid="library-empty"]');
            await page.click('[data-category="__all__"]');
        }
    },
    {
        name: 'a library sound is played to listen to it',
        async run({ page }) {
            const first = await page.evaluate(() => document.querySelector('.sound').dataset.sound);
            await page.click(`${sound(first)} [data-testid="sound-play"]`);
            await page.waitFor(`${sound(first)}.is-playing`);
            await page.click(`${sound(first)} [data-testid="sound-play"]`);
            await page.waitGone(`${sound(first)}.is-playing`);
        }
    },
    {
        name: 'library sounds are dragged onto keys and double-clicked onto the selected key',
        async run({ page }) {
            await page.typeInto('[data-testid="library-search"]', 'goat');
            await page.waitFor(async () => (await page.count('.sound')) === 1);
            const id = await page.evaluate(() => document.querySelector('.sound').dataset.sound);
            await page.drag(sound(id), key(4));
            await page.waitFor(async () => (await page.text(`${key(4)} .key__label`)) === 'Goat', { message: 'Goat on key 5' });
            await page.click(key(2));
            await page.doubleClick(`${sound(id)} .sound__name`);
            await page.waitFor(async () => (await page.text(`${key(2)} .key__label`)) === 'Goat', { message: 'Goat on the selected key 3' });
            await page.click(`${sound(id)} [data-testid="sound-more"]`);
            await page.click('[data-testid="menu-assign"]');
            await page.typeInto('[data-testid="library-search"]', '');
        }
    },
    {
        name: 'own sounds are imported and kept in the library',
        async run(context) {
            const { page, api } = context;
            await page.dropFiles('#library', [{ name: 'Mein Sound.wav', kind: 'wav' }]);
            await page.waitFor(async () => (await page.evaluate(() => [...document.querySelectorAll('.sound__name')].some((e) => e.textContent === 'Mein Sound'))), { message: 'the import is listed' });
            check(await page.exists('[data-category="My Sounds"]'), 'the category "My Sounds" is there');
            const library = await api('api/library');
            check(library.some((s) => s.name === 'Mein Sound' && s.source === 'user'), 'the backend keeps it');
            await page.click('[data-category="My Sounds"]');
            const bytes = [...Buffer.from('RIFF')];
            await page.setInputFiles('[data-testid="library-file"]', [{ name: 'kaputt.wav', bytes, type: 'audio/wav' }]);
            await page.waitFor(async () => (await page.count('.sound')) === 2, { message: 'the second import lands in "My Sounds"' });
            await page.dropFiles('#library', [{ name: 'notiz.txt', kind: 'text' }]);
            await page.waitFor(async () => (await page.evaluate(() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('notiz.txt')))), { message: 'a text file is refused with a message' });
            await page.click('[data-category="__all__"]');
        }
    },
    {
        name: 'files dropped on a key are imported onto it; a broken file is reported when played',
        async run({ page }) {
            await page.dropFiles(key(10), [{ name: 'Auf Taste.wav', kind: 'wav' }, { name: 'Zweiter.wav', kind: 'wav' }]);
            await page.waitFor(async () => (await page.text(`${key(10)} .key__label`)) === 'Auf Taste', { message: 'the dropped file is on key 11' });
            check(await page.text(`${key(11)} .key__label`) === 'Zweiter', 'the second file on the next free key');
            await editMode(page, false);
            await page.click(key(10));
            await page.waitFor(`${key(10)}.is-playing`, { message: 'the imported sound plays' });
            await page.click('[data-testid="stop-all"]');
            const broken = await page.evaluate(() => [...document.querySelectorAll('.sound')].find((row) => row.textContent.includes('kaputt'))?.dataset.sound);
            await page.click(`${sound(broken)} [data-testid="sound-play"]`);
            await page.waitFor(async () => (await page.evaluate(() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('preview')))), { message: 'a broken sound is reported' });
        }
    },
    {
        name: 'sounds are imported from a link: a sound file, a page with a sound, a link dropped on a key',
        async run({ page, api }) {
            const http = await import('node:http');
            const rate = 8000;
            const wav = Buffer.alloc(44 + rate * 2);
            wav.write('RIFF', 0); wav.writeUInt32LE(36 + rate * 2, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
            wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28);
            wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(rate * 2, 40);
            for (let i = 0; i < rate; i++) wav.writeInt16LE(Math.round(Math.sin((i / rate) * 2 * Math.PI * 330) * 9000), 44 + i * 2);
            const server = http.createServer((request, response) => {
                if (request.url.endsWith('.wav')) {
                    response.writeHead(200, { 'Content-Type': 'audio/wav' });
                    response.end(wav);
                } else if (request.url.startsWith('/instant/')) {
                    response.writeHead(200, { 'Content-Type': 'text/html' });
                    response.end('<html><button onclick="play(\'/media/sounds/vine-boom.wav\')">Vine Boom</button></html>');
                } else {
                    response.writeHead(404).end();
                }
            });
            await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
            const base = `http://127.0.0.1:${server.address().port}`;
            try {
                await page.click('[data-testid="library-link"]');
                await page.typeInto('[data-testid="dialog-input"]', `${base}/sounds/Link%20Sound.wav`);
                await page.click('[data-testid="dialog-confirm"]');
                await page.waitFor(async () => (await api('api/library')).some((s) => s.name === 'Link Sound'), { message: 'a sound file by link' });
                await page.click('[data-testid="library-link"]');
                await page.typeInto('[data-testid="dialog-input"]', `${base}/instant/vine-boom/`);
                await page.click('[data-testid="dialog-confirm"]');
                await page.waitFor(async () => (await api('api/library')).some((s) => s.name === 'vine-boom'), { message: 'the sound of a web page' });
                await page.click('[data-testid="library-link"]');
                await page.typeInto('[data-testid="dialog-input"]', `${base}/nothing`);
                await page.click('[data-testid="dialog-confirm"]');
                await page.waitFor(async () => (await page.evaluate(() => [...document.querySelectorAll('.toast--error')].some((t) => t.textContent.includes('404')))), { message: 'a bad link is reported' });
                // a link dragged from the browser onto a free key
                const free = await page.evaluate(() => document.querySelector('.device__grid .key--empty')?.dataset.slot);
                await page.evaluate((slot, link) => {
                    const dataTransfer = new DataTransfer();
                    dataTransfer.setData('text/uri-list', link);
                    const target = document.querySelector(`[data-testid="key-${slot}"]`);
                    target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }));
                    target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
                }, free, `${base}/drop/Dropped.wav`);
                await page.waitFor(async () => (await page.text(`[data-testid="key-${free}"] .key__label`)) === 'Dropped', { message: 'a dropped link lands on the key' });
                // and one dropped on the library
                await page.evaluate((link) => {
                    const dataTransfer = new DataTransfer();
                    dataTransfer.setData('text/uri-list', link);
                    const target = document.querySelector('#library');
                    target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }));
                    target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
                }, `${base}/drop/Library%20Drop.wav`);
                await page.waitFor(async () => (await api('api/library')).some((s) => s.name === 'Library Drop'), { message: 'a link dropped on the library' });
            } finally {
                server.close();
            }
        }
    },
    {
        name: 'own sounds are renamed, moved to another category and deleted',
        async run(context) {
            const { page, api } = context;
            const id = await page.evaluate(() => [...document.querySelectorAll('.sound')].find((row) => row.textContent.includes('Mein Sound')).dataset.sound);
            await page.rightClick(`${sound(id)} .sound__name`);
            await page.click('[data-testid="menu-rename"]');
            await page.typeInto('[data-testid="dialog-input"]', 'Umbenannt');
            await page.click('[data-testid="dialog-confirm"]');
            await page.waitFor(async () => (await page.text(`${sound(id)} .sound__name`)) === 'Umbenannt');
            await page.click(`${sound(id)} [data-testid="sound-more"]`);
            await page.click('[data-testid="menu-category"]');
            await page.typeInto('[data-testid="dialog-input"]', 'Memes');
            await page.key('Enter');
            await page.waitFor('[data-category="Memes"]');
            await page.click(`${sound(id)} [data-testid="sound-more"]`);
            await page.click('[data-testid="menu-delete"]');
            await page.click('[data-testid="dialog-cancel"]');
            check(await page.exists(sound(id)), 'cancel keeps it');
            await page.click(`${sound(id)} [data-testid="sound-more"]`);
            await page.click('[data-testid="menu-delete"]');
            await page.click('[data-testid="dialog-confirm"]');
            await page.waitGone(sound(id));
            check(!(await api('api/library')).some((s) => s.id === id), 'deleted in the backend');
            // A sound on a key: the key becomes silent.
            const onKey = await page.evaluate(() => [...document.querySelectorAll('.sound')].find((row) => row.textContent.includes('Auf Taste')).dataset.sound);
            await page.click(`${sound(onKey)} [data-testid="sound-more"]`);
            await page.click('[data-testid="menu-delete"]');
            await page.click('[data-testid="dialog-confirm"]');
            await page.waitGone(sound(onKey));
            check(await page.text(`${key(10)} .key__label`) === 'Auf Taste', 'the key stays, without its sound');
            check((await api('api/layout')).boards[0].keys.find((k) => k.slot === 10).soundId === null, 'the backend took the sound off the key');
        }
    },
    {
        name: 'pages are added, renamed, resized, given an icon, duplicated, moved and deleted',
        async run(context) {
            const { page } = context;
            await page.click('[data-testid="page-add"]');
            await page.typeInto('[data-testid="dialog-input"]', 'Party');
            await page.click('[data-testid="dialog-confirm"]');
            await page.waitFor(async () => (await page.text('[data-testid="page-title"]'))?.includes('Party'), { message: 'the new page is shown' });
            check(await page.count('.device__grid .key--empty') === 15, 'a new page is empty');
            await page.rightClick('.page-btn.is-active');
            await page.click('[data-testid="menu-grid"]');
            await page.typeInto('[data-testid="grid-rows"]', '2');
            await page.typeInto('[data-testid="grid-cols"]', '4');
            await page.click('[data-testid="dialog-confirm"]');
            await page.waitFor(async () => (await page.count('.device__grid .key')) === 8, { message: 'the page is 2 x 4' });
            await page.doubleClick('[data-testid="page-title"]');
            await page.typeInto('[data-testid="dialog-input"]', 'Party 2');
            await page.click('[data-testid="dialog-confirm"]');
            await page.waitFor(async () => (await page.text('[data-testid="page-title"]'))?.includes('Party 2'));
            await page.rightClick('.page-btn.is-active');
            await page.click('[data-testid="menu-icon"]');
            await page.click('[data-testid="emoji-picker"] [data-emoji="🎉"]');
            await page.waitFor(async () => (await page.text('.page-btn.is-active'))?.startsWith('🎉'));
            await page.rightClick('.page-btn.is-active');
            await page.click('[data-testid="menu-duplicate"]');
            await page.waitFor(async () => (await page.count('[data-testid="page"]')) === 4);
            await page.rightClick('.page-btn.is-active');
            await page.click('[data-testid="menu-up"]');
            await page.rightClick('.page-btn.is-active');
            await page.click('[data-testid="menu-down"]');
            await page.rightClick('.page-btn.is-active');
            await page.click('[data-testid="menu-rename"]');
            await page.key('Escape');
            await page.rightClick('.page-btn.is-active');
            await page.click('[data-testid="menu-delete"]');
            await page.click('[data-testid="dialog-confirm"]');
            await page.waitFor(async () => (await page.count('[data-testid="page"]')) === 3);
            await page.click('.page-btn-wrap:nth-child(3) [data-testid="page"]');
            await page.rightClick('.page-btn.is-active');
            await page.click('[data-testid="menu-delete"]');
            await page.click('[data-testid="dialog-confirm"]');
            await page.waitFor(async () => (await page.count('[data-testid="page"]')) === 2);
            const saved = await savedLayout(context);
            check(saved.boards.length === 2, 'two pages saved');
            await page.click('.page-btn-wrap:nth-child(1) [data-testid="page"]');
        }
    },
    {
        name: 'settings: accent, labels, particles, monitor, stop-all hotkey',
        async run(context) {
            const { page, hotkeys, send } = context;
            await editMode(page, false);
            await page.click('[data-testid="open-settings"]');
            await page.waitFor('[data-testid="output-device"]');
            await page.click('[data-testid="accent"] [data-color="#ff3d6e"]');
            await page.waitFor(async () => (await page.evaluate(() => document.documentElement.style.getPropertyValue('--accent'))) === '#ff3d6e');
            await page.click('[data-testid="show-labels"]');
            await page.waitFor('body.no-labels');
            await page.click('[data-testid="show-labels"]');
            await page.click('[data-testid="particles"]');
            await page.click('[data-testid="particles"]');
            await page.click('[data-testid="monitor-enabled"]');
            await page.evaluate(() => {
                const slider = document.querySelector('[data-testid="monitor-volume"]');
                slider.value = '0.3';
                slider.dispatchEvent(new Event('input'));
                const select = document.querySelector('[data-testid="monitor-device"]');
                select.dispatchEvent(new Event('change'));
                document.querySelector('[data-testid="output-device"]').dispatchEvent(new Event('change'));
            });
            await page.click('[data-testid="stop-all-hotkey"]');
            await page.key('S', ['control', 'alt']);
            await page.waitFor(async () => hotkeys.registered().includes('Ctrl+Alt+S'), { message: 'the stop-all hotkey is registered' });
            await page.click('[data-testid="settings-close"]');
            await page.waitGone('.overlay');
            const saved = (await savedLayout(context)).settings;
            check(saved.accent === '#ff3d6e' && saved.monitorEnabled && saved.monitorVolume === 0.3 && saved.stopAllHotkey === 'Ctrl+Alt+S', 'settings saved');
            await page.click(key(1));
            await page.waitFor(`${key(1)}.is-playing`);
            send('hotkey:pressed', 'stop-all');
            await page.waitGone(`${key(1)}.is-playing`, { message: 'the stop-all hotkey stops' });
            await page.click('[data-testid="open-settings"]');
            await page.click('[data-testid="monitor-enabled"]');
            await page.key('Escape');
        }
    },
    {
        name: 'a hold key plays while held, the master volume is set',
        async run(context) {
            const { page } = context;
            await page.mouseDown(key(0));
            await page.waitFor(`${key(0)}.is-playing`, { message: 'plays while held' });
            await page.mouseUp(key(0));
            await page.waitGone(`${key(0)}.is-playing`, { message: 'stops when let go' });
            await page.evaluate(() => {
                const slider = document.querySelector('[data-testid="master-volume"]');
                slider.value = '0';
                slider.dispatchEvent(new Event('input'));
            });
            await page.waitFor(async () => (await page.text('.volume__value')) === '0 %');
            check((await savedLayout(context)).settings.masterVolume === 0, 'master volume saved');
        }
    },
    {
        name: 'window buttons and the editor\'s close button',
        async run({ page }) {
            await page.click('[data-testid="window-maximize"]');
            await page.sleep(400);
            await page.click('[data-testid="window-maximize"]');
            await page.sleep(400);
            await editMode(page, true);
            await page.click(key(0));
            await page.waitFor('.inspector.is-open');
            await page.click('[data-testid="inspector-close"]');
            await page.waitGone('.inspector.is-open');
            await editMode(page, false);
        }
    },
    {
        name: 'the library is hidden and shown again, and that is kept',
        async run(context) {
            const { page } = context;
            await page.click('[data-testid="library-toggle"]');
            await page.waitFor('.shell.library-closed');
            check((await savedLayout(context)).settings.libraryOpen === false, 'closed is saved');
            await page.click('[data-testid="library-toggle"]');
            await page.waitGone('.shell.library-closed');
            await page.click('[data-testid="library-close"]');
            await page.waitFor('.shell.library-closed');
            await page.click('[data-testid="library-toggle"]');
            await page.waitGone('.shell.library-closed');
        }
    },
    {
        name: 'mini mode: only the keys, always on top, no editing; back with the button and Escape',
        async run(context) {
            const { page, alwaysOnTop, windowSize } = context;
            await page.click('[data-testid="mini-enter"]');
            await page.waitFor('body.is-mini');
            await page.sleep(900);
            await page.screenshot(path.join(context.outDir, 'mini.png'));
            await page.waitFor(async () => alwaysOnTop(), { message: 'the window is always on top' });
            check(windowSize()[0] < 900, `the window is small (${windowSize()})`);
            check(!(await page.evaluate(() => Boolean(document.querySelector('.toolbar').offsetParent))), 'no toolbar in mini mode');
            // Windows hit-testing: a drag region swallows clicks and hovering. Only the grip may be one, and the way back
            // must be visible without hovering.
            const dragRegions = await page.evaluate(() => [...document.querySelectorAll('body *')]
                .filter((element) => element.getClientRects().length && getComputedStyle(element).webkitAppRegion === 'drag' && !element.closest('.mini-bar__grip'))
                .map((element) => element.id || element.className));
            check(dragRegions.length === 0, `only the grip may be a drag region in mini mode, not: ${dragRegions.join(', ')}`);
            check(await page.evaluate(() => {
                const exit = document.querySelector('[data-testid="mini-exit"]');
                const rect = exit.getBoundingClientRect();
                return getComputedStyle(exit.parentElement).opacity === '1' && rect.top >= 0 && rect.bottom <= window.innerHeight
                    && document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)?.closest('[data-testid="mini-exit"]') !== null;
            }), 'the way back is visible and on top without hovering');
            await page.realClick(key(1));
            await page.waitFor(`${key(1)}.is-playing`, { message: 'a real mouse click plays a key in mini mode' });
            await page.click('[data-testid="stop-all"]').catch(() => {});
            await page.rightClick(key(1));
            check(!(await page.exists('[data-testid="menu"]')), 'no context menu in mini mode');
            await page.click(key(14));
            check(!(await page.exists('.inspector.is-open')), 'no editor in mini mode');
            const first = await page.text('[data-testid="mini-page"]');
            await page.click('[data-testid="mini-next"]');
            await page.waitFor(async () => (await page.text('[data-testid="mini-page"]')) !== first, { message: 'the next page' });
            await page.click('[data-testid="mini-prev"]');
            await page.waitFor(async () => (await page.text('[data-testid="mini-page"]')) === first);
            await page.realClick('[data-testid="mini-exit"]');
            await page.waitGone('body.is-mini', { message: 'a real mouse click on "back" leaves mini mode' });
            await page.waitFor(async () => !alwaysOnTop(), { message: 'not on top any more' });
            check(windowSize()[0] >= 1100, 'the window has its size back');
            await page.click('[data-testid="mini-enter"]');
            await page.waitFor('body.is-mini');
            await page.key('Escape');
            await page.waitGone('body.is-mini', { message: 'Escape leaves mini mode' });
        }
    },
    {
        name: 'the last page can not be deleted; empty keys open the editor',
        async run({ page }) {
            await page.rightClick('.page-btn.is-active');
            await page.click('[data-testid="menu-delete"]');
            await page.click('[data-testid="dialog-confirm"]');
            await page.waitFor(async () => (await page.count('[data-testid="page"]')) === 1);
            await page.rightClick('.page-btn.is-active');
            check(await page.evaluate(() => document.querySelector('[data-testid="menu-delete"]').disabled), 'deleting the last page is disabled');
            await page.key('Escape');
            await page.click(key(14));
            await page.waitFor('.inspector.is-open', { message: 'an empty key opens the editor' });
            await editMode(page, false);
        }
    },
    {
        name: 'the language is switched to German and back, and kept',
        async run(context) {
            const { page } = context;
            await context.collectCoverage();
            await page.click('[data-testid="language-switch"] [data-lang="de"]');
            await page.waitFor(async () => (await page.text('[data-testid="stop-all"]'))?.includes('Alles stoppen'), { timeout: 20000, message: 'the UI is German after the reload' });
            await page.waitFor('body[data-ready="true"]');
            check((await context.api('api/layout')).settings.language === 'de', 'German is saved');
            await context.collectCoverage();
            await page.click('[data-testid="open-settings"]');
            await page.click('[data-testid="settings-language"] [data-value="en"]');
            await page.waitFor(async () => (await page.text('[data-testid="stop-all"]'))?.includes('Stop all'), { timeout: 20000, message: 'English again' });
            await page.waitFor('body[data-ready="true"]');
        }
    },
    {
        name: 'a backend that stops is reported; the screen at the end',
        async run({ page, send, outDir }) {
            send('backend:stopped', 1);
            await page.waitFor(async () => (await page.evaluate(() => [...document.querySelectorAll('.toast')].some((t) => t.textContent.includes('backend')))));
            await page.sleep(400);
            await page.screenshot(path.join(outDir, 'end.png'));
        }
    }
];
