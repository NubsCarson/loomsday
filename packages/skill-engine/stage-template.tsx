// Reusable calm Remotion studio primitives for hardware-adaptive video skills.
// Implements log-size + center-lerp camera motion (cubic-bezier 0.65, 0, 0.25, 1),
// hold-to-read discipline (>= 1.5s minimum cut hold, zero whip-zooms),
// binary-searched RecFrame playback, FocusedCard cropping, word-synced captions,
// piecewise-linear time remapping, and smooth -10dB to -14dB voice-ducked audio bed.

import React from 'react';
import { AbsoluteFill, Easing, Img, spring, staticFile, useVideoConfig } from 'remotion';

/** Viewport crop rectangle in source coordinates: [x, y, width, height]. */
export type Rect = [number, number, number, number];

/** Camera keyframe: move to `rect` starting at time `t` seconds over duration `d` seconds. */
export type KF = {
  t: number;
  rect: Rect;
  d?: number;
};

export type WordTiming = {
  w: string;
  start: number;
  end: number;
};

export type NarrationLine = {
  id: string;
  text: string;
  dur: number;
  audio: string | null;
  words?: WordTiming[];
};

export type TimePoints = [number, number][];

/** Anti-slop cinema easing: deliberate start, velvety settle, zero overshoot. */
export const CAMERA_EASE = Easing.bezier(0.65, 0, 0.25, 1);

/** Minimum readable hold duration for any cut or landing frame in seconds. */
export const MIN_HOLD_SEC = 1.5;

/**
 * Computes the camera viewport rectangle at local scene time `t` (seconds).
 * Uses center-lerp combined with log-size lerp so zoom velocity feels perceptually uniform.
 */
export function rectAt(t: number, kfs: KF[]): Rect {
  let cur = kfs[0].rect;
  for (let i = 1; i < kfs.length; i++) {
    const k = kfs[i];
    const d = Math.max(0.01, k.d ?? 0.9);
    if (t <= k.t) break;
    const p = CAMERA_EASE(Math.min(1, (t - k.t) / d));
    const a = cur;
    const b = k.rect;
    const caX = a[0] + a[2] / 2;
    const caY = a[1] + a[3] / 2;
    const cbX = b[0] + b[2] / 2;
    const cbY = b[1] + b[3] / 2;
    const cx = caX + (cbX - caX) * p;
    const cy = caY + (cbY - caY) * p;
    const w = Math.exp(Math.log(Math.max(1, a[2])) + (Math.log(Math.max(1, b[2])) - Math.log(Math.max(1, a[2]))) * p);
    const h = Math.exp(Math.log(Math.max(1, a[3])) + (Math.log(Math.max(1, b[3])) - Math.log(Math.max(1, a[3]))) * p);
    cur = [cx - w / 2, cy - h / 2, w, h];
  }
  return cur;
}

/**
 * Helper to validate camera discipline during development: flags whip-zooms (<0.6s
 * moves with >1.25x scale jump) so compositions stay calm and legible.
 */
export function assertCalmKeyframes(kfs: KF[]): string[] {
  const warnings: string[] = [];
  for (let i = 1; i < kfs.length; i++) {
    const prev = kfs[i - 1];
    const next = kfs[i];
    const d = next.d ?? 0.9;
    const ratio = Math.max(prev.rect[2] / next.rect[2], next.rect[2] / prev.rect[2]);
    if (d < 0.6 && d > 0.05 && ratio > 1.25) {
      warnings.push(`Keyframe ${i} at t=${next.t}s changes scale ${ratio.toFixed(2)}x in ${d}s (whip-zoom risk).`);
    }
  }
  return warnings;
}

/** Monotonic piecewise-linear remap: maps scene time -> recording source time (e.g. 1.5x snappy typing). */
export function pw(x: number, pts: TimePoints): number {
  if (x <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) {
    if (x <= pts[i][0]) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      if (x1 === x0) return y1;
      return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  }
  return pts[pts.length - 1][1];
}

/** Inverse of a monotonic piecewise-linear map: recording source time -> scene time (for SFX alignment). */
export function pwInv(y: number, pts: TimePoints): number {
  return pw(
    y,
    pts.map(([a, b]) => [b, a] as [number, number])
  );
}

/**
 * Calm camera container that frames `children` (authored at `w x h`) into the active Remotion canvas.
 * When `cover` is true, scale and translation clamp cleanly so empty edges never leak into frame.
 */
