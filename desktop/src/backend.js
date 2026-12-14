// backend.js - The Spring Boot backend as a child process: start it, wait until it answers, stop it with everything it
// started (from the repository that is a shell, Maven and the app's JVM).
//
// Everything that touches the system comes in as a dependency, so the logic is tested with fakes (test/backend.test.js).

/** The first start from the repository compiles the backend and may download Maven dependencies - be patient. */
export const STARTUP_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * @param {object} deps
 * @param {Function} deps.spawn             child_process.spawn
 * @param {Function} deps.fetch             fetch
 * @param {(pid: number) => void} deps.killTree   ends a process with its children
 * @param {(text: string) => void} deps.log
 * @param {{command: string, args: string[], cwd: string, shell: boolean}} deps.command  from config.backendCommand
 * @param {object} deps.env                 the backend's environment (config.backendEnvironment)
 * @param {string} deps.baseUrl             e.g. http://127.0.0.1:8091/
 * @param {string} deps.token
 * @param {(ms: number) => Promise<void>} [deps.sleep]
 * @param {() => number} [deps.now]
 * @param {number} [deps.timeoutMs]
 */
export function createBackend({
    spawn, fetch, killTree, log, command, env, baseUrl, token,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    now = Date.now,
    timeoutMs = STARTUP_TIMEOUT_MS
}) {
    let child = null;
    let exitCode = null;
    let outputTail = '';
    const exitListeners = [];

    function keepTail(chunk) {
        outputTail = (outputTail + chunk).slice(-8000);
    }

    /** Starts the process; its output goes to the log. */
    function start() {
        log(`Starting backend: ${command.command} ${command.args.join(' ')} (in ${command.cwd})`);
        exitCode = null;
        child = spawn(command.command, command.args, { cwd: command.cwd, env, shell: command.shell, windowsHide: true });
        for (const stream of [child.stdout, child.stderr]) {
            stream?.on('data', (chunk) => {
                const text = chunk.toString();
                keepTail(text);
                log(text.trimEnd());
            });
        }
        child.on('error', (error) => {
            log(`Backend could not be started: ${error.message}`);
            keepTail(`\n${error.message}`);
            exitCode = -1;
        });
        child.on('exit', (code) => {
            log(`Backend exited with code ${code}`);
            exitCode = code ?? -1;
            child = null;
            exitListeners.forEach((listener) => listener(exitCode));
        });
    }

    /** Whether the backend answers its health check with our token. */
    async function answers() {
        try {
            const response = await fetch(new URL('api/health', baseUrl), { headers: { 'X-Soundboard-Token': token } });
            return response.ok;
        } catch {
            return false;
        }
    }

    /**
     * Waits until the backend answers. Resolves true when it does; false when it exited or took too long.
     */
    async function waitUntilReady(pollMs = 400) {
        const started = now();
        while (now() - started < timeoutMs) {
            if (exitCode !== null) return false;
            if (await answers()) return true;
            await sleep(pollMs);
        }
        return false;
    }

    /** Ends the backend and what it started. */
    function stop() {
        if (!child) return;
        log('Stopping backend');
        try {
            killTree(child.pid);
        } catch (error) {
            log(`Stopping the backend failed: ${error.message}`);
        }
        child = null;
    }

    return {
        start,
        stop,
        waitUntilReady,
        answers,
        /** The last lines it printed - shown when it fails to start. */
        outputTail: () => outputTail,
        running: () => child !== null,
        onExit: (listener) => exitListeners.push(listener)
    };
}

/** The Windows way to end a process tree (shell -> mvn -> java). */
export function killTreeWith(execFileSync) {
    return (pid) => execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
}
