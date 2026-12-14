// audio-engine.js - Plays the keys' sounds with the Web Audio API.
//
//   key sound ─► BufferSource ─► Gain (key volume) ─► master Gain ─► Analyser ─► main output   (e.g. virtual cable)
//                                                └──► (same again on a second context) ─────────► monitor output (headphones)
//
// One AudioContext per output device (AudioContext.setSinkId picks the device), so a stream can get the sounds while you
// hear them on your headphones. A "voice" is one playing copy of a key's sound; the key's id ("<page>:<slot>") groups
// them. The play modes (toggle, restart, overlap, loop, hold) are decided here - the UI just calls press()/release().
//
// The AudioContext comes from a factory, so the engine is tested with a fake one (test/audio-engine.test.js).

/** How long a fade-out takes, in seconds. */
export const FADE_SECONDS = 0.35;

export class AudioEngine {
    /**
     * @param {object} options
     * @param {() => AudioContext} options.createContext
     */
    constructor({ createContext }) {
        this.createContext = createContext;
        this.main = this.#createOutput();
        this.monitor = null;
        this.monitorDeviceId = '';
        this.outputDeviceId = '';
        this.masterVolume = 0.8;
        this.monitorVolume = 0.6;
        /** @type {Map<string, object[]>} voice id -> its voices, newest last */
        this.voices = new Map();
        this.listeners = new Set();
    }

    /** The analyser of the main output, for the visualizer. */
    get analyser() {
        return this.main.analyser;
    }

