// library-panel.js - The sound library on the right: search, categories, favorites, listen, drag onto keys, import your
// own sounds (they stay in your library for good), rename, re-categorize, delete.

import { h, linkOf, replaceChildren } from './dom.js';
import { icon } from './icons.js';
import { showMenu } from './overlays.js';
import { DRAG_SOUND } from './deck.js';
import { ALL, FAVORITES, categoriesOf, filterSounds, groupByCategory } from '../core/library-filter.js';
import { promptDialog } from './overlays.js';
import { formatBytes } from '../core/format.js';
import { firstFreeSlot } from '../core/layout-ops.js';
import { t } from '../core/i18n.js';

/** Where imported sounds go when "All" or "Favorites" is selected (the backend's default category too). */
export const IMPORT_CATEGORY = 'My Sounds';

export function createLibraryPanel(root, app) {
    const count = h('span', { class: 'library__count' });
    const search = h('input', { class: 'input', type: 'search', placeholder: t('library.search'), dataset: { testid: 'library-search' } });
    search.addEventListener('input', () => app.setLibraryFilter({ query: search.value }));
    const chips = h('div', { class: 'chips', dataset: { testid: 'library-categories' } });
    const list = h('div', { class: 'library__list', dataset: { testid: 'library-list' } });
    const fileInput = h('input', { type: 'file', accept: 'audio/*', multiple: true, class: 'visually-hidden', dataset: { testid: 'library-file' } });
    fileInput.addEventListener('change', () => {
        importInto([...fileInput.files]);
        fileInput.value = '';
    });

    root.setAttribute('aria-label', t('library.title'));
    root.append(
        h('div', { class: 'library__head' }, h('h2', { class: 'library__title' }, t('library.title')), count,
            h('button', { class: 'icon-btn', title: t('toolbar.hideLibrary'), dataset: { testid: 'library-close' }, onclick: () => app.toggleLibrary() }, icon('right'))),
        h('label', { class: 'search' }, icon('search'), search),
        chips,
        list,
        h('div', { class: 'dropzone' },
            h('span', {}, t('library.drop')),
            h('div', { class: 'row' },
                h('button', { class: 'btn btn--primary', onclick: () => fileInput.click(), dataset: { testid: 'library-import' } }, icon('upload'), t('library.import')),
                h('button', { class: 'btn', onclick: importLink, dataset: { testid: 'library-link' } }, icon('link'), t('library.importLink'))),
            fileInput));

    function importCategory() {
        const { category } = app.state;
        return category === ALL || category === FAVORITES ? IMPORT_CATEGORY : category;
    }

    function importInto(files) {
        if (files.length) app.importFiles(files, { category: importCategory() });
    }

    async function importLink() {
        const url = await promptDialog({ title: t('library.linkTitle'), label: t('library.linkLabel'), value: '', confirm: t('library.linkImport'), maxLength: 2000 });
        if (url) app.importFromUrl(url, { category: importCategory() });
    }

    function renderChips() {
        const { library, category } = app.state;
        const favorites = library.filter((sound) => sound.favorite).length;
        const chip = (id, label, amount) => h('button', {
            class: ['chip', category === id && 'is-active'],
            dataset: { category: id },
            onclick: () => app.setLibraryFilter({ category: id })
        }, label, h('span', { class: 'chip__count' }, amount));
        replaceChildren(chips,
            chip(ALL, t('library.all'), library.length),
            chip(FAVORITES, t('library.favorites'), favorites),
            categoriesOf(library).map((c) => chip(c.name, c.name, c.count)));
    }

    function soundRow(sound, index) {
        const own = sound.source === 'user';
        const playing = app.isPreviewing(sound.id);
        const row = h('div', {
            class: ['sound', playing && 'is-playing'],
            draggable: true,
            style: { '--i': index },
            dataset: { sound: sound.id, testid: 'sound' },
            title: t('library.dragHint')
        },
        h('button', {
            class: 'sound__play',
            style: { '--sound': sound.color || 'var(--accent)' },
            title: playing ? t('library.stop') : t('library.listen'),
            dataset: { testid: 'sound-play' },
            onclick: () => app.previewSound(sound.id)
        }, h('span', { class: 'sound__emoji' }, sound.icon || '🔊'), icon(playing ? 'stop' : 'play')),
        h('div', { class: 'sound__text' },
            h('div', { class: 'sound__name' }, sound.name),
            h('div', { class: 'sound__meta' },
                own ? h('span', { class: 'sound__own' }, t('library.own')) : null,
                [sound.category, ...(sound.tags ?? []).map((tag) => `#${tag}`), formatBytes(sound.size)].join(' · '))),
        h('button', {
            class: ['icon-btn', 'star', sound.favorite && 'is-on'],
            title: sound.favorite ? t('library.unfavorite') : t('library.favorite'),
            dataset: { testid: 'sound-favorite' },
            onclick: () => app.toggleFavorite(sound.id)
        }, icon('star')),
        h('button', {
            class: 'icon-btn sound__more',
            title: t('library.more'),
            dataset: { testid: 'sound-more' },
            onclick: (event) => openMenu(sound, event.clientX, event.clientY)
        }, icon('more')));
        row.addEventListener('dragstart', (event) => {
            event.dataTransfer.setData(DRAG_SOUND, sound.id);
            event.dataTransfer.effectAllowed = 'copy';
            row.classList.add('is-dragging');
        });
        row.addEventListener('dragend', () => row.classList.remove('is-dragging'));
        row.addEventListener('dblclick', (event) => {
            if (event.target.closest('button')) return;
            putOnNextFreeKey(sound);
        });
        row.addEventListener('contextmenu', (event) => {
            event.preventDefault();
            openMenu(sound, event.clientX, event.clientY);
        });
        return row;
    }

    function putOnNextFreeKey(sound) {
        const { selectedSlot } = app.state;
        const slot = selectedSlot ?? firstFreeSlot(app.board());
        if (slot < 0) return;
        app.assignSound(slot, sound.id);
    }

    function openMenu(sound, x, y) {
        const own = sound.source === 'user';
        showMenu([
            { id: 'assign', label: app.state.selectedSlot !== null ? t('library.toSelected') : t('library.toNextFree'), icon: 'plus', action: () => putOnNextFreeKey(sound) },
            { id: 'favorite', label: sound.favorite ? t('library.unfavorite') : t('library.markFavorite'), icon: 'star', action: () => app.toggleFavorite(sound.id) },
            '-',
            { id: 'rename', label: t('library.rename'), icon: 'rename', disabled: !own, action: () => app.renameSound(sound.id) },
            { id: 'category', label: t('library.category'), icon: 'folder', disabled: !own, action: () => app.moveSoundToCategory(sound.id) },
            { id: 'delete', label: own ? t('library.delete') : t('library.bundled'), icon: 'trash', danger: true, disabled: !own, action: () => app.deleteSound(sound.id) }
        ], x, y);
    }

    function renderList() {
        const { library, query, category } = app.state;
        const found = filterSounds(library, { query, category });
        count.textContent = query || category !== ALL ? t('library.countFiltered', { found: found.length, count: library.length }) : t('library.count', { count: library.length });
        if (!found.length) {
            replaceChildren(list, h('div', { class: 'library__empty', dataset: { testid: 'library-empty' } }, h('b', {}, '🔍'),
                library.length ? t('library.nothingFound') : t('library.noSounds')));
            return;
        }
        let index = 0;
        replaceChildren(list, groupByCategory(found).map((group) => [
            h('h3', { class: 'library__group-name' }, group.category),
            group.sounds.map((sound) => soundRow(sound, index++))
        ]));
    }

    /** Only the play buttons change while sounds play - no need to rebuild the list. */
    function markPlaying() {
        for (const row of list.querySelectorAll('.sound')) {
            const playing = app.isPreviewing(row.dataset.sound);
            if (row.classList.contains('is-playing') === playing) continue;
            row.classList.toggle('is-playing', playing);
            const button = row.querySelector('.sound__play');
            button.querySelector('svg').replaceWith(icon(playing ? 'stop' : 'play'));
            button.title = playing ? t('library.stop') : t('library.listen');
        }
    }

    // Files dropped anywhere on the panel are imported.
    root.addEventListener('dragover', (event) => {
        if (!event.dataTransfer.types.includes('Files') && !event.dataTransfer.types.includes('text/uri-list')) return;
        event.preventDefault();
        root.classList.add('is-drop-target');
    });
    root.addEventListener('dragleave', (event) => {
        if (!root.contains(event.relatedTarget)) root.classList.remove('is-drop-target');
    });
    root.addEventListener('drop', (event) => {
        root.classList.remove('is-drop-target');
        const link = linkOf(event.dataTransfer);
        if (!event.dataTransfer.files?.length && !link) return;
        event.preventDefault();
        if (event.dataTransfer.files?.length) importInto([...event.dataTransfer.files]);
        else app.importFromUrl(link, { category: importCategory() });
    });

    app.store.subscribe((_state, changed) => {
        if (changed.has('library') || changed.has('category')) renderChips();
        if (['library', 'query', 'category'].some((key) => changed.has(key))) renderList();
        else if (changed.has('playing')) markPlaying();
    });
    renderChips();
    renderList();
}

