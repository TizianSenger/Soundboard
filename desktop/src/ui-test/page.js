// page.js - Drives the window like a user for the UI test: real mouse and keyboard events (webContents.sendInputEvent),
// waiting for elements, reading text. Drag and drop between elements and dropping files are dispatched as DOM events
// (Chromium does not start an OS drag from synthetic mouse events).

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A failed check of the UI test. */
export class UiTestError extends Error {
    constructor(message) {
        super(message);
        this.name = 'UiTestError';
    }
}

/**
 * A real mouse click by Windows itself (user32 SetCursorPos + mouse_event) at screen coordinates - unlike sendInputEvent,
 * it goes through Windows' hit test, so a drag region that swallows clicks is noticed. It moves the real mouse.
 */
/** Returns "pid=<id> window=<process> hittest=<WM_NCHITTEST result>" for the point, then clicks. */
async function osClick(x, y) {
    const { execFile } = await import('node:child_process');
    const script = [
        "Add-Type -Namespace W -Name M -MemberDefinition '"
            + '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);'
            + '[DllImport("user32.dll")] public static extern void mouse_event(int f, int x, int y, int d, int e);'
            + '[DllImport("user32.dll")] public static extern System.IntPtr WindowFromPoint(POINT p);'
            + '[DllImport("user32.dll")] public static extern System.IntPtr GetAncestor(System.IntPtr h, int flags);'
            + '[DllImport("user32.dll")] public static extern System.IntPtr SendMessage(System.IntPtr h, int msg, System.IntPtr w, System.IntPtr l);'
            + '[DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(System.IntPtr h, out int pid);'
            + "public struct POINT { public int X; public int Y; }'",
        `$p = New-Object W.M+POINT; $p.X = ${x}; $p.Y = ${y}`,
        '$h = [W.M]::WindowFromPoint($p); $top = [W.M]::GetAncestor($h, 2); $pid2 = 0; [W.M]::GetWindowThreadProcessId($top, [ref]$pid2) | Out-Null',
        `$hit = [W.M]::SendMessage($top, 0x84, [IntPtr]::Zero, [IntPtr](${y} * 65536 + ${x}))`,
        '"pid=" + $pid2 + " window=" + (Get-Process -Id $pid2).ProcessName + " hittest=" + $hit',
        `[W.M]::SetCursorPos(${x}, ${y}) | Out-Null`,
        'Start-Sleep -Milliseconds 120',
        '[W.M]::mouse_event(2, 0, 0, 0, 0)',
        'Start-Sleep -Milliseconds 60',
        '[W.M]::mouse_event(4, 0, 0, 0, 0)'
    ].join('; ');
    return new Promise((resolve, reject) => execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true },
        (error, stdout) => (error ? reject(error) : resolve(stdout.trim()))));
}

/** A real mouse drag by Windows from (x1, y1) to (x2, y2): press, move in small steps, let go. */
async function osDrag(x1, y1, x2, y2) {
    const { execFile } = await import('node:child_process');
    const steps = 25;
    // Each step: put the cursor there and send a mouse-move (MOUSEEVENTF_MOVE with 0,0), like a physical mouse.
    const moves = Array.from({ length: steps }, (_, i) => {
        const t = (i + 1) / steps;
        return `[W.D]::SetCursorPos(${Math.round(x1 + (x2 - x1) * t)}, ${Math.round(y1 + (y2 - y1) * t)}) | Out-Null; [W.D]::mouse_event(1, 0, 0, 0, 0); Start-Sleep -Milliseconds 30`;
    });
    const script = [
        "Add-Type -Namespace W -Name D -MemberDefinition '"
            + '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);'
            + '[DllImport("user32.dll")] public static extern void mouse_event(int f, int x, int y, int d, int e);' + "'",
        `[W.D]::SetCursorPos(${x1}, ${y1}) | Out-Null`, 'Start-Sleep -Milliseconds 150',
        '[W.D]::mouse_event(2, 0, 0, 0, 0)', 'Start-Sleep -Milliseconds 150',
        ...moves,
        `[W.D]::SetCursorPos(${x2}, ${y2}) | Out-Null`, '[W.D]::mouse_event(1, 0, 0, 0, 0)',
        'Start-Sleep -Milliseconds 250', '[W.D]::mouse_event(4, 0, 0, 0, 0)'
    ].join('; ');
    await new Promise((resolve, reject) => execFile('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true },
        (error) => (error ? reject(error) : resolve())));
}

