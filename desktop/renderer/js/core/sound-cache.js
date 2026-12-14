// sound-cache.js - Decoded sounds, loaded once: the first press of a key loads and decodes its file, every later press
// plays at once. Loads of the same sound at the same time share one request.

/**
 * @param {(id: string) => Promise<ArrayBuffer>} load    the file's bytes (api.soundData)
 * @param {(bytes: ArrayBuffer) => Promise<AudioBuffer>} decode   (audioEngine.decode)
 */
export function createSoundCache(load, decode) {
    /** @type {Map<string, Promise<AudioBuffer>>} */
    const cache = new Map();

    function get(id) {
        if (!cache.has(id)) {
            const loading = load(id).then(decode);
            // A failed load is not kept: the next press tries again.
            loading.catch(() => cache.delete(id));
            cache.set(id, loading);
        }
        return cache.get(id);
    }

    return {
        get,
        /** Loads sounds ahead (the keys of a page), ignoring failures. */
        preload: (ids) => Promise.allSettled(ids.map(get)),
        forget: (id) => cache.delete(id),
        has: (id) => cache.has(id),
        size: () => cache.size
    };
}
