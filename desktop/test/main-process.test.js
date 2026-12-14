// The main process modules (src/): config, ports, backend process, app protocol, hotkeys, log.
import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { backendCommand, backendEnvironment, resolvePaths } from '../src/config.js';
import { findFreePort, isPortFree } from '../src/ports.js';
import { createBackend, killTreeWith } from '../src/backend.js';
import { APP_ORIGIN, contentType, createProtocolHandler, resolveAppFile, START_URL } from '../src/app-protocol.js';
import { createHotkeyRegistry } from '../src/hotkeys.js';
import { createLog, logFileName } from '../src/log.js';
import { fakeFetch } from './fakes.js';

test('paths from the repository and installed', () => {
    const repo = resolvePaths({ isPackaged: false, appDir: path.join('C:', 'sb', 'desktop'), resourcesPath: 'x', userDataRoot: 'y' });
    assert.equal(repo.root, path.join('C:', 'sb'));
    assert.equal(repo.dataDir, path.join('C:', 'sb', 'data'));
    assert.equal(repo.libraryDir, path.join('C:', 'sb', 'library'));
    assert.equal(repo.logDir, path.join('C:', 'sb', 'data', 'logs'));
    const installed = resolvePaths({ isPackaged: true, appDir: path.join('C:', 'app'), resourcesPath: path.join('C:', 'res'), userDataRoot: path.join('C:', 'roaming') });
    assert.equal(installed.root, null);
    assert.equal(installed.dataDir, path.join('C:', 'roaming', 'Soundboard'));
    assert.equal(installed.libraryDir, path.join('C:', 'res', 'library'));
    assert.equal(installed.rendererDir, path.join('C:', 'app', 'renderer'));
    const test = resolvePaths({ isPackaged: false, appDir: 'd', resourcesPath: 'r', userDataRoot: 'u', dataOverride: 'tmp' });
    assert.equal(test.dataDir, 'tmp');
});

test('backend command and environment', () => {
    const installed = backendCommand({ isPackaged: true, resourcesPath: 'R', dataDir: 'D' });
    assert.equal(installed.command, path.join('R', 'jre', 'bin', 'soundboard-backend.exe'));
    assert.deepEqual(installed.args, ['-jar', path.join('R', 'backend', 'soundboard.jar')]);
    assert.equal(installed.cwd, 'D');
    const repo = backendCommand({ isPackaged: false, root: 'ROOT' });
    assert.match(repo.command, /^mvn .*spring-boot:run/);
    assert.equal(repo.shell, true);
    const env = backendEnvironment({ PATH: 'p' }, { port: 8091, token: 't', dataDir: 'd', libraryDir: 'l', parentPid: 42 });
    assert.deepEqual(env, { PATH: 'p', SOUNDBOARD_PARENT_PID: '42', SOUNDBOARD_PORT: '8091', SOUNDBOARD_TOKEN: 't', SOUNDBOARD_DATA: 'd', SOUNDBOARD_LIBRARY: 'l' });
});

test('free ports', async () => {
    assert.equal(await findFreePort(100, 5, async (port) => port === 102), 102);
    await assert.rejects(findFreePort(100, 2, async () => false), /No free port between 100 and 101/);
    const free = await findFreePort(39_500);
    assert.equal(await isPortFree(free), true);
    const busy = (await import('node:net')).createServer();
    await new Promise((resolve) => busy.listen(free, '127.0.0.1', resolve));
    assert.equal(await isPortFree(free), false);
    busy.close();
});

function fakeChild() {
    const child = new EventEmitter();
    child.pid = 4242;
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    return child;
}

function backendWith({ fetch = fakeFetch({ 'GET api/health': { json: {} } }), killTree = () => {}, timeoutMs = 1000 } = {}) {
    const lines = [];
    const spawned = [];
    let clock = 0;
    const child = fakeChild();
    const backend = createBackend({
        spawn: (...args) => {
            spawned.push(args);
            return child;
        },
        fetch,
        killTree,
        log: (text) => lines.push(text),
        command: { command: 'java', args: ['-jar', 'x.jar'], cwd: 'D', shell: false },
        env: { A: '1' },
        baseUrl: 'http://127.0.0.1:1/',
        token: 'tok',
        sleep: async (ms) => {
            clock += ms;
        },
        now: () => clock,
        timeoutMs
    });
    return { backend, child, lines, spawned };
}

test('backend: start, output into the log, ready, stop', async () => {
    const killed = [];
    const { backend, child, lines, spawned } = backendWith({ killTree: (pid) => killed.push(pid) });
    backend.start();
    assert.deepEqual(spawned[0].slice(0, 2), ['java', ['-jar', 'x.jar']]);
    assert.equal(spawned[0][2].env.A, '1');
    child.stdout.emit('data', Buffer.from('Started SoundboardApplication\n'));
    child.stderr.emit('data', 'a warning');
    assert.ok(lines.includes('Started SoundboardApplication'));
    assert.match(backend.outputTail(), /a warning$/);
    assert.equal(await backend.waitUntilReady(), true);
    assert.equal(backend.running(), true);
    backend.stop();
    assert.deepEqual(killed, [4242]);
    assert.equal(backend.running(), false);
    backend.stop();
    assert.equal(killed.length, 1, 'stopping twice is harmless');
});

test('backend: exits during start', async () => {
    const { backend, child } = backendWith({ fetch: fakeFetch({}) });
    const exits = [];
    backend.onExit((code) => exits.push(code));
    backend.start();
    child.emit('exit', 1);
    assert.equal(await backend.waitUntilReady(), false);
    assert.deepEqual(exits, [1]);
    child.emit('exit', null);
    assert.deepEqual(exits, [1, -1]);
});

