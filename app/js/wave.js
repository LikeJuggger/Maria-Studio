// Крива голосового запису: одна нитка, що проходить через усю програму.
// Той самий рисунок показує голос, роботу ШІ, поступ і звук у плеєрі.
import { reducedMotion } from './dom.js';

const noise = (i) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Природна форма «мовлення»: склади, слова й паузи. */
export const speechLevel = (i) => {
  const word = Math.max(0, Math.sin(i * 0.19 + 2.2 * Math.sin(i * 0.043)) * 0.8 + 0.15);
  return 0.03 + word * (0.3 + 0.7 * noise(i));
};

export class Wave {
  /**
   * mode: 'still' (тло з ударами), 'live' (мікрофон), 'busy' (ШІ працює), 'progress' (частка 0..1)
   */
  constructor({ mode = 'still', step = 7, className = '', levels = null } = {}) {
    this.mode = mode;
    this.step = step;
    this.levels = levels;
    this.history = [];
    this.hits = [];
    this.head = 0.3;
    this.fraction = 0;
    this.el = document.createElement('canvas');
    this.el.className = `wave ${className}`.trim();
    this.el.setAttribute('aria-hidden', 'true');
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(this.el);
    this.scheme = matchMedia('(prefers-color-scheme: dark)');
    this.onScheme = () => this.resize();
    this.scheme.addEventListener('change', this.onScheme);
    if (mode === 'still' && !reducedMotion()) this.revealFrom = performance.now();
  }

  resize() {
    const { clientWidth: w, clientHeight: hgt } = this.el;
    if (!w || !hgt) return;
    const ratio = devicePixelRatio || 1;
    this.el.width = Math.round(w * ratio);
    this.el.height = Math.round(hgt * ratio);
    this.w = w;
    this.hgt = hgt;
    const css = getComputedStyle(this.el);
    this.color = css.color;
    this.rest = css.getPropertyValue('--wave-rest').trim() || css.color;
    this.draw();
    this.run();
  }

  get animated() {
    if (reducedMotion()) return false;
    return this.mode === 'busy' || this.hits.length > 0 || this.revealFrom !== undefined;
  }

  run() {
    if (this.frame || !this.animated || !this.el.isConnected) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
      this.run();
    });
  }

  /** Удар клавіші лишає слід на кривій, як удар по барабану. */
  hit(strength = 1) {
    if (reducedMotion()) return;
    this.head += 0.011;
    if (this.head > 0.72) this.head = 0.28;
    this.hits.push({ at: performance.now(), x: this.head, strength: strength * (0.6 + Math.random() * 0.4) });
    if (this.hits.length > 60) this.hits.shift();
    this.run();
  }

  push(level) {
    this.history.push(level);
    if (this.history.length > 600) this.history.shift();
    this.draw();
  }

  set(fraction) {
    this.fraction = Math.max(0, Math.min(1, fraction || 0));
    this.draw();
  }

  levelAt(i, count, now) {
    const u = i / count;
    if (this.levels) return this.levels[Math.min(this.levels.length - 1, Math.floor(u * this.levels.length))];
    if (this.mode === 'live') return this.history[this.history.length - (count - i)] ?? 0.015;
    if (this.mode === 'busy') {
      const t = reducedMotion() ? 0.5 : now / 1000;
      const travel = 0.5 + 0.5 * Math.sin(u * 7 - t * 4.2);
      const edge = Math.sin(Math.PI * u);
      return edge * (0.12 + 0.88 * travel * (0.45 + 0.55 * Math.abs(Math.sin(i * 1.9 + t * 2.3))));
    }
    if (this.mode === 'progress') return speechLevel(i);
    let level = speechLevel(i) * 0.55;
    for (const hit of this.hits) {
      const age = (now - hit.at) / 1000;
      const near = Math.exp(-Math.pow((u - hit.x) * count / 1.6, 2));
      level += near * hit.strength * Math.exp(-age * 2.1) * Math.min(1, age * 22);
    }
    return Math.tanh(level * 1.1);
  }

  draw() {
    if (!this.w) return;
    const now = performance.now();
    this.hits = this.hits.filter((hit) => now - hit.at < 2600);
    const ctx = this.el.getContext('2d');
    const ratio = this.el.width / this.w;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, this.w, this.hgt);
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const mid = this.hgt / 2;
    const amp = mid - 2;
    const count = Math.max(2, Math.floor(this.w / this.step));
    const step = this.w / count;
    const line = new Path2D();
    line.moveTo(0, mid);
    let px = 0;
    let py = mid;
    for (let i = 1; i <= count; i++) {
      const x = i * step;
      const y = i === count ? mid : mid + (i % 2 ? -1 : 1) * this.levelAt(i, count, now) * amp;
      line.bezierCurveTo(px + step / 2, py, x - step / 2, y, x, y);
      px = x;
      py = y;
    }

    if (this.mode === 'progress') {
      this.stroke(ctx, line, this.rest, 0, this.w);
      this.stroke(ctx, line, this.color, 0, this.w * this.fraction);
      return;
    }
    let until = this.w;
    if (this.revealFrom !== undefined) {
      const t = (now - this.revealFrom) / 1100;
      if (t >= 1) this.revealFrom = undefined;
      else until = this.w * (1 - Math.pow(1 - t, 3));
    }
    this.stroke(ctx, line, this.color, 0, until);
  }

  stroke(ctx, path, color, from, to) {
    if (to <= from) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(from, 0, to - from, this.hgt);
    ctx.clip();
    ctx.strokeStyle = color;
    ctx.stroke(path);
    ctx.restore();
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.scheme.removeEventListener('change', this.onScheme);
  }
}
