// The languages: complete, same placeholders, switching and fallbacks.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_LANGUAGE, LANGUAGES, language, missingKeys, placeholders, setLanguage, t } from '../renderer/js/core/i18n.js';
import { STRINGS } from '../renderer/js/core/strings.js';
import { displayParts } from '../renderer/js/core/hotkeys.js';

test('every language has every key, with the same placeholders', () => {
    for (const { id } of LANGUAGES) {
        assert.deepEqual(missingKeys(id), [], `${id} lacks keys`);
        for (const [key, text] of Object.entries(STRINGS[id])) {
            assert.ok(key in STRINGS.en, `${id} has an extra key ${key}`);
            assert.deepEqual(placeholders(text), placeholders(STRINGS.en[key]), `placeholders of ${key} in ${id}`);
        }
    }
    assert.deepEqual(missingKeys('xx').length, Object.keys(STRINGS.en).length);
});

test('switching languages, filling placeholders, falling back', () => {
    assert.equal(setLanguage('de'), 'de');
    assert.equal(language(), 'de');
    assert.equal(t('toolbar.stopAll'), 'Alles stoppen');
    assert.equal(t('pages.deleteTitle', { name: 'Party' }), 'Seite „Party“ löschen?');
    assert.deepEqual(displayParts('Ctrl+Space'), ['Strg', 'Leer']);
    assert.equal(setLanguage('klingon'), DEFAULT_LANGUAGE);
    assert.equal(t('toolbar.stopAll'), 'Stop all');
    assert.deepEqual(displayParts('Ctrl+K'), ['Ctrl', 'K']);
    assert.equal(t('library.count', {}), '{count} sounds', 'a missing value keeps its placeholder');
    assert.equal(t('no.such.key'), 'no.such.key');
    assert.deepEqual(placeholders('{b} and {a}'), ['a', 'b']);
});
