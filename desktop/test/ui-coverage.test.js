// The line counting of the UI test's coverage (src/ui-test/coverage.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { compactLines, coverageReport, formatReport, lineCoverage } from '../src/ui-test/coverage.js';

const source = [
    '// a comment',            // 1 - no code
    'export function a() {',   // 2
    '    return 1;',           // 3
    '}',                       // 4 - only a bracket
    '',                        // 5 - blank
    '/* block',                // 6 - comment
    '   still comment */',     // 7 - comment
    'export function b() {',   // 8
    '    return 2;',           // 9
    '}'                        // 10
].join('\n');

const offsetOf = (text) => source.indexOf(text);

test('lines inside a range that ran are covered, a nested range that did not run is not', () => {
    const functions = [
        { ranges: [{ startOffset: 0, endOffset: source.length, count: 1 }] },
        { ranges: [{ startOffset: offsetOf('export function b'), endOffset: source.length, count: 0 }] }
    ];
    const result = lineCoverage(source, functions);
    assert.equal(result.total, 4);
    assert.equal(result.covered, 2);
    assert.deepEqual(result.uncovered, [8, 9]);
});

test('code after a block comment on the same line counts', () => {
    const text = '/* a\n b */ run();\nx();';
    const result = lineCoverage(text, [{ ranges: [{ startOffset: 0, endOffset: text.length, count: 1 }] }]);
    assert.equal(result.total, 2);
    assert.equal(result.covered, 2);
    const single = lineCoverage('/* one line */\ny();', [{ ranges: [{ startOffset: 0, endOffset: 30, count: 1 }] }]);
    assert.equal(single.total, 1);
});

test('report over scripts, skipping foreign ones', () => {
    const report = coverageReport([
        { url: 'soundboard://app/js/b.js', functions: [{ ranges: [{ startOffset: 0, endOffset: 100, count: 0 }] }] },
        { url: 'soundboard://app/js/a.js', functions: [{ ranges: [{ startOffset: 0, endOffset: 100, count: 1 }] }] },
        { url: 'node:internal', functions: [] }
    ], (url) => (url.includes('/js/') ? 'x();\ny();' : null));
    assert.deepEqual(report.files.map((f) => [f.url.slice(-4), f.percent]), [['a.js', 100], ['b.js', 0]]);
    assert.equal(report.percent, 50);
    assert.match(formatReport(report), /js\/b\.js\s+0 %\s+missing: 1-2/);
    assert.equal(coverageReport([], () => null).percent, 100);
    const twice = coverageReport([
        { url: 'soundboard://app/js/c.js', functions: [{ ranges: [{ startOffset: 0, endOffset: 4, count: 1 }, { startOffset: 5, endOffset: 9, count: 0 }] }] },
        { url: 'soundboard://app/js/c.js', functions: [{ ranges: [{ startOffset: 0, endOffset: 4, count: 0 }, { startOffset: 5, endOffset: 9, count: 1 }] }] }
    ], () => 'x();\ny();');
    assert.equal(twice.files.length, 1, 'one entry per URL');
    assert.equal(twice.percent, 100, 'a line that ran in either load counts');
});

test('compact line lists', () => {
    assert.equal(compactLines([1, 2, 3, 7, 9, 10]), '1-3, 7, 9-10');
    assert.equal(compactLines([]), '');
});
