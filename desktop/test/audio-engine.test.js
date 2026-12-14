import test from 'node:test';
import assert from 'node:assert/strict';
import { AudioEngine, FADE_SECONDS } from '../renderer/js/core/audio-engine.js';
import { FakeAudioContext } from './fakes.js';

function engine() {
    const contexts = [];
    const audio = new AudioEngine({
        createContext: () => {
            const context = new FakeAudioContext();
            contexts.push(context);
            return context;
        }
    });
    return { audio, contexts };
}

const buffer = { duration: 2 };

test('the main output goes master -> analyser -> speakers', () => {
    const { audio, contexts } = engine();
    assert.equal(contexts.length, 1);
    assert.equal(audio.analyser.fftSize, 256);
    assert.deepEqual(audio.main.master.connections, [audio.analyser]);
    assert.deepEqual(audio.analyser.connections, [contexts[0].destination]);
});

test('toggle: press plays, press again stops', () => {
    const { audio, contexts } = engine();
    assert.equal(audio.press('a', buffer, { mode: 'toggle', volume: 0.5 }), 'started');
    assert.equal(contexts[0].resumed, 1, 'the context is woken up');
    const source = contexts[0].sources[0];
    assert.equal(source.started, true);
    assert.equal(source.connections[0].gain.value, 0.5);
    assert.equal(audio.isPlaying('a'), true);
    assert.equal(audio.press('a', buffer, { mode: 'toggle' }), 'stopped');
    assert.equal(source.stoppedAt, 'now');
    assert.equal(audio.isPlaying('a'), false);
});

test('toggle with fade-out fades instead of cutting', () => {
    const { audio, contexts } = engine();
    audio.press('a', buffer, { mode: 'toggle', fadeOut: true });
    contexts[0].currentTime = 1;
    audio.press('a', buffer, { mode: 'toggle', fadeOut: true });
    const source = contexts[0].sources[0];
    assert.equal(source.stoppedAt, 1 + FADE_SECONDS);
    assert.equal(source.connections[0].gain.targets[0].value, 0);
});

test('restart starts over, overlap stacks voices', () => {
    const { audio, contexts } = engine();
    audio.press('r', buffer, { mode: 'restart' });
    audio.press('r', buffer, { mode: 'restart' });
    assert.equal(contexts[0].sources[0].stoppedAt, 'now');
    assert.equal(audio.voices.get('r').length, 1);

    audio.press('o', buffer, { mode: 'overlap' });
    audio.press('o', buffer, { mode: 'overlap' });
    assert.equal(audio.voices.get('o').length, 2);
});

test('loop plays looped until pressed again', () => {
    const { audio, contexts } = engine();
    audio.press('l', buffer, { mode: 'loop' });
    assert.equal(contexts[0].sources[0].loop, true);
    contexts[0].currentTime = 5;
    assert.equal(audio.progress('l'), 0.5, 'a loop starts over');
    assert.equal(audio.press('l', buffer, { mode: 'loop' }), 'stopped');
});

test('hold plays while held', () => {
    const { audio } = engine();
    audio.press('h', buffer, { mode: 'hold' });
    audio.release('t', { mode: 'toggle' });
    assert.equal(audio.isPlaying('h'), true);
    audio.release('h', { mode: 'toggle' });
    assert.equal(audio.isPlaying('h'), true, 'only hold keys stop on release');
    audio.release('h', { mode: 'hold' });
    assert.equal(audio.isPlaying('h'), false);
    audio.press('h', buffer, { mode: 'hold' });
    audio.press('h', buffer, { mode: 'hold' });
    assert.equal(audio.voices.get('h').length, 1, 'a second press starts over');
});

