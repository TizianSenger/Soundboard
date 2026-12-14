// effects.js - The eye candy: particle bursts when a key is pressed, and the audio visualizer in the toolbar.
// Both draw on canvases with requestAnimationFrame and stop drawing when there is nothing to show.

import { hexToRgb } from '../core/format.js';

/** Particle bursts and a shock-wave ring on the full-window canvas. */
export class Particles {
    constructor(canvas) {
        this.canvas = canvas;
        this.context = canvas.getContext('2d');
        this.items = [];
        this.rings = [];
        this.running = false;
        this.enabled = true;
        this.resize();
        window.addEventListener('resize', () => this.resize());
    }

    resize() {
        const ratio = window.devicePixelRatio || 1;
        this.canvas.width = window.innerWidth * ratio;
        this.canvas.height = window.innerHeight * ratio;
        this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    /** A burst from the middle of {@code element} in {@code color}. */
    burst(element, color) {
        if (!this.enabled) return;
        const rect = element.getBoundingClientRect();
        const x = rect.left + rect.width / 2;
        const y = rect.top + rect.height / 2;
        const [r, g, b] = hexToRgb(color);
        for (let i = 0; i < 26; i++) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 2 + Math.random() * 6;
            this.items.push({
                x, y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed - 2,
                size: 1.5 + Math.random() * 3.5,
                life: 1,
                decay: 0.014 + Math.random() * 0.022,
                rgb: Math.random() < 0.25 ? [255, 255, 255] : [r, g, b]
            });
        }
        this.rings.push({ x, y, radius: rect.width * 0.4, life: 1, rgb: [r, g, b] });
        this.#start();
    }

    #start() {
        if (this.running) return;
        this.running = true;
        requestAnimationFrame(() => this.#frame());
    }

    #frame() {
        const { context } = this;
        context.clearRect(0, 0, window.innerWidth, window.innerHeight);
        context.globalCompositeOperation = 'lighter';
        for (const ring of this.rings) {
            ring.radius += 5;
            ring.life -= 0.04;
            context.strokeStyle = `rgba(${ring.rgb.join(',')}, ${Math.max(0, ring.life) * 0.7})`;
            context.lineWidth = Math.max(0, 3 * ring.life);
            context.beginPath();
            context.arc(ring.x, ring.y, ring.radius, 0, Math.PI * 2);
            context.stroke();
        }
        for (const p of this.items) {
            p.x += p.vx;
            p.y += p.vy;
            p.vy += 0.18;
            p.vx *= 0.98;
            p.life -= p.decay;
            context.fillStyle = `rgba(${p.rgb.join(',')}, ${Math.max(0, p.life)})`;
            context.beginPath();
            // life ends just below 0 - a negative radius would throw and stop the animation.
            context.arc(p.x, p.y, Math.max(0, p.size * p.life), 0, Math.PI * 2);
            context.fill();
        }
        this.items = this.items.filter((p) => p.life > 0);
        this.rings = this.rings.filter((ring) => ring.life > 0);
        if (this.items.length || this.rings.length) {
            requestAnimationFrame(() => this.#frame());
        } else {
            context.clearRect(0, 0, window.innerWidth, window.innerHeight);
            this.running = false;
        }
    }
}

/** Mirrored frequency bars of what plays; a slow wave when it is quiet. */
export class Visualizer {
    constructor(canvas, analyser) {
        this.canvas = canvas;
        this.context = canvas.getContext('2d');
        this.analyser = analyser;
        this.data = new Uint8Array(analyser.frequencyBinCount);
        this.levels = new Float32Array(48);
        this.time = 0;
        this.accent = '#ff7a1a';
        this.observer = new ResizeObserver(() => requestAnimationFrame(() => this.resize()));
        this.observer.observe(canvas);
        this.resize();
        requestAnimationFrame(() => this.#frame());
    }

    resize() {
        const ratio = window.devicePixelRatio || 1;
        const { width, height } = this.canvas.getBoundingClientRect();
        this.width = width;
        this.height = height;
        this.canvas.width = Math.max(1, width * ratio);
        this.canvas.height = Math.max(1, height * ratio);
        this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    #frame() {
        requestAnimationFrame(() => this.#frame());
        if (document.hidden || !this.width) return;
        this.time += 0.03;
        this.analyser.getByteFrequencyData(this.data);
        const { context, width, height, levels } = this;
        const bars = levels.length;
        const gap = 3;
        const barWidth = Math.max(1, (width - gap * (bars - 1)) / bars);
        context.clearRect(0, 0, width, height);
        const gradient = context.createLinearGradient(0, 0, width, 0);
        gradient.addColorStop(0, '#ffcf5c');
        gradient.addColorStop(0.5, this.accent);
        gradient.addColorStop(1, '#ff3d6e');
        context.fillStyle = gradient;
        for (let i = 0; i < bars; i++) {
            // Low frequencies carry most energy: sample the first two thirds of the spectrum.
            const bin = Math.floor((i / bars) * this.data.length * 0.66);
            const live = this.data[bin] / 255;
            const idle = 0.06 + 0.05 * Math.sin(this.time * 2 + i * 0.35);
            const target = Math.max(live, idle);
            levels[i] += (target - levels[i]) * (target > levels[i] ? 0.5 : 0.12);
            const barHeight = Math.max(2, levels[i] * height);
            const x = i * (barWidth + gap);
            context.globalAlpha = 0.35 + levels[i] * 0.65;
            context.fillRect(x, (height - barHeight) / 2, barWidth, barHeight);
        }
        context.globalAlpha = 1;
    }
}