test('backend: can not be started, or takes too long', async () => {
    const failing = backendWith();
    failing.backend.start();
    failing.child.emit('error', new Error('ENOENT'));
    assert.equal(await failing.backend.waitUntilReady(), false);
    assert.match(failing.backend.outputTail(), /ENOENT/);

    const slow = backendWith({ fetch: fakeFetch({ 'GET api/health': new Error('refused') }), timeoutMs: 2000 });
    slow.backend.start();
    assert.equal(await slow.backend.waitUntilReady(500), false);
    assert.equal(await slow.backend.answers(), false);
});

test('backend: a failing kill is logged', () => {
    const { backend, lines } = backendWith({ killTree: () => { throw new Error('access denied'); } });
    backend.start();
    backend.stop();
    assert.ok(lines.some((line) => line.includes('access denied')));
});

test('killTree uses taskkill /T', () => {
    const calls = [];
    killTreeWith((...args) => calls.push(args))(12);
    assert.deepEqual(calls[0].slice(0, 2), ['taskkill', ['/pid', '12', '/T', '/F']]);
});

test('app protocol: only files below the renderer folder', () => {
    const root = path.resolve('renderer-root');
    assert.equal(START_URL, `${APP_ORIGIN}/index.html`);
    assert.equal(resolveAppFile(root, 'soundboard://app/js/main.js'), path.join(root, 'js', 'main.js'));
    assert.equal(resolveAppFile(root, 'soundboard://app/'), path.join(root, 'index.html'));
    assert.equal(resolveAppFile(root, 'soundboard://app/a%20b.css'), path.join(root, 'a b.css'));
    assert.equal(resolveAppFile(root, 'soundboard://app/..%2F..%2Fsecret.txt'), null);
    assert.equal(resolveAppFile(root, 'soundboard://app/%E0%A4%A'), null);
    assert.equal(resolveAppFile(root, 'soundboard://other/x.js'), null);
    assert.equal(resolveAppFile(root, 'https://app/x.js'), null);
    assert.equal(resolveAppFile(root, 'not a url'), null);
    assert.equal(contentType('a.JS'), 'text/javascript; charset=utf-8');
    assert.equal(contentType('a.unknown'), 'application/octet-stream');
});

test('app protocol handler answers with files or 404', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-proto-'));
    fs.writeFileSync(path.join(root, 'index.html'), '<h1>hi</h1>');
    const handler = createProtocolHandler(root, (file) => fs.promises.readFile(file));
    const ok = await handler({ url: 'soundboard://app/index.html' });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get('Content-Type'), 'text/html; charset=utf-8');
    assert.equal(await ok.text(), '<h1>hi</h1>');
    assert.equal((await handler({ url: 'soundboard://app/missing.js' })).status, 404);
    assert.equal((await handler({ url: 'soundboard://app/..%2F..%2Fx' })).status, 404);
    fs.rmSync(root, { recursive: true, force: true });
});

test('hotkey registry registers, reports failures and clears', () => {
    const registered = new Map();
    const shortcuts = {
        register: (accelerator, callback) => {
            if (accelerator === 'Taken') return false;
            if (accelerator === 'Invalid') throw new Error('bad accelerator');
            registered.set(accelerator, callback);
            return true;
        },
        unregister: (accelerator) => {
            if (accelerator === 'Ctrl+2') throw new Error('gone');
            registered.delete(accelerator);
        }
    };
    const pressed = [];
    const registry = createHotkeyRegistry(shortcuts, (id) => pressed.push(id));
    const failed = registry.set([
        { id: 'a', accelerator: 'Ctrl+1' },
        { id: 'b', accelerator: 'Ctrl+1' },
        { id: 'c', accelerator: 'Taken' },
        { id: 'd', accelerator: 'Invalid' },
        { id: 'e', accelerator: '' },
        { id: 'f', accelerator: 'Ctrl+2' }
    ]);
    assert.deepEqual(failed, ['Taken', 'Invalid']);
    assert.deepEqual(registry.registered(), ['Ctrl+1', 'Ctrl+2']);
    registered.get('Ctrl+1')();
    assert.deepEqual(pressed, ['a'], 'the first one wins');
    registry.clear();
    assert.deepEqual(registry.registered(), []);
});

test('log writes lines, keeps the newest files and never throws', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sb-log-'));
    for (let day = 1; day <= 4; day++) fs.writeFileSync(path.join(dir, `soundboard-2020-01-0${day}.log`), 'old');
    const log = createLog(dir, { keep: 2, now: () => new Date('2026-12-14T10:00:00Z') });
    log.log('hello');
    assert.equal(path.basename(log.file()), logFileName(new Date('2026-12-14T10:00:00Z')));
    assert.match(fs.readFileSync(log.file(), 'utf8'), /2026-12-14T10:00:00.000Z hello/);
    assert.deepEqual(fs.readdirSync(dir).sort(), ['soundboard-2020-01-04.log', 'soundboard-2026-12-14.log']);
    fs.rmSync(dir, { recursive: true, force: true });

    const broken = createLog('x', { fileSystem: { mkdirSync: () => { throw new Error('no'); } } });
    assert.equal(broken.file(), null);
    assert.doesNotThrow(() => broken.log('ignored'));
    const readOnly = createLog(os.tmpdir(), {
        fileSystem: { mkdirSync: () => {}, readdirSync: () => [], rmSync: () => {}, appendFileSync: () => { throw new Error('locked'); } }
    });
    assert.doesNotThrow(() => readOnly.log('ignored'));
});
