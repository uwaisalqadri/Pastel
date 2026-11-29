import { Pattern, noteToMidi, freqToMidi } from '@strudel/core';
import { getDrawContext, getTheme } from '@strudel/draw';
import { analysers, getAnalyzerData } from '@strudel/webaudio';
import { stitch } from './djset.mjs';

const FALLBACK = ['#e40058', '#0058f8', '#00a800', '#f8b800', '#6844fc', '#f83800', '#008888', '#d800cc'];
let palette = { at: -1e9, key: '', colors: FALLBACK };

const rgb = (c) => {
  if (String(c).startsWith('#')) {
    const h = c.slice(1).length < 6 ? [...c.slice(1, 4)].map((x) => x + x).join('') : c.slice(1, 7);
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  }
  const m = String(c).match(/[\d.]+/g);
  return m ? m.slice(0, 3).map(Number) : null;
};
const mix = (a, b, t) => `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;
const hue = ([r, g, b]) => Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b);

function syntaxColors(theme, now) {
  const key = `${theme.background}|${theme.foreground}`;
  if (key === palette.key && now - palette.at < 2000) return palette.colors;
  const seen = new Set();
  for (const el of document.querySelectorAll('.cm-content .cm-line span')) {
    const c = rgb(getComputedStyle(el).color);
    if (c && Math.max(...c) - Math.min(...c) > 40) seen.add(c.join(','));
  }
  const base = theme.light ? rgb(theme.background) || [255, 255, 255] : [255, 255, 255];
  const colors = [...seen]
    .map((c) => c.split(',').map(Number))
    .sort((a, b) => hue(a) - hue(b))
    .map((c) => mix(c, base, theme.light ? 0.6 : 0.4));
  palette = { at: now, key, colors: colors.length ? colors : FALLBACK.map((c) => mix(rgb(c), base, 0.6)) };
  return palette.colors;
}
const ID = 'pastel';
const BARS = 24;

const rowOf = (v) => {
  if (v.freq) return freqToMidi(v.freq);
  const note = v.note ?? (v.s ? undefined : v.n);
  if (typeof note === 'number') return note;
  if (typeof note === 'string') {
    try {
      return noteToMidi(note);
    } catch {
      return 0;
    }
  }
  return '_' + v.s;
};

const sortRows = (a, b) =>
  typeof a === 'number' && typeof b === 'number' ? a - b : typeof a === 'number' ? 1 : String(a).localeCompare(String(b));

function brick(ctx, x, y, w, h, color, alpha, b) {
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
  if (w > 2 * b && h > 2 * b) {
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillRect(x, y, w, b);
    ctx.fillRect(x, y, b, h);
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(x, y + h - b, w, b);
    ctx.fillRect(x + w - b, y, b, h);
  }
  ctx.globalAlpha = 1;
}

Pattern.prototype.pastel = function ({ cycles = 4, playhead = 0.5 } = {}) {
  const from = -cycles * playhead;
  const to = cycles * (1 - playhead);
  const ctx = getDrawContext();
  const px = Math.max(1, Math.round(window.devicePixelRatio || 1));
  const unit = 4 * px;
  const snap = (n) => Math.round(n / unit) * unit;
  const seen = new WeakSet();
  const peaks = new Array(BARS).fill(0);
  let sparks = [];
  let popups = [];

  const out = this.analyze(ID);
  stitch(out).draw(
    (haps, time) => {
      const { width: w, height: h } = ctx.canvas;
      const now = performance.now();
      const theme = getTheme();
      const soft = 0.3;
      const NES = syntaxColors(theme, now);
      ctx.clearRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = false;

      const visible = haps.filter((hap) => hap.isWithinTime(time + from, time + to));
      const rows = [...new Set(visible.map((hap) => rowOf(hap.value || {})))].sort(sortRows);
      const top = h * 0.1;
      const lane = (h * 0.62) / Math.max(rows.length, 1);
      const pxPerCycle = w / (to - from);
      const headX = snap(-from * pxPerCycle);

      for (const hap of visible) {
        const v = typeof hap.value === 'object' ? hap.value : { value: hap.value };
        const row = rows.indexOf(rowOf(v));
        const color = v.color || NES[row % NES.length];
        const x = snap((hap.whole.begin - time - from) * pxPerCycle);
        const len = Math.max(snap(hap.duration * pxPerCycle) - unit / 2, unit * 2);
        const bh = Math.max(snap(lane * 0.7), unit * 2);
        let y = snap(top + row * lane + lane * 0.15);
        const active = hap.whole.begin <= time && hap.endClipped > time;
        if (active) {
          const age = (time - hap.whole.begin) / Math.max(hap.duration, 0.001);
          y -= snap(Math.max(0, 1 - age * 4) * unit * 2);
          if (!seen.has(hap)) {
            seen.add(hap);
            const pts = Math.round(100 * Math.min((v.gain ?? 1) * (v.velocity ?? 1), 1)) || 10;
            popups.push({ x: headX + unit * 2, y, text: `+${pts}`, color, born: now });
            for (let i = 0; i < 6; i++) {
              const a = (i / 6) * Math.PI * 2;
              sparks.push({ x: headX, y: y + bh / 2, vx: Math.cos(a) * 3 * px, vy: Math.sin(a) * 3 * px - 2 * px, color, born: now });
            }
          }
        }
        brick(ctx, x, y, len, bh, color, active ? 1 : x > headX ? soft * 2 : soft, active ? unit / 2 : px);
      }

      sparks = sparks.filter((s) => now - s.born < 600);
      for (const s of sparks) {
        s.x += s.vx;
        s.y += s.vy;
        s.vy += 0.35 * px;
        ctx.fillStyle = s.color;
        ctx.fillRect(snap(s.x), snap(s.y), unit, unit);
      }

      ctx.font = `bold ${14 * px}px ui-monospace, Menlo, monospace`;
      ctx.textBaseline = 'top';
      popups = popups.filter((p) => now - p.born < 700);
      for (const p of popups) {
        const t = (now - p.born) / 700;
        ctx.globalAlpha = 1 - t;
        ctx.fillStyle = p.color;
        ctx.fillText(p.text, p.x, p.y - t * 30 * px);
      }
      ctx.globalAlpha = 1;

      const analyser = analysers[ID];
      if (analyser) {
        const freq = getAnalyzerData('frequency', ID);
        const used = Math.floor(freq.length * 0.6);
        const bw = w / BARS;
        const cell = Math.min(snap(bw - unit), snap(h * 0.022));
        const maxCells = Math.floor((h * 0.2) / cell);
        for (let i = 0; i < BARS; i++) {
          const db = freq[Math.floor((i / BARS) ** 1.6 * used)];
          const lit = Math.round(Math.min(Math.max((db + 100) / 80, 0), 1) * maxCells);
          peaks[i] = Math.max(peaks[i] - 0.1, lit);
          const color = NES[i % NES.length];
          const x = snap(i * bw + (bw - cell) / 2);
          for (let c = 0; c < lit; c++) brick(ctx, x, h - (c + 1) * cell, cell - px, cell - px, color, 0.55, px);
          const pk = Math.round(peaks[i]);
          if (pk > lit) brick(ctx, x, h - (pk + 1) * cell, cell - px, cell - px, color, 0.9, px);
        }
      }
    },
    { id: ID, lookbehind: from, lookahead: to },
  );
  return out;
};