export const Stage: React.FC<{
  w: number;
  h: number;
  t: number;
  kfs: KF[];
  cover?: boolean;
  extraScale?: number;
  children: React.ReactNode;
}> = ({ w, h, t, kfs, cover = false, extraScale = 1, children }) => {
  const { width: W, height: H } = useVideoConfig();
  const [rx, ry, rw, rh] = rectAt(t, kfs);
  let s = Math.min(W / rw, H / rh);
  if (cover) s = Math.max(s, W / w, H / h);
  s *= extraScale;
  let tx = W / 2 - (rx + rw / 2) * s;
  let ty = H / 2 - (ry + rh / 2) * s;
  if (cover) {
    tx = Math.min(0, Math.max(W - w * s, tx));
    ty = Math.min(0, Math.max(H - h * s, ty));
  }
  return (
    <AbsoluteFill style={{ overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          left: 0,
          top: 0,
          width: w,
          height: h,
          transformOrigin: '0 0',
          transform: `translate(${tx}px, ${ty}px) scale(${s})`,
        }}
      >
        {children}
      </div>
    </AbsoluteFill>
  );
};

/**
 * Frame-accurate Playwright CDP screencast player.
 * Binary-searches `times` (frame timestamps in seconds) to display the exact captured JPEG frame.
 */
export const RecFrame: React.FC<{
  name: string;
  times: number[];
  srcT: number;
  width?: number;
  height?: number;
  framePath?: (name: string, index: number) => string;
}> = ({ name, times, srcT, width = 1440, height = 810, framePath }) => {
  if (!times.length) return null;
  let lo = 0;
  let hi = times.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (times[mid] <= srcT) lo = mid;
    else hi = mid - 1;
  }
  const rel = framePath ? framePath(name, lo) : `rec/${name}_frames/f${String(lo).padStart(5, '0')}.jpg`;
  return <Img src={staticFile(rel)} style={{ width, height, display: 'block' }} />;
};

/**
 * Cleanly crops a focused UI region from a real browser recording onto an elevated dark card.
 * Eliminates visual noise (extra chrome, secondary buttons) while preserving authentic pixels.
 */
export const FocusedCard: React.FC<{
  name: string;
  times: number[];
  srcT: number;
  crop: Rect;
  t: number;
  dur: number;
  sourceW?: number;
  sourceH?: number;
  maxZoom?: number;
  vertical?: boolean;
  cardBg?: string;
}> = ({
  name,
  times,
  srcT,
  crop: [cx, cy, cw, ch],
  t,
  dur,
  sourceW = 1440,
  sourceH = 810,
  maxZoom = 1.08,
  vertical = false,
  cardBg = '#141416',
}) => {
  const { width: W, height: H } = useVideoConfig();
  const baseScale = Math.min((W * (vertical ? 0.92 : 0.78)) / cw, (H * (vertical ? 0.44 : 0.56)) / ch);
  const p = Easing.inOut(Easing.cubic)(Math.min(1, Math.max(0, t / Math.max(0.5, dur))));
  const z = 1 + (maxZoom - 1) * p;
  const dw = cw * baseScale;
  const dh = ch * baseScale;

  return (
    <AbsoluteFill
      style={{
        background: 'radial-gradient(ellipse at 50% 42%, #222226 0%, #141417 65%, #0c0c0e 100%)',
        alignItems: 'center',
        justifyContent: 'center',
        paddingBottom: vertical ? 240 : 120,
      }}
    >
      <div
        style={{
          width: dw,
          height: dh,
          overflow: 'hidden',
          borderRadius: 20,
          border: '1.5px solid rgba(255,255,255,0.12)',
          boxShadow: '0 32px 90px rgba(0,0,0,0.62), 0 0 0 1px rgba(0,0,0,0.5)',
          transform: `scale(${z})`,
          transformOrigin: '50% 50%',
          position: 'relative',
          background: cardBg,
        }}
      >
        <div
          style={{
            position: 'absolute',
            left: -cx * baseScale,
            top: -cy * baseScale,
            width: sourceW * baseScale,
            height: sourceH * baseScale,
          }}
        >
          <div style={{ width: sourceW, height: sourceH, transform: `scale(${baseScale})`, transformOrigin: '0 0' }}>
            <RecFrame name={name} times={times} srcT={srcT} width={sourceW} height={sourceH} />
          </div>
        </div>
      </div>
    </AbsoluteFill>
  );
};

type CaptionWord = { w: string; t: number; chunk: number };

function buildCaptionWords(line: NarrationLine, start: number, maxWordsPerChunk = 4): CaptionWord[] {
  const raw = line.text.split(/\s+/).filter(Boolean);
  const total = raw.reduce((acc, w) => acc + w.length + 1, 0);
  let acc = 0;
  let chunk = 0;
  let inChunk = 0;
  const out: CaptionWord[] = [];

  raw.forEach((w, idx) => {
    const exact = line.words && line.words.length === raw.length ? line.words[idx] : null;
    const wordStart = exact ? start + exact.start - 0.03 : start + 0.04 + (acc / Math.max(1, total)) * line.dur * 0.97;
    out.push({ w, t: wordStart, chunk });
    acc += w.length + 1;
    inChunk += 1;
    if (/[.,!?;:]$/.test(w) || inChunk >= maxWordsPerChunk) {
      chunk += 1;
      inChunk = 0;
    }
  });
  return out;
}

