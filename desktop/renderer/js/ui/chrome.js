// chrome.js - The frame around the deck: title bar (language switch, window buttons), the page rail on the left and the
// toolbar above the deck (page title, visualizer, master volume, stop all, edit mode).

import { h, replaceChildren } from './dom.js';
import { icon } from './icons.js';
import { openModal, showMenu } from './overlays.js';
import { openEmojiPicker, slider } from './widgets.js';
import { openSettings } from './settings-dialog.js';
import { MAX_SIDE } from '../core/layout-ops.js';
import { formatPercent } from '../core/format.js';
import { LANGUAGES, language, t } from '../core/i18n.js';

// ---------- title bar ----------

/** EN | DE - switching saves the choice and reloads the page in that language. */
export function languageSwitch(app) {
    return h('div', { class: 'lang-switch', role: 'radiogroup', 'aria-label': t('language.switch'), dataset: { testid: 'language-switch' } },
        LANGUAGES.map((lang) => h('button', {
            class: lang.id === language() ? 'is-active' : '',
            role: 'radio',
            'aria-checked': String(lang.id === language()),
            title: lang.name,
            dataset: { lang: lang.id },
            onclick: () => app.setLanguage(lang.id)
        }, lang.short)));
}

export function createTitlebar(root, app) {
    const crumb = h('div', { class: 'titlebar__crumb' });
    const clock = h('div', { class: 'titlebar__clock' });
    const maximize = h('button', { title: t('window.maximize'), dataset: { testid: 'window-maximize' }, onclick: () => app.bridge.window.toggleMaximize() }, icon('maximize'));
    root.append(
        h('div', { class: 'brand' }, h('div', { class: 'brand__mark' }, h('span'), h('span'), h('span'), h('span')), h('span', { class: 'brand__name' }, 'SOUNDBOARD')),
        crumb,
        h('div', { class: 'titlebar__spacer' }),
        clock,
        languageSwitch(app),
        h('div', { class: 'window-buttons' },
            h('button', { title: t('window.minimize'), dataset: { testid: 'window-minimize' }, onclick: () => app.bridge.window.minimize() }, icon('minimize')),
            maximize,
            h('button', { class: 'is-close', title: t('window.close'), onclick: () => app.bridge.window.close() }, icon('close'))));
    app.bridge.window.onMaximized((on) => {
        maximize.replaceChildren(icon(on ? 'restore' : 'maximize'));
        maximize.title = on ? t('window.restore') : t('window.maximize');
    });
    // Ship's clock: local time, ticking.
    const tick = () => {
        clock.textContent = new Date().toLocaleTimeString(language(), { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    };
    tick();
    setInterval(tick, 1000);
    const render = () => {
        const board = app.board();
        replaceChildren(crumb, h('b', {}, `${board.icon} ${board.name}`));
    };
    app.store.subscribe((_state, changed) => (changed.has('layout') || changed.has('boardId')) && render());
    render();
}

// ---------- page rail ----------

export function createRail(root, app) {
    const pages = h('div', { class: 'rail__pages', dataset: { testid: 'pages' } });
    root.setAttribute('aria-label', t('pages.label'));
    const add = h('button', { class: 'page-btn page-btn--add', title: t('pages.new'), dataset: { testid: 'page-add' }, onclick: () => app.addBoard() }, icon('plus'));
    root.append(pages, h('div', { class: 'rail__bottom' },
        h('button', { class: 'icon-btn', title: t('pages.settings'), dataset: { testid: 'open-settings' }, onclick: () => openSettings(app) }, icon('settings'))));

    function pageMenu(board, x, y, button) {
        const boards = app.state.layout.boards;
        const index = boards.indexOf(board);
        showMenu([
            { id: 'rename', label: t('pages.rename'), icon: 'rename', action: () => app.renameBoard(board.id) },
            { id: 'icon', label: t('pages.icon'), icon: 'image', action: () => openEmojiPicker(button, (emoji) => app.setBoardIcon(board.id, emoji || '✨')) },
            { id: 'grid', label: t('pages.grid', { rows: board.rows, cols: board.cols }), icon: 'grid', action: () => openGridDialog(app, board) },
            { id: 'duplicate', label: t('pages.duplicate'), icon: 'duplicate', action: () => app.duplicateBoard(board.id) },
            '-',
            { id: 'up', label: t('pages.up'), icon: 'left', disabled: index === 0, action: () => app.moveBoard(board.id, -1) },
            { id: 'down', label: t('pages.down'), icon: 'right', disabled: index === boards.length - 1, action: () => app.moveBoard(board.id, 1) },
            '-',
            { id: 'delete', label: t('pages.delete'), icon: 'trash', danger: true, disabled: boards.length <= 1, action: () => app.deleteBoard(board.id) }
        ], x, y);
    }

    function render() {
        const { layout, boardId, playing } = app.state;
        replaceChildren(pages, layout.boards.map((board, index) => {
            const active = board.id === boardId;
            const button = h('button', {
                class: ['page-btn', active && 'is-active', playing.some((id) => id.startsWith(`${board.id}:`)) && 'has-playing'],
                style: { '--i': index },
                title: board.name,
                dataset: { board: board.id, testid: 'page' },
                'aria-label': board.name,
                onclick: () => app.selectBoard(board.id)
            }, board.icon || '✨');
            button.addEventListener('contextmenu', (event) => {
                event.preventDefault();
                pageMenu(board, event.clientX, event.clientY, button);
            });
            button.addEventListener('dblclick', () => app.renameBoard(board.id));
            return h('div', { class: ['page-btn-wrap', active && 'is-active'] }, button);
        }), h('div', { class: 'page-btn-wrap' }, add));
    }

    app.store.subscribe((_state, changed) => {
        if (['layout', 'boardId', 'playing'].some((key) => changed.has(key))) render();
    });
    render();
}

/** Rows and columns of a page. */
export function openGridDialog(app, board) {
    return openModal((close) => {
        const number = (value, testid) => h('input', { class: 'input', type: 'number', min: 1, max: MAX_SIDE, value, dataset: { testid } });
        const rows = number(board.rows, 'grid-rows');
        const cols = number(board.cols, 'grid-cols');
        const apply = () => {
            app.resizeBoard(board.id, Number(rows.value), Number(cols.value));
            close(true);
        };
        return [
            h('h2', { class: 'dialog__title' }, t('grid.title')),
            h('p', { class: 'dialog__text' }, t('grid.text', { name: board.name, max: MAX_SIDE })),
            h('div', { class: 'row' },
                h('label', { class: 'field', style: { flex: 1 } }, h('span', { class: 'field__label' }, t('grid.rows')), rows),
                h('label', { class: 'field', style: { flex: 1 } }, h('span', { class: 'field__label' }, t('grid.cols')), cols)),
            h('div', { class: 'dialog__actions' },
                h('button', { class: 'btn btn--ghost', onclick: () => close(false) }, t('dialog.cancel')),
                h('button', { class: 'btn btn--primary', onclick: apply, dataset: { testid: 'dialog-confirm' } }, t('grid.apply')))
        ];
    }, { label: t('grid.title') });
}

// ---------- mini mode bar ----------

/**
 * The bar of mini mode, always visible: a grip with the page name to move the window, arrows to switch pages, and the
 * way back. Escape leads back too.
 */
export function createMiniBar(root, app) {
    const name = h('span', { class: 'mini-bar__name', dataset: { testid: 'mini-page' } });
    root.append(
        h('span', { class: 'mini-bar__grip', title: t('mini.drag'), dataset: { testid: 'mini-grip' } }, icon('grip'), name),
        h('button', { class: 'icon-btn', title: t('mini.prev'), dataset: { testid: 'mini-prev' }, onclick: () => app.stepBoard(-1) }, icon('left')),
        h('button', { class: 'icon-btn', title: t('mini.next'), dataset: { testid: 'mini-next' }, onclick: () => app.stepBoard(1) }, icon('right')),
        h('button', { class: 'icon-btn mini-bar__exit', title: t('mini.exit'), dataset: { testid: 'mini-exit' }, onclick: () => app.setMiniMode(false) }, icon('expand')));
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && app.state.miniMode) app.setMiniMode(false);
    });
    const render = () => {
        const board = app.board();
        name.textContent = `${board.icon} ${board.name}`;
    };
    app.store.subscribe((_state, changed) => (changed.has('layout') || changed.has('boardId')) && render());
    render();
}

