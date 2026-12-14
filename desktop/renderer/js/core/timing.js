// timing.js - Calling something later, once.

/**
 * A function that runs {@code fn} {@code ms} after the last call. {@code flush()} runs a pending call now,
 * {@code cancel()} drops it.
 */
export function debounce(fn, ms, timers = globalThis) {
    let timer = null;
    let lastArgs = [];
    const debounced = (...args) => {
        lastArgs = args;
        if (timer !== null) timers.clearTimeout(timer);
        timer = timers.setTimeout(() => {
            timer = null;
            fn(...lastArgs);
        }, ms);
    };
    debounced.flush = () => {
        if (timer === null) return;
        timers.clearTimeout(timer);
        timer = null;
        fn(...lastArgs);
    };
    debounced.cancel = () => {
        if (timer !== null) timers.clearTimeout(timer);
        timer = null;
    };
    debounced.pending = () => timer !== null;
    return debounced;
}

/** A short random id for new pages. */
export function newId(random = Math.random) {
    return `p-${Date.now().toString(36)}-${Math.floor(random() * 1e9).toString(36)}`;
}
