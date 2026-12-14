// library-filter.js - Searching and grouping the sound library (the panel on the right).

/** The special category entries of the panel. */
export const ALL = '__all__';
export const FAVORITES = '__favorites__';

/** Lower case without accents: "Läuft" finds "lauft" and "läuft". */
export function normalize(text) {
    return String(text ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/**
 * The sounds matching the search: every word must appear in name, category or tags.
 * @param {object[]} sounds
 * @param {{ query?: string, category?: string }} filter  category: a name, ALL or FAVORITES
 */
export function filterSounds(sounds, { query = '', category = ALL } = {}) {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    return sounds.filter((sound) => {
        if (category === FAVORITES && !sound.favorite) return false;
        if (category !== ALL && category !== FAVORITES && sound.category !== category) return false;
        const haystack = normalize([sound.name, sound.category, ...(sound.tags ?? [])].join(' '));
        return words.every((word) => haystack.includes(word));
    });
}

/** The categories with how many sounds each has, sorted by name. */
export function categoriesOf(sounds) {
    const counts = new Map();
    for (const sound of sounds) counts.set(sound.category, (counts.get(sound.category) ?? 0) + 1);
    return [...counts.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => a.name.localeCompare(b.name, 'de'));
}

/** The sounds grouped by category, in category order, for the list with headings. */
export function groupByCategory(sounds) {
    const groups = new Map();
    for (const sound of sounds) {
        if (!groups.has(sound.category)) groups.set(sound.category, []);
        groups.get(sound.category).push(sound);
    }
    return [...groups.entries()]
        .sort(([a], [b]) => a.localeCompare(b, 'de'))
        .map(([category, items]) => ({ category, sounds: items }));
}

/** Replaces one sound in the list (after a change), or removes it when {@code changed} is null. */
export function replaceSound(sounds, id, changed) {
    return changed ? sounds.map((sound) => (sound.id === id ? changed : sound)) : sounds.filter((sound) => sound.id !== id);
}

/**
 * The search results best first: names starting with the search, then names containing it, then sounds found only by
 * category or tag. Ties keep their order.
 */
export function rankSounds(sounds, query) {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    if (!words.length) return sounds;
    const score = (sound) => {
        const name = normalize(sound.name);
        if (name.startsWith(words[0])) return 0;
        return words.every((word) => name.includes(word)) ? 1 : 2;
    };
    return sounds.map((sound, index) => ({ sound, index, score: score(sound) }))
        .sort((a, b) => a.score - b.score || a.index - b.index)
        .map((entry) => entry.sound);
}
