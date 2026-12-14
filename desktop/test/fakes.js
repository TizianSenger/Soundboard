// fakes.js - Stand-ins for browser and Electron objects in the unit tests.

/** A Web Audio context that records what is done to it. */
export class FakeAudioContext {
    constructor() {
        this.currentTime = 0;
        this.state = 'suspended';
        this.destination = { name: 'destination' };
        this.sources = [];
        this.sinkId = '';
        this.closed = false;
        this.resumed = 0;
        this.failSink = false;
    }

    createGain() {
        return new FakeNode({ gain: new FakeParam(1) });
    }

    createAnalyser() {
        return new FakeNode({ fftSize: 2048, smoothingTimeConstant: 0.8 });
    }

    createBufferSource() {
        const source = new FakeNode({ buffer: null, loop: false, started: false, stoppedAt: null, onended: null });
        source.start = () => {
            source.started = true;
        };
        source.stop = (when = 'now') => {
            if (source.stoppedAt !== null) throw new Error('already stopped');
            source.stoppedAt = when;
        };
        /** What the browser does when the sound has played to its end. */
        source.finish = () => source.onended?.();
        this.sources.push(source);
        return source;
    }

    decodeAudioData(bytes) {
        return Promise.resolve({ duration: bytes.byteLength, decodedFrom: bytes });
    }

    resume() {
        this.resumed++;
        this.state = 'running';
    }

    async setSinkId(id) {
        if (this.failSink) throw new Error('device gone');
        this.sinkId = id;
    }

    close() {
        this.closed = true;
    }
}

class FakeNode {
    constructor(fields) {
        Object.assign(this, fields);
        this.connections = [];
    }

    connect(target) {
        this.connections.push(target);
        return target;
    }
}

class FakeParam {
    constructor(value) {
        this.value = value;
        this.targets = [];
    }

    setTargetAtTime(value, time, constant) {
        this.targets.push({ value, time, constant });
    }
}

/** A fetch answering from a table: { 'GET api/health': { status, json | bytes } }. Records every call. */
export function fakeFetch(routes, calls = []) {
    const fetch = async (url, init = {}) => {
        const path = new URL(url).pathname.replace(/^\//, '') + new URL(url).search;
        const method = init.method ?? 'GET';
        calls.push({ url, path, method, init });
        const route = routes[`${method} ${path}`] ?? routes[`${method} ${path.split('?')[0]}`];
        if (route instanceof Error) throw route;
        if (!route) return response(404, { error: `no route ${method} ${path}` });
        return response(route.status ?? 200, route.json, route.bytes, route.text);
    };
    fetch.calls = calls;
    return fetch;
}

function response(status, json, bytes, text) {
    return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => {
            if (text !== undefined) throw new SyntaxError('not json');
            return json;
        },
        arrayBuffer: async () => bytes ?? new ArrayBuffer(0)
    };
}
