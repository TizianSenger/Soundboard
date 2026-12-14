import test from 'node:test';
import assert from 'node:assert/strict';
import * as ops from '../renderer/js/core/layout-ops.js';

const board = (keys = [], rows = 2, cols = 3) => ({ id: 'b1', name: 'Main', icon: '🔥', rows, cols, keys });
const key = (slot, extra = {}) => ({ ...ops.emptyKey(slot), label: `K${slot}`, ...extra });
const layout = () => ({ settings: { masterVolume: 0.8 }, boards: [board([key(0)]), { ...board(), id: 'b2', name: 'Two' }] });

test('findBoard falls back to the first page', () => {
    assert.equal(ops.findBoard(layout(), 'b2').name, 'Two');
    assert.equal(ops.findBoard(layout(), 'missing').id, 'b1');
});

test('keys: find, first free, set, clear', () => {
    let b = board([key(0), key(2)]);
    assert.equal(ops.keyAt(b, 2).label, 'K2');
    assert.equal(ops.keyAt(b, 1), null);
    assert.equal(ops.firstFreeSlot(b), 1);
    b = ops.setKey(b, 1, { label: 'new' });
    assert.equal(ops.keyAt(b, 1).mode, 'toggle', 'a new key gets the defaults');
    b = ops.setKey(b, 1, { label: 'changed', slot: 99 });
    assert.equal(ops.keyAt(b, 1).label, 'changed', 'the slot can not be changed this way');
    assert.equal(b.keys.length, 3);
    b = ops.clearKey(b, 0);
    assert.equal(ops.keyAt(b, 0), null);
    assert.equal(ops.firstFreeSlot(board([0, 1, 2, 3, 4, 5].map((s) => key(s)))), -1);
});

test('the original layout is never changed', () => {
    const original = layout();
    const frozen = JSON.stringify(original);
    ops.updateBoard(original, 'b1', (b) => ops.setKey(b, 0, { label: 'x' }));
    assert.equal(JSON.stringify(original), frozen);
});

test('swapKeys moves and swaps', () => {
    let b = board([key(0, { label: 'A' }), key(1, { label: 'B' })]);
    assert.equal(ops.swapKeys(b, 0, 0), b);
    b = ops.swapKeys(b, 0, 1);
    assert.equal(ops.keyAt(b, 0).label, 'B');
    assert.equal(ops.keyAt(b, 1).label, 'A');
    b = ops.swapKeys(b, 1, 5);
    assert.equal(ops.keyAt(b, 5).label, 'A');
    assert.equal(ops.keyAt(b, 1), null);
});

test('assignSound takes the sound look for empty keys only', () => {
    const sound = { id: 's1', name: 'Bruh', icon: '😐', color: '#8d99ae' };
    let b = ops.assignSound(board(), 0, sound);
    assert.deepEqual([ops.keyAt(b, 0).label, ops.keyAt(b, 0).icon, ops.keyAt(b, 0).color], ['Bruh', '😐', '#8d99ae']);
    b = ops.assignSound(board([key(0, { label: 'Mine', color: '#000000' })]), 0, sound);
    assert.equal(ops.keyAt(b, 0).label, 'Mine');
    assert.equal(ops.keyAt(b, 0).soundId, 's1');
    const before = { id: 'old', name: 'Applause', icon: '👏', color: '#ffcf5c' };
    b = ops.assignSound(board(), 0, before);
    b = ops.assignSound(b, 0, sound, before);
    assert.equal(ops.keyAt(b, 0).label, 'Bruh', 'a key named after its old sound takes the new look');
    b = ops.assignSound(b, 0, before, { id: 'x', name: 'Something else' });
    assert.equal(ops.keyAt(b, 0).label, 'Bruh', 'a custom label stays');
    b = ops.assignSound(board(), 0, { id: 's2', name: 'Plain', icon: '', color: '' });
    assert.equal(ops.keyAt(b, 0).icon, '🔊');
    assert.equal(ops.keyAt(b, 0).color, ops.DEFAULT_COLOR);
});

test('fillFreeSlots starts at the drop target and reports what did not fit', () => {
    const sounds = ['a', 'b', 'c'].map((id) => ({ id, name: id }));
    let result = ops.fillFreeSlots(board([key(0)], 1, 3), sounds, 2);
    assert.equal(ops.keyAt(result.board, 2).soundId, 'a');
    assert.equal(ops.keyAt(result.board, 1).soundId, 'b');
    assert.equal(result.rest, 1);
    result = ops.fillFreeSlots(board([], 1, 3), sounds);
    assert.equal(ops.keyAt(result.board, 0).soundId, 'a');
    assert.equal(result.rest, 0);
});

test('resizeBoard keeps positions and moves what no longer fits', () => {
    const b = board([key(0, { label: 'A' }), key(5, { label: 'F' })], 2, 3); // F at row 1, col 2
    const narrower = ops.resizeBoard(b, 2, 2);
    assert.equal(ops.keyAt(narrower, 0).label, 'A');
    assert.equal(ops.keyAt(narrower, 1).label, 'F', 'moved to the first free key');
    const wider = ops.resizeBoard(b, 3, 4);
    assert.equal(ops.keyAt(wider, 6).label, 'F', 'same row and column');
    const tiny = ops.resizeBoard(b, 1, 1);
    assert.equal(tiny.keys.length, 1, 'dropped when there is no room');
    assert.deepEqual([ops.resizeBoard(b, 99, 'x').rows, ops.resizeBoard(b, 99, 'x').cols], [12, 1]);
});

test('pages: add, remove, move, duplicate', () => {
    let l = ops.addBoard(layout(), { id: 'b3' });
    assert.equal(l.boards[2].name, 'New page');
    l = ops.removeBoard(l, 'b3');
    assert.equal(l.boards.length, 2);
    const single = { ...l, boards: [l.boards[0]] };
    assert.equal(ops.removeBoard(single, 'b1'), single, 'the last page stays');
    l = ops.moveBoard(l, 0, 1);
    assert.deepEqual(l.boards.map((b) => b.id), ['b2', 'b1']);
    assert.equal(ops.moveBoard(l, 0, 0), l);
    assert.equal(ops.moveBoard(l, 0, 7), l);
    l = ops.duplicateBoard(l, 'b1', 'copy');
    assert.equal(l.boards[2].name, 'Main (copy)');
    assert.equal(ops.duplicateBoard(l, 'b1', 'c2', (name) => `${name} (Kopie)`).boards[2].name, 'Main (Kopie)');
    assert.equal(l.boards[2].keys.length, 1);
    assert.notEqual(l.boards[2].keys[0], l.boards[1].keys[0], 'a deep copy');
    assert.equal(ops.duplicateBoard(l, 'nope', 'x'), l);
});

test('settings and sounds across pages', () => {
    let l = ops.updateSettings(layout(), { masterVolume: 0.2 });
    assert.equal(l.settings.masterVolume, 0.2);
    l = ops.updateBoard(l, 'b2', (b) => ops.assignSound(b, 1, { id: 's', name: 'S' }));
    l = ops.updateBoard(l, 'b1', (b) => ops.assignSound(b, 0, { id: 's', name: 'S' }));
    assert.equal(ops.keysWithSound(l, 's').length, 2);
    l = ops.forgetSound(l, 's');
    assert.equal(ops.keysWithSound(l, 's').length, 0);
    assert.equal(ops.voiceId('b1', 3), 'b1:3');
    assert.ok(ops.PLAY_MODES.includes('hold'));
});