    #createOutput() {
        const context = this.createContext();
        const master = context.createGain();
        const analyser = context.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.78;
        master.connect(analyser);
        analyser.connect(context.destination);
        return { context, master, analyser };
    }

    /**
     * Applies the settings: volumes and output devices. Changing a device can fail (it was unplugged) - the error is
     * reported, the default device stays.
     * @returns {Promise<string[]>} messages for devices that could not be used
     */
    async configure({ masterVolume = 0.8, outputDeviceId = '', monitorEnabled = false, monitorDeviceId = '', monitorVolume = 0.6 }) {
        const problems = [];
        this.masterVolume = masterVolume;
        this.monitorVolume = monitorVolume;
        this.main.master.gain.value = masterVolume;
        if (outputDeviceId !== this.outputDeviceId) {
            if (await setSink(this.main.context, outputDeviceId)) this.outputDeviceId = outputDeviceId;
            else problems.push('Das gewählte Ausgabegerät ist nicht verfügbar - es bleibt das Standardgerät.');
        }
        if (monitorEnabled && !this.monitor) {
            this.monitor = this.#createOutput();
            this.monitorDeviceId = '';
        }
        if (!monitorEnabled && this.monitor) {
            this.#closeMonitor();
        }
        if (this.monitor) {
            this.monitor.master.gain.value = masterVolume * monitorVolume;
            if (monitorDeviceId !== this.monitorDeviceId) {
                if (await setSink(this.monitor.context, monitorDeviceId)) this.monitorDeviceId = monitorDeviceId;
                else problems.push('Das Mithör-Gerät ist nicht verfügbar.');
            }
        }
        return problems;
    }

    #closeMonitor() {
        for (const voices of this.voices.values()) {
            for (const voice of voices) voice.parts = voice.parts.filter((part) => part.output !== this.monitor);
        }
        this.monitor.context.close?.();
        this.monitor = null;
        this.monitorDeviceId = '';
    }

    /** Decodes a sound file's bytes for playing. */
    decode(arrayBuffer) {
        return this.main.context.decodeAudioData(arrayBuffer);
    }

    /** Browsers start a context suspended until the user did something; call on every press. */
    resume() {
        for (const output of this.#outputs()) {
            if (output.context.state === 'suspended') output.context.resume?.();
        }
    }

    #outputs() {
        return this.monitor ? [this.main, this.monitor] : [this.main];
    }

    /**
     * A key was pressed: plays, stops or restarts its sound as its mode says.
     * @param {string} id  the voice id of the key
     * @param {AudioBuffer} buffer
     * @param {{ mode?: string, volume?: number, fadeOut?: boolean }} key
     * @returns {'started'|'stopped'}
     */
    press(id, buffer, { mode = 'toggle', volume = 1, fadeOut = false } = {}) {
        this.resume();
        const playing = this.isPlaying(id);
        switch (mode) {
            case 'toggle':
            case 'loop':
                if (playing) {
                    this.stop(id, { fade: fadeOut });
                    return 'stopped';
                }
                break;
            case 'restart':
            case 'hold':
                if (playing) this.stop(id, { fade: false });
                break;
            default: // overlap: just another voice
        }
        this.#start(id, buffer, volume, mode === 'loop');
        return 'started';
    }

    /** A held key was let go: only "hold" keys stop. */
    release(id, { mode = 'toggle', fadeOut = false } = {}) {
        if (mode === 'hold' && this.isPlaying(id)) this.stop(id, { fade: fadeOut });
    }

    #start(id, buffer, volume, loop) {
        const voice = { buffer, loop, startedAt: this.main.context.currentTime, duration: buffer.duration, parts: [] };
        for (const output of this.#outputs()) {
            const { context } = output;
            const source = context.createBufferSource();
            source.buffer = buffer;
            source.loop = loop;
            const gain = context.createGain();
            gain.gain.value = volume;
            source.connect(gain);
            gain.connect(output.master);
            source.start();
            voice.parts.push({ output, source, gain });
        }
        // The main output's end is the voice's end (the monitor plays the same length).
        voice.parts[0].source.onended = () => this.#ended(id, voice);
        const list = this.voices.get(id) ?? [];
        list.push(voice);
        this.voices.set(id, list);
        this.#emit();
    }

    #ended(id, voice) {
        const list = this.voices.get(id);
        if (!list) return;
        const rest = list.filter((v) => v !== voice);
        if (rest.length) this.voices.set(id, rest);
        else this.voices.delete(id);
        if (rest.length !== list.length) this.#emit();
    }

    /** Stops every voice of a key; {@code fade} lets it fade out. */
    stop(id, { fade = false } = {}) {
        const list = this.voices.get(id);
        if (!list) return;
        this.voices.delete(id);
        for (const voice of list) stopVoice(voice, fade);
        this.#emit();
    }

    /** Stops everything, with a short fade so nothing clicks. */
    stopAll({ fade = true } = {}) {
        const ids = [...this.voices.keys()];
        for (const id of ids) {
            for (const voice of this.voices.get(id)) stopVoice(voice, fade);
        }
        this.voices.clear();
        if (ids.length) this.#emit();
    }

    isPlaying(id) {
        return this.voices.has(id);
    }

    playingIds() {
        return [...this.voices.keys()];
    }

    /** How far the newest voice of a key is, 0..1 (a loop starts over at 0). */
    progress(id) {
        const list = this.voices.get(id);
        if (!list?.length) return 0;
        const voice = list[list.length - 1];
        if (!(voice.duration > 0)) return 0;
        const elapsed = Math.max(0, this.main.context.currentTime - voice.startedAt);
        return voice.loop ? (elapsed % voice.duration) / voice.duration : Math.min(1, elapsed / voice.duration);
    }

    /** Called with the playing ids whenever a sound starts or ends. */
    onChange(listener) {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    #emit() {
        const ids = this.playingIds();
        for (const listener of this.listeners) listener(ids);
    }
}

function stopVoice(voice, fade) {
    for (const { output, source, gain } of voice.parts) {
        source.onended = null;
        const now = output.context.currentTime;
        try {
            if (fade) {
                gain.gain.setTargetAtTime(0, now, FADE_SECONDS / 4);
                source.stop(now + FADE_SECONDS);
            } else {
                source.stop();
            }
        } catch {
            // already stopped
        }
    }
}

/** Sends a context to a device ('' = the Windows default). False if the device can't be used. */
async function setSink(context, deviceId) {
    if (typeof context.setSinkId !== 'function') return deviceId === '';
    try {
        await context.setSinkId(deviceId);
        return true;
    } catch {
        return false;
    }
}
