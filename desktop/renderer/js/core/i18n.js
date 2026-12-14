// i18n.js - The UI's languages. t('key', { name }) gives the text in the current language; "{name}" in a text is
// replaced. A text missing in a language falls back to English, a missing key shows as the key (easy to spot).
//
// Add a language: a new block in STRINGS (core/strings.js) with every key of "en" - test/i18n.test.js checks that no
// key and no placeholder is missing - and an entry in LANGUAGES.

import { STRINGS } from './strings.js';

export const LANGUAGES = [
    { id: 'en', name: 'English', short: 'EN' },
    { id: 'de', name: 'Deutsch', short: 'DE' }
];
export const DEFAULT_LANGUAGE = 'en';

let current = DEFAULT_LANGUAGE;

/** Switches the language; an unknown id means English. */
export function setLanguage(id) {
    current = Object.hasOwn(STRINGS, id) ? id : DEFAULT_LANGUAGE;
    return current;
}

export function language() {
    return current;
}

/** The text for {@code key} in the current language, with {placeholders} filled in. */
export function t(key, params = {}) {
    const text = STRINGS[current][key] ?? STRINGS[DEFAULT_LANGUAGE][key] ?? key;
    return text.replace(/\{(\w+)\}/g, (match, name) => (name in params ? String(params[name]) : match));
}

/** The keys a language lacks compared to English - for the test. */
export function missingKeys(id) {
    return Object.keys(STRINGS[DEFAULT_LANGUAGE]).filter((key) => !Object.hasOwn(STRINGS[id] ?? {}, key));
}

/** The {placeholders} of a text, sorted - for the test. */
export function placeholders(text) {
    return [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
}