test('a sound that ends by itself is no longer playing, and listeners hear of it', () => {
    const { audio, contexts } = engine();
    const heard = [];
    const unsubscribe = audio.onChange((ids) => heard.push(ids));
    audio.press('x', buffer, { mode: 'overlap' });
    audio.press('x', buffer, { mode: 'overlap' });
    contexts[0].sources[0].finish();
    assert.equal(audio.voices.get('x').length, 1);
    contexts[0].sources[1].finish();
    contexts[0].sources[1].finish();
    assert.equal(audio.isPlaying('x'), false);
    assert.deepEqual(heard, [['x'], ['x'], ['x'], []]);
    unsubscribe();
    audio.press('y', buffer);
    assert.equal(heard.length, 4);
});

test('progress runs from 0 to 1', () => {
    const { audio, contexts } = engine();
    assert.equal(audio.progress('none'), 0);
    audio.press('p', buffer);
    contexts[0].currentTime = 1;
    assert.equal(audio.progress('p'), 0.5);
    contexts[0].currentTime = 9;
    assert.equal(audio.progress('p'), 1);
    audio.press('z', { duration: 0 });
    assert.equal(audio.progress('z'), 0);
});

test('stopAll stops every key and tells listeners once', () => {
    const { audio, contexts } = engine();
    let calls = 0;
    audio.press('a', buffer);
    audio.press('b', buffer);
    audio.onChange(() => calls++);
    audio.stopAll();
    assert.deepEqual(audio.playingIds(), []);
    assert.equal(calls, 1);
    assert.equal(typeof contexts[0].sources[0].stoppedAt, 'number', 'faded');
    audio.stopAll();
    assert.equal(calls, 1, 'nothing playing - nothing to tell');
    audio.stop('unknown');
});

test('stopping a sound that already stopped is harmless', () => {
    const { audio, contexts } = engine();
    audio.press('a', buffer, { mode: 'overlap' });
    contexts[0].sources[0].stop();
    assert.doesNotThrow(() => audio.stopAll({ fade: false }));
});

test('configure sets volumes, devices and the monitor output', async () => {
    const { audio, contexts } = engine();
    let problems = await audio.configure({ masterVolume: 0.5, outputDeviceId: 'cable', monitorEnabled: true, monitorDeviceId: 'phones', monitorVolume: 0.5 });
    assert.deepEqual(problems, []);
    assert.equal(audio.main.master.gain.value, 0.5);
    assert.equal(contexts[0].sinkId, 'cable');
    assert.equal(contexts.length, 2);
    assert.equal(contexts[1].sinkId, 'phones');
    assert.equal(audio.monitor.master.gain.value, 0.25);

    audio.press('m', buffer);
    assert.equal(contexts[1].sources.length, 1, 'the monitor plays it too');

    problems = await audio.configure({ masterVolume: 0.5, outputDeviceId: 'cable', monitorEnabled: false });
    assert.deepEqual(problems, []);
    assert.equal(contexts[1].closed, true);
    assert.equal(audio.monitor, null);
    assert.equal(audio.voices.get('m')[0].parts.length, 1);
});

test('a device that is gone is reported and the old one kept', async () => {
    const { audio, contexts } = engine();
    contexts[0].failSink = true;
    const problems = await audio.configure({ outputDeviceId: 'gone', monitorEnabled: true, monitorDeviceId: '' });
    assert.equal(problems.length, 1);
    assert.equal(audio.outputDeviceId, '');
    contexts[1].failSink = true;
    const again = await audio.configure({ outputDeviceId: '', monitorEnabled: true, monitorDeviceId: 'x' });
    assert.equal(again.length, 1);
});

test('without setSinkId only the default device works', async () => {
    const { audio, contexts } = engine();
    contexts[0].setSinkId = undefined;
    assert.equal((await audio.configure({ outputDeviceId: 'x' })).length, 1);
    assert.equal((await audio.configure({ outputDeviceId: '' })).length, 0);
});

test('decode uses the main context', async () => {
    const { audio } = engine();
    const decoded = await audio.decode(new ArrayBuffer(3));
    assert.equal(decoded.duration, 3);
});

test('resume leaves a running context alone', () => {
    const { audio, contexts } = engine();
    contexts[0].state = 'running';
    audio.resume();
    assert.equal(contexts[0].resumed, 0);
});
