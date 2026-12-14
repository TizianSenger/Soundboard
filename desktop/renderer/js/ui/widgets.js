// widgets.js - Small reusable controls: slider, switch, segmented control, color swatches, emoji picker, hotkey input.
// Each returns its element; changes are reported through the given callback.

import { h, replaceChildren } from './dom.js';
import { icon } from './icons.js';
import { closePopup, showPopup } from './overlays.js';
import { EMOJI_GROUPS, KEY_COLORS } from '../core/emoji.js';
import { acceleratorFromEvent, displayParts, needsModifier } from '../core/hotkeys.js';
import { t } from '../core/i18n.js';

/** A range slider whose filled part follows the value. */
export function slider({ value, min = 0, max = 1, step = 0.01, onInput, label, testid }) {
    const input = h('input', { type: 'range', class: 'slider', min, max, step, value, 'aria-label': label, dataset: { testid } });
    const paint = () => input.style.setProperty('--fill', `${((input.value - min) / (max - min)) * 100}%`);
    input.addEventListener('input', () => {
        paint();
        onInput(Number(input.value));
    });
    paint();
    input.setValue = (next) => {
        input.value = next;
        paint();
    };
    return input;
}

/** An on/off switch with a label. */
export function toggleSwitch({ checked, label, onChange, testid }) {
    const input = h('input', { type: 'checkbox', checked, dataset: { testid }, onchange: () => onChange(input.checked) });
    return h('label', { class: 'switch' }, input, label ? h('span', {}, label) : null);
}

/** Buttons of which one is active. options: { id, name, icon?, hint? } */
export function segmented({ options, value, onChange, testid }) {
    const root = h('div', { class: 'segmented', role: 'radiogroup', dataset: { testid } });
    const render = (current) => replaceChildren(root, options.map((option) => h('button', {
        class: option.id === current ? 'is-active' : '',
        role: 'radio',
        'aria-checked': String(option.id === current),
        title: option.hint ?? option.name,
        dataset: { value: option.id },
        onclick: () => {
            render(option.id);
            onChange(option.id);
        }
    }, option.icon ? icon(option.icon) : null, option.name)));
    render(value);
    return root;
}

/** The key colors, plus a custom color. */
export function swatches({ value, onChange, colors = KEY_COLORS, testid }) {
    const root = h('div', { class: 'swatches', dataset: { testid } });
    const render = (current) => {
        const custom = h('input', { type: 'color', value: current, 'aria-label': t('color.custom') });
        custom.addEventListener('input', () => onChange(custom.value));
        custom.addEventListener('change', () => render(custom.value));
        replaceChildren(root,
            colors.map((color) => h('button', {
                class: ['swatch', color.toLowerCase() === current.toLowerCase() && 'is-active'],
                style: { '--swatch': color },
                title: color,
                dataset: { color },
                onclick: () => {
                    render(color);
                    onChange(color);
                }
            })),
            h('label', { class: 'swatch swatch--custom', title: t('color.custom') }, custom));
    };
    render(value);
    return root;
}

/** Opens the emoji picker below {@code anchor}; calls onPick with the chosen emoji ('' = none). */
export function openEmojiPicker(anchor, onPick) {
    const pick = (emoji) => {
        closePopup();
        onPick(emoji);
    };
    const popover = h('div', { class: 'popover', dataset: { testid: 'emoji-picker' } },
        h('button', { class: 'btn btn--ghost', style: { width: '100%' }, onclick: () => pick('') }, t('emoji.none')),
        EMOJI_GROUPS.map((group) => [
            h('div', { class: 'emoji-group__name' }, t(group.name)),
            h('div', { class: 'emoji-grid' }, group.emojis.map((emoji) => h('button', { onclick: () => pick(emoji), dataset: { emoji } }, emoji)))
        ]));
    const rect = anchor.getBoundingClientRect();
    return showPopup(popover, rect.left, rect.bottom + 8);
}

/** Key caps for an accelerator. */
export function keycaps(accelerator) {
    return h('span', { class: 'keycaps' }, displayParts(accelerator).map((part) => h('kbd', { class: 'keycap' }, part)));
}

/**
 * A field that records a hotkey: click, press the keys, done. Escape cancels, Backspace/Delete clears.
 * Single letters without Ctrl/Alt are refused - they would block typing in every other program.
 */
export function hotkeyInput({ value, onChange, onError, testid }) {
    let current = value;
    let recording = false;
    const root = h('div', { class: 'hotkey-input', tabIndex: 0, role: 'button', dataset: { testid } });
    const clear = h('button', { class: 'icon-btn', title: t('hotkey.remove'), dataset: { testid: `${testid}-clear` } }, icon('close'));
    clear.addEventListener('click', (event) => {
        event.stopPropagation();
        set('');
    });

    function render() {
        root.classList.toggle('is-recording', recording);
        const content = recording ? t('hotkey.press') : current ? keycaps(current) : t('hotkey.none');
        replaceChildren(root, h('span', {}, content), current && !recording ? clear : null);
    }

    function set(next) {
        current = next;
        recording = false;
        render();
        onChange(next);
    }

    function onKey(event) {
        if (!recording) return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'Escape') {
            stop();
            return;
        }
        if ((event.key === 'Backspace' || event.key === 'Delete') && !event.ctrlKey && !event.altKey) {
            stop();
            set('');
            return;
        }
        const accelerator = acceleratorFromEvent(event);
        if (!accelerator) return;
        if (needsModifier(accelerator)) {
            onError?.(t('hotkey.needsModifier'));
            return;
        }
        stop();
        set(accelerator);
    }

    function start() {
        recording = true;
        render();
        document.addEventListener('keydown', onKey, true);
    }

    function stop() {
        recording = false;
        document.removeEventListener('keydown', onKey, true);
        render();
    }

    root.addEventListener('click', () => (recording ? stop() : start()));
    root.addEventListener('blur', () => recording && stop());
    render();
    return root;
}
