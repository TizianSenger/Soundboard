// api.js - The backend's REST API as functions. Every request carries the window's token; errors become ApiError with the
// backend's message ({"error": "..."}), so the UI can show it as it is.

import { t } from './i18n.js';

/** A request the backend refused or that did not reach it. */
export class ApiError extends Error {
    constructor(message, status = 0) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
    }
}

/**
 * @param {object} options
 * @param {string} options.baseUrl  e.g. "http://127.0.0.1:8091/"
 * @param {string} options.token
 * @param {typeof fetch} [options.fetch]
 */
export function createApi({ baseUrl, token, fetch: doFetch = globalThis.fetch.bind(globalThis) }) {
    const url = (path) => new URL(path, baseUrl).toString();

    async function request(path, { method = 'GET', json, body, as = 'json' } = {}) {
        const headers = { 'X-Soundboard-Token': token };
        if (json !== undefined) headers['Content-Type'] = 'application/json';
        let response;
        try {
            response = await doFetch(url(path), { method, headers, body: json !== undefined ? JSON.stringify(json) : body });
        } catch (error) {
            throw new ApiError(t('error.unreachable', { error: error.message }));
        }
        if (!response.ok) throw new ApiError(await errorMessage(response), response.status);
        if (response.status === 204 || as === 'none') return null;
        return as === 'buffer' ? response.arrayBuffer() : response.json();
    }

    async function upload(path, file, fields = {}) {
        const form = new FormData();
        form.append('file', file, file.name);
        for (const [name, value] of Object.entries(fields)) if (value != null) form.append(name, value);
        return request(path, { method: 'POST', body: form });
    }

    return {
        health: () => request('api/health'),
        getLayout: () => request('api/layout'),
        saveLayout: (layout) => request('api/layout', { method: 'PUT', json: layout }),

        listLibrary: () => request('api/library'),
        importSound: (file, category) => upload('api/library', file, { category }),
        /** Downloads the sound behind a link (a sound file, or a page with one) into the library. */
        importUrl: (url, category) => request('api/library/import-url', { method: 'POST', json: { url, category } }),
        updateSound: (id, changes) => request(`api/library/${encodeURIComponent(id)}`, { method: 'PATCH', json: changes }),
        deleteSound: (id) => request(`api/library/${encodeURIComponent(id)}`, { method: 'DELETE' }),
        /** The sound's file as bytes, to decode for playing. */
        soundData: (id) => request(`api/library/${encodeURIComponent(id)}/file`, { as: 'buffer' }),

        listImages: () => request('api/images'),
        uploadImage: (file) => upload('api/images', file),
        deleteImage: (id) => request(`api/images/${encodeURIComponent(id)}`, { method: 'DELETE' }),
        /** A URL for <img src>: pictures can't send a header, so the token goes along as a parameter. */
        imageUrl: (id) => url(`api/images/${encodeURIComponent(id)}/file?token=${encodeURIComponent(token)}`)
    };
}

async function errorMessage(response) {
    try {
        const body = await response.json();
        if (body?.error) return body.error;
    } catch {
        // not JSON
    }
    return t('error.request', { status: response.status });
}
