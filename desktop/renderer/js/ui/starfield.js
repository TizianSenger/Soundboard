// starfield.js - The living space behind the app: three layers of stars drifting at different speeds (parallax), stars
// that twinkle, now and then a shooting star - and a warp jump (stars stretch into streaks) while the app starts.

const LAYERS = [
    { count: 220, speed: 0.02, size: 0.6, alpha: 0.45 },
    { count: 110, speed: 0.05, size: 1.0, alpha: 0.7 },
    { count: 40, speed: 0.11, size: 1.6, alpha: 0.95 }
];
/** Warm-white star colors, a few amber and rose ones. */
const TINTS = ['255,244,230', '255,244,230', '255,244,230', '255,214,170', '255,190,150', '255,170,190'];

export class Starfield {
    /** @param {HTMLCanvasElement} canvas */
    constructor(canvas, random = Math.random) {
        this.canvas = canvas;
        this.context = canvas.getContext('2d');
        this.random = random;
        this.warp = 0;
        this.targetWarp = 0;
        this.shooting = [];
        this.nextShot = 2000;
        this.last = performance.now();
        this.resize();
        this.stars = LAYERS.flatMap((layer) => Array.from({ length: layer.count }, () => this.#star(layer)));
        window.addEventListener('resize', () => this.resize());
        requestAnimationFrame((time) => this.#frame(time));
    }

    #star(layer) {
        return {
            layer,
            x: this.random() * this.width,
            y: this.random() * this.height,
            phase: this.random() * Math.PI * 2,
            twinkle: 0.5 + this.random() * 2,
            tint: TINTS[Math.floor(this.random() * TINTS.length)]
        };
    }

    resize() {
        const ratio = window.devicePixelRatio || 1;
        this.width = window.innerWidth;
        this.height = window.innerHeight;
        this.canvas.width = this.width * ratio;
        this.canvas.height = this.height * ratio;
        this.context.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    /** Warp speed on (while starting) or off; it eases in and out. */
    setWarp(on) {
        this.targetWarp = on ? 1 : 0;
    }

    #frame(time) {
        requestAnimationFrame((next) => this.#frame(next));
        const delta = Math.min(64, time - this.last);
        this.last = time;
        if (document.hidden) return;
        this.warp += (this.targetWarp - this.warp) * 0.04;
        const { context, width, height } = this;
        const centerX = width / 2;
        const centerY = height / 2;
        context.clearRect(0, 0, width, height);
        context.lineCap = 'round';
        for (const star of this.stars) {
            const { layer } = star;
            // Drift slowly to the left; in warp, fly outwards from the middle.
            star.x -= layer.speed * delta * (1 + this.warp * 6);
            const dx = star.x - centerX;
            const dy = star.y - centerY;
            const push = this.warp * layer.speed * delta * 0.06;
            star.x += dx * push;
            star.y += dy * push;
            if (star.x < -20 || star.x > width + 20 || star.y < -20 || star.y > height + 20) {
                Object.assign(star, this.#star(layer), this.warp > 0.2
                    ? { x: centerX + (this.random() - 0.5) * width * 0.3, y: centerY + (this.random() - 0.5) * height * 0.3 }
                    : { x: width + 10 });
            }
            const glow = 0.6 + 0.4 * Math.sin(time * 0.001 * star.twinkle + star.phase);
            const alpha = layer.alpha * glow;
            if (this.warp > 0.05) {
                // A streak pointing back to the middle: longer the faster the layer and the warp.
                const trail = this.warp * layer.speed * 0.9;
                context.strokeStyle = `rgba(${star.tint},${alpha})`;
                context.lineWidth = layer.size;
                context.beginPath();
                context.moveTo(star.x, star.y);
                context.lineTo(star.x - dx * trail, star.y - dy * trail);
                context.stroke();
            } else {
                context.fillStyle = `rgba(${star.tint},${alpha})`;
                context.fillRect(star.x, star.y, layer.size, layer.size);
            }
        }
        this.#shootingStars(delta);
    }

    #shootingStars(delta) {
        this.nextShot -= delta;
        if (this.nextShot <= 0) {
            this.nextShot = 5000 + this.random() * 9000;
            this.shooting.push({ x: this.random() * this.width, y: this.random() * this.height * 0.5, life: 1 });
        }
        const { context } = this;
        for (const shot of this.shooting) {
            shot.x -= 0.9 * delta;
            shot.y += 0.35 * delta;
            shot.life -= 0.0012 * delta;
            const gradient = context.createLinearGradient(shot.x, shot.y, shot.x + 140, shot.y - 55);
            gradient.addColorStop(0, `rgba(255,230,200,${Math.max(0, shot.life)})`);
            gradient.addColorStop(1, 'rgba(255,150,80,0)');
            context.strokeStyle = gradient;
            context.lineWidth = 1.5;
            context.beginPath();
            context.moveTo(shot.x, shot.y);
            context.lineTo(shot.x + 140, shot.y - 55);
            context.stroke();
        }
        this.shooting = this.shooting.filter((shot) => shot.life > 0);
    }
}
