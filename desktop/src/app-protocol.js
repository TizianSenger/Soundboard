// app-protocol.js - The window's page comes from soundboard://app/... instead of file://: ES modules need a real origin
// (Chromium refuses module scripts from file://), and only files below the renderer folder can ever be served.

import path from 'node:path';

export const SCHEME = 'soundboard';
export const APP_ORIGIN = `${SCHEME}://app`;
export const START_URL = `${APP_ORIGIN}/index.html`;

const TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.json': 'application/json; charset=utf-8',
    '.woff2': 'font/woff2'
};

/**
 * The file below {@code rootDir} that a soundboard://app/... URL means, or null if it points elsewhere (another host,
 * "..", an encoded backslash).
 */
export function resolveAppFile(rootDir, requestUrl) {
    let url;
    try {
        url = new URL(requestUrl);
    } catch {
        return null;
    }
    if (url.protocol !== `${SCHEME}:` || url.host !== 'app') return null;
    let relative;
    try {
        relative = decodeURIComponent(url.pathname);
    } catch {
        return null;
    }
    if (relative === '/' || relative === '') relative = '/index.html';
    const root = path.resolve(rootDir);
    const file = path.resolve(root, `.${relative}`);
    return file.startsWith(root + path.sep) ? file : null;
}

/** The Content-Type for a file name. */
export function contentType(file) {
    return TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
}

/**
 * The protocol handler: reads the file and answers with it (404 for anything outside the renderer folder or missing).
 * @param {string} rootDir
 * @param {(file: string) => Promise<Buffer>} readFile
 */
export function createProtocolHandler(rootDir, readFile) {
    return async (request) => {
        const file = resolveAppFile(rootDir, request.url);
        if (!file) return new Response('Not found', { status: 404 });
        try {
            const body = await readFile(file);
            return new Response(body, { headers: { 'Content-Type': contentType(file), 'Cache-Control': 'no-cache' } });
        } catch {
            return new Response('Not found', { status: 404 });
        }
    };
}
