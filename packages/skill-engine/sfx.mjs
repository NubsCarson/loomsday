#!/usr/bin/env node
// Procedural 48kHz 16-bit stereo WAV SFX + subtle ambient music bed generator.
// Zero external samples, zero dependencies, deterministic seeded synthesis.
// Usage: node skills/sfx.mjs [--out public/sfx] [--bpm 100] [--bars 20] [--seed 1337] [--only boom,whoosh]

import fs from 'node:fs';
import path from 'node:path';

export const SAMPLE_RATE = 48000;

function createRng(initialSeed = 1337) {
  let seed = initialSeed >>> 0;
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296) * 2 - 1;
}

function alloc(sec) {
  return new Float32Array(Math.max(1, Math.round(sec * SAMPLE_RATE)));
}

function lowpass(input, alpha) {
  const out = new Float32Array(input.length);
  let y = 0;
  for (let i = 0; i < input.length; i++) {
    y += alpha * (input[i] - y);
    out[i] = y;
  }
  return out;
}

function writeStereoWav(outDir, name, left, right = left) {
  const n = left.length;
  const buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 4, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(2, 22); // stereo
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 4, 40);

  let peak = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(left[i]);
    const b = Math.abs(right[i]);
    if (a > peak) peak = a;
    if (b > peak) peak = b;
  }
  const gain = peak > 0.98 ? 0.98 / peak : 1;
  for (let i = 0; i < n; i++) {
    const l = Math.max(-1, Math.min(1, left[i] * gain));
    const r = Math.max(-1, Math.min(1, right[i] * gain));
    buf.writeInt16LE(Math.round(l * 32767), 44 + i * 4);
    buf.writeInt16LE(Math.round(r * 32767), 46 + i * 4);
  }
  const target = path.join(outDir, `${name}.wav`);
  fs.writeFileSync(target, buf);
  return target;
}

function synthBoom(rnd) {
  const a = alloc(1.6);
  let ph = 0;
  for (let i = 0; i < a.length; i++) {
    const t = i / SAMPLE_RATE;
    const f = 48 + 120 * Math.exp(-t * 18);
    ph += (2 * Math.PI * f) / SAMPLE_RATE;
    const env = Math.exp(-t * 2.6) * Math.min(1, t * 400);
    let s = Math.sin(ph) * env;
    s += 0.5 * Math.sin(ph * 2.01) * Math.exp(-t * 6);
    s = Math.tanh(s * 2.2) * 0.9;
    s += rnd() * Math.exp(-t * 60) * 0.35;
    a[i] = s;
  }
  const out = Float32Array.from(a);
  for (const [delaySec, g] of [
    [0.031, 0.35],
    [0.047, 0.28],
    [0.071, 0.2],
  ]) {
    const k = Math.round(delaySec * SAMPLE_RATE);
    for (let i = k; i < out.length; i++) out[i] += out[i - k] * g * 0.6;
  }
  const f = lowpass(out, 0.25);
  return [f, f];
}

function synthWhoosh(rnd, dur, up = true) {
  const L = alloc(dur);
  const R = alloc(dur);
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < L.length; i++) {
    const t = i / L.length;
    const env = Math.sin(Math.PI * Math.pow(t, up ? 0.7 : 1.3)) ** 2;
    const cut = 0.02 + 0.25 * (up ? t : 1 - t);
    const n = rnd();
    y1 += cut * (n - y1);
    y2 += cut * (y1 - y2);
    const s = (y1 - y2 * 0.6) * env * 1.6;
    const pan = up ? t : 1 - t;
    L[i] = s * (1 - pan * 0.7);
    R[i] = s * (0.3 + pan * 0.7);
  }
  return [L, R];
}

function synthKey(rnd, variant) {
  const a = alloc(0.07);
  const f = 1800 + variant * 350;
  for (let i = 0; i < a.length; i++) {
    const t = i / SAMPLE_RATE;
    a[i] =
      (rnd() * 0.6 + Math.sin(2 * Math.PI * f * t) * 0.4) * Math.exp(-t * (140 + variant * 20)) +
      Math.sin(2 * Math.PI * 180 * t) * Math.exp(-t * 90) * 0.4;
  }
  const out = lowpass(a, 0.55);
  return [out, out];
}

