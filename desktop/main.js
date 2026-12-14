// main.js - The Electron main process: starts the backend, opens the window, registers global hotkeys.
//
// The logic lives in small modules under src/ (unit tested); this file only wires them to Electron:
//   src/config.js        where data, library and the backend are
//   src/ports.js         a free port for the backend
//   src/backend.js       the backend process (start, wait, stop)
//   src/app-protocol.js  soundboard://app/ - the page with its ES modules
//   src/hotkeys.js       global hotkeys
//   src/log.js           data\logs\soundboard-<date>.log
//   src/ui-test/         the automatic UI test (electron . --ui-test, test.bat)

import { app, BrowserWindow, globalShortcut, ipcMain, protocol, session, shell } from 'electron';
import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIRST_PORT, backendCommand, backendEnvironment, resolvePaths } from './src/config.js';
import { findFreePort } from './src/ports.js';
import { createBackend, killTreeWith } from './src/backend.js';
import { SCHEME, START_URL, createProtocolHandler } from './src/app-protocol.js';
import { createHotkeyRegistry } from './src/hotkeys.js';
import { createLog } from './src/log.js';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const uiTest = process.argv.includes('--ui-test');
const testDataDir = uiTest ? fs.mkdtempSync(path.join(os.tmpdir(), 'soundboard-ui-test-')) : null;

const paths = resolvePaths({
    isPackaged: app.isPackaged,
    appDir,
    resourcesPath: process.resourcesPath,
    userDataRoot: app.getPath('appData'),
    dataOverride: testDataDir
});
const { log, file: logFile } = createLog(paths.logDir);

// Sounds start from global hotkeys, without a click in the window: no "user gesture" needed for audio.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// The UI test must not slow down when another window covers it (Windows would pause its animations).
if (uiTest) app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
// Before "ready": the page's scheme must count as secure and standard (fetch, ES modules, a real origin).
protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

// One soundboard at a time: a second start brings the first window to the front.
if (!uiTest && !app.requestSingleInstanceLock()) {
    app.quit();
}

let mainWindow = null;
let backend = null;
/** Resolves to { baseUrl, token } once the backend answers - or rejects with why it did not. */
let connection = null;
const token = crypto.randomBytes(24).toString('hex');
const hotkeys = createHotkeyRegistry(globalShortcut, (id) => mainWindow?.webContents.send('hotkey:pressed', id));

async function startBackend() {
    const port = await findFreePort(FIRST_PORT);
    const baseUrl = `http://127.0.0.1:${port}/`;
    fs.mkdirSync(paths.dataDir, { recursive: true });
    backend = createBackend({
        spawn,
        fetch,
        killTree: killTreeWith(execFileSync),
        log,
        command: backendCommand({ isPackaged: app.isPackaged, resourcesPath: process.resourcesPath, root: paths.root, dataDir: paths.dataDir }),
        env: backendEnvironment(process.env, { port, token, dataDir: paths.dataDir, libraryDir: paths.libraryDir, parentPid: process.pid }),
        baseUrl,
        token
    });
    backend.start();
    if (!(await backend.waitUntilReady())) {
        const hint = app.isPackaged
            ? 'Die Installation ist eventuell unvollständig - bitte neu installieren.'
            : 'Sind Java 21 und Maven installiert und im PATH? (README.md, Abschnitt "Voraussetzungen")';
        throw new Error(`Das Backend ist nicht gestartet. ${hint}\n\nLog: ${logFile() ?? '-'}\n\n${backend.outputTail().slice(-3000)}`);
    }
    log(`Backend ready on ${baseUrl}`);
    backend.onExit((code) => mainWindow?.webContents.send('backend:stopped', code));
    return { baseUrl, token };
}

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1440,
        height: 900,
        minWidth: NORMAL_MIN_SIZE[0],
        minHeight: NORMAL_MIN_SIZE[1],
        show: false,
        frame: false,
        backgroundColor: '#07080c',
        title: 'Soundboard',
        icon: path.join(appDir, 'icons', 'icon.png'),
        webPreferences: {
            preload: path.join(appDir, 'preload.cjs'),
            contextIsolation: true,
            sandbox: true,
            nodeIntegration: false,
            backgroundThrottling: !uiTest
        }
    });
    mainWindow.once('ready-to-show', () => mainWindow.show());
    mainWindow.on('maximize', () => mainWindow.webContents.send('window:maximized', true));
    mainWindow.on('unmaximize', () => mainWindow.webContents.send('window:maximized', false));
    // Links open in the browser, never inside the app.
    mainWindow.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:/.test(url)) shell.openExternal(url);
        return { action: 'deny' };
    });
    mainWindow.webContents.on('will-navigate', (event, url) => {
        if (!url.startsWith(`${SCHEME}:`)) event.preventDefault();
    });
    mainWindow.on('closed', () => {
        mainWindow = null;
    });
    return mainWindow;
}

