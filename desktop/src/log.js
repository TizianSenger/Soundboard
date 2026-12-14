// log.js - The window's log file (data\logs\soundboard-<date>.log): what the backend printed, why a start failed.

import fs from 'node:fs';
import path from 'node:path';

/** "2026-12-14" for a file name. */
export function logFileName(date = new Date()) {
    return `soundboard-${date.toISOString().slice(0, 10)}.log`;
}

/**
 * A log writing to {@code dir}, keeping the newest {@code keep} files. Never throws: a log that can't be written must not
 * stop the soundboard.
 */
export function createLog(dir, { keep = 10, fileSystem = fs, now = () => new Date() } = {}) {
    let file = null;
    try {
        fileSystem.mkdirSync(dir, { recursive: true });
        const today = logFileName(now());
        file = path.join(dir, today);
        // Today's file counts as one of the kept ones, so of the older ones keep - 1 stay.
        const old = fileSystem.readdirSync(dir).filter((name) => /^soundboard-.*\.log$/.test(name) && name !== today).sort();
        for (const name of old.slice(0, Math.max(0, old.length - (keep - 1)))) fileSystem.rmSync(path.join(dir, name), { force: true });
    } catch {
        file = null;
    }

    function log(text) {
        if (!file) return;
        try {
            fileSystem.appendFileSync(file, `${now().toISOString()} ${text}\n`);
        } catch {
            // ignore
        }
    }

    return { log, file: () => file };
}
