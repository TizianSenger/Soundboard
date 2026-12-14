// ports.js - Finding a free local port for the backend, so a second soundboard (or anything else on 8091) is no problem.

import net from 'node:net';

/** Whether nothing listens on 127.0.0.1:port. */
export function isPortFree(port, createServer = net.createServer) {
    return new Promise((resolve) => {
        const server = createServer();
        server.once('error', () => resolve(false));
        server.once('listening', () => server.close(() => resolve(true)));
        server.listen(port, '127.0.0.1');
    });
}

/**
 * The first free port from {@code first} on, trying {@code attempts} ports.
 * @param {(port: number) => Promise<boolean>} isFree
 */
export async function findFreePort(first, attempts = 50, isFree = isPortFree) {
    for (let port = first; port < first + attempts; port++) {
        if (await isFree(port)) return port;
    }
    throw new Error(`No free port between ${first} and ${first + attempts - 1}`);
}
