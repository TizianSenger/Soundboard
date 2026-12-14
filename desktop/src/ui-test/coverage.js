// coverage.js - Line coverage of the page's own scripts during the UI test, from V8's precise coverage (Chrome DevTools
// Protocol: Profiler.takePreciseCoverage). Pure functions, so the counting is unit tested (test/ui-coverage.test.js).

/**
 * Which lines of {@code source} ran. V8 reports byte ranges with how often they ran; nested ranges are more precise than
 * the ones around them, so they are applied from the outside in. A line counts if it has code (not blank, not only a
 * comment or closing brackets) and any of its code ran.
 * @param {string} source
 * @param {{ ranges: { startOffset: number, endOffset: number, count: number }[] }[]} functions  V8's functions
 * @returns {{ total: number, covered: number, uncovered: number[] }} uncovered: 1-based line numbers
 */
export function lineCoverage(source, functions) {
    const counts = new Int32Array(source.length).fill(-1);
    const ranges = functions.flatMap((fn) => fn.ranges)
        .sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
    for (const range of ranges) counts.fill(range.count, range.startOffset, Math.min(range.endOffset, source.length));

    let total = 0;
    let covered = 0;
    const uncovered = [];
    let offset = 0;
    let inBlockComment = false;
    source.split('\n').forEach((line, index) => {
        const start = offset;
        offset += line.length + 1;
        const code = codeOf(line, inBlockComment);
        inBlockComment = code.inBlockComment;
        if (!code.hasCode) return;
        total++;
        let ran = false;
        for (let i = start + code.first; i < start + line.length; i++) {
            if (counts[i] > 0) {
                ran = true;
                break;
            }
        }
        if (ran) covered++;
        else uncovered.push(index + 1);
    });
    return { total, covered, uncovered };
}

/** Whether a line has code, and where it starts; follows block comments across lines. */
function codeOf(line, inBlockComment) {
    let text = line;
    let skipped = 0;
    if (inBlockComment) {
        const end = text.indexOf('*/');
        if (end < 0) return { hasCode: false, inBlockComment: true };
        skipped = end + 2;
        text = text.slice(end + 2);
    }
    const trimmed = text.trim();
    if (trimmed.startsWith('/*') && !trimmed.includes('*/')) return { hasCode: false, inBlockComment: true };
    if (!trimmed || trimmed.startsWith('//') || /^\/\*.*\*\/$/.test(trimmed) || /^[\])};,]+$/.test(trimmed)) {
        return { hasCode: false, inBlockComment: false };
    }
    return { hasCode: true, first: skipped + text.indexOf(trimmed[0]), inBlockComment: false };
}

/**
 * The report over all scripts; the same URL loaded more than once counts once.
 * @param {{ url: string, functions: object[] }[]} result      Profiler.takePreciseCoverage's result
 * @param {(url: string) => string|null} readSource            the source of an own script, or null for others
 * @returns {{ files: { url: string, total: number, covered: number, percent: number, uncovered: number[] }[], total: number, covered: number, percent: number }}
 */
export function coverageReport(result, readSource) {
    // A page loaded twice (the language switch reloads it) reports each script twice: a line counts if it ran in any.
    const byUrl = new Map();
    for (const script of result) {
        const source = readSource(script.url);
        if (source === null) continue;
        const lines = lineCoverage(source, script.functions);
        const earlier = byUrl.get(script.url);
        const uncovered = earlier ? earlier.uncovered.filter((line) => lines.uncovered.includes(line)) : lines.uncovered;
        byUrl.set(script.url, { total: lines.total, uncovered });
    }
    const files = [...byUrl].map(([url, { total, uncovered }]) => {
        const covered = total - uncovered.length;
        return { url, total, covered, uncovered, percent: percent(covered, total) };
    });
    files.sort((a, b) => a.url.localeCompare(b.url));
    const total = files.reduce((sum, file) => sum + file.total, 0);
    const covered = files.reduce((sum, file) => sum + file.covered, 0);
    return { files, total, covered, percent: percent(covered, total) };
}

function percent(covered, total) {
    return total ? Math.round((covered / total) * 1000) / 10 : 100;
}

/** The report as a table for the console. */
export function formatReport(report) {
    const rows = report.files.map((file) => {
        const name = file.url.replace(/^.*?\/\/app\//, '');
        return `${name.padEnd(34)} ${String(file.percent).padStart(6)} %   ${file.uncovered.length ? `missing: ${compactLines(file.uncovered)}` : ''}`;
    });
    return [...rows, `${'all files'.padEnd(34)} ${String(report.percent).padStart(6)} %`].join('\n');
}

/** [1, 2, 3, 7, 9, 10] -> "1-3, 7, 9-10" */
export function compactLines(lines) {
    const parts = [];
    for (let i = 0; i < lines.length; i++) {
        const start = lines[i];
        while (i + 1 < lines.length && lines[i + 1] === lines[i] + 1) i++;
        parts.push(start === lines[i] ? `${start}` : `${start}-${lines[i]}`);
    }
    return parts.join(', ');
}