function synthBlip(f0, f1, dur, vol = 0.8) {
  const a = alloc(dur);
  let ph = 0;
  for (let i = 0; i < a.length; i++) {
    const t = i / SAMPLE_RATE;
    const k = t / dur;
    ph += (2 * Math.PI * (f0 + (f1 - f0) * Math.min(1, k * 3))) / SAMPLE_RATE;
    a[i] = Math.sin(ph) * Math.exp(-t * 18) * Math.min(1, t * 800) * vol;
  }
  return [a, a];
}

function synthClick(rnd) {
  const a = alloc(0.05);
  for (let i = 0; i < a.length; i++) {
    const t = i / SAMPLE_RATE;
    a[i] = rnd() * Math.exp(-t * 300) * 0.8 + Math.sin(2 * Math.PI * 3200 * t) * Math.exp(-t * 200) * 0.3;
  }
  return [a, a];
}

function synthTapestop() {
  const dur = 0.7;
  const a = alloc(dur);
  let ph = 0;
  for (let i = 0; i < a.length; i++) {
    const t = i / SAMPLE_RATE;
    const k = t / dur;
    const f = 420 * Math.pow(1 - k, 2) + 30;
    ph += (2 * Math.PI * f) / SAMPLE_RATE;
    const saw = ((ph / (2 * Math.PI)) % 1) * 2 - 1;
    a[i] = (saw * 0.5 + Math.sin(ph) * 0.5) * (1 - k) * 0.7;
  }
  const out = lowpass(a, 0.2);
  return [out, out];
}

function synthDing() {
  const a = alloc(1.4);
  for (let i = 0; i < a.length; i++) {
    const t = i / SAMPLE_RATE;
    a[i] =
      (Math.sin(2 * Math.PI * 1318.5 * t) * 0.5 +
        Math.sin(2 * Math.PI * 1975.5 * t) * 0.25 +
        Math.sin(2 * Math.PI * 659.25 * t) * 0.3) *
      Math.exp(-t * 3.5) *
      Math.min(1, t * 500);
  }
  return [a, a];
}

function synthBed(rnd, bpm = 100, bars = 20) {
  const beat = 60 / bpm;
  const dur = bars * 4 * beat;
  const L = alloc(dur);
  const R = alloc(dur);
  const add = (idx, l, r = l) => {
    if (idx >= 0 && idx < L.length) {
      L[idx] += l;
      R[idx] += r;
    }
  };
  const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);
  // Subtle Rhodes-style minor-to-major progression: Am7 -> Fmaj7 -> Cmaj7 -> G7
  const prog = [
    [57, 60, 64, 67],
    [53, 57, 60, 64],
    [48, 52, 55, 59],
    [55, 59, 62, 65],
  ];
  const bass = [45, 41, 36, 43];

  for (let bar = 0; bar < bars; bar++) {
    const t0 = bar * 4 * beat;
    const chord = prog[bar % 4];

    for (const [off, len] of [
      [0, 1.6],
      [1.5, 2.4],
    ]) {
      const s0 = Math.round((t0 + off * beat) * SAMPLE_RATE);
      const n = Math.round(len * beat * SAMPLE_RATE);
      for (const m of chord) {
        const f = midi(m + 12);
        for (let i = 0; i < n; i++) {
          const t = i / SAMPLE_RATE;
          const env = Math.min(1, t * 60) * Math.exp(-t * 1.4);
          const v =
            (Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(4 * Math.PI * f * t) * Math.exp(-t * 4)) *
            env *
            0.06 *
            (1 + 0.15 * Math.sin(2 * Math.PI * 5 * t));
          add(s0 + i, v * (m % 2 ? 0.8 : 1), v * (m % 2 ? 1 : 0.8));
        }
      }
    }

    for (const off of [0, 2.5]) {
      const s0 = Math.round((t0 + off * beat) * SAMPLE_RATE);
      const n = Math.round(1.4 * beat * SAMPLE_RATE);
      const f = midi(bass[bar % 4]);
      for (let i = 0; i < n; i++) {
        const t = i / SAMPLE_RATE;
        add(s0 + i, Math.sin(2 * Math.PI * f * t) * Math.min(1, t * 80) * Math.exp(-t * 1.8) * 0.22);
      }
    }

    for (let b = 0; b < 4; b++) {
      const tb = t0 + b * beat;
      for (const k of b % 2 === 0 ? [0] : [0.75]) {
        if (b % 2 === 1 && bar % 2 === 0) continue;
        const s0 = Math.round((tb + k * beat) * SAMPLE_RATE);
        let ph = 0;
        for (let i = 0; i < 0.35 * SAMPLE_RATE; i++) {
          const t = i / SAMPLE_RATE;
          ph += (2 * Math.PI * (45 + 90 * Math.exp(-t * 30))) / SAMPLE_RATE;
          add(s0 + i, Math.sin(ph) * Math.exp(-t * 9) * 0.5);
        }
      }
      if (b % 2 === 1) {
        const s0 = Math.round(tb * SAMPLE_RATE);
        let y = 0;
        for (let i = 0; i < 0.18 * SAMPLE_RATE; i++) {
          const t = i / SAMPLE_RATE;
          y += 0.35 * (rnd() - y);
          add(s0 + i, (y * 0.9 + Math.sin(2 * Math.PI * 190 * t) * 0.4) * Math.exp(-t * 22) * 0.22);
        }
      }
      for (const h of [0, 0.56]) {
        const s0 = Math.round((tb + h * beat) * SAMPLE_RATE);
        let prev = 0;
        for (let i = 0; i < 0.05 * SAMPLE_RATE; i++) {
          const t = i / SAMPLE_RATE;
          const n = rnd();
          const hp = n - prev;
          prev = n;
          add(s0 + i, hp * Math.exp(-t * 90) * (h ? 0.05 : 0.08), hp * Math.exp(-t * 90) * (h ? 0.07 : 0.06));
        }
      }
    }
  }

  // Subtle filtered tape room tone
  let y = 0;
  for (let i = 0; i < L.length; i++) {
    y += 0.05 * (rnd() - y);
    L[i] += y * 0.018;
    R[i] += y * 0.018;
  }

  return [lowpass(L, 0.6), lowpass(R, 0.6)];
}

