// sound-picker.js - Choosing a key's sound in the key editor: a search field and the library as a list. Type to filter,
// arrow keys to move, Enter to take it; the play button listens first. An alternative to dragging from the library.

import { h, replaceChildren } from './dom.js';
import { icon } from './icons.js';
import { closePopup, showPopup } from './overlays.js';
import { filterSounds, groupByCategory, rankSounds } from '../core/library-filter.js';
import { t } from '../core/i18n.js';

/**
 * Opens the picker below {@code anchor}.
 * @param {HTMLElement} anchor
 * @param {import('../app.js').App} app
 * @param {{ current?: string|null, onPick: (soundId: string) => void }} options
 */
export function openSoundPicker(anchor, app, { current = null, onPick }) {
    const search = h('input', { class: 'input', type: 'search', placeholder: t('picker.search'), autofocus: true, dataset: { testid: 'picker-search' } });
    const list = h('div', { class: 'picker__list', role: 'listbox', dataset: { testid: 'picker-list' } });
    let found = [];
    let active = 0;

    const pick = (sound) => {
        app.engine.stop(`preview:${sound.id}`);
        closePopup();
        onPick(sound.id);
    };

    function render() {
        // Searching: one list, best matches first. Not searching: everything by category.
        const searching = search.value.trim() !== '';
        found = rankSounds(filterSounds(app.state.library, { query: search.value }), search.value);
        if (!searching) found = groupByCategory(found).flatMap((group) => group.sounds);
        active = Math.min(active, Math.max(0, found.length - 1));
        if (!found.length) {
            replaceChildren(list, h('div', { class: 'picker__empty' }, t('library.nothingFound')));
            return;
        }
        let index = 0;
        const groups = searching ? [{ category: null, sounds: found }] : groupByCategory(found);
        replaceChildren(list, groups.map((group) => [
            group.category ? h('div', { class: 'picker__group' }, group.category) : null,
            group.sounds.map((sound) => {
                const position = index++;
                return h('div', {
                    class: ['picker__item', position === active && 'is-active', sound.id === current && 'is-current'],
                    role: 'option',
                    dataset: { sound: sound.id, testid: 'picker-item' },
                    onclick: () => pick(sound),
                    onmousemove: () => {
                        if (active !== position) {
                            active = position;
                            mark();
                        }
                    }
                },
                h('button', {
                    class: 'picker__play',
                    style: { '--sound': sound.color || 'var(--accent)' },
                    title: t('library.listen'),
                    dataset: { testid: 'picker-play' },
                    onclick: (event) => {
                        event.stopPropagation();
                        app.previewSound(sound.id);
                        // Typing and arrow keys go on in the search.
                        search.focus();
                    }
                }, icon('play')),
                h('span', { class: 'picker__emoji' }, sound.icon || '🔊'),
                h('span', { class: 'picker__name' }, sound.name),
                sound.favorite ? h('span', { class: 'picker__star' }, '★') : null);
            })
        ]));
    }

    function mark() {
        list.querySelectorAll('.picker__item').forEach((item, position) => item.classList.toggle('is-active', position === active));
        list.querySelector('.picker__item.is-active')?.scrollIntoView({ block: 'nearest' });
    }

    search.addEventListener('input', () => {
        active = 0;
        render();
    });
    const popover = h('div', { class: 'popover picker', dataset: { testid: 'sound-picker' } }, search, list);
    // Arrow keys and Enter work wherever the focus is in the picker.
    popover.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            active = Math.max(0, Math.min(found.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1)));
            mark();
        } else if (event.key === 'Enter' && found[active]) {
            event.preventDefault();
            pick(found[active]);
        }
    });

    render();
    const rect = anchor.getBoundingClientRect();
    showPopup(popover, rect.left, rect.bottom + 6);
    search.focus();
    return popover;
}
