// settings-dialog.js - Settings: language, where the sound goes (output device, hear-yourself monitor), the stop-all
// hotkey, the look (accent color, labels, particles) and the data folders.

import { h } from './dom.js';
import { icon } from './icons.js';
import { openModal, toast } from './overlays.js';
import { hotkeyInput, segmented, slider, swatches, toggleSwitch } from './widgets.js';
import { formatPercent } from '../core/format.js';
import { LANGUAGES, language, t } from '../core/i18n.js';

/** Accent colors for the HUD: amber first, then other warm and a few cool ones. */
export const ACCENTS = ['#ff7a1a', '#ffcf5c', '#ff3d6e', '#e84a8a', '#c86bfa', '#2ee6a6', '#f9f871', '#ff6b4a', '#e7e5e4'];

export async function openSettings(app) {
    const devices = await app.outputDevices();
    const settings = () => app.state.layout.settings;
    const set = (patch) => app.updateSettings(patch);

    function deviceSelect(value, onChange, testid) {
        const select = h('select', { class: 'select', dataset: { testid } },
            h('option', { value: '' }, t('settings.default')),
            devices.map((device, index) => h('option', { value: device.id }, device.name || t('settings.deviceN', { number: index + 1 }))));
        select.value = devices.some((device) => device.id === value) ? value : '';
        select.addEventListener('change', () => onChange(select.value));
        return select;
    }

    const monitorValue = h('span', { class: 'volume__value' }, formatPercent(settings().monitorVolume));
    const info = app.state.info;

    return openModal((close) => [
        h('h2', { class: 'dialog__title' }, t('settings.title')),
        h('div', { class: 'settings' },
            h('section', { class: 'settings__section' },
                h('h3', {}, t('settings.look')),
                h('div', { class: 'field' }, h('span', { class: 'field__label' }, t('settings.language')),
                    segmented({ options: LANGUAGES.map((lang) => ({ id: lang.id, name: lang.name })), value: language(), onChange: (id) => app.setLanguage(id), testid: 'settings-language' })),
                h('div', { class: 'field' }, h('span', { class: 'field__label' }, t('settings.accent')),
                    swatches({ value: settings().accent, colors: ACCENTS, onChange: (accent) => set({ accent }), testid: 'accent' })),
                h('div', { class: 'settings__row' }, h('span', {}, t('settings.labels')),
                    toggleSwitch({ checked: settings().showLabels, onChange: (showLabels) => set({ showLabels }), testid: 'show-labels' })),
                h('div', { class: 'settings__row' }, h('span', {}, t('settings.particles')),
                    toggleSwitch({ checked: settings().particles, onChange: (particles) => set({ particles }), testid: 'particles' }))),
            h('section', { class: 'settings__section' },
                h('h3', {}, t('settings.audio')),
                h('label', { class: 'field' }, h('span', { class: 'field__label' }, t('settings.output')),
                    deviceSelect(settings().outputDeviceId, (outputDeviceId) => set({ outputDeviceId }), 'output-device')),
                h('p', { class: 'settings__info' }, t('settings.outputTip')),
                h('div', { class: 'settings__row' }, h('span', {}, t('settings.monitor')),
                    toggleSwitch({ checked: settings().monitorEnabled, onChange: (monitorEnabled) => set({ monitorEnabled }), testid: 'monitor-enabled' })),
                h('label', { class: 'field' }, h('span', { class: 'field__label' }, t('settings.monitorDevice')),
                    deviceSelect(settings().monitorDeviceId, (monitorDeviceId) => set({ monitorDeviceId }), 'monitor-device')),
                h('div', { class: 'field' }, h('span', { class: 'field__label' }, t('settings.monitorVolume')),
                    h('div', { class: 'row' }, slider({
                        value: settings().monitorVolume, label: t('settings.monitorVolume'), testid: 'monitor-volume',
                        onInput: (monitorVolume) => {
                            monitorValue.textContent = formatPercent(monitorVolume);
                            set({ monitorVolume });
                        }
                    }), monitorValue))),
            h('section', { class: 'settings__section' },
                h('h3', {}, t('settings.hotkeys')),
                h('div', { class: 'field' }, h('span', { class: 'field__label' }, t('settings.stopAll')),
                    hotkeyInput({ value: settings().stopAllHotkey, onChange: (stopAllHotkey) => set({ stopAllHotkey }), onError: (text) => toast(text, { type: 'error' }), testid: 'stop-all-hotkey' })),
                h('p', { class: 'settings__info' }, t('settings.hotkeysTip'))),
            h('section', { class: 'settings__section' },
                h('h3', {}, t('settings.data')),
                h('p', { class: 'settings__info' }, t('settings.dataInfo', { folder: info.dataDir })),
                h('div', { class: 'row' },
                    h('button', { class: 'btn', onclick: () => app.bridge.openFolder('data'), dataset: { testid: 'open-data' } }, icon('folder'), t('settings.openData')),
                    h('button', { class: 'btn', onclick: () => app.bridge.openFolder('library'), dataset: { testid: 'open-library' } }, icon('music'), t('settings.openLibrary')),
                    h('button', { class: 'btn', onclick: () => app.bridge.openFolder('bundled') }, icon('folder'), t('settings.openBundled'))),
                h('p', { class: 'settings__info' }, t('settings.version', { version: info.version }) + (info.packaged ? '' : t('settings.fromRepo'))))),
        h('div', { class: 'dialog__actions' },
            h('button', { class: 'btn btn--primary', onclick: () => close(true), dataset: { testid: 'settings-close' } }, t('settings.done')))
    ], { wide: true, label: t('settings.title') });
}
