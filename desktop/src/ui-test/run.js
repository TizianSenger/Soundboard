// run.js - The automatic UI test: "electron . --ui-test" (test.bat). The app starts as usual - real backend, real page -
// but with a temporary data folder (main.js), and the steps of scenario.js click through it like a user. While they run,
// V8 records which lines of the page's scripts ran; the test fails if a step fails or the coverage is below the minimum.
//
// Results go to target\ui-test\: report.txt, coverage.json, a screenshot per step that failed and start.png / end.png.

import fs from 'node:fs';
import path from 'node:path';
import { createPage } from './page.js';
import { coverageReport, formatReport } from './coverage.js';
import { resolveAppFile } from '../app-protocol.js';
import { steps as allSteps } from './scenario.js';

/** The minimum line coverage of the page's scripts (renderer/js). */
export const MIN_COVERAGE = 80;
/** The first step waits for the backend's first compile; the others are quick. */
const STEP_TIMEOUT_MS = 180_000;

function withTimeout(promise, ms, message) {
    let timer;
    const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(message)), ms);
    });
    return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export async function runUiTest({ window, connection, hotkeys, startUrl, rendererDir, repoRoot, log }) {
    const outDir = path.join(repoRoot ?? process.cwd(), 'target', 'ui-test');
    fs.rmSync(outDir, { recursive: true, force: true });
    fs.mkdirSync(outDir, { recursive: true });
    // Written line by line: on Windows electron.exe's output often reaches no console, the file always.
    const reportFile = path.join(outDir, 'report.txt');
    const say = (text) => {
        fs.appendFileSync(reportFile, `${text}\n`);
        log(text);
        process.stdout.write(`${text}\n`);
    };

    const { webContents } = window;
    const consoleErrors = [];
    webContents.on('console-message', (event) => {
        const level = event.level ?? event.params?.level;
        if (level === 'error' || level === 3) consoleErrors.push(event.message ?? event.params?.message);
    });

    let backend;
    try {
        backend = await connection;
    } catch (error) {
        say(`FAIL backend did not start: ${error.message}`);
        return 1;
    }
    say(`Backend ready at ${backend.baseUrl}`);

    // Coverage needs the page's renderer process: load, start recording, then load again - same origin, same process,
    // so the recording sees the page start from its first line.
    await window.loadURL(startUrl);
    webContents.debugger.attach('1.3');
    const cdp = (method, params) => webContents.debugger.sendCommand(method, params);
    await cdp('Profiler.enable');
    await cdp('Profiler.startPreciseCoverage', { callCount: true, detailed: true });
    await window.loadURL(startUrl);
    say('Page loaded, coverage recording');
    const page = createPage(webContents, window);
    const api = async (pathname) => {
        const response = await fetch(new URL(pathname, backend.baseUrl), { headers: { 'X-Soundboard-Token': backend.token } });
        return response.json();
    };
    // takePreciseCoverage resets the counters, and a reload drops the old document's scripts: snapshots are taken before
    // each reload (collectCoverage) and at the end, and combined.
    const snapshots = [];
    const collectCoverage = async () => snapshots.push(...(await cdp('Profiler.takePreciseCoverage')).result);
    const context = {
        page, api, hotkeys, outDir, collectCoverage,
        send: (channel, value) => webContents.send(channel, value),
        alwaysOnTop: () => window.isAlwaysOnTop(),
        windowSize: () => window.getContentSize()
    };

    // SOUNDBOARD_UI_UNTIL=9: only the first nine steps (while working on one). The coverage minimum then does not apply.
    const until = Number(process.env.SOUNDBOARD_UI_UNTIL) || allSteps.length;
    const steps = allSteps.slice(0, until);
    let failed = 0;
    say(`UI test: ${steps.length} steps`);
    for (const [index, step] of steps.entries()) {
        const started = Date.now();
        try {
            await withTimeout(step.run(context), STEP_TIMEOUT_MS, `the step took longer than ${STEP_TIMEOUT_MS / 1000} s`);
            say(`  ok   ${String(index + 1).padStart(2)} ${step.name} (${Date.now() - started} ms)`);
        } catch (error) {
            failed++;
            say(`  FAIL ${String(index + 1).padStart(2)} ${step.name}: ${error.message}`);
            if (!(error.name === 'UiTestError')) say(error.stack);
            await page.screenshot(path.join(outDir, `fail-${String(index + 1).padStart(2, '0')}.png`)).catch(() => {});
            // A dialog or menu left open by the failed step must not break the next ones.
            await page.key('Escape').catch(() => {});
        }
    }

    await collectCoverage();
    const report = coverageReport(snapshots, (url) => {
        if (!url.includes('/js/')) return null;
        const file = resolveAppFile(rendererDir, url);
        return file && fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    });
    fs.writeFileSync(path.join(outDir, 'coverage.json'), JSON.stringify(report, null, 2));
    say('');
    say('Line coverage of the page (renderer/js), measured during the UI test:');
    say(formatReport(report));
    if (consoleErrors.length) {
        say('');
        say(`Console errors (${consoleErrors.length}):`);
        consoleErrors.forEach((message) => say(`  ${message}`));
    }

    const lowCoverage = steps.length === allSteps.length && report.percent < MIN_COVERAGE;
    say('');
    if (failed) say(`UI test FAILED: ${failed} of ${steps.length} steps failed.`);
    if (lowCoverage) say(`UI test FAILED: coverage ${report.percent} % is below ${MIN_COVERAGE} %.`);
    if (!failed && !lowCoverage) say(`UI test passed: ${steps.length} steps, coverage ${report.percent} %.`);
    return failed || lowCoverage ? 1 : 0;
}