export function createPage(webContents, window = null) {
    /** Runs {@code fn} in the page with JSON arguments and returns its (awaited) result. */
    function evaluate(fn, ...args) {
        return webContents.executeJavaScript(`(${fn})(...${JSON.stringify(args)})`, true);
    }

    async function waitFor(check, { timeout = 10000, message } = {}) {
        const started = Date.now();
        let last;
        while (Date.now() - started < timeout) {
            last = typeof check === 'string'
                ? await evaluate((selector) => Boolean(document.querySelector(selector)), check)
                : await check();
            if (last) return last;
            await sleep(60);
        }
        throw new UiTestError(message ?? `Timed out waiting for ${typeof check === 'string' ? check : 'a condition'}`);
    }

    const waitGone = (selector, options) => waitFor(async () => !(await exists(selector)), { message: `${selector} is still there`, ...options });

    function exists(selector) {
        return evaluate((s) => Boolean(document.querySelector(s)), selector);
    }

    function count(selector) {
        return evaluate((s) => document.querySelectorAll(s).length, selector);
    }

    function text(selector) {
        return evaluate((s) => document.querySelector(s)?.textContent ?? null, selector);
    }

    function value(selector) {
        return evaluate((s) => document.querySelector(s)?.value ?? null, selector);
    }

    /**
     * The middle of an element, in window coordinates (scrolled into view first) - once it stands still: dialogs and
     * menus scale in, and a click measured mid-animation would miss.
     */
    async function center(selector) {
        await waitFor(selector, { message: `No element ${selector}` });
        let last = null;
        for (let tries = 0; tries < 30; tries++) {
            const now = await evaluate((s) => {
                const element = document.querySelector(s);
                if (!element) return null;
                // Still flying or unfolding in (menus, dialogs): not clickable yet.
                for (let node = element; node; node = node.parentElement) {
                    const running = node.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity);
                    if (running.length) return { moving: running.map((a) => `${node.className}: ${a.animationName ?? a.transitionProperty}`).join(', ') };
                }
                element.scrollIntoView({ block: 'nearest', inline: 'nearest' });
                const rect = element.getBoundingClientRect();
                return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2), w: Math.round(rect.width) };
            }, selector);
            if (now && !now.moving && last && now.x === last.x && now.y === last.y && now.w === last.w) return now;
            last = now;
            await sleep(40);
        }
        if (!last) throw new UiTestError(`No element ${selector}`);
        if (last.moving) throw new UiTestError(`${selector} does not stop moving: ${last.moving}`);
        return last;
    }

    async function mouse(type, selector, { button = 'left', clickCount = 1 } = {}) {
        const { x, y } = await center(selector);
        // Move there only before pressing: a move while the button is down starts a drag on draggable keys.
        if (type === 'mouseDown') webContents.sendInputEvent({ type: 'mouseMove', x, y });
        webContents.sendInputEvent({ type, x, y, button, clickCount });
        await sleep(20);
    }

    async function click(selector, options = {}) {
        await mouse('mouseDown', selector, options);
        await mouse('mouseUp', selector, options);
        await sleep(80);
    }

    const rightClick = (selector) => click(selector, { button: 'right' });

    async function doubleClick(selector) {
        await click(selector);
        await mouse('mouseDown', selector, { clickCount: 2 });
        await mouse('mouseUp', selector, { clickCount: 2 });
        await sleep(80);
    }

    /** A key press, e.g. key('K', ['control', 'alt']) or key('Escape'). */
    async function key(keyCode, modifiers = []) {
        webContents.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
        if (keyCode.length === 1 && !modifiers.some((m) => m === 'control' || m === 'alt')) webContents.sendInputEvent({ type: 'char', keyCode, modifiers });
        webContents.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
        await sleep(60);
    }

    /** Replaces the text of the focused field. */
    async function typeInto(selector, newText) {
        await click(selector);
        await evaluate((s) => {
            const input = document.querySelector(s);
            input.focus();
            input.value = '';
            input.dispatchEvent(new Event('input', { bubbles: true }));
        }, selector);
        if (newText) webContents.insertText(newText);
        await sleep(80);
    }

    /** Drags one element onto another (HTML5 drag and drop, with one DataTransfer like the browser uses). */
    async function drag(fromSelector, toSelector) {
        await waitFor(fromSelector);
        await waitFor(toSelector);
        await evaluate((from, to) => {
            const source = document.querySelector(from);
            const target = document.querySelector(to);
            const dataTransfer = new DataTransfer();
            const fire = (element, type) => element.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }));
            fire(source, 'dragstart');
            fire(target, 'dragover');
            fire(target, 'drop');
            fire(source, 'dragend');
        }, fromSelector, toSelector);
        await sleep(120);
    }

    /**
     * Drops files on an element as if dragged from Explorer. files: { name, kind: 'wav'|'text' }. A wav is a real, short
     * tone, so the backend and the audio decoder accept it.
     */
    async function dropFiles(selector, files) {
        await waitFor(selector);
        await evaluate((s, list) => {
            const dataTransfer = new DataTransfer();
            for (const file of list) dataTransfer.items.add(makeTestFile(file));
            const target = document.querySelector(s);
            target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer }));
            target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));

            function makeTestFile({ name, kind }) {
                if (kind === 'text') return new File(['just text'], name, { type: 'text/plain' });
                const rate = 8000;
                const samples = rate; // one second
                const view = new DataView(new ArrayBuffer(44 + samples * 2));
                const ascii = (offset, value) => [...value].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
                ascii(0, 'RIFF'); view.setUint32(4, 36 + samples * 2, true); ascii(8, 'WAVE'); ascii(12, 'fmt ');
                view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
                view.setUint32(24, rate, true); view.setUint32(28, rate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
                ascii(36, 'data'); view.setUint32(40, samples * 2, true);
                for (let i = 0; i < samples; i++) view.setInt16(44 + i * 2, Math.sin((i / rate) * 2 * Math.PI * 440) * 12000, true);
                return new File([view.buffer], name, { type: 'audio/wav' });
            }
        }, selector, files);
        await sleep(150);
    }

    /** Puts files into an <input type=file> and fires "change" - instead of the file dialog. */
    async function setInputFiles(selector, files) {
        await evaluate((s, list) => {
            const dataTransfer = new DataTransfer();
            for (const { name, bytes, type } of list) dataTransfer.items.add(new File([new Uint8Array(bytes)], name, { type }));
            const input = document.querySelector(s);
            input.files = dataTransfer.files;
            input.dispatchEvent(new Event('change', { bubbles: true }));
        }, selector, files);
        await sleep(150);
    }

    /**
     * Runs {@code action} with the test window in front of every other window (another app - or a soundboard started
     * by hand - must not catch the real mouse), then puts it back as it was.
     */
    async function inFront(action) {
        // Already on top (mini mode): leave it alone - the action may change it (leaving mini mode).
        const raise = !window.isAlwaysOnTop();
        if (raise) window.setAlwaysOnTop(true, 'screen-saver');
        window.moveTop();
        window.focus();
        await sleep(150);
        try {
            return await action();
        } finally {
            if (raise) window.setAlwaysOnTop(false);
        }
    }

    /** Screen pixels of a point in the page (content coordinates are DIPs, the cursor wants physical pixels). */
    async function toScreen({ x, y }) {
        const bounds = window.getContentBounds();
        const { screen } = await import('electron');
        const point = screen.dipToScreenPoint({ x: bounds.x + x, y: bounds.y + y });
        return { x: Math.round(point.x), y: Math.round(point.y) };
    }

    /** Clicks an element with the real Windows mouse (see osClick). */
    async function realClick(selector) {
        const point = await toScreen(await center(selector));
        const where = await inFront(() => osClick(point.x, point.y));
        // Our window (the main process owns it), and 1 = HTCLIENT: Windows gives the click to the page.
        // 2 = HTCAPTION would be a drag region that swallows it.
        if (!where.startsWith(`pid=${process.pid} `) || !where.endsWith('hittest=1')) {
            throw new UiTestError(`a real click on ${selector} does not reach the page: ${where} (test window: pid ${process.pid})`);
        }
        await sleep(250);
    }

    /** Drags one element onto another with the real Windows mouse - a real HTML drag and drop, as a user does it. */
    async function realDrag(fromSelector, toSelector) {
        const a = await toScreen(await center(fromSelector));
        const b = await toScreen(await center(toSelector));
        await inFront(() => osDrag(a.x, a.y, b.x, b.y));
        await sleep(300);
    }

    async function screenshot(file) {
        const image = await webContents.capturePage();
        const { writeFile } = await import('node:fs/promises');
        await writeFile(file, image.toPNG());
    }

    return {
        evaluate, waitFor, waitGone, exists, count, text, value,
        click, rightClick, doubleClick, mouseDown: (s) => mouse('mouseDown', s), mouseUp: (s) => mouse('mouseUp', s),
        key, typeInto, insertText: (t) => webContents.insertText(t), drag, dropFiles, setInputFiles, screenshot, sleep, realClick, realDrag
    };
}

/** Throws a UiTestError unless {@code condition}. */
export function check(condition, message) {
    if (!condition) throw new UiTestError(message);
}
