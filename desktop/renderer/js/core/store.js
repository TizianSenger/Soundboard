// store.js - The window's state in one place. Views subscribe and are told what changed; nothing else holds state.
//
//   const store = createStore({ count: 0 });
//   store.subscribe((state, changed) => { if (changed.has('count')) render(state.count); });
//   store.set({ count: 1 });

/**
 * @template T
 * @param {T} initial
 */
export function createStore(initial) {
    let state = { ...initial };
    const listeners = new Set();

    return {
        /** @returns {T} */
        get: () => state,

        /**
         * Merges {@code patch} (or what {@code patch(state)} returns) into the state and tells every subscriber which
         * top-level keys changed. Keys set to the same value don't count as a change.
         */
        set(patch) {
            const next = typeof patch === 'function' ? patch(state) : patch;
            const changed = new Set(Object.keys(next).filter((key) => !Object.is(state[key], next[key])));
            if (changed.size === 0) return;
            state = { ...state, ...next };
            for (const listener of [...listeners]) listener(state, changed);
        },

        /** @returns {() => void} unsubscribe */
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        }
    };
}
