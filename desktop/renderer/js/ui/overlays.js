// overlays.js - Everything that floats above the app: toasts, modal dialogs (confirm, prompt, custom), context menus and
// popovers. One popup at a time: opening a menu closes the previous one.

import { fitInWindow, h } from './dom.js';
import { icon } from './icons.js';
import { t } from '../core/i18n.js';

// ---------- toasts ----------

const TOAST_ICONS = { info: 'info', success: 'check', error: 'alert' };

/**
 * A short message at the bottom.
 * @param {string} text
 * @param {{ type?: 'info'|'success'|'error', ms?: number }} [options]
 */
export function toast(text, { type = 'info', ms = 3200 } = {}) {
    const host = document.getElementById('toasts');
    const element = h('div', { class: `toast toast--${type}`, dataset: { testid: 'toast' } },
        h('span', { class: 'toast__icon' }, icon(TOAST_ICONS[type])), text);
    host.append(element);
    setTimeout(() => {
        element.classList.add('is-leaving');
        element.addEventListener('animationend', () => element.remove(), { once: true });
        setTimeout(() => element.remove(), 400);
    }, type === 'error' ? ms * 1.6 : ms);
    return element;
}

// ---------- modal dialogs ----------

/**
 * A modal dialog. {@code build(close)} returns the dialog's content; {@code close(value)} closes it and resolves the
 * returned promise with value. Escape and a click outside resolve with null.
 */
export function openModal(build, { wide = false, label = 'Dialog' } = {}) {
    closePopup();
    return new Promise((resolve) => {
        let done = false;
        const overlay = h('div', { class: 'overlay', role: 'dialog', 'aria-modal': 'true', 'aria-label': label });
        const close = (value = null) => {
            if (done) return;
            done = true;
            document.removeEventListener('keydown', onKey, true);
            overlay.classList.add('is-closing');
            setTimeout(() => overlay.remove(), 200);
            resolve(value);
        };
        const onKey = (event) => {
            if (event.key === 'Escape') {
                event.stopPropagation();
                close(null);
            }
        };
        const dialog = h('div', { class: ['dialog', wide && 'dialog--wide'] }, build(close));
        overlay.append(dialog);
        overlay.addEventListener('mousedown', (event) => {
            if (event.target === overlay) close(null);
        });
        document.addEventListener('keydown', onKey, true);
        document.body.append(overlay);
        (dialog.querySelector('[autofocus]') ?? dialog.querySelector('input, button'))?.focus();
    });
}

/** "Really?" - resolves true or false. */
export async function confirmDialog({ title, text, confirm = t('dialog.ok'), danger = false }) {
    const answer = await openModal((close) => [
        h('h2', { class: 'dialog__title' }, title),
        h('p', { class: 'dialog__text' }, text),
        h('div', { class: 'dialog__actions' },
            h('button', { class: 'btn btn--ghost', onclick: () => close(false), dataset: { testid: 'dialog-cancel' } }, t('dialog.cancel')),
            h('button', { class: ['btn', danger ? 'btn--danger' : 'btn--primary'], autofocus: true, onclick: () => close(true), dataset: { testid: 'dialog-confirm' } }, confirm))
    ], { label: title });
    return answer === true;
}

/** Asks for a text - resolves to the trimmed text, or null when cancelled or empty. */
export async function promptDialog({ title, label, value = '', confirm = t('dialog.save'), maxLength = 60 }) {
    const answer = await openModal((close) => {
        const input = h('input', { class: 'input', value, autofocus: true, maxLength, dataset: { testid: 'dialog-input' } });
        const submit = () => close(input.value.trim() || null);
        input.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') submit();
        });
        setTimeout(() => input.select(), 30);
        return [
            h('h2', { class: 'dialog__title' }, title),
            h('label', { class: 'field' }, h('span', { class: 'field__label' }, label), input),
            h('div', { class: 'dialog__actions' },
                h('button', { class: 'btn btn--ghost', onclick: () => close(null) }, t('dialog.cancel')),
                h('button', { class: 'btn btn--primary', onclick: submit, dataset: { testid: 'dialog-confirm' } }, confirm))
        ];
    }, { label: title });
    return answer;
}

// ---------- menus & popovers ----------

let openPopup = null;

/** Closes the open menu or popover, if any. */
export function closePopup() {
    openPopup?.();
    openPopup = null;
}

/**
 * Shows {@code element} floating at (x, y), closed by a click elsewhere, Escape or the next popup.
 */
export function showPopup(element, x, y) {
    closePopup();
    element.style.visibility = 'hidden';
    document.body.append(element);
    const { width, height } = element.getBoundingClientRect();
    const position = fitInWindow(x, y, width, height);
    element.style.left = `${position.left}px`;
    element.style.top = `${position.top}px`;
    element.style.visibility = '';
    const onDown = (event) => {
        if (!element.contains(event.target)) closePopup();
    };
    const onKey = (event) => {
        if (event.key === 'Escape') closePopup();
    };
    // Not the click that opened it.
    setTimeout(() => document.addEventListener('mousedown', onDown, true), 0);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('blur', closePopup, { once: true });
    openPopup = () => {
        document.removeEventListener('mousedown', onDown, true);
        document.removeEventListener('keydown', onKey, true);
        element.remove();
    };
    return element;
}

/**
 * A context menu.
 * @param {{ label: string, icon?: string, action?: Function, disabled?: boolean, danger?: boolean, hint?: string }[]} items
 *        a '-' item is a separator
 */
export function showMenu(items, x, y) {
    const menu = h('div', { class: 'menu', role: 'menu', dataset: { testid: 'menu' } },
        items.map((item) => (item === '-'
            ? h('div', { class: 'menu__separator' })
            : h('button', {
                class: ['menu__item', item.danger && 'menu__item--danger'],
                role: 'menuitem',
                disabled: item.disabled,
                dataset: { testid: `menu-${item.id ?? item.label}` },
                onclick: () => {
                    closePopup();
                    item.action?.();
                }
            }, item.icon ? icon(item.icon) : null, item.label, item.hint ? h('span', { class: 'menu__hint' }, item.hint) : null))));
    return showPopup(menu, x, y);
}