function registerIpc() {
    ipcMain.handle('backend:connection', () => connection);
    ipcMain.handle('app:info', () => ({
        version: app.getVersion(),
        dataDir: paths.dataDir,
        libraryDir: paths.libraryDir,
        logFile: logFile(),
        packaged: app.isPackaged
    }));
    ipcMain.handle('hotkeys:set', (_event, list) => hotkeys.set(Array.isArray(list) ? list : []));
    ipcMain.handle('folder:open', (_event, which) => {
        const folder = { data: paths.dataDir, library: path.join(paths.dataDir, 'library'), bundled: paths.libraryDir }[which];
        return folder ? shell.openPath(folder) : 'unknown folder';
    });
    ipcMain.on('window:minimize', () => mainWindow?.minimize());
    ipcMain.on('window:toggle-maximize', () => {
        if (!mainWindow) return;
        if (mainWindow.isMaximized()) mainWindow.unmaximize();
        else mainWindow.maximize();
    });
    ipcMain.on('window:close', () => mainWindow?.close());
    ipcMain.handle('window:set-mini', (_event, options) => setMiniMode(options));
}

// ---------- mini mode: only the deck, always on top ----------

const NORMAL_MIN_SIZE = [1100, 680];
let normalBounds = null;
let wasMaximized = false;

/**
 * Mini mode on: the window shrinks to {@code width} x {@code height} (the deck), stays on top of other windows (also
 * over games in borderless mode) and can be made smaller. Off: back to where and how big it was.
 */
function setMiniMode({ on, width = 520, height = 340 }) {
    if (!mainWindow) return false;
    if (on) {
        mainWindow.focus();
        if (!normalBounds) {
            wasMaximized = mainWindow.isMaximized();
            if (wasMaximized) mainWindow.unmaximize();
            normalBounds = mainWindow.getBounds();
        }
        mainWindow.setMinimumSize(240, 180);
        mainWindow.setAlwaysOnTop(true, 'floating');
        mainWindow.setContentSize(Math.round(width), Math.round(height), true);
    } else {
        mainWindow.setAlwaysOnTop(false);
        mainWindow.setMinimumSize(...NORMAL_MIN_SIZE);
        if (normalBounds) mainWindow.setBounds(normalBounds, true);
        if (wasMaximized) mainWindow.maximize();
        normalBounds = null;
    }
    return mainWindow.isAlwaysOnTop();
}

/** Device names (for the output device lists) need the "media" permission; nothing else is allowed. */
function restrictPermissions() {
    const allowed = new Set(['media', 'speaker-selection']);
    session.defaultSession.setPermissionCheckHandler((_contents, permission) => allowed.has(permission));
    session.defaultSession.setPermissionRequestHandler((_contents, permission, callback) => callback(allowed.has(permission)));
}

app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
});

app.whenReady().then(async () => {
    protocol.handle(SCHEME, createProtocolHandler(paths.rendererDir, (file) => fs.promises.readFile(file)));
    restrictPermissions();
    registerIpc();
    connection = startBackend();
    connection.catch((error) => log(`Start failed: ${error.message}`));
    const window = createWindow();
    if (uiTest) {
        const { runUiTest } = await import('./src/ui-test/run.js');
        const code = await runUiTest({ window, connection, hotkeys, startUrl: START_URL, rendererDir: paths.rendererDir, repoRoot: paths.root, log });
        // app.exit() skips "will-quit": clean up here.
        cleanUp();
        app.exit(code);
        return;
    }
    window.loadURL(START_URL);
});

app.on('window-all-closed', () => app.quit());

/** Hotkeys off, backend stopped, the UI test's temporary data gone. */
function cleanUp() {
    hotkeys.clear();
    backend?.stop();
    if (testDataDir) fs.rmSync(testDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

app.on('will-quit', cleanUp);
