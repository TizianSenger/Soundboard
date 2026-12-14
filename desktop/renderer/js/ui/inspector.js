// inspector.js - The key editor that slides up from the bottom in edit mode: label, emoji or picture, color, sound,
// volume, play mode, hotkey, fade-out. Every change is applied (and saved) at once.

import { h, replaceChildren } from './dom.js';
import { icon, playModes } from './icons.js';
import { toast } from './overlays.js';
import { renderKey } from './deck.js';
import { hotkeyInput, openEmojiPicker, segmented, slider, swatches, toggleSwitch } from './widgets.js';
import { keyAt, emptyKey } from '../core/layout-ops.js';
import { openSoundPicker } from './sound-picker.js';
import { formatPercent } from '../core/format.js';
import { t } from '../core/i18n.js';

export function createInspector(root, app) {
    let shownFor = null; // "<board>:<slot>" whose form is shown
    const preview = h('div', { class: 'inspector__preview' });
    const form = h('div', { class: 'inspector__form' });
    const closeButton = h('button', { class: 'icon-btn inspector__close', title: t('editor.close'), onclick: () => app.closeEditor(), dataset: { testid: 'inspector-close' } }, icon('close'));
    // One file input for pictures, kept in the page (the UI test fills it instead of the file dialog).
    const imageInput = h('input', { type: 'file', accept: 'image/*', class: 'visually-hidden', dataset: { testid: 'image-file' } });
    imageInput.addEventListener('change', () => {
        if (imageInput.files[0]) app.uploadImage(app.state.selectedSlot, imageInput.files[0]);
        imageInput.value = '';
    });
    root.setAttribute('aria-label', t('editor.label'));
    root.append(preview, form, closeButton, imageInput);
    let soundName = null;
    let imageButtons = null;

    const currentKey = () => keyAt(app.board(), app.state.selectedSlot);
    const update = (patch) => app.updateKey(app.state.selectedSlot, patch);

    function renderPreview() {
        const { selectedSlot } = app.state;
        const key = currentKey();
        const element = renderKey(key ?? emptyKey(selectedSlot), { slot: selectedSlot, imageUrl: app.api.imageUrl });
        element.addEventListener('pointerdown', () => key?.soundId && app.pressKey(app.board().id, selectedSlot));
        element.addEventListener('pointerup', () => app.releaseKey(app.board().id, selectedSlot));
        element.title = t('editor.preview');
        replaceChildren(preview, element, h('div', { class: 'inspector__slot' }, t('key.number', { number: selectedSlot + 1 })));
    }

    /** The parts that change from outside the form too: the sound (dropped from the library) and the picture. */
    function renderDynamic() {
        const key = currentKey();
        const sound = key?.soundId ? app.soundById(key.soundId) : null;
        replaceChildren(soundName, sound ? sound.name : key?.soundId ? t('editor.soundMissing') : t('editor.noSound'));
        soundName.classList.toggle('is-empty', !sound);
        replaceChildren(imageButtons,
            h('button', { class: 'btn', onclick: pickImage, dataset: { testid: 'image-pick' } }, icon('image'), key?.imageId ? t('editor.otherImage') : t('editor.pickImage')),
            key?.imageId ? h('button', { class: 'icon-btn', title: t('editor.removeImage'), onclick: () => update({ imageId: null }), dataset: { testid: 'image-remove' } }, icon('trash')) : null);
        renderPreview();
    }

    function pickImage() {
        imageInput.click();
    }

    function renderForm() {
        const key = currentKey() ?? emptyKey(app.state.selectedSlot);
        const label = h('input', { class: 'input', value: key.label, maxLength: 40, placeholder: t('editor.placeholder'), dataset: { testid: 'key-label' } });
        label.addEventListener('input', () => update({ label: label.value }));
        const emojiButton = h('button', { class: 'emoji-btn', title: t('editor.emoji'), dataset: { testid: 'emoji-button' } }, key.icon || '＋');
        emojiButton.addEventListener('click', () => openEmojiPicker(emojiButton, (emoji) => {
            emojiButton.textContent = emoji || '＋';
            update({ icon: emoji });
        }));
        const volumeValue = h('span', { class: 'volume__value' }, formatPercent(key.volume));
        soundName = h('span', { class: 'sound-pick__name', dataset: { testid: 'key-sound' } });
        // The sound field opens the picker with a search - or a sound is dragged here from the library.
        const soundButton = h('button', { class: 'sound-pick', title: t('picker.open'), dataset: { testid: 'key-sound-pick' } },
            icon('music'), soundName, icon('right'));
        soundButton.addEventListener('click', () => openSoundPicker(soundButton, app, {
            current: currentKey()?.soundId ?? null,
            onPick: (soundId) => app.assignSound(app.state.selectedSlot, soundId)
        }));
        imageButtons = h('div', { class: 'row' });

        replaceChildren(form,
            field(t('editor.caption'), h('div', { class: 'row' }, emojiButton, label)),
            field(t('editor.sound'), h('div', { class: 'row' }, soundButton,
                h('button', { class: 'icon-btn', title: t('menu.clear'), onclick: () => app.clearKey(app.state.selectedSlot), dataset: { testid: 'key-clear' } }, icon('trash'))), 'span-2'),
            field(t('editor.color'), swatches({ value: key.color, onChange: (color) => update({ color }), testid: 'key-color' }), 'span-2'),
            field(t('editor.image'), imageButtons),
            field(t('editor.mode'), segmented({ options: playModes().map((m) => ({ ...m, icon: m.id })), value: key.mode, onChange: (mode) => update({ mode }), testid: 'key-mode' }), 'span-2'),
            field(t('editor.volume'), h('div', { class: 'row' }, slider({
                value: key.volume, max: 1.5, label: t('editor.volumeLabel'), testid: 'key-volume',
                onInput: (volume) => {
                    volumeValue.textContent = formatPercent(volume);
                    update({ volume });
                }
            }), volumeValue)),
            field(t('editor.hotkey'), hotkeyInput({ value: key.hotkey, onChange: (hotkey) => update({ hotkey }), onError: (text) => toast(text, { type: 'error' }), testid: 'key-hotkey' }), 'span-2'),
            field(t('editor.onStop'), toggleSwitch({ checked: key.fadeOut, label: t('editor.fadeOut'), onChange: (fadeOut) => update({ fadeOut }), testid: 'key-fade' })));
        renderDynamic();
    }

    /** The deck moves up and shrinks while the editor is open, so no key hides behind it. */
    function makeRoom(open) {
        root.parentElement?.style.setProperty('--inspector-space', open ? `${root.offsetHeight + 18}px` : '0px');
    }
    new ResizeObserver(() => requestAnimationFrame(() => makeRoom(root.classList.contains('is-open')))).observe(root);

    function sync() {
        const { editMode, selectedSlot, boardId } = app.state;
        const open = editMode && selectedSlot !== null;
        root.classList.toggle('is-open', open);
        makeRoom(open);
        if (!open) {
            shownFor = null;
            return;
        }
        const target = `${boardId}:${selectedSlot}`;
        if (target !== shownFor) {
            shownFor = target;
            renderForm();
        } else {
            renderDynamic();
        }
    }

    app.store.subscribe((_state, changed) => {
        if (['editMode', 'selectedSlot', 'boardId', 'layout', 'library'].some((key) => changed.has(key))) sync();
    });
    sync();
}

function field(label, control, span) {
    return h('div', { class: ['field', span] }, h('span', { class: 'field__label' }, label), control);
}