/**
 * Word-synced kinetic captions aligned to Whisper word timestamps (`words.json`).
 * Chunks cleanly at punctuation or 4-word boundaries; never crowds the focal UI.
 */
export const WordSyncedCaptions: React.FC<{
  t: number;
  lines: NarrationLine[];
  starts: number[];
  vertical?: boolean;
  hideFrom?: number;
  raise?: boolean;
  accentColor?: string;
  highlightPattern?: RegExp;
  fontFamily?: string;
}> = ({
  t,
  lines,
  starts,
  vertical = false,
  hideFrom = Infinity,
  raise = false,
  accentColor = '#f5f5f5',
  highlightPattern = /$^/,
  fontFamily = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
}) => {
  const { fps } = useVideoConfig();
  if (t >= hideFrom) return null;

  let activeIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    if (t >= starts[i] - 0.02 && t <= starts[i] + lines[i].dur + 0.35) {
      activeIdx = i;
    }
  }
  if (activeIdx < 0) return null;

  const words = buildCaptionWords(lines[activeIdx], starts[activeIdx]);
  const spoken = words.filter((w) => w.t <= t);
  if (!spoken.length) return null;

  const currentChunk = spoken[spoken.length - 1].chunk;
  const visible = words.filter((w) => w.chunk === currentChunk && w.t <= t);
  const fontSize = vertical ? 78 : 68;

  return (
    <AbsoluteFill
      style={{
        justifyContent: vertical ? 'flex-start' : 'flex-end',
        alignItems: 'center',
        paddingBottom: vertical ? 0 : raise ? 160 : 76,
        paddingTop: vertical ? (raise ? 1180 : 1280) : 0,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'center',
          gap: `0 ${Math.round(fontSize * 0.14)}px`,
          maxWidth: vertical ? 940 : 1480,
          padding: vertical ? '12px 30px 16px' : '10px 32px 14px',
          background: 'rgba(10, 10, 12, 0.72)',
          border: '1px solid rgba(255, 255, 255, 0.10)',
          borderRadius: 20,
          backdropFilter: 'blur(8px)',
        }}
      >
        {visible.map((w, i) => {
          const fr = Math.max(0, Math.round((t - w.t) * fps));
          const s = spring({ frame: fr, fps, config: { damping: 14, stiffness: 260, mass: 0.65 } });
          const clean = w.w.replace(/[^a-z0-9./-]/gi, '').replace(/\.$/, '');
          const isHighlight = highlightPattern.test(clean);
          return (
            <span
              key={`${currentChunk}-${i}`}
              style={{
                fontFamily,
                fontWeight: 800,
                fontSize,
                lineHeight: 1.14,
                letterSpacing: -1.2,
                color: isHighlight ? accentColor : '#ffffff',
                textShadow: '0 4px 14px rgba(0,0,0,0.65)',
                transform: `translateY(${(1 - s) * 16}px) scale(${0.86 + 0.14 * s})`,
                opacity: Math.min(1, s * 1.5),
                display: 'inline-block',
              }}
            >
              {w.w}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

/**
 * Returns a Remotion `<Audio volume={...} />` callback that smoothly ducks the procedural
 * ambient music bed by ~10-14 dB whenever narration is speaking, with clean fade-in/out.
 */
export function createDuckedBedVolume(
  lines: NarrationLine[],
  starts: number[],
  totalDurationSec: number,
  fps = 30,
  opts: { baseGain?: number; duckedGain?: number } = {}
): (frame: number) => number {
  const baseGain = opts.baseGain ?? 0.34;
  const duckedGain = opts.duckedGain ?? 0.14;
  const ends = lines.map((l, i) => starts[i] + l.dur);

  const voiceActive = (tt: number) =>
    lines.some((_, i) => tt >= starts[i] - 0.12 && tt <= ends[i] + 0.12);

  return (frame: number) => {
    const tt = frame / fps;
    const fadeIn = Math.min(1, tt / 0.6);
    const fadeOut = Math.min(1, Math.max(0, (totalDurationSec - tt) / 1.2));
    let duck = 0;
    for (let d = -0.18; d <= 0.18; d += 0.06) {
      if (voiceActive(tt + d)) duck += 1;
    }
    duck /= 7;
    return (baseGain - (baseGain - duckedGain) * duck) * fadeIn * fadeOut;
  };
}
