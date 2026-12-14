// config.js - Where things are and how the backend is started, for a start from the repository (start.bat) and for the
// installed app. Pure: everything it needs comes in as arguments, so it is tested without Electron.

import path from 'node:path';

/** The first port tried for the backend; the next free one above is taken if it is busy. */
export const FIRST_PORT = 8091;

/**
 * @param {object} options
 * @param {boolean} options.isPackaged     app.isPackaged
 * @param {string} options.appDir          the folder of main.js (desktop\ in the repository)
 * @param {string} options.resourcesPath   process.resourcesPath (installed: <install dir>\resources)
 * @param {string} options.userDataRoot    app.getPath('appData') - %APPDATA%
 * @param {string} [options.dataOverride]  a data folder to use instead (the UI test: a temporary one)
 * @returns {{ root: string|null, dataDir: string, libraryDir: string, rendererDir: string, logDir: string }}
 */
export function resolvePaths({ isPackaged, appDir, resourcesPath, userDataRoot, dataOverride }) {
    const root = isPackaged ? null : path.resolve(appDir, '..');
    const dataDir = dataOverride || (isPackaged ? path.join(userDataRoot, 'Soundboard') : path.join(root, 'data'));
    return {
        root,
        dataDir,
        // The shipped sound library: the repository's library\ - copied to resources\library by release.bat.
        libraryDir: isPackaged ? path.join(resourcesPath, 'library') : path.join(root, 'library'),
        rendererDir: path.join(appDir, 'renderer'),
        logDir: path.join(dataDir, 'logs')
    };
}

/**
 * How to start the backend: installed, the bundled Java runtime with the jar; from the repository, Maven (compiles what
 * changed, then runs it - mvn is a .cmd, so it runs through the shell).
 *
 * @returns {{ command: string, args: string[], cwd: string, shell: boolean }}
 */
export function backendCommand({ isPackaged, resourcesPath, root, dataDir }) {
    if (isPackaged) {
        return {
            // The launcher under its own name (release.bat copies java.exe): a "taskkill /IM java.exe" doesn't end us.
            command: path.join(resourcesPath, 'jre', 'bin', 'soundboard-backend.exe'),
            args: ['-jar', path.join(resourcesPath, 'backend', 'soundboard.jar')],
            cwd: dataDir,
            shell: false
        };
    }
    return { command: 'mvn -q spring-boot:run -Dmaven.test.skip=true', args: [], cwd: root, shell: true };
}

/**
 * The environment the backend gets: where its data and the library are, its port, the window's token - and the window's
 * process id, so the backend ends itself if the window is killed (ParentWatch.java).
 */
export function backendEnvironment(baseEnv, { port, token, dataDir, libraryDir, parentPid }) {
    return {
        ...baseEnv,
        SOUNDBOARD_PARENT_PID: String(parentPid),
        SOUNDBOARD_PORT: String(port),
        SOUNDBOARD_TOKEN: token,
        SOUNDBOARD_DATA: dataDir,
        SOUNDBOARD_LIBRARY: libraryDir
    };
}