// ---------- toolbar ----------

export function createToolbar(root, app) {
    const title = h('h1', { class: 'toolbar__page', title: t('toolbar.rename'), dataset: { testid: 'page-title' } });
    title.addEventListener('dblclick', () => app.renameBoard(app.board().id));
    const meta = h('div', { class: 'toolbar__meta', dataset: { testid: 'page-meta' } });
    const canvas = h('canvas', { class: 'visualizer', dataset: { testid: 'visualizer' } });
    const volumeValue = h('span', { class: 'volume__value' });
    const volumeIcon = h('span', {});
    const volume = slider({
        value: app.state.layout.settings.masterVolume,
        label: t('toolbar.volume'),
        testid: 'master-volume',
        onInput: (value) => app.updateSettings({ masterVolume: value })
    });
    const edit = h('button', { class: 'btn edit-toggle', dataset: { testid: 'edit-toggle' }, onclick: () => app.setEditMode(!app.state.editMode) });
    const library = h('button', { class: 'icon-btn', dataset: { testid: 'library-toggle' }, onclick: () => app.toggleLibrary() }, icon('library'));
    root.append(
        h('div', { class: 'toolbar__title' }, title, meta),
        canvas,
        h('div', { class: 'volume' }, volumeIcon, volume, volumeValue),
        h('button', { class: 'btn btn--danger', title: t('toolbar.stopAllTitle'), dataset: { testid: 'stop-all' }, onclick: () => app.stopAll() }, icon('stopAll'), t('toolbar.stopAll')),
        edit,
        h('div', { class: 'toolbar__tools' },
            h('button', { class: 'icon-btn', title: t('toolbar.mini'), dataset: { testid: 'mini-enter' }, onclick: () => app.setMiniMode(true) }, icon('mini')),
            library));

    function render() {
        const board = app.board();
        const { masterVolume } = app.state.layout.settings;
        replaceChildren(title, h('span', {}, board.icon), board.name);
        meta.textContent = t('toolbar.meta', { rows: board.rows, cols: board.cols, armed: board.keys.filter((key) => key.soundId).length });
        if (document.activeElement !== volume) volume.setValue(masterVolume);
        volumeValue.textContent = formatPercent(masterVolume);
        replaceChildren(volumeIcon, icon(masterVolume === 0 ? 'mute' : 'volume'));
        const libraryOpen = app.state.layout.settings.libraryOpen;
        library.title = libraryOpen ? t('toolbar.hideLibrary') : t('toolbar.showLibrary');
        library.classList.toggle('is-active', libraryOpen);
        edit.classList.toggle('is-active', app.state.editMode);
        replaceChildren(edit, icon(app.state.editMode ? 'check' : 'edit'), app.state.editMode ? t('toolbar.done') : t('toolbar.edit'));
    }

    app.store.subscribe((_state, changed) => {
        if (['layout', 'boardId', 'editMode'].some((key) => changed.has(key))) render();
    });
    render();
    return { canvas };
}