export function generateAllSfx({ outDir = path.resolve('public/sfx'), bpm = 100, bars = 20, seed = 1337, only = null } = {}) {
  fs.mkdirSync(outDir, { recursive: true });
  const rnd = createRng(seed);
  const keep = only ? new Set(only) : null;

  const catalog = {
    boom: () => synthBoom(rnd),
    whoosh: () => synthWhoosh(rnd, 0.45, true),
    whoosh2: () => synthWhoosh(rnd, 0.6, false),
    key0: () => synthKey(rnd, 0),
    key1: () => synthKey(rnd, 1),
    key2: () => synthKey(rnd, 2),
    key3: () => synthKey(rnd, 3),
    pop: () => synthBlip(520, 880, 0.25, 0.8),
    send: () => synthBlip(900, 1400, 0.3, 0.6),
    click: () => synthClick(rnd),
    tapestop: () => synthTapestop(),
    ding: () => synthDing(),
    bed: () => synthBed(rnd, bpm, bars),
  };

  const written = [];
  for (const [name, synth] of Object.entries(catalog)) {
    if (keep && !keep.has(name)) continue;
    const [L, R] = synth();
    written.push(writeStereoWav(outDir, name, L, R));
  }
  return written;
}

function parseArgs(argv) {
  const opts = { outDir: path.resolve('public/sfx'), bpm: 100, bars: 20, seed: 1337, only: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--out' && argv[i + 1]) opts.outDir = path.resolve(argv[++i]);
    else if (a === '--bpm' && argv[i + 1]) opts.bpm = Number(argv[++i]) || 100;
    else if (a === '--bars' && argv[i + 1]) opts.bars = Number(argv[++i]) || 20;
    else if (a === '--seed' && argv[i + 1]) opts.seed = Number(argv[++i]) || 1337;
    else if (a === '--only' && argv[i + 1]) opts.only = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
  }
  return opts;
}

const isMain = (() => {
  if (!process.argv[1]) return false;
  try {
    return path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  } catch {
    return false;
  }
})();

if (isMain) {
  const opts = parseArgs(process.argv.slice(2));
  const files = generateAllSfx(opts);
  process.stdout.write(`Generated ${files.length} procedural 48kHz stereo WAV files in ${opts.outDir}\n`);
}
