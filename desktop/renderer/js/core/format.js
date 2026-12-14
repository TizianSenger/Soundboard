// format.js - Numbers and colors for showing.

/** 83 -> "1:23", 7.4 -> "0:07". */
export function formatDuration(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
    const whole = Math.round(seconds);
    return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** 1536 -> "1.5 KB". */
export function formatBytes(bytes) {
    if (!Number.isFinite(bytes) || bytes < 1024) return `${Math.max(0, Math.round(bytes || 0))} B`;
    const units = ['KB', 'MB', 'GB'];
    let value = bytes / 1024;
    let unit = 0;
    while (value >= 1024 && unit < units.length - 1) {
        value /= 1024;
        unit++;
    }
    return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

/** 0.75 -> "75 %". */
export function formatPercent(value) {
    return `${Math.round((Number(value) || 0) * 100)} %`;
}

/** "#7c5cff" -> [124, 92, 255]; anything else -> the default violet. */
export function hexToRgb(hex) {
    const match = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex ?? '');
    return match ? match.slice(1).map((part) => parseInt(part, 16)) : [124, 92, 255];
}

/** Black or white text, whichever reads better on that color. */
export function readableTextColor(hex) {
    const [r, g, b] = hexToRgb(hex).map((c) => {
        const s = c / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return luminance > 0.45 ? '#0b0c10' : '#ffffff';
}

/** The color lighter (amount > 0) or darker (amount < 0), amount from -1 to 1. */
export function shade(hex, amount) {
    const target = amount < 0 ? 0 : 255;
    const factor = Math.min(1, Math.abs(amount));
    return `#${hexToRgb(hex).map((c) => Math.round(c + (target - c) * factor).toString(16).padStart(2, '0')).join('')}`;
}

/** "rgba(124, 92, 255, 0.5)". */
export function withAlpha(hex, alpha) {
    return `rgba(${hexToRgb(hex).join(', ')}, ${alpha})`;
}
