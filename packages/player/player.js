// Standalone 60fps Canvas Cinema Engine & Real WebM Exporter.
// Pure modern Canvas 2D + MediaRecorder. Zero external dependencies, zero emojis.

const DEFAULT_TOOL_VOICES = Object.freeze({
  dayrecap: 'andrew',
  shiplog: 'andrew',
  prwalk: 'andrew',
  releasecast: 'emma',
  repotour: 'ryan',
  launchcut: 'brian',
  vibedrop: 'brian',
  tldrreel: 'ava',
  roastpage: 'ryan',
  gitwrapped: 'ava',
  chalkboard: 'emma',
});

const VALID_VOICES = new Set(['andrew', 'brian', 'emma', 'ava', 'ryan']);
const VOICE_ALIASES = Object.freeze({
  guy: 'andrew',
  steffan: 'brian',
});

function normalizeVoiceId(raw, fallback = 'andrew') {
  const key = String(raw || '').toLowerCase().trim();
  const resolved = VOICE_ALIASES[key] || key;
  return VALID_VOICES.has(resolved) ? resolved : fallback;
}

function defaultVoiceForStoryboard(storyboard) {
  const toolKey = String(storyboard?.appId || storyboard?.tool || '')
    .toLowerCase()
    .trim();
  return DEFAULT_TOOL_VOICES[toolKey] || 'andrew';
}

const voiceBufferCache = new Map();
const MAX_VOICE_CACHE = 96;

function setCachedVoice(key, value) {
  if (voiceBufferCache.has(key)) {
    voiceBufferCache.delete(key);
  } else if (voiceBufferCache.size >= MAX_VOICE_CACHE) {
    const oldestKey = voiceBufferCache.keys().next().value;
    if (oldestKey !== undefined) voiceBufferCache.delete(oldestKey);
  }
  voiceBufferCache.set(key, value);
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const APP_DISPLAY_NAMES = Object.freeze({
  dayrecap: 'DayRecap',
  vibedrop: 'VibeDrop',
  shiplog: 'ShipLog',
  launchcut: 'LaunchCut',
  prwalk: 'PRWalk',
  chalkboard: 'Chalkboard',
  roastpage: 'RoastPage',
  gitwrapped: 'GitWrapped',
  releasecast: 'ReleaseCast',
  repotour: 'RepoTour',
  tldrreel: 'TLDRReel',
});

function resolveAppName(storyboard) {
  if (storyboard?.appName) return String(storyboard.appName).trim();
  const key = String(storyboard?.appId || storyboard?.tool || '').toLowerCase().trim();
  if (APP_DISPLAY_NAMES[key]) return APP_DISPLAY_NAMES[key];
  if (key) return key.charAt(0).toUpperCase() + key.slice(1);
  return 'Studio';
}

function resolveAppHost(storyboard) {
  if (typeof window !== 'undefined' && window.location && window.location.host) {
    const h = window.location.host;
    if (!h.startsWith('127.0.0.1') && !h.startsWith('localhost')) {
      return h;
    }
  }
  const slug = String(storyboard?.appId || storyboard?.tool || 'studio')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '');
  return `${slug || 'studio'}.app`;
}

const FONT_SANS =
  'Inter, "SF Pro Display", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
const FONT_MONO =
  '"JetBrains Mono", "SF Mono", "Cascadia Code", Consolas, ui-monospace, monospace';

const DEFAULT_THEME = Object.freeze({
  bg: '#0c0d10',
  surface: '#15171c',
  border: '#272b36',
  accent: '#58a6ff',
  text: '#f4f5f7',
  muted: '#8f96a6',
});

const SEMANTIC = Object.freeze({
  green: '#3fb950',
  greenSoft: 'rgba(63, 185, 80, 0.14)',
  red: '#f85149',
  redSoft: 'rgba(248, 81, 73, 0.14)',
  amber: '#d29922',
  amberSoft: 'rgba(210, 153, 34, 0.15)',
  purple: '#a371f7',
  purpleSoft: 'rgba(163, 113, 247, 0.14)',
});

const DISSOLVE_SEC = 0.42;
const VOICE_ENV_RATE = 24;

// --- Math & Easing ---

function clamp(v, lo = 0, hi = 1) {
  return v < lo ? lo : v > hi ? hi : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function createCubicBezier(p1x, p1y, p2x, p2y) {
  const cx = 3 * p1x;
  const bx = 3 * (p2x - p1x) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * p1y;
  const by = 3 * (p2y - p1y) - cy;
  const ay = 1 - cy - by;

  const sampleX = (u) => ((ax * u + bx) * u + cx) * u;
  const sampleY = (u) => ((ay * u + by) * u + cy) * u;
  const sampleDX = (u) => (3 * ax * u + 2 * bx) * u + cx;

  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let u = x;
    for (let i = 0; i < 6; i++) {
      const err = sampleX(u) - x;
      const d = sampleDX(u);
      if (Math.abs(err) < 1e-6) break;
      if (Math.abs(d) < 1e-6) break;
      u = clamp(u - err / d, 0, 1);
    }
    let lo = 0;
    let hi = 1;
    if (Math.abs(sampleX(u) - x) > 1e-4) {
      for (let i = 0; i < 12; i++) {
        const mid = (lo + hi) * 0.5;
        if (sampleX(mid) < x) lo = mid;
        else hi = mid;
      }
      u = (lo + hi) * 0.5;
    }
    return sampleY(u);
  };
}

// Calm studio easing matching Remotion Stage.tsx (0.65, 0, 0.25, 1)
const easeStudio = createCubicBezier(0.65, 0, 0.25, 1);
const easeOut = createCubicBezier(0.16, 1, 0.3, 1);

// Crisp underdamped studio spring (~2.4% gentle settle overshoot)
function easeSpring(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const decay = Math.exp(-6.8 * t);
  return 1 - decay * Math.cos(8.4 * t);
}

function windowProgress(t, start, dur) {
  if (dur <= 0) return t >= start ? 1 : 0;
  return easeOut(clamp((t - start) / dur, 0, 1));
}

function windowSpring(t, start, dur, reducedMotion = false) {
  if (dur <= 0) return t >= start ? 1 : 0;
  const u = clamp((t - start) / dur, 0, 1);
  return reducedMotion ? easeOut(u) : easeSpring(u);
}

function animateNumericString(raw, progress) {
  const s = String(raw ?? '--');
  const m = /^([^\d-]*)(\d+(?:\.\d+)?)(.*)$/.exec(s);
  if (!m) return s;
  const target = parseFloat(m[2]);
  if (!Number.isFinite(target)) return s;
  const cur = target * clamp(progress, 0, 1);
  const formatted = m[2].includes('.') ? cur.toFixed(1) : String(Math.round(cur));
  return `${m[1]}${formatted}${m[3]}`;
}

function computeVoiceEnvelope(audioBuffer, rate = VOICE_ENV_RATE) {
  if (!audioBuffer || typeof audioBuffer.getChannelData !== 'function') return null;
  try {
    const ch = audioBuffer.getChannelData(0);
    const sr = Number(audioBuffer.sampleRate) || 24000;
    const total = ch.length;
    if (!total || sr <= 0) return null;
    const step = Math.max(1, Math.floor(sr / rate));
    const count = Math.max(1, Math.ceil(total / step));
    const raw = new Float32Array(count);
    const peaks = [];
    for (let i = 0; i < count; i++) {
      const start = i * step;
      const end = Math.min(total, start + step);
      let sumSq = 0;
      const stride = Math.max(1, Math.floor((end - start) / 64));
      let samples = 0;
      for (let j = start; j < end; j += stride) {
        const v = ch[j];
        sumSq += v * v;
        samples += 1;
      }
      const rms = samples > 0 ? Math.sqrt(sumSq / samples) : 0;
      raw[i] = rms;
      if (rms > 0.004) peaks.push(rms);
    }
    peaks.sort((a, b) => a - b);
    const refPeak =
      peaks.length > 0 ? Math.max(0.06, peaks[Math.floor(peaks.length * 0.92)] || 0.14) : 0.14;
    const env = new Float32Array(count);
    let smooth = 0;
    for (let i = 0; i < count; i++) {
      const norm = clamp(raw[i] / refPeak, 0, 1);
      smooth = smooth * 0.35 + norm * 0.65;
      env[i] = smooth;
    }
    return env;
  } catch {
    return null;
  }
}

function sampleWaveformBars(scene, localT, barCount = 7, reducedMotion = false) {
  const bars = new Array(barCount);
  if (reducedMotion) {
    const staticShape = [0.34, 0.56, 0.78, 0.92, 0.74, 0.52, 0.36];
    for (let i = 0; i < barCount; i++) {
      bars[i] = staticShape[i % staticShape.length];
    }
    return bars;
  }

  const env = scene?._voiceEnvelope;
  const rate = scene?._voiceEnvRate || VOICE_ENV_RATE;
  const centerIdx = (barCount - 1) * 0.5;

  if (env && env.length > 0) {
    const baseIdx = localT * rate;
    for (let i = 0; i < barCount; i++) {
      const offset = (i - centerIdx) * 0.65;
      const idx = clamp(Math.round(baseIdx + offset), 0, env.length - 1);
      const level = env[idx] || 0;
      const taper = 1 - Math.abs(i - centerIdx) / (barCount * 0.72);
      const shimmer = 0.08 * (0.5 + 0.5 * Math.sin(localT * (9.5 + i * 2.1) + i * 1.4));
      bars[i] = clamp(0.14 + (level * 0.86 + shimmer * level) * (0.65 + 0.35 * taper), 0.12, 1);
    }
    return bars;
  }

  // Natural cadence fallback when using browser speech synthesis
  const seed = (hashCode(scene?.narration || scene?.id) % 100) * 0.1;
  const syllableEnv =
    0.52 +
    0.34 * Math.sin(localT * 11.4 + seed) * Math.cos(localT * 3.7 + seed * 0.5) +
    0.14 * Math.sin(localT * 21.3 + seed * 1.7);
  for (let i = 0; i < barCount; i++) {
    const dist = Math.abs(i - centerIdx) / Math.max(1, centerIdx);
    const wave = 0.5 + 0.5 * Math.sin(localT * (8.2 + i * 1.9) + i * 1.35 + seed);
    bars[i] = clamp(0.16 + syllableEnv * wave * (1 - dist * 0.36), 0.14, 0.98);
  }
  return bars;
}

function hashCode(str) {
  let h = 2166136261;
  const s = String(str || '');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// --- Color Utilities ---

function parseHex(hex) {
  const clean = String(hex || '').replace('#', '').trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  if (clean.length >= 6) {
    return [
      parseInt(clean.slice(0, 2), 16) || 0,
      parseInt(clean.slice(2, 4), 16) || 0,
      parseInt(clean.slice(4, 6), 16) || 0,
    ];
  }
  return [88, 166, 255];
}

function hexAlpha(hex, alpha) {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1)})`;
}

function isLightHex(hex) {
  const [r, g, b] = parseHex(hex);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.66;
}

function resolveStudioId(storyboard) {
  return String(storyboard?.appId || storyboard?.tool || '')
    .toLowerCase()
    .trim();
}

const STUDIO_PALETTES = Object.freeze({
  shiplog: { bg: '#0d1117', surface: '#161b22', border: '#30363d', accent: '#3fb950' },
  gitwrapped: { bg: '#08080c', surface: '#14141b', border: '#2a2a36', accent: '#1db954' },
  roastpage: { bg: '#131417', surface: '#1c1d22', border: '#32353d', accent: '#ef4444' },
  launchcut: { bg: '#050507', surface: '#111216', border: '#262830', accent: '#f4f4f6' },
  prwalk: { bg: '#0d1117', surface: '#161b22', border: '#30363d', accent: '#3fb950' },
  chalkboard: { bg: '#0c1318', surface: '#131c24', border: '#243444', accent: '#58c4dd' },
  vibedrop: { bg: '#090c0e', surface: '#12171b', border: '#232e33', accent: '#34d399' },
  releasecast: { bg: '#0a0d14', surface: '#131823', border: '#252e40', accent: '#45b880' },
  repotour: { bg: '#181818', surface: '#1f1f1f', border: '#2f2f2f', accent: '#3794ff' },
  tldrreel: { bg: '#09090b', surface: '#131317', border: '#27272e', accent: '#facc15' },
  dayrecap: { bg: '#0d0f13', surface: '#151820', border: '#282d3a', accent: '#f59e0b' },
});

function resolveTheme(rawTheme, studioId = '') {
  const studioDefaults = STUDIO_PALETTES[studioId] || null;
  const t = { ...DEFAULT_THEME, ...(rawTheme || {}) };
  if (studioId === 'launchcut') t.bg = '#050507';
  if (studioId === 'chalkboard') t.bg = '#0c1318';
  if (studioId === 'gitwrapped') t.accent = '#1db954';
  if (studioId === 'tldrreel') t.accent = '#facc15';
  if (studioDefaults && (!rawTheme || !rawTheme.bg)) {
    t.bg = studioDefaults.bg;
  }
  return {
    ...t,
    studioId,
    onAccent: isLightHex(t.accent) ? '#0b0c0f' : '#ffffff',
    accentTint: hexAlpha(t.accent, 0.14),
    accentBorder: hexAlpha(t.accent, 0.36),
  };
}

function drawStampBadge(ctx, cx, cy, label, color, progress, angle = -0.14, reducedMotion = false) {
  if (progress <= 0.01) return;
  const p = reducedMotion ? easeOut(clamp(progress, 0, 1)) : easeSpring(clamp(progress, 0, 1));
  const alpha = easeOut(clamp(progress * 1.4, 0, 1));
  const scale = reducedMotion ? 1.0 : lerp(1.36, 1.0, p);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.globalAlpha *= alpha * 0.94;
  ctx.font = `800 13px ${FONT_MONO}`;
  const text = truncateText(ctx, String(label || '').toUpperCase(), 196);
  const w = ctx.measureText(text).width + 26;
  const h = 34;

  fillRoundRect(ctx, -w * 0.5, -h * 0.5, w, h, 5, hexAlpha('#0a0b0f', 0.72));
  fillRoundRect(ctx, -w * 0.5, -h * 0.5, w, h, 5, hexAlpha(color, 0.14));
  strokeRoundRect(ctx, -w * 0.5, -h * 0.5, w, h, 5, color, 2.2);
  strokeRoundRect(ctx, -w * 0.5 + 3.5, -h * 0.5 + 3.5, w - 7, h - 7, 3, hexAlpha(color, 0.45), 1);

  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0.5);
  ctx.restore();
}

// --- Canvas Drawing Primitives ---

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function fillRoundRect(ctx, x, y, w, h, r, fill) {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
}

function strokeRoundRect(ctx, x, y, w, h, r, stroke, lineWidth = 1) {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.stroke();
}

function clipRoundRect(ctx, x, y, w, h, r) {
  roundRectPath(ctx, x, y, w, h, r);
  ctx.clip();
}

function resetTextState(ctx) {
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 0;
  ctx.setLineDash([]);
}

function stripKickerPrefix(raw) {
  return String(raw || '')
    .replace(/^\s*\d+\s*[\/:\-]\s*/, '')
    .replace(/^\/\/\s*/, '')
    .trim();
}

function isImageReady(img) {
  return Boolean(
    img &&
      img.complete &&
      Number(img.naturalWidth) > 0 &&
      Number(img.naturalHeight) > 0
  );
}

function getMediaImage(mediaMap, url) {
  if (!mediaMap || !url) return null;
  const img = mediaMap.get(String(url));
  return isImageReady(img) ? img : null;
}

function drawCoverImage(ctx, img, x, y, w, h, radius = 8, anchorTop = true, kenBurns = null) {
  if (!isImageReady(img) || w <= 4 || h <= 4) return false;
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const baseScale = Math.max(w / iw, h / ih);
  const kb = kenBurns && !kenBurns.reducedMotion ? kenBurns : null;
  const p = kb ? easeStudio(clamp(kb.progress ?? 0, 0, 1)) : 0;
  const zoom = kb ? lerp(kb.zoomFrom ?? 1.0, kb.zoomTo ?? 1.055, p) : 1.0;
  const scale = baseScale * zoom;
  const sw = Math.min(iw, w / scale);
  const sh = Math.min(ih, h / scale);
  const maxSx = Math.max(0, iw - sw);
  const maxSy = Math.max(0, ih - sh);
  const sx = kb && !anchorTop
    ? lerp(maxSx * 0.44, maxSx * 0.56, p)
    : maxSx * 0.5;
  const sy = anchorTop
    ? (kb ? Math.min(maxSy, maxSy * (kb.panY ?? 0.24) * p) : 0)
    : maxSy * 0.5;

  ctx.save();
  clipRoundRect(ctx, x, y, w, h, radius);
  ctx.imageSmoothingEnabled = true;
  if ('imageSmoothingQuality' in ctx) ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  ctx.restore();
  return true;
}

function drawSpecularTopLine(ctx, x, y, w, radius = 12, alpha = 0.16) {
  const inset = Math.min(radius, w * 0.25);
  const span = w - inset * 2;
  if (span <= 8) return;
  const grad = ctx.createLinearGradient(x + inset, y, x + w - inset, y);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.5, `rgba(255,255,255,${clamp(alpha, 0, 1)})`);
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(x + inset, y + 0.5, span, 1.2);
}

function inferMediaTitle(storyboard, scene) {
  const raw =
    scene?.visual?.url ||
    scene?.visual?.title ||
    storyboard?.input ||
    storyboard?.title ||
    resolveAppName(storyboard);
  const clean = String(raw || '').trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  return clean || resolveAppName(storyboard);
}

function drawFramedMedia(ctx, img, x, y, w, h, opts = {}) {
  if (!isImageReady(img) || w <= 24 || h <= 24) return false;
  const {
    theme = DEFAULT_THEME,
    title = '',
    badge = 'LIVE',
    faviconImg = null,
    progress = 0,
    reducedMotion = false,
    anchorTop = true,
    radius = 14,
    chromeHeight = 32,
  } = opts;

  const chromeH = Math.max(24, Math.min(chromeHeight, Math.floor(h * 0.24)));
  const vpX = x + 1;
  const vpY = y + chromeH;
  const vpW = w - 2;
  const vpH = Math.max(8, h - chromeH - 1);

  ctx.save();
  // Deep layered ambient studio shadow
  ctx.shadowColor = 'rgba(0, 0, 0, 0.58)';
  ctx.shadowBlur = 40;
  ctx.shadowOffsetY = 16;
  fillRoundRect(ctx, x, y, w, h, radius, '#0f1116');
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Clip full window shell cleanly
  ctx.save();
  clipRoundRect(ctx, x, y, w, h, radius);

  // Subtle dark glass chrome header bar
  const barGrad = ctx.createLinearGradient(x, y, x, y + chromeH);
  barGrad.addColorStop(0, '#1c1f27');
  barGrad.addColorStop(1, '#14171e');
  ctx.fillStyle = barGrad;
  ctx.fillRect(x, y, w, chromeH);

  // Header chrome dots (crisp monochrome glass)
  const dotY = y + chromeH * 0.5;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(x + 15 + i * 12, dotY, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = i === 0 ? 'rgba(255,255,255,0.26)' : 'rgba(255,255,255,0.16)';
    ctx.fill();
  }

  // Title / URL glass capsule
  const showBadge = Boolean(badge) && w >= 260;
  const badgeReserve = showBadge ? 64 : 14;
  const capX = x + 54;
  const capW = Math.max(40, w - 54 - badgeReserve);
  const capH = Math.max(18, chromeH - 10);
  const capY = y + Math.round((chromeH - capH) * 0.5);
  fillRoundRect(ctx, capX, capY, capW, capH, 6, 'rgba(7, 8, 12, 0.52)');
  strokeRoundRect(ctx, capX, capY, capW, capH, 6, 'rgba(255,255,255,0.07)', 1);

  let textX = capX + 9;
  if (isImageReady(faviconImg)) {
    ctx.drawImage(faviconImg, textX, capY + Math.round((capH - 12) * 0.5), 12, 12);
    textX += 17;
  }
  ctx.font = `500 11px ${FONT_MONO}`;
  ctx.fillStyle = '#aeb6c4';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(truncateText(ctx, title || 'preview', Math.max(20, capX + capW - textX - 8)), textX, dotY + 0.5);

  if (showBadge) {
    drawPill(ctx, x + w - 58, y + Math.round((chromeH - 18) * 0.5), badge, {
      font: `600 9.5px ${FONT_MONO}`,
      bg: theme.accentTint,
      border: theme.accentBorder,
      color: theme.text,
      height: 18,
      padX: 7,
      maxWidth: 48,
    });
  }

  // Crisp header divider
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.fillRect(x, y + chromeH - 1, w, 1);

  // Dark matte viewport backing + object-cover image with gentle Ken Burns micro-zoom
  ctx.fillStyle = '#0b0d12';
  ctx.fillRect(vpX, vpY, vpW, vpH);
  const natRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const isWideCard = natRatio >= 1.78 && natRatio <= 2.2;
  drawCoverImage(ctx, img, vpX, vpY, vpW, vpH, 0, anchorTop && !isWideCard, {
    progress,
    zoomFrom: 1.0,
    zoomTo: isWideCard ? 1.042 : 1.058,
    panY: 0.22,
    reducedMotion,
  });

  // Recessed inner top edge gradient so light screenshots integrate cleanly in dark glass
  const recess = ctx.createLinearGradient(vpX, vpY, vpX, vpY + 16);
  recess.addColorStop(0, 'rgba(0, 0, 0, 0.24)');
  recess.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = recess;
  ctx.fillRect(vpX, vpY, vpW, 16);
  ctx.restore();

  // Outer crisp glass rim + top specular edge highlight
  strokeRoundRect(ctx, x, y, w, h, radius, 'rgba(255, 255, 255, 0.14)', 1.2);
  drawSpecularTopLine(ctx, x, y, w, radius, 0.22);
  ctx.restore();
  return true;
}

function drawCircularAvatar(ctx, img, cx, cy, r, fallbackLabel, theme) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  if (isImageReady(img)) {
    ctx.save();
    ctx.clip();
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    const side = Math.min(iw, ih);
    const sx = (iw - side) * 0.5;
    const sy = (ih - side) * 0.5;
    ctx.drawImage(img, sx, sy, side, side, cx - r, cy - r, r * 2, r * 2);
    ctx.restore();
  } else {
    ctx.fillStyle = theme.surface;
    ctx.fill();
    const initial = String(fallbackLabel || '?').replace(/^@/, '').trim().charAt(0).toUpperCase() || '?';
    ctx.font = `700 ${Math.max(11, Math.round(r * 0.92))}px ${FONT_SANS}`;
    ctx.fillStyle = theme.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initial, cx, cy + 0.5);
  }
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function drawFaviconTile(ctx, img, x, y, size, theme) {
  if (!isImageReady(img)) return false;
  ctx.save();
  fillRoundRect(ctx, x, y, size, size, Math.round(size * 0.24), theme.surface);
  strokeRoundRect(ctx, x, y, size, size, Math.round(size * 0.24), theme.border, 1);
  const pad = Math.round(size * 0.18);
  ctx.drawImage(img, x + pad, y + pad, size - pad * 2, size - pad * 2);
  ctx.restore();
  return true;
}

function truncateText(ctx, text, maxWidth) {
  const s = String(text ?? '');
  if (!s || maxWidth <= 8) return '';
  if (ctx.measureText(s).width <= maxWidth) return s;
  const ellipsis = '...';
  let lo = 0;
  let hi = s.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ctx.measureText(s.slice(0, mid) + ellipsis).width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return s.slice(0, Math.max(0, lo)) + ellipsis;
}

function wrapLines(ctx, text, maxWidth, maxLines = 4) {
  const raw = String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!raw) return [];
  const words = raw.split(' ');
  const lines = [];
  let line = '';

  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      if (line) {
        lines.push(line);
        if (lines.length >= maxLines) {
          lines[maxLines - 1] = truncateText(
            ctx,
            `${lines[maxLines - 1]} ${word}`,
            maxWidth
          );
          return lines;
        }
        line = word;
      } else {
        lines.push(truncateText(ctx, word, maxWidth));
        if (lines.length >= maxLines) return lines;
        line = '';
      }
    }
  }
  if (line && lines.length < maxLines) {
    lines.push(truncateText(ctx, line, maxWidth));
  }
  return lines;
}

function drawPill(ctx, x, y, label, opts = {}) {
  const {
    font = `600 12px ${FONT_MONO}`,
    bg = 'rgba(255,255,255,0.06)',
    border = 'rgba(255,255,255,0.14)',
    color = '#f4f5f7',
    dotColor = null,
    padX = 12,
    height = 28,
    maxWidth = 340,
  } = opts;
  ctx.save();
  ctx.font = font;
  const dotSpace = dotColor ? 14 : 0;
  const text = truncateText(ctx, label, Math.max(24, maxWidth - padX * 2 - dotSpace));
  const tw = ctx.measureText(text).width;
  const w = Math.min(maxWidth, tw + padX * 2 + dotSpace);
  fillRoundRect(ctx, x, y, w, height, height / 2, bg);
  if (border) strokeRoundRect(ctx, x, y, w, height, height / 2, border, 1);
  if (dotColor) {
    ctx.beginPath();
    ctx.arc(x + padX + 3.5, y + height / 2, 3.5, 0, Math.PI * 2);
    ctx.fillStyle = dotColor;
    ctx.fill();
  }
  ctx.fillStyle = color;
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(text, x + padX + dotSpace, y + height / 2 + 0.5);
  ctx.restore();
  return w;
}

function drawStudioMark(ctx, cx, cy, size, color, progress = 1) {
  const half = size * 0.5;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, size * 0.065);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Outer precision frame with animated dash draw-in
  const perim = size * 4;
  ctx.setLineDash([perim]);
  ctx.lineDashOffset = perim * (1 - clamp(progress * 1.35, 0, 1));
  roundRectPath(ctx, -half, -half, size, size, size * 0.22);
  ctx.stroke();

  // Inner film ticks on left and right rails
  ctx.setLineDash([]);
  const innerAlpha = clamp((progress - 0.25) / 0.5, 0, 1);
  ctx.globalAlpha *= innerAlpha;
  const tickX = half * 0.66;
  const tickH = size * 0.14;
  for (const sx of [-tickX, tickX]) {
    for (const sy of [-size * 0.22, size * 0.22]) {
      ctx.beginPath();
      ctx.moveTo(sx, sy - tickH * 0.5);
      ctx.lineTo(sx, sy + tickH * 0.5);
      ctx.stroke();
    }
  }

  // Centered geometric play chevron
  const tri = size * 0.22;
  ctx.beginPath();
  ctx.moveTo(-tri * 0.55, -tri * 0.85);
  ctx.lineTo(tri * 0.95, 0);
  ctx.lineTo(-tri * 0.55, tri * 0.85);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawArrowCurve(ctx, x1, y1, x2, y2, color, progress, width = 2) {
  if (progress <= 0.01) return;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) return;

  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  const nx = -dy / dist;
  const ny = dx / dist;
  const bend = Math.min(28, dist * 0.1);
  const cpx = mx + nx * bend;
  const cpy = my + ny * bend;

  const estLen = dist * 1.15;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.setLineDash([estLen]);
  ctx.lineDashOffset = estLen * (1 - clamp(progress, 0, 1));
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(cpx, cpy, x2, y2);
  ctx.stroke();

  if (progress > 0.78) {
    const headAlpha = clamp((progress - 0.78) / 0.22, 0, 1);
    const angle = Math.atan2(y2 - cpy, x2 - cpx);
    const headLen = 9;
    ctx.setLineDash([]);
    ctx.globalAlpha *= headAlpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(
      x2 - headLen * Math.cos(angle - Math.PI / 6),
      y2 - headLen * Math.sin(angle - Math.PI / 6)
    );
    ctx.lineTo(
      x2 - headLen * Math.cos(angle + Math.PI / 6),
      y2 - headLen * Math.sin(angle + Math.PI / 6)
    );
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

// --- Scene Kind & Data Extraction Helpers ---

function resolveSceneKind(scene, index, total) {
  const raw = String(scene?.kind || '').toLowerCase().trim();
  if (['hero', 'intro', 'title', 'cover'].includes(raw)) return 'hero';
  if (
    ['timeline', 'commits', 'changelog', 'release', 'feed', 'metrics', 'velocity'].includes(raw)
  ) {
    return 'timeline';
  }
  if (['diff', 'pr', 'code', 'patch', 'review', 'hunk'].includes(raw)) return 'diff';
  if (
    [
      'diagram',
      'flow',
      'architecture',
      'graph',
      'chalkboard',
      'formula',
      'spec',
      'quint',
      'comparison',
    ].includes(raw)
  ) {
    return 'diagram';
  }
  if (['roast', 'audit', 'devtools', 'browser', 'mockup', 'demo', 'showcase', 'score'].includes(raw)) {
    return 'roast';
  }
  if (['receipt', 'wrapped', 'card', 'stats'].includes(raw)) return 'receipt';
  if (['tree', 'files', 'explorer', 'ide', 'vscode', 'tour', 'entrypoints'].includes(raw)) {
    return 'tree';
  }
  if (['quote', 'kinetic', 'reel', 'text', 'beats', 'tldr', 'callout'].includes(raw)) {
    return 'kinetic';
  }
  if (['cta', 'outro', 'end', 'closing'].includes(raw)) return 'cta';
  if (index === 0) return 'hero';
  if (index === total - 1) return 'cta';
  return 'kinetic';
}

function getMetrics(scene, storyboard) {
  const src =
    (Array.isArray(scene?.visual?.metrics) && scene.visual.metrics.length
      ? scene.visual.metrics
      : null) ||
    (Array.isArray(storyboard?.metrics) ? storyboard.metrics : []);
  return src
    .filter((m) => m && (m.label != null || m.value != null))
    .slice(0, 4)
    .map((m) => ({
      label: String(m.label ?? 'METRIC'),
      value: String(m.value ?? '--'),
    }));
}

function splitBulletsFromBody(body, max = 4) {
  const raw = String(body || '').trim();
  if (!raw) return [];
  const parts = raw
    .split(/\n+|(?:\s*[|;]\s*)|(?:\.\s+)/)
    .map((s) => s.replace(/^[-*•\d.)\s]+/, '').trim())
    .filter((s) => s.length > 2);
  return parts.slice(0, max);
}

// --- Studio Backdrop (Offscreen Cached) & Camera ---

const backdropCache = new Map();
const MAX_BACKDROP_CACHE = 16;

function paintBackdropSurface(ctx, W, H, theme, kind, studioId = '') {
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);

  // Studio-iconic signature backdrops (baked once per offscreen cache key for rock-solid 60fps)
  if (studioId === 'gitwrapped') {
    // Spotify Wrapped kinetic poster diagonal color-blocked bands
    ctx.save();
    ctx.translate(W * 0.5, H * 0.5);
    ctx.rotate(-0.42);
    const diag = Math.hypot(W, H);
    ctx.fillStyle = 'rgba(29, 185, 84, 0.22)';
    ctx.fillRect(-diag * 0.65, -diag * 0.58, diag * 1.3, diag * 0.22);
    ctx.fillStyle = 'rgba(255, 46, 147, 0.20)';
    ctx.fillRect(-diag * 0.65, diag * 0.28, diag * 1.3, diag * 0.22);
    ctx.fillStyle = 'rgba(124, 58, 237, 0.22)';
    ctx.fillRect(-diag * 0.65, diag * 0.04, diag * 1.3, diag * 0.18);
    ctx.restore();

    // High-contrast center scrim so foreground typography & receipt stay crisp
    const centerMask = ctx.createRadialGradient(
      W * 0.5,
      H * 0.5,
      Math.min(W, H) * 0.1,
      W * 0.5,
      H * 0.5,
      Math.max(W, H) * 0.72
    );
    centerMask.addColorStop(0, 'rgba(8, 8, 12, 0.84)');
    centerMask.addColorStop(0.65, 'rgba(8, 8, 12, 0.64)');
    centerMask.addColorStop(1, 'rgba(8, 8, 12, 0.32)');
    ctx.fillStyle = centerMask;
    ctx.fillRect(0, 0, W, H);
  } else if (studioId === 'launchcut') {
    // Apple Keynote / Linear pure-black spotlight cone
    const cone = ctx.createRadialGradient(
      W * 0.5,
      -H * 0.08,
      20,
      W * 0.5,
      H * 0.16,
      Math.max(W, H) * 0.68
    );
    cone.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
    cone.addColorStop(0.35, 'rgba(220, 226, 240, 0.045)');
    cone.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = cone;
    ctx.fillRect(0, 0, W, H);

    // Horizon glass reflection sheen
    const sheen = ctx.createLinearGradient(0, H * 0.78, 0, H);
    sheen.addColorStop(0, 'rgba(255,255,255,0)');
    sheen.addColorStop(1, 'rgba(255,255,255,0.035)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, H * 0.78, W, H * 0.22);
  } else {
    // Primary soft top-center studio key light (zero neon rainbow)
    const keyLight = ctx.createRadialGradient(
      W * 0.5,
      H * 0.04,
      12,
      W * 0.5,
      H * 0.12,
      Math.max(W, H) * 0.74
    );
    keyLight.addColorStop(0, hexAlpha(theme.accent, kind === 'receipt' ? 0.055 : 0.105));
    keyLight.addColorStop(0.42, hexAlpha(theme.accent, kind === 'receipt' ? 0.02 : 0.036));
    keyLight.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = keyLight;
    ctx.fillRect(0, 0, W, H);

    // Subtle lower-right rim fill for dimensional studio depth
    const rimLight = ctx.createRadialGradient(
      W * 0.88,
      H * 0.86,
      8,
      W * 0.86,
      H * 0.86,
      Math.max(W, H) * 0.52
    );
    rimLight.addColorStop(0, hexAlpha(theme.accent, kind === 'receipt' ? 0.025 : 0.048));
    rimLight.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = rimLight;
    ctx.fillRect(0, 0, W, H);
  }

  // Studio-specific crisp texture / grid overlay
  ctx.save();
  if (kind === 'diagram' || studioId === 'chalkboard') {
    const step = 44;
    ctx.strokeStyle =
      studioId === 'chalkboard' ? 'rgba(224, 180, 98, 0.04)' : 'rgba(255, 255, 255, 0.032)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = step; x < W; x += step) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, H);
    }
    for (let y = step; y < H; y += step) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(W, y + 0.5);
    }
    ctx.stroke();

    // Precision 3B1B crosshairs & subtle geometric construction arc
    ctx.strokeStyle =
      studioId === 'chalkboard' ? 'rgba(88, 196, 221, 0.09)' : 'rgba(255, 255, 255, 0.075)';
    ctx.beginPath();
    for (let x = step * 4; x < W; x += step * 4) {
      for (let y = step * 4; y < H; y += step * 4) {
        ctx.moveTo(x - 3.5, y + 0.5);
        ctx.lineTo(x + 4.5, y + 0.5);
        ctx.moveTo(x + 0.5, y - 3.5);
        ctx.lineTo(x + 0.5, y + 4.5);
      }
    }
    ctx.stroke();

    if (studioId === 'chalkboard') {
      ctx.strokeStyle = 'rgba(224, 180, 98, 0.08)';
      ctx.lineWidth = 1.25;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.arc(W * 0.9, H * 0.16, Math.min(W, H) * 0.22, Math.PI * 0.55, Math.PI * 1.15);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(88, 196, 221, 0.08)';
      ctx.beginPath();
      ctx.arc(W * 0.08, H * 0.84, Math.min(W, H) * 0.18, -Math.PI * 0.45, Math.PI * 0.12);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  } else if (studioId === 'vibedrop') {
    // Hacker terminal / VibeStack subtle phosphor scanlines
    ctx.fillStyle = 'rgba(52, 211, 153, 0.022)';
    for (let y = 0; y < H; y += 4) {
      ctx.fillRect(0, y, W, 1);
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.032)';
    for (let y = 44; y < H; y += 44) {
      for (let x = 44; x < W; x += 44) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }
  } else if (studioId === 'tldrreel') {
    // Editorial magazine masthead double-hairline rule
    ctx.fillStyle = 'rgba(255, 255, 255, 0.11)';
    ctx.fillRect(44, 68, W - 88, 1.5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fillRect(44, 72, W - 88, 1);
  } else if (studioId === 'roastpage') {
    // Subtle DevTools audit framing ticks
    ctx.fillStyle = 'rgba(239, 68, 68, 0.16)';
    ctx.fillRect(0, 0, W, 3);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.038)';
    for (let y = 44; y < H; y += 44) {
      for (let x = 44; x < W; x += 44) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }
  } else if (studioId === 'releasecast') {
    // Breaking-news patch-notes broadcast studio grid
    const step = 56;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.025)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = step; x < W; x += step) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, H);
    }
    for (let y = step; y < H; y += step) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(W, y + 0.5);
    }
    ctx.stroke();
  } else if (studioId !== 'launchcut') {
    const step = 44;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.042)';
    for (let y = step; y < H; y += step) {
      for (let x = step; x < W; x += step) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }
    if (kind === 'timeline' || studioId === 'dayrecap') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.fillRect(0, 74, W, 1);
    }
  }

  // Soft outer cinema vignette
  const vig = ctx.createRadialGradient(
    W * 0.5,
    H * 0.48,
    Math.min(W, H) * 0.3,
    W * 0.5,
    H * 0.5,
    Math.max(W, H) * 0.78
  );
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, studioId === 'launchcut' ? 'rgba(0,0,0,0.56)' : 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function getCachedBackdrop(W, H, theme, kind, studioId = '') {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return null;
  }
  const key = `${W}x${H}:${theme.bg}:${theme.accent}:${kind}:${studioId}`;
  const hit = backdropCache.get(key);
  if (hit) return hit;

  try {
    const off = document.createElement('canvas');
    off.width = W;
    off.height = H;
    const octx = off.getContext('2d');
    if (!octx) return null;
    paintBackdropSurface(octx, W, H, theme, kind, studioId);
    if (backdropCache.size >= MAX_BACKDROP_CACHE) {
      const oldest = backdropCache.keys().next().value;
      if (oldest !== undefined) backdropCache.delete(oldest);
    }
    backdropCache.set(key, off);
    return off;
  } catch {
    return null;
  }
}

function drawBackdrop(ctx, layout, theme, kind, studioId = '') {
  const { W, H } = layout;
  const cached = getCachedBackdrop(W, H, theme, kind, studioId);
  if (cached) {
    ctx.drawImage(cached, 0, 0);
    return;
  }
  paintBackdropSurface(ctx, W, H, theme, kind, studioId);
}

function drawStudioBackdropMotion(ctx, layout, theme, studioId, localT, dur, storyboard) {
  if (!studioId) return;
  const { W, H, isPortrait, reducedMotion } = layout;

  if (studioId === 'shiplog') {
    // Subtle animated GitHub green contribution heatmap cells in background
    const cols = isPortrait ? 14 : 26;
    const rows = 5;
    const cell = isPortrait ? 14 : 15;
    const gap = 5;
    const totalW = cols * (cell + gap) - gap;
    const startX = W - totalW - (isPortrait ? 32 : 56);
    const startY = H - rows * (cell + gap) - (isPortrait ? 168 : 108);
    const seed = hashCode(storyboard?.input || 'shiplog');
    const phase = reducedMotion ? 0.65 : localT * 1.4;
    const levels = [
      'rgba(63, 185, 80, 0.04)',
      'rgba(63, 185, 80, 0.09)',
      'rgba(63, 185, 80, 0.14)',
      'rgba(63, 185, 80, 0.21)',
    ];

    ctx.save();
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows; r++) {
        const h = ((seed + c * 37 + r * 83 + c * r * 11) >>> 0) % 11;
        if (h < 3) continue;
        const wave = reducedMotion ? 1 : 0.72 + 0.28 * Math.sin(phase + c * 0.42 + r * 0.7);
        const lv = Math.min(3, Math.floor(((h - 2) / 8) * 3.5));
        ctx.globalAlpha = wave;
        fillRoundRect(
          ctx,
          startX + c * (cell + gap),
          startY + r * (cell + gap),
          cell,
          cell,
          3,
          levels[lv]
        );
      }
    }
    ctx.restore();
  } else if (studioId === 'chalkboard' && !reducedMotion) {
    // Delicate animated 3B1B geometric angle sweep in upper-right margin
    const sweep = clamp(localT / Math.max(1.2, dur * 0.65), 0, 1);
    const r = Math.min(W, H) * 0.14;
    ctx.save();
    ctx.strokeStyle = 'rgba(88, 196, 221, 0.14)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(W * 0.92, H * 0.16, r, Math.PI * 0.55, Math.PI * (0.55 + 0.58 * easeOut(sweep)));
    ctx.stroke();
    ctx.restore();
  }
}

function applyCalmCamera(ctx, layout, scene, progress) {
  if (layout?.reducedMotion) return;
  const { W, H } = layout;
  const mode = String(scene?.camera || 'push').toLowerCase();
  const p = easeStudio(clamp(progress, 0, 1));

  let scale = 1.0 + 0.032 * p;
  let tx = 0;
  let ty = 0;

  if (mode.includes('pull')) {
    scale = 1.034 - 0.034 * p;
  } else if (mode.includes('static') || mode.includes('hold')) {
    scale = 1.0 + 0.01 * p;
  } else if (mode.includes('left')) {
    scale = 1.018 + 0.016 * p;
    tx = lerp(9, -9, p);
  } else if (mode.includes('right')) {
    scale = 1.018 + 0.016 * p;
    tx = lerp(-9, 9, p);
  } else if (mode.includes('up')) {
    scale = 1.016 + 0.016 * p;
    ty = lerp(7, -7, p);
  }

  ctx.translate(W * 0.5 + tx, H * 0.5 + ty);
  ctx.scale(scale, scale);
  ctx.translate(-W * 0.5, -H * 0.5);
}

// --- Scene Renderer 1: HERO ---

function renderHeroScene(ctx, layout, scene, storyboard, theme, localT, dur, mediaMap) {
  const { W, H, isPortrait, padX, contentTop, contentBottom, reducedMotion } = layout;
  const availW = W - padX * 2;
  const midY = (contentTop + contentBottom) * 0.5;
  const sceneProg = clamp(localT / Math.max(0.5, dur), 0, 1);
  const media = storyboard?.media || {};

  const headline = scene.headline || storyboard.title || resolveAppName(storyboard);
  const subtitle = scene.body || storyboard.subtitle || '';
  const metrics = getMetrics(scene, storyboard);
  const rawKicker = scene.kicker || storyboard.badge || resolveAppName(storyboard);
  const kicker = stripKickerPrefix(rawKicker) || resolveAppName(storyboard);

  const heroImg =
    getMediaImage(mediaMap, scene.visual?.screenshotUrl) ||
    getMediaImage(mediaMap, scene.visual?.imageUrl) ||
    getMediaImage(mediaMap, media.screenshotUrl) ||
    getMediaImage(mediaMap, media.heroImageUrl);
  const avatarImg =
    getMediaImage(mediaMap, scene.visual?.avatarUrl) ||
    getMediaImage(mediaMap, media.avatarUrl);
  const faviconImg = getMediaImage(mediaMap, media.faviconUrl);

  const splitHero = !isPortrait && Boolean(heroImg);
  const portraitHeroMedia = isPortrait && Boolean(heroImg);
  const textColW = splitHero ? Math.round(availW * 0.51) : availW;

  const titleSize = isPortrait ? (portraitHeroMedia ? 40 : 46) : splitHero ? 46 : 58;
  const titleLH = titleSize * 1.13;
  ctx.font = `700 ${titleSize}px ${FONT_SANS}`;
  const titleLines = wrapLines(
    ctx,
    headline,
    splitHero ? textColW : isPortrait ? availW : availW * 0.88,
    portraitHeroMedia ? 3 : 3
  );

  const subSize = isPortrait ? 18 : splitHero ? 18 : 22;
  const subLH = subSize * 1.44;
  ctx.font = `400 ${subSize}px ${FONT_SANS}`;
  const subLines = subtitle
    ? wrapLines(
        ctx,
        subtitle,
        splitHero ? textColW : isPortrait ? availW : availW * 0.78,
        portraitHeroMedia ? 2 : 3
      )
    : [];

  const tags = Array.isArray(scene.visual?.tags) ? scene.visual.tags.slice(0, 3) : [];
  const tagsHeight = tags.length && !portraitHeroMedia ? 32 : 0;

  let portraitFrameH = 0;
  if (portraitHeroMedia && heroImg) {
    const natRatio =
      heroImg.naturalWidth > 0 && heroImg.naturalHeight > 0
        ? heroImg.naturalWidth / heroImg.naturalHeight
        : 16 / 9;
    const vpH = clamp(Math.round(availW / natRatio), 210, 326);
    portraitFrameH = vpH + 30;
  }

  const metricsHeight = metrics.length ? (isPortrait ? 168 : 88) : 0;
  const totalBlockH =
    46 +
    titleLines.length * titleLH +
    (subLines.length ? 14 + subLines.length * subLH : 0) +
    (tagsHeight ? 14 + tagsHeight : 0) +
    (portraitFrameH ? 22 + portraitFrameH : 0) +
    (metrics.length ? 24 + metricsHeight : 0);

  let y = Math.max(contentTop + 8, midY - totalBlockH * 0.5);

  const studioId = theme.studioId || resolveStudioId(storyboard);
  const rawMeta = storyboard?.liveData?.raw || {};

  // Clean identity row: real circular avatar or favicon + studio-iconic kicker pills
  const kickerP = windowProgress(localT, 0.04, 0.42);
  ctx.save();
  ctx.globalAlpha *= kickerP;
  let kx = padX;
  if (avatarImg) {
    drawCircularAvatar(ctx, avatarImg, kx + 18, y + 14, 18, storyboard.input || headline, theme);
    kx += 48;
  } else if (faviconImg) {
    drawFaviconTile(ctx, faviconImg, kx, y - 2, 32, theme);
    kx += 44;
  } else if (studioId === 'vibedrop') {
    const termW = drawPill(ctx, kx, y, '$ vibestack', {
      bg: 'rgba(52, 211, 153, 0.14)',
      border: 'rgba(52, 211, 153, 0.42)',
      color: '#6ee7b7',
      height: 28,
      padX: 11,
      maxWidth: 132,
    });
    kx += termW + 8;
  } else {
    const ruleW = 36 * kickerP;
    fillRoundRect(ctx, kx, y + 12, ruleW, 3, 2, theme.accent);
    kx += ruleW + 12;
  }

  const kickerLabel =
    studioId === 'releasecast'
      ? `LIVE RELEASE // ${rawMeta.releaseTag || kicker}`
      : studioId === 'dayrecap'
        ? `${kicker} // 09:14 - 19:45`
        : kicker;

  const kpW = drawPill(ctx, kx, y, kickerLabel.toUpperCase(), {
    bg: studioId === 'releasecast' ? 'rgba(239, 68, 68, 0.16)' : theme.accentTint,
    border: studioId === 'releasecast' ? 'rgba(239, 68, 68, 0.48)' : theme.accentBorder,
    color: theme.text,
    dotColor: studioId === 'releasecast' ? '#ef4444' : theme.accent,
    height: 28,
    maxWidth: Math.max(150, textColW - (kx - padX) - 110),
  });
  kx += kpW + 8;

  if (studioId === 'shiplog' && kx + 86 < padX + textColW) {
    const firstSha = String(rawMeta?.commits?.[0]?.sha || '').slice(0, 7) || hashCode(storyboard.input || headline).toString(16).slice(0, 7);
    const shaW = drawPill(ctx, kx, y, firstSha, {
      bg: 'rgba(255,255,255,0.06)',
      border: '#30363d',
      color: '#9198a1',
      height: 28,
      padX: 10,
      maxWidth: 88,
    });
    kx += shaW + 8;
    if (kx + 80 < padX + textColW) {
      drawPill(ctx, kx, y, 'MERGED', {
        bg: 'rgba(137, 87, 229, 0.22)',
        border: 'rgba(163, 113, 247, 0.55)',
        color: '#d2a8ff',
        height: 28,
        padX: 10,
        maxWidth: 84,
      });
    }
  } else if (studioId === 'gitwrapped' && kx + 92 < padX + textColW) {
    drawPill(ctx, kx, y, 'TOP 0.1%', {
      bg: 'rgba(255, 46, 147, 0.22)',
      border: 'rgba(255, 46, 147, 0.58)',
      color: '#ff8ec7',
      height: 28,
      padX: 10,
      maxWidth: 96,
    });
  } else if (studioId === 'prwalk' && kx + 94 < padX + textColW) {
    drawPill(ctx, kx, y, 'APPROVED', {
      bg: SEMANTIC.greenSoft,
      border: hexAlpha(SEMANTIC.green, 0.5),
      color: '#7ee787',
      height: 28,
      padX: 10,
      maxWidth: 98,
    });
  } else if (studioId === 'vibedrop' && kx + 92 < padX + textColW) {
    drawPill(ctx, kx, y, 'VERIFIED', {
      bg: 'rgba(52, 211, 153, 0.14)',
      border: 'rgba(52, 211, 153, 0.4)',
      color: '#6ee7b7',
      height: 28,
      padX: 10,
      maxWidth: 96,
    });
  }
  ctx.restore();
  y += 48;

  // Staggered masked headline lines with smooth spring lift (+ highlighter sweep on TLDRReel)
  ctx.font = `700 ${titleSize}px ${FONT_SANS}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  for (let i = 0; i < titleLines.length; i++) {
    const rawP = clamp((localT - (0.08 + i * 0.085)) / 0.46, 0, 1);
    const lp = reducedMotion ? easeOut(rawP) : easeSpring(rawP);
    const alphaP = easeOut(clamp(rawP * 1.4, 0, 1));
    ctx.save();
    ctx.beginPath();
    ctx.rect(padX - 8, y - 6, textColW + 20, titleLH + 10);
    ctx.clip();
    ctx.globalAlpha *= alphaP;
    const drawY = y + (1 - lp) * (reducedMotion ? 8 : 22);
    if (studioId === 'tldrreel' && i === titleLines.length - 1) {
      const sweepP = windowProgress(localT, 0.24 + i * 0.08, 0.42);
      const lineW = Math.min(textColW, ctx.measureText(titleLines[i]).width);
      fillRoundRect(ctx, padX - 6, drawY + titleSize * 0.08, (lineW + 14) * sweepP, titleSize * 0.96, 6, '#facc15');
      ctx.fillStyle = sweepP > 0.35 ? '#09090b' : theme.text;
    } else {
      ctx.fillStyle = theme.text;
    }
    ctx.fillText(titleLines[i], padX, drawY);
    ctx.restore();
    y += titleLH;
  }

  // Subtitle
  if (subLines.length) {
    y += 14;
    const sp = windowProgress(localT, 0.28, 0.46);
    ctx.save();
    ctx.globalAlpha *= sp;
    ctx.font = `400 ${subSize}px ${FONT_SANS}`;
    ctx.fillStyle = theme.muted;
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    for (let i = 0; i < subLines.length; i++) {
      ctx.fillText(subLines[i], padX, y + i * subLH + (1 - sp) * 8);
    }
    ctx.restore();
    y += subLines.length * subLH;
  }

  // Visual tag chips (landscape or portrait without hero image)
  if (tagsHeight) {
    y += 14;
    const tp = windowProgress(localT, 0.34, 0.4);
    ctx.save();
    ctx.globalAlpha *= tp;
    let tx = padX;
    const maxTagX = padX + textColW;
    for (const rawTag of tags) {
      const label = String(rawTag || '').trim();
      if (!label) continue;
      if (tx + 90 > maxTagX) break;
      const pw = drawPill(ctx, tx, y, label, {
        bg: theme.surface,
        border: theme.border,
        color: theme.muted,
        height: 26,
        padX: 10,
        maxWidth: Math.min(180, maxTagX - tx),
      });
      tx += pw + 8;
    }
    ctx.restore();
    y += 30;
  }

  // Portrait 9:16 framed real media card (screenshots & GitHub OG cards!)
  if (portraitHeroMedia && heroImg) {
    y += 22;
    const imgP = windowSpring(localT, 0.14, 0.54, reducedMotion);
    const imgAlpha = windowProgress(localT, 0.14, 0.38);
    const scale = lerp(0.965, 1.0, imgP);
    const dy = (1 - imgP) * 14;
    const cx = padX + availW * 0.5;
    const cy = y + portraitFrameH * 0.5 + dy;
    ctx.save();
    ctx.globalAlpha *= imgAlpha;
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    drawFramedMedia(ctx, heroImg, -availW * 0.5, -portraitFrameH * 0.5, availW, portraitFrameH, {
      theme,
      title: inferMediaTitle(storyboard, scene),
      badge: scene.visual?.screenshotUrl || media.screenshotUrl ? 'LIVE' : 'CARD',
      faviconImg,
      progress: sceneProg,
      reducedMotion,
      anchorTop: true,
      radius: 16,
      chromeHeight: 30,
    });
    ctx.restore();
    y += portraitFrameH;
  }

  // Live metric tiles (spring staggered reveal + animated numeric count-up + specular edge)
  if (metrics.length) {
    y += 24;
    const shownMetrics = splitHero ? metrics.slice(0, 3) : metrics.slice(0, 4);
    const cols = isPortrait ? 2 : shownMetrics.length;
    const gap = 12;
    const rowW = splitHero ? textColW : availW;
    const cardW = (rowW - gap * (cols - 1)) / cols;
    const cardH = isPortrait ? 78 : 86;
    for (let i = 0; i < shownMetrics.length; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const cx = padX + col * (cardW + gap);
      const cy = y + row * (cardH + gap);
      const startAt = 0.38 + i * 0.085;
      const mp = windowSpring(localT, startAt, 0.46, reducedMotion);
      const mAlpha = windowProgress(localT, startAt, 0.32);
      const numP = easeOut(clamp((localT - startAt) / Math.max(0.55, dur * 0.34), 0, 1));
      const scale = lerp(0.95, 1.0, mp);
      const dy = (1 - mp) * 12;

      ctx.save();
      ctx.globalAlpha *= mAlpha;
      ctx.translate(cx + cardW * 0.5, cy + dy + cardH * 0.5);
      ctx.scale(scale, scale);
      ctx.translate(-cardW * 0.5, -cardH * 0.5);

      fillRoundRect(ctx, 0, 0, cardW, cardH, 11, theme.surface);
      strokeRoundRect(ctx, 0, 0, cardW, cardH, 11, theme.border, 1);
      drawSpecularTopLine(ctx, 0, 0, cardW, 11, 0.14);
      clipRoundRect(ctx, 0, 0, cardW, cardH, 11);
      const metricBarColor =
        studioId === 'gitwrapped'
          ? ['#1db954', '#ff2e93', '#7c3aed', '#facc15'][i % 4]
          : theme.accent;
      fillRoundRect(ctx, 14, 0, 28, 2.5, 1.5, metricBarColor);

      const animValue = reducedMotion
        ? shownMetrics[i].value
        : animateNumericString(shownMetrics[i].value, numP);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `700 ${isPortrait ? 21 : splitHero ? 21 : 26}px ${FONT_SANS}`;
      ctx.fillStyle = theme.text;
      ctx.fillText(truncateText(ctx, animValue, cardW - 28), 14, 15);

      ctx.font = `500 10.5px ${FONT_MONO}`;
      ctx.fillStyle = theme.muted;
      ctx.fillText(
        truncateText(ctx, shownMetrics[i].label.toUpperCase(), cardW - 28),
        14,
        cardH - 24
      );
      ctx.restore();
    }
  }

  // Right framed glass media preview on landscape (16:9 screenshots & 2:1 GitHub OG cards!)
  if (splitHero && heroImg) {
    const imgP = windowSpring(localT, 0.14, 0.56, reducedMotion);
    const imgAlpha = windowProgress(localT, 0.14, 0.4);
    const areaX = padX + textColW + 28;
    const maxFrameW = W - padX - areaX;
    const chromeH = 32;
    const maxVpH = Math.min(350, contentBottom - contentTop - 36 - chromeH);
    const natRatio =
      heroImg.naturalWidth > 0 && heroImg.naturalHeight > 0
        ? heroImg.naturalWidth / heroImg.naturalHeight
        : 16 / 9;
    let frameW = maxFrameW;
    let vpH = Math.round(frameW / natRatio);
    if (vpH > maxVpH) {
      vpH = maxVpH;
      frameW = Math.round(vpH * natRatio);
    }
    const frameH = vpH + chromeH;
    const frameX = areaX + Math.round((maxFrameW - frameW) * 0.5);
    const frameY = Math.round(midY - frameH * 0.5 + (1 - imgP) * 16);
    const scale = lerp(0.96, 1.0, imgP);

    ctx.save();
    ctx.globalAlpha *= imgAlpha;
    ctx.translate(frameX + frameW * 0.5, frameY + frameH * 0.5);
    ctx.scale(scale, scale);
    drawFramedMedia(ctx, heroImg, -frameW * 0.5, -frameH * 0.5, frameW, frameH, {
      theme,
      title: inferMediaTitle(storyboard, scene),
      badge: scene.visual?.screenshotUrl || media.screenshotUrl ? 'LIVE' : 'CARD',
      faviconImg,
      progress: sceneProg,
      reducedMotion,
      anchorTop: true,
      radius: 14,
      chromeHeight: chromeH,
    });
    ctx.restore();
  }
}

// --- Scene Renderer 2: TIMELINE (GitHub ShipLog / ReleaseCast) ---

function renderTimelineScene(ctx, layout, scene, storyboard, theme, localT, dur, mediaMap) {
  const { W, H, isPortrait, padX, contentTop, contentBottom, reducedMotion } = layout;
  const availW = W - padX * 2;
  const v = scene.visual || {};
  const media = storyboard?.media || {};
  const studioId = theme.studioId || resolveStudioId(storyboard);
  const isDayRecap = studioId === 'dayrecap';
  const isReleaseCast = studioId === 'releasecast';
  const isShipLog = studioId === 'shiplog';
  const sceneProg = clamp(localT / Math.max(0.5, dur), 0, 1);

  // Header
  const headP = windowProgress(localT, 0.04, 0.42);
  ctx.save();
  ctx.globalAlpha *= headP;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.font = `700 ${isPortrait ? 30 : 36}px ${FONT_SANS}`;
  ctx.fillStyle = theme.text;
  ctx.fillText(
    truncateText(
      ctx,
      scene.headline || storyboard.title,
      availW - ((isReleaseCast || isShipLog) && !isPortrait ? 170 : 0)
    ),
    padX,
    contentTop + (1 - headP) * 10
  );
  if (scene.body) {
    ctx.font = `400 ${isPortrait ? 16 : 17}px ${FONT_SANS}`;
    ctx.fillStyle = theme.muted;
    ctx.fillText(
      truncateText(ctx, scene.body, availW - (isShipLog && !isPortrait ? 150 : 0)),
      padX,
      contentTop + (isPortrait ? 40 : 46)
    );
  }
  if (isReleaseCast && !isPortrait) {
    const ver = String(v.version || storyboard?.liveData?.raw?.releaseTag || 'LIVE RELEASE').toUpperCase();
    drawPill(ctx, W - padX - 154, contentTop + 4, ver, {
      bg: 'rgba(239, 68, 68, 0.16)',
      border: 'rgba(239, 68, 68, 0.48)',
      color: '#fca5a5',
      dotColor: '#ef4444',
      height: 28,
      padX: 10,
      maxWidth: 154,
    });
  }
  ctx.restore();

  const bodyTop = contentTop + (isPortrait ? 80 : 86);
  const bodyH = contentBottom - bodyTop;
  const defaultClocks = ['09:14', '11:42', '14:32', '17:08', '19:45'];

  // Normalize feed entries — NEVER invent fake +add/-del counts!
  const rawItems =
    v.commits || v.items || v.entries || v.events || v.releases || v.changes || [];
  let items = Array.isArray(rawItems)
    ? rawItems.slice(0, isPortrait ? 5 : 4).map((it, idx) => {
        if (typeof it === 'string') {
          return {
            tag: isReleaseCast ? ['ADDED', 'IMPROVED', 'FIXED', 'BREAKING'][idx % 4] : `0${idx + 1}`,
            title: it,
            author: '',
            when: isDayRecap ? defaultClocks[idx % defaultClocks.length] : '',
            timeLabel: '',
            sha: '',
            avatarUrl: '',
            hasDelta: false,
            add: 0,
            del: 0,
          };
        }
        const rawAdd = it.additions ?? it.add ?? it.plus;
        const rawDel = it.deletions ?? it.del ?? it.minus;
        const hasDelta =
          (typeof rawAdd === 'number' && Number.isFinite(rawAdd)) ||
          (typeof rawDel === 'number' && Number.isFinite(rawDel));
        const rawRailTime = String(it.timeLabel || it.time || it.clock || '').trim();
        const rawWhen = String(it.age || it.when || it.relativeTime || it.date || it.area || rawRailTime || '');
        const rawSha = String(it.sha || '').trim().slice(0, 7);
        return {
          tag: String(it.tag || it.type || it.category || rawSha || `#${idx + 1}`).slice(0, 10),
          title: String(it.message || it.title || it.summary || it.label || 'Shipped update'),
          author: String(it.author || it.user || it.repo || ''),
          when: rawWhen || (isDayRecap ? defaultClocks[idx % defaultClocks.length] : ''),
          timeLabel: rawRailTime,
          sha: rawSha,
          avatarUrl: String(it.avatarUrl || it.authorAvatar || ''),
          hasDelta,
          add: hasDelta ? Math.max(0, Number(rawAdd) || 0) : 0,
          del: hasDelta ? Math.max(0, Number(rawDel) || 0) : 0,
        };
      })
    : [];

  if (!items.length) {
    const bullets = splitBulletsFromBody(scene.body || scene.narration, 4);
    items = (bullets.length ? bullets : [scene.headline || 'Shipped update']).map((b, idx) => ({
      tag: isReleaseCast
        ? ['ADDED', 'IMPROVED', 'FIXED', 'BREAKING'][idx % 4]
        : isDayRecap
          ? ['COMMIT', 'AGENT', 'PUSH', 'SHIP'][idx % 4]
          : ['NEW', 'SHIPPED', 'IMPROVED', 'FIXED'][idx % 4],
      title: b,
      author: storyboard.input || '',
      when: isDayRecap ? defaultClocks[idx % defaultClocks.length] : '',
      sha: isShipLog ? hashCode(b + idx).toString(16).slice(0, 7) : '',
      avatarUrl: '',
      hasDelta: false,
      add: 0,
      del: 0,
    }));
  }

  const metrics = getMetrics(scene, storyboard);

  // Split layout: left = commit/update/standup cards, right = media/breakdown/activity card + stat counters
  const leftW = isPortrait ? availW : Math.round(availW * 0.63);
  const rightX = isPortrait ? padX : padX + leftW + 22;
  const rightW = isPortrait ? availW : availW - leftW - 22;

  // Check if visual.bars carries real labeled breakdown items [{label, value}]
  const labeledBars = Array.isArray(v.bars)
    ? v.bars
        .filter((b) => b && typeof b === 'object' && b.label != null)
        .slice(0, 4)
        .map((b) => ({
          label: String(b.label),
          value: Math.max(0, Number(b.value ?? b.count ?? 0) || 0),
        }))
    : [];

  const sceneImg =
    getMediaImage(mediaMap, v.screenshotUrl) ||
    getMediaImage(mediaMap, v.imageUrl);
  const faviconImg = getMediaImage(mediaMap, media.faviconUrl);

  const rightTopH = isPortrait ? 156 : Math.min(220, Math.round(bodyH * 0.52));
  const heatP = windowProgress(localT, 0.14, 0.52);

  if (sceneImg && !labeledBars.length) {
    ctx.save();
    ctx.globalAlpha *= heatP;
    drawFramedMedia(ctx, sceneImg, rightX, bodyTop, rightW, rightTopH, {
      theme,
      title: inferMediaTitle(storyboard, scene),
      badge: 'LIVE',
      faviconImg,
      progress: sceneProg,
      reducedMotion,
      anchorTop: true,
      radius: 12,
      chromeHeight: 28,
    });
    ctx.restore();
  } else {
    ctx.save();
    ctx.globalAlpha *= heatP;
    fillRoundRect(ctx, rightX, bodyTop, rightW, rightTopH, 12, theme.surface);
    strokeRoundRect(ctx, rightX, bodyTop, rightW, rightTopH, 12, theme.border, 1);
    drawSpecularTopLine(ctx, rightX, bodyTop, rightW, 12, 0.12);
    clipRoundRect(ctx, rightX, bodyTop, rightW, rightTopH, 12);

    if (labeledBars.length) {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `600 11px ${FONT_MONO}`;
      ctx.fillStyle = theme.muted;
      ctx.fillText(isDayRecap ? 'TODAY BREAKDOWN' : 'BREAKDOWN', rightX + 18, bodyTop + 16);

      const maxVal = Math.max(1, ...labeledBars.map((b) => b.value));
      const rowStart = bodyTop + 44;
      const rowH = Math.min(40, Math.floor((rightTopH - 56) / labeledBars.length));
      const barFillP = easeOut(clamp((localT - 0.18) / Math.max(0.7, dur * 0.45), 0, 1));

      for (let i = 0; i < labeledBars.length; i++) {
        const b = labeledBars[i];
        const ry = rowStart + i * rowH;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.font = `500 13px ${FONT_SANS}`;
        ctx.fillStyle = theme.text;
        ctx.fillText(truncateText(ctx, b.label, rightW - 86), rightX + 18, ry);

        ctx.textAlign = 'right';
        ctx.font = `600 12px ${FONT_MONO}`;
        ctx.fillStyle = theme.muted;
        ctx.fillText(String(b.value), rightX + rightW - 18, ry + 1);

        const trackW = rightW - 36;
        const fillW = Math.max(6, (b.value / maxVal) * trackW) * barFillP;
        fillRoundRect(ctx, rightX + 18, ry + 20, trackW, 6, 3, 'rgba(255,255,255,0.06)');
        fillRoundRect(ctx, rightX + 18, ry + 20, fillW, 6, 3, theme.accent);
      }
    } else {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `600 11px ${FONT_MONO}`;
      ctx.fillStyle = theme.muted;
      ctx.fillText(isDayRecap ? 'DAILY PULSE' : 'SHIP ACTIVITY', rightX + 18, bodyTop + 16);

      const cols = isPortrait ? 16 : 12;
      const rows = 5;
      const gridPadX = 18;
      const gridTop = bodyTop + 42;
      const cellGap = 5;
      const cellW = Math.floor((rightW - gridPadX * 2 - cellGap * (cols - 1)) / cols);
      const cellH = Math.min(cellW, Math.floor((rightTopH - 58 - cellGap * (rows - 1)) / rows));
      const seedBase = hashCode(storyboard.input || storyboard.title);
      const wavePos = clamp((localT - 0.12) / Math.max(1.2, dur * 0.55), 0, 1) * cols;
      const heatColor = isDayRecap ? theme.accent : SEMANTIC.green;
      const colors = [
        'rgba(255,255,255,0.05)',
        hexAlpha(heatColor, 0.25),
        hexAlpha(heatColor, 0.48),
        hexAlpha(heatColor, 0.74),
        heatColor,
      ];

      for (let c = 0; c < cols; c++) {
        const colReveal = clamp(wavePos - c + 1, 0, 1);
        for (let r = 0; r < rows; r++) {
          const hVal = ((seedBase + c * 31 + r * 97 + c * r * 13) >>> 0) % 10;
          const level = hVal < 3 ? 0 : hVal < 5 ? 1 : hVal < 8 ? 2 : hVal < 9 ? 3 : 4;
          const cx = rightX + gridPadX + c * (cellW + cellGap);
          const cy = gridTop + r * (cellH + cellGap);
          fillRoundRect(
            ctx,
            cx,
            cy,
            cellW,
            cellH,
            3,
            colReveal > 0.05 ? colors[level] : 'rgba(255,255,255,0.03)'
          );
        }
      }
    }
    ctx.restore();
  }

  // Animated stats panel below breakdown card (strictly clipped, explicit left align)
  const statTop = bodyTop + rightTopH + 14;
  const statMetrics = metrics.slice(0, isPortrait ? 3 : 2);
  if (statMetrics.length) {
    const sGap = 12;
    const sCols = isPortrait ? statMetrics.length : 1;
    const sW = isPortrait ? (rightW - sGap * (sCols - 1)) / sCols : rightW;
    const sH = isPortrait
      ? 78
      : Math.min(92, (contentBottom - statTop - sGap) / Math.max(1, statMetrics.length));
    for (let i = 0; i < statMetrics.length; i++) {
      const sx = isPortrait ? rightX + i * (sW + sGap) : rightX;
      const sy = isPortrait ? statTop : statTop + i * (sH + sGap);
      const sp = windowSpring(localT, 0.28 + i * 0.1, 0.44, reducedMotion);
      const sAlpha = windowProgress(localT, 0.28 + i * 0.1, 0.34);
      ctx.save();
      ctx.globalAlpha *= sAlpha;
      fillRoundRect(ctx, sx, sy + (1 - sp) * 8, sW, sH, 10, theme.surface);
      strokeRoundRect(ctx, sx, sy + (1 - sp) * 8, sW, sH, 10, theme.border, 1);
      drawSpecularTopLine(ctx, sx, sy + (1 - sp) * 8, sW, 10, 0.12);
      clipRoundRect(ctx, sx, sy + (1 - sp) * 8, sW, sH, 10);

      const displayVal = reducedMotion
        ? statMetrics[i].value
        : animateNumericString(
            statMetrics[i].value,
            easeOut(clamp(localT / Math.max(0.8, dur * 0.45), 0, 1))
          );

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `700 ${isPortrait ? 22 : 26}px ${FONT_SANS}`;
      ctx.fillStyle = theme.text;
      ctx.fillText(truncateText(ctx, displayVal, sW - 32), sx + 18, sy + (1 - sp) * 8 + 14);

      ctx.font = `500 11px ${FONT_MONO}`;
      ctx.fillStyle = theme.muted;
      ctx.fillText(
        truncateText(ctx, statMetrics[i].label.toUpperCase(), sW - 32),
        sx + 18,
        sy + (1 - sp) * 8 + sH - 24
      );
      ctx.restore();
    }
  }

  // Commit / Standup Feed Cards (DayRecap vertical timestamped rail + ShipLog SHA/MERGED + ReleaseCast badges)
  const cardsTop = isPortrait ? statTop + 94 : bodyTop;
  const cardsAvailH = contentBottom - cardsTop;
  const cardGap = 12;
  const cardH = Math.min(
    94,
    Math.floor((cardsAvailH - cardGap * (items.length - 1)) / Math.max(1, items.length))
  );

  const railReserve = isDayRecap ? (isPortrait ? 64 : 74) : 0;
  const cardX = padX + railReserve;
  const cardW = leftW - railReserve;
  const activeIdx = Math.floor(
    clamp((localT - 0.15) / Math.max(0.5, dur * 0.72), 0, 0.999) * items.length
  );

  // DayRecap vertical timestamped rail spine
  if (isDayRecap && items.length > 0) {
    const spineX = padX + railReserve - 16;
    const spineTop = cardsTop + cardH * 0.5;
    const spineBottom = cardsTop + (items.length - 1) * (cardH + cardGap) + cardH * 0.5;
    const railReveal = windowProgress(localT, 0.08, 0.52);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(spineX, spineTop);
    ctx.lineTo(spineX, lerp(spineTop, spineBottom, railReveal));
    ctx.stroke();

    const activeY = cardsTop + activeIdx * (cardH + cardGap) + cardH * 0.5;
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(spineX, spineTop);
    ctx.lineTo(spineX, Math.min(lerp(spineTop, spineBottom, railReveal), activeY));
    ctx.stroke();
    ctx.restore();
  }

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const cp = windowSpring(localT, 0.12 + i * 0.11, 0.44, reducedMotion);
    const cAlpha = windowProgress(localT, 0.12 + i * 0.11, 0.34);
    const cy = cardsTop + i * (cardH + cardGap) + (1 - cp) * 14;
    const isActive = activeIdx === i;

    // DayRecap timestamp tick & dot along vertical rail
    if (isDayRecap) {
      const spineX = padX + railReserve - 16;
      const dotY = cy + cardH * 0.5;
      ctx.save();
      ctx.globalAlpha *= cAlpha;
      const clockMatch =
        (it.timeLabel && it.timeLabel.match(/\d{1,2}:\d{2}/)) ||
        (it.when && it.when.match(/\d{1,2}:\d{2}/));
      const timeLabel = clockMatch
        ? clockMatch[0]
        : it.timeLabel
          ? it.timeLabel.slice(0, 7)
          : defaultClocks[i % defaultClocks.length];
      ctx.font = `600 11px ${FONT_MONO}`;
      ctx.fillStyle = isActive ? theme.accent : theme.muted;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillText(timeLabel, spineX - 11, dotY);

      if (isActive) {
        ctx.beginPath();
        ctx.arc(spineX, dotY, 7.5, 0, Math.PI * 2);
        ctx.fillStyle = hexAlpha(theme.accent, 0.22);
        ctx.fill();
      }
      ctx.beginPath();
      ctx.arc(spineX, dotY, isActive ? 4.2 : 3.2, 0, Math.PI * 2);
      ctx.fillStyle = i <= activeIdx ? theme.accent : theme.border;
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha *= cAlpha;
    fillRoundRect(ctx, cardX, cy, cardW, cardH, 10, theme.surface);
    strokeRoundRect(
      ctx,
      cardX,
      cy,
      cardW,
      cardH,
      10,
      isActive ? theme.accentBorder : theme.border,
      isActive ? 1.5 : 1
    );
    drawSpecularTopLine(ctx, cardX, cy, cardW, 10, isActive ? 0.2 : 0.08);
    clipRoundRect(ctx, cardX, cy, cardW, cardH, 10);

    if (isActive) {
      fillRoundRect(ctx, cardX, cy + 10, 3, cardH - 20, 2, theme.accent);
    }

    const avatarImg = getMediaImage(mediaMap, it.avatarUrl);

    let titleX = cardX + 16;
    if (avatarImg && !isReleaseCast) {
      drawCircularAvatar(ctx, avatarImg, cardX + 32, cy + cardH * 0.5, 16, it.author, theme);
      titleX = cardX + 60;
    } else {
      const tagUpper = it.tag.toUpperCase();
      const tagColor =
        tagUpper.includes('BREAK') || tagUpper.includes('HIGH') || tagUpper.includes('RISK') || tagUpper.includes('CRIT')
          ? SEMANTIC.red
          : tagUpper.includes('FIX') || tagUpper.includes('MED') || tagUpper.includes('WARN')
            ? isReleaseCast ? '#60a5fa' : SEMANTIC.amber
            : tagUpper.includes('IMPROV') || tagUpper.includes('AGENT') || tagUpper.includes('MERG')
              ? SEMANTIC.purple
              : tagUpper.includes('ADD') || tagUpper.includes('FEAT') || tagUpper.includes('NEW') || tagUpper.includes('SHIP')
                ? SEMANTIC.green
                : theme.accent;
      const pillLabel = isShipLog && it.sha ? it.sha : it.tag;
      const pillW = drawPill(ctx, cardX + 14, cy + 14, pillLabel, {
        bg: hexAlpha(tagColor, 0.14),
        border: hexAlpha(tagColor, 0.36),
        color: theme.text,
        height: 24,
        padX: 10,
        maxWidth: 104,
      });
      titleX = cardX + 14 + pillW + 14;
    }

    const titleAvailW = Math.max(40, cardX + cardW - titleX - 16);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `600 ${isPortrait ? 15 : 16}px ${FONT_SANS}`;
    ctx.fillStyle = theme.text;
    ctx.fillText(truncateText(ctx, it.title, titleAvailW), titleX, cy + (avatarImg && !isReleaseCast ? cardH * 0.36 : 26));

    // Bottom metadata row: real author + relative age (only prefix '@' on actual handles)
    const metaX = avatarImg && !isReleaseCast ? titleX : cardX + 16;
    const metaY = avatarImg && !isReleaseCast ? cy + cardH * 0.7 : cy + cardH - 22;
    const rawAuthor = it.author.trim();
    const looksLikeHandle = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/.test(rawAuthor);
    const authorLabel = rawAuthor ? (looksLikeHandle ? `@${rawAuthor}` : rawAuthor) : '';
    const metaParts = [authorLabel, isShipLog && it.sha ? it.sha : '', it.when].filter(Boolean);
    const metaText = metaParts.join('  |  ') || it.tag;

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = `500 12px ${FONT_MONO}`;
    ctx.fillStyle = theme.muted;
    const metaMaxW = it.hasDelta ? Math.max(60, cardW - 230) : Math.max(60, cardX + cardW - metaX - 18);
    ctx.fillText(truncateText(ctx, metaText, metaMaxW), metaX, metaY);

    if (it.hasDelta && (it.add > 0 || it.del > 0)) {
      const totalDelta = Math.max(1, it.add + it.del);
      const barMaxW = isPortrait ? 80 : 108;
      const fillRatio = easeOut(clamp((localT - (0.24 + i * 0.12)) / 0.45, 0, 1));
      const gW = Math.max(3, (it.add / totalDelta) * barMaxW) * fillRatio;
      const rW = Math.max(2, (it.del / totalDelta) * barMaxW) * fillRatio;
      const barX = cardX + cardW - barMaxW - 16;
      const barY = metaY - 3;
      fillRoundRect(ctx, barX, barY, barMaxW, 6, 3, 'rgba(255,255,255,0.06)');
      if (it.add > 0) fillRoundRect(ctx, barX, barY, gW, 6, 3, SEMANTIC.green);
      if (it.del > 0) {
        fillRoundRect(
          ctx,
          barX + (it.add > 0 ? gW + 2 : 0),
          barY,
          Math.max(0, Math.min(barMaxW - gW - 2, rW)),
          6,
          3,
          SEMANTIC.red
        );
      }
      ctx.textAlign = 'right';
      ctx.font = `600 11px ${FONT_MONO}`;
      ctx.fillStyle = SEMANTIC.green;
      ctx.fillText(`+${it.add}`, barX - 42, metaY);
      ctx.fillStyle = SEMANTIC.red;
      ctx.fillText(`-${it.del}`, barX - 8, metaY);
    }

    ctx.restore();
  }

  // ShipLog crisp MERGED stamp cleanly placed in open top-right header corner (zero overlap with breakdown bars)
  if (isShipLog && !isPortrait) {
    const stampT = clamp((localT - Math.min(0.95, dur * 0.28)) / 0.34, 0, 1);
    drawStampBadge(
      ctx,
      W - padX - 58,
      contentTop + 26,
      'MERGED',
      SEMANTIC.purple,
      stampT,
      -0.08,
      reducedMotion
    );
  }
}

// --- Scene Renderer 3: DIFF (PRWalk 1:1 Code Diff Window) ---

function renderDiffScene(ctx, layout, scene, storyboard, theme, localT, dur) {
  const { W, H, isPortrait, padX, contentTop, contentBottom } = layout;
  const availW = W - padX * 2;
  const v = scene.visual || {};

  // Header
  const headP = windowProgress(localT, 0.04, 0.4);
  ctx.save();
  ctx.globalAlpha *= headP;
  ctx.font = `700 ${isPortrait ? 30 : 34}px ${FONT_SANS}`;
  ctx.fillStyle = theme.text;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText(truncateText(ctx, scene.headline || 'Pull Request Diff', availW), padX, contentTop);
  ctx.restore();

  const winTop = contentTop + (isPortrait ? 48 : 54);
  const calloutH = isPortrait ? 132 : 0;
  const winH = contentBottom - winTop - (calloutH ? calloutH + 16 : 0);
  const winW = isPortrait ? availW : Math.round(availW * 0.67);

  // Extract diff lines
  let lines = [];
  if (Array.isArray(v.lines) && v.lines.length) {
    lines = v.lines.map((l, idx) => {
      if (typeof l === 'string') {
        const type = l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : 'ctx';
        return { num: idx + 1, type, text: l.replace(/^[+-]\s?/, '') };
      }
      const rawTxt = String(l.text ?? l.code ?? '');
      const inferred =
        l.type ||
        (rawTxt.startsWith('+') ? 'add' : rawTxt.startsWith('-') ? 'del' : 'ctx');
      return {
        num: l.line || l.num || idx + 1,
        type: inferred,
        text: rawTxt.replace(/^[+-]\s/, ''),
      };
    });
  } else if (typeof v.patch === 'string' && v.patch.trim()) {
    lines = v.patch
      .split('\n')
      .filter((l) => !l.startsWith('@@'))
      .slice(0, 12)
      .map((l, idx) => ({
        num: idx + 1,
        type: l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : 'ctx',
        text: l.replace(/^[+-]/, ''),
      }));
  } else if (Array.isArray(v.files) && v.files.length) {
    let ln = 12;
    for (const f of v.files.slice(0, 4)) {
      const fname = typeof f === 'string' ? f : f.filename || f.path || f.name || 'src/index.ts';
      const adds = typeof f === 'object' ? f.additions ?? 12 : 12;
      const dels = typeof f === 'object' ? f.deletions ?? 4 : 4;
      lines.push({ num: ln++, type: 'ctx', text: `// ${fname}` });
      lines.push({ num: ln++, type: 'del', text: `const previous = handleLegacy(${dels});` });
      lines.push({ num: ln++, type: 'add', text: `const verified = handleStrict(${adds}, guard);` });
    }
  } else {
    const bullets = splitBulletsFromBody(scene.body || scene.narration, 4);
    lines = [
      { num: 41, type: 'ctx', text: 'export async function execute(input, ctx) {' },
      { num: 42, type: 'del', text: '  const raw = await legacyHandler(input);' },
      { num: 43, type: 'add', text: '  const validated = assertSchema(input);' },
      { num: 44, type: 'add', text: `  // ${bullets[0] || 'Enforce strict invariant checks'}` },
      { num: 45, type: 'add', text: '  return commitAtomic(validated, ctx);' },
      { num: 46, type: 'ctx', text: '}' },
    ];
  }
  lines = lines.slice(0, isPortrait ? 11 : 10);

  const fileLabel =
    v.file ||
    v.filename ||
    (Array.isArray(v.files) && v.files[0] && (v.files[0].filename || v.files[0].path || v.files[0])) ||
    'src/core/handler.ts';
  const riskLabel = String(v.risk || v.severity || v.perspective || 'DIFF SPOTLIGHT').toUpperCase();
  const isHighRisk = /HIGH|CRIT|AUTH|SQL|SECURITY|WARN/.test(riskLabel);

  const studioId = theme.studioId || resolveStudioId(storyboard);
  const { reducedMotion } = layout;

  // Code diff window (ambient shadow + top specular highlight + crisp unified diff gutter)
  const winP = windowSpring(localT, 0.08, 0.46, reducedMotion);
  const winAlpha = windowProgress(localT, 0.08, 0.34);
  ctx.save();
  ctx.globalAlpha *= winAlpha;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 32;
  ctx.shadowOffsetY = 12;
  fillRoundRect(ctx, padX, winTop + (1 - winP) * 10, winW, winH, 12, '#0d1117');
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  strokeRoundRect(ctx, padX, winTop + (1 - winP) * 10, winW, winH, 12, '#30363d', 1.1);
  drawSpecularTopLine(ctx, padX, winTop + (1 - winP) * 10, winW, 12, 0.16);

  // Top chrome bar
  const barH = 42;
  const barY = winTop + (1 - winP) * 10;
  fillRoundRect(ctx, padX + 1, barY + 1, winW - 2, barH, 11, '#161b22');
  ctx.fillStyle = '#30363d';
  ctx.fillRect(padX, barY + barH, winW, 1);

  // Subtle monochrome window dots
  for (let d = 0; d < 3; d++) {
    ctx.beginPath();
    ctx.arc(padX + 18 + d * 14, barY + barH * 0.5, 4, 0, Math.PI * 2);
    ctx.fillStyle = d === 0 ? 'rgba(255,255,255,0.24)' : 'rgba(255,255,255,0.14)';
    ctx.fill();
  }

  const headerText = studioId === 'vibedrop' ? `$ vibestack check ${fileLabel}` : String(fileLabel);
  ctx.font = `500 13px ${FONT_MONO}`;
  ctx.fillStyle = studioId === 'vibedrop' ? '#6ee7b7' : '#e6edf3';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(truncateText(ctx, headerText, winW - 220), padX + 64, barY + barH * 0.5);

  const badgeText = studioId === 'vibedrop' ? 'INVARIANT OK' : riskLabel;
  drawPill(ctx, padX + winW - 142, barY + 8, badgeText, {
    bg: studioId === 'vibedrop' ? 'rgba(52, 211, 153, 0.16)' : isHighRisk ? SEMANTIC.redSoft : theme.accentTint,
    border: studioId === 'vibedrop' ? 'rgba(52, 211, 153, 0.46)' : isHighRisk ? hexAlpha(SEMANTIC.red, 0.45) : theme.accentBorder,
    color: studioId === 'vibedrop' ? '#6ee7b7' : isHighRisk ? '#ff8b85' : theme.text,
    height: 26,
    padX: 10,
    maxWidth: 130,
  });

  // Render diff rows + smooth spotlight sweep
  const rowTop = winTop + barH + 12;
  const rowH = Math.min(34, Math.floor((winH - barH - 24) / Math.max(1, lines.length)));
  const focusIdx = Math.min(
    lines.length - 1,
    Math.floor(clamp((localT - 0.35) / Math.max(0.8, dur * 0.68), 0, 0.999) * lines.length)
  );
  const sweepY = rowTop + focusIdx * rowH;

  // Calm spotlight highlight band
  const bandP = windowProgress(localT, 0.3, 0.4);
  if (bandP > 0.01) {
    ctx.fillStyle = hexAlpha(theme.accent, 0.08 * bandP);
    ctx.fillRect(padX + 1, sweepY, winW - 2, rowH);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(padX + 1, sweepY, 3, rowH);
  }

  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    const lp = windowProgress(localT, 0.16 + i * 0.055, 0.32);
    const ry = rowTop + i * rowH;
    ctx.save();
    ctx.globalAlpha *= lp;

    if (ln.type === 'add') {
      ctx.fillStyle = SEMANTIC.greenSoft;
      ctx.fillRect(padX + 1, ry, winW - 2, rowH);
      ctx.fillStyle = SEMANTIC.green;
      ctx.fillRect(padX + 1, ry, 3, rowH);
    } else if (ln.type === 'del') {
      ctx.fillStyle = SEMANTIC.redSoft;
      ctx.fillRect(padX + 1, ry, winW - 2, rowH);
      ctx.fillStyle = SEMANTIC.red;
      ctx.fillRect(padX + 1, ry, 3, rowH);
    }

    ctx.font = `500 12px ${FONT_MONO}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#6e7681';
    ctx.fillText(String(ln.num), padX + 42, ry + rowH * 0.5);

    ctx.textAlign = 'center';
    ctx.fillStyle =
      ln.type === 'add' ? SEMANTIC.green : ln.type === 'del' ? SEMANTIC.red : '#6e7681';
    ctx.fillText(ln.type === 'add' ? '+' : ln.type === 'del' ? '-' : ' ', padX + 58, ry + rowH * 0.5);

    ctx.textAlign = 'left';
    ctx.font = `400 13px ${FONT_MONO}`;
    ctx.fillStyle =
      ln.type === 'add' ? '#d2fedb' : ln.type === 'del' ? '#ffd8d6' : '#c9d1d9';
    ctx.fillText(truncateText(ctx, ln.text, winW - 88), padX + 72, ry + rowH * 0.5);
    ctx.restore();
  }
  ctx.restore();

  // Right (or bottom) Risk & Review Callout Panel
  const sideX = isPortrait ? padX : padX + winW + 20;
  const sideY = isPortrait ? winTop + winH + 16 : winTop;
  const sideW = isPortrait ? availW : availW - winW - 20;
  const sideH = isPortrait ? calloutH : winH;
  const callP = windowProgress(localT, 0.36, 0.48);

  ctx.save();
  ctx.globalAlpha *= callP;
  fillRoundRect(ctx, sideX, sideY, sideW, sideH, 12, theme.surface);
  strokeRoundRect(ctx, sideX, sideY, sideW, sideH, 12, theme.border, 1);

  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillStyle = isHighRisk ? SEMANTIC.red : theme.accent;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText('BLAST RADIUS & CALLOUT', sideX + 18, sideY + 18);

  const calloutText = v.callout || scene.body || scene.narration || 'Review critical state paths first.';
  ctx.font = `500 ${isPortrait ? 15 : 17}px ${FONT_SANS}`;
  ctx.fillStyle = theme.text;
  const cLines = wrapLines(ctx, calloutText, sideW - 36, isPortrait ? 3 : 6);
  for (let i = 0; i < cLines.length; i++) {
    ctx.fillText(cLines[i], sideX + 18, sideY + 44 + i * 24);
  }

  if (!isPortrait) {
    const bullets = Array.isArray(v.hotspots) && v.hotspots.length
      ? v.hotspots
      : Array.isArray(v.checks) && v.checks.length
        ? v.checks
        : getMetrics(scene, storyboard).map((m) => `${m.label}: ${m.value}`);
    let by = sideY + 44 + cLines.length * 24 + 22;
    ctx.font = `500 12px ${FONT_MONO}`;
    for (let i = 0; i < Math.min(4, bullets.length); i++) {
      if (by + 28 > sideY + sideH - 12) break;
      const itemText = typeof bullets[i] === 'string' ? bullets[i] : bullets[i].label || String(bullets[i]);
      fillRoundRect(ctx, sideX + 18, by, sideW - 36, 30, 6, 'rgba(255,255,255,0.035)');
      ctx.fillStyle = theme.accent;
      ctx.fillRect(sideX + 18, by + 6, 3, 18);
      ctx.fillStyle = theme.muted;
      ctx.textBaseline = 'middle';
      ctx.fillText(truncateText(ctx, itemText, sideW - 60), sideX + 32, by + 15);
      by += 38;
    }
  }
  ctx.restore();

  // PRWalk crisp APPROVED // LGTM review badge stamp
  if (studioId === 'prwalk') {
    const stampT = clamp((localT - Math.min(1.0, dur * 0.34)) / 0.34, 0, 1);
    const stampLabel = isHighRisk ? 'REVIEW CAREFULLY' : 'APPROVED // LGTM';
    const stampCol = isHighRisk ? SEMANTIC.amber : SEMANTIC.green;
    drawStampBadge(
      ctx,
      isPortrait ? sideX + sideW - 96 : sideX + sideW * 0.5,
      isPortrait ? sideY + sideH - 28 : sideY + sideH - 36,
      stampLabel,
      stampCol,
      stampT,
      -0.08,
      reducedMotion
    );
  }
}

// --- Scene Renderer 4: DIAGRAM (3Blue1Brown / Fireship Vector Flow) ---

function renderDiagramScene(ctx, layout, scene, storyboard, theme, localT, dur) {
  const { W, H, isPortrait, padX, contentTop, contentBottom } = layout;
  const availW = W - padX * 2;
  const v = scene.visual || {};

  // Header
  const headP = windowProgress(localT, 0.04, 0.4);
  ctx.save();
  ctx.globalAlpha *= headP;
  ctx.font = `700 ${isPortrait ? 30 : 36}px ${FONT_SANS}`;
  ctx.fillStyle = theme.text;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText(truncateText(ctx, scene.headline || 'System Architecture', availW), padX, contentTop);
  if (scene.body) {
    ctx.font = `400 16px ${FONT_SANS}`;
    ctx.fillStyle = theme.muted;
    ctx.fillText(truncateText(ctx, scene.body, availW), padX, contentTop + (isPortrait ? 40 : 46));
  }
  ctx.restore();

  const stageTop = contentTop + (isPortrait ? 82 : 84);
  const formula = v.formula || (Array.isArray(v.invariants) && v.invariants[0]) || '';
  const stageBottom = formula ? contentBottom - 62 : contentBottom;
  const stageH = stageBottom - stageTop;

  // Normalize nodes
  const rawNodes = v.nodes || v.steps || v.layers || [];
  let nodes = Array.isArray(rawNodes)
    ? rawNodes.slice(0, 6).map((n, idx) => {
        if (typeof n === 'string') {
          return { id: String(idx), label: n, sub: `STEP 0${idx + 1}` };
        }
        return {
          id: String(n.id ?? idx),
          label: String(n.label || n.title || n.name || `Node ${idx + 1}`),
          sub: String(n.sub || n.subtitle || n.role || n.detail || ''),
          x: typeof n.x === 'number' ? n.x : null,
          y: typeof n.y === 'number' ? n.y : null,
          accent: n.accent || n.color || null,
        };
      })
    : [];

  if (!nodes.length) {
    const derived = splitBulletsFromBody(scene.body || scene.narration, 4);
    const defaults =
      derived.length >= 2
        ? derived
        : ['Input Signal', 'Formal Check', 'State Transition', 'Verified Output'];
    nodes = defaults.map((label, idx) => ({
      id: String(idx),
      label,
      sub: `0${idx + 1}`,
      x: null,
      y: null,
      accent: null,
    }));
  }

  // Compute node geometry cleanly
  const count = nodes.length;
  const nodeW = isPortrait
    ? count <= 3
      ? Math.min(440, availW - 40)
      : Math.min(280, (availW - 26) * 0.5)
    : count <= 3
      ? Math.min(290, (availW - (count - 1) * 64) / count)
      : Math.min(260, (availW - 96) / Math.ceil(count / 2));
  const nodeH = isPortrait ? 84 : 92;

  const positioned = nodes.map((n, idx) => {
    let cx;
    let cy;
    if (n.x !== null && n.y !== null) {
      const nx = n.x > 1 ? n.x / 100 : n.x;
      const ny = n.y > 1 ? n.y / 100 : n.y;
      cx = padX + nodeW * 0.5 + clamp(nx, 0.05, 0.95) * (availW - nodeW);
      cy = stageTop + nodeH * 0.5 + clamp(ny, 0.05, 0.95) * (stageH - nodeH);
    } else if (isPortrait) {
      if (count <= 4) {
        const gapY = (stageH - count * nodeH) / Math.max(1, count + 1);
        cx = W * 0.5;
        cy = stageTop + gapY * (idx + 1) + nodeH * (idx + 0.5);
      } else {
        const cols = 2;
        const rows = Math.ceil(count / 2);
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        cx = padX + (col === 0 ? availW * 0.25 : availW * 0.75);
        cy = stageTop + ((row + 0.5) / rows) * stageH;
      }
    } else if (count <= 3) {
      const span = availW - nodeW;
      cx = padX + nodeW * 0.5 + (count === 1 ? span * 0.5 : (idx / (count - 1)) * span);
      cy = stageTop + stageH * 0.5;
    } else {
      const topCount = Math.ceil(count / 2);
      const isTop = idx < topCount;
      const rowCount = isTop ? topCount : count - topCount;
      const col = isTop ? idx : idx - topCount;
      const span = availW - nodeW - 40;
      cx =
        padX +
        20 +
        nodeW * 0.5 +
        (rowCount === 1 ? span * 0.5 : (col / (rowCount - 1)) * span);
      cy = stageTop + stageH * (isTop ? 0.28 : 0.74);
    }
    return { ...n, cx, cy, x: cx - nodeW * 0.5, y: cy - nodeH * 0.5, w: nodeW, h: nodeH };
  });

  // Resolve edges (use provided edges or sequential chain)
  const idMap = new Map(positioned.map((n, idx) => [n.id, idx]));
  let edges = [];
  if (Array.isArray(v.edges) && v.edges.length) {
    for (const e of v.edges) {
      const aIdx = idMap.has(String(e.from)) ? idMap.get(String(e.from)) : Number(e.from);
      const bIdx = idMap.has(String(e.to)) ? idMap.get(String(e.to)) : Number(e.to);
      if (positioned[aIdx] && positioned[bIdx] && aIdx !== bIdx) {
        edges.push({ from: aIdx, to: bIdx, label: e.label || '' });
      }
    }
  }
  if (!edges.length) {
    for (let i = 0; i < positioned.length - 1; i++) {
      edges.push({ from: i, to: i + 1, label: '' });
    }
  }

  const activeNodeIdx = Math.min(
    positioned.length - 1,
    Math.floor(clamp((localT - 0.15) / Math.max(0.7, dur * 0.78), 0, 0.999) * positioned.length)
  );

  // Draw animated edges first
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i];
    const a = positioned[e.from];
    const b = positioned[e.to];
    const ep = windowProgress(localT, 0.24 + i * 0.16, 0.46);
    const angle = Math.atan2(b.cy - a.cy, b.cx - a.cx);
    const sx = a.cx + Math.cos(angle) * (a.w * 0.48);
    const sy = a.cy + Math.sin(angle) * (a.h * 0.48);
    const ex = b.cx - Math.cos(angle) * (b.w * 0.52);
    const ey = b.cy - Math.sin(angle) * (b.h * 0.52);

    const isHighlighted = e.from <= activeNodeIdx && e.to <= activeNodeIdx + 1;
    drawArrowCurve(
      ctx,
      sx,
      sy,
      ex,
      ey,
      isHighlighted ? theme.accent : hexAlpha(theme.muted, 0.45),
      ep,
      isHighlighted ? 2.2 : 1.5
    );
  }

  // Draw nodes with calm active pulse ring
  for (let i = 0; i < positioned.length; i++) {
    const n = positioned[i];
    const np = windowProgress(localT, 0.12 + i * 0.12, 0.42);
    const active = i === activeNodeIdx;
    const pulse = active ? 0.5 + 0.5 * Math.sin(localT * 4.5) : 0;
    const nodeAccent = n.accent || theme.accent;

    ctx.save();
    ctx.globalAlpha *= np;
    const dy = (1 - np) * 12;

    if (active) {
      strokeRoundRect(
        ctx,
        n.x - 5,
        n.y + dy - 5,
        n.w + 10,
        n.h + 10,
        15,
        hexAlpha(nodeAccent, 0.25 + 0.22 * pulse),
        2
      );
    }

    fillRoundRect(ctx, n.x, n.y + dy, n.w, n.h, 12, theme.surface);
    strokeRoundRect(
      ctx,
      n.x,
      n.y + dy,
      n.w,
      n.h,
      12,
      active ? nodeAccent : theme.border,
      active ? 1.8 : 1
    );

    // Index badge
    const badgeText = `0${i + 1}`;
    fillRoundRect(
      ctx,
      n.x + 14,
      n.y + dy + 14,
      30,
      22,
      6,
      active ? nodeAccent : hexAlpha(nodeAccent, 0.14)
    );
    ctx.font = `700 11px ${FONT_MONO}`;
    ctx.fillStyle = active ? (isLightHex(nodeAccent) ? '#0b0c0f' : '#ffffff') : theme.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, n.x + 29, n.y + dy + 25.5);

    // Node label + subtitle
    ctx.textAlign = 'left';
    ctx.font = `600 16px ${FONT_SANS}`;
    ctx.fillStyle = theme.text;
    ctx.fillText(truncateText(ctx, n.label, n.w - 64), n.x + 54, n.y + dy + 25.5);

    if (n.sub) {
      ctx.font = `400 12px ${FONT_MONO}`;
      ctx.fillStyle = theme.muted;
      ctx.fillText(truncateText(ctx, n.sub, n.w - 28), n.x + 14, n.y + dy + n.h - 22);
    }
    ctx.restore();
  }

  // Formula / Invariant pill
  if (formula) {
    const fp = windowProgress(localT, 0.55, 0.45);
    ctx.save();
    ctx.globalAlpha *= fp;
    const fW = Math.min(availW, 760);
    const fx = (W - fW) * 0.5;
    const fy = stageBottom + 10;
    fillRoundRect(ctx, fx, fy, fW, 44, 8, theme.surface);
    strokeRoundRect(ctx, fx, fy, fW, 44, 8, theme.accentBorder, 1);
    ctx.font = `500 14px ${FONT_MONO}`;
    ctx.fillStyle = theme.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateText(ctx, String(formula), fW - 32), W * 0.5, fy + 22.5);
    ctx.restore();
  }
}

// --- Scene Renderer 5: ROAST (Real Live Website Screenshot + DevTools Score Ring) ---

function renderRoastScene(ctx, layout, scene, storyboard, theme, localT, dur, mediaMap) {
  const { W, H, isPortrait, padX, contentTop, contentBottom, reducedMotion } = layout;
  const availW = W - padX * 2;
  const v = scene.visual || {};
  const media = storyboard?.media || {};
  const studioId = theme.studioId || resolveStudioId(storyboard);
  const sceneProg = clamp(localT / Math.max(0.5, dur), 0, 1);

  const targetUrl = String(v.url || storyboard.input || 'https://example.com');
  const isDemoMode = String(v.mode || '').toLowerCase() === 'demo' || studioId === 'launchcut';
  const rawScore = Number(v.score ?? v.auditScore ?? 58);
  const targetScore = clamp(Number.isFinite(rawScore) ? rawScore : 58, 0, 100);
  const scoreColor =
    targetScore >= 80 ? SEMANTIC.green : targetScore >= 50 ? SEMANTIC.amber : SEMANTIC.red;

  const liveImg =
    getMediaImage(mediaMap, v.screenshotUrl) ||
    getMediaImage(mediaMap, v.imageUrl) ||
    getMediaImage(mediaMap, media.screenshotUrl) ||
    getMediaImage(mediaMap, media.heroImageUrl);
  const faviconImg = getMediaImage(mediaMap, media.faviconUrl);

  // Parse callouts cleanly
  const rawIssues = v.callouts || v.issues || v.findings || [];
  const parsedIssues = (Array.isArray(rawIssues) && rawIssues.length
    ? rawIssues.map((it) => {
        if (typeof it === 'string') return { label: 'NOTE', tag: it, sev: isDemoMode ? 'green' : 'red', fix: '' };
        const label = String(it.label || it.title || it.issue || 'NOTE').toUpperCase();
        const detail = it.detail ? `${label}: ${it.detail}` : label;
        const rawSev = String(it.severity || it.sev || (isDemoMode ? 'ok' : 'red')).toLowerCase();
        const sev =
          rawSev === 'ok' || rawSev === 'pass' || rawSev === 'good'
            ? 'green'
            : rawSev === 'warn' || rawSev === 'med' || rawSev === 'medium' || rawSev === 'amber'
              ? 'amber'
              : 'red';
        return { label, tag: detail, sev, fix: it.fix || '' };
      })
    : splitBulletsFromBody(scene.body, 3).map((b) => ({
        label: isDemoMode ? 'FEATURE' : 'AUDIT',
        tag: b,
        sev: isDemoMode ? 'green' : 'red',
        fix: '',
      }))
  ).slice(0, 3);
  if (!parsedIssues.length) {
    parsedIssues.push(
      { label: 'HEADLINE', tag: 'Sharpen value proposition in 6 words', sev: 'red', fix: '' },
      { label: 'CTA', tag: 'Reduce first-click friction', sev: 'amber', fix: '' }
    );
  }

  // Browser frame dimensions
  const browserW = isPortrait ? availW : Math.round(availW * 0.64);
  const browserH = isPortrait
    ? Math.round((contentBottom - contentTop) * 0.54)
    : contentBottom - contentTop;
  const browserX = padX;
  const browserY = contentTop;

  const winP = windowSpring(localT, 0.04, 0.44, reducedMotion);
  const winAlpha = windowProgress(localT, 0.04, 0.34);
  const winDy = (1 - winP) * 10;
  ctx.save();
  ctx.globalAlpha *= winAlpha;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.56)';
  ctx.shadowBlur = 38;
  ctx.shadowOffsetY = 14;
  fillRoundRect(ctx, browserX, browserY + winDy, browserW, browserH, 14, isDemoMode ? '#0b0c10' : '#141518');
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.save();
  clipRoundRect(ctx, browserX, browserY + winDy, browserW, browserH, 14);

  // Browser top bar + URL bar
  const topBarH = 40;
  const barY = browserY + winDy;
  const barGrad = ctx.createLinearGradient(browserX, barY, browserX, barY + topBarH);
  barGrad.addColorStop(0, isDemoMode ? '#181a22' : '#212229');
  barGrad.addColorStop(1, isDemoMode ? '#111318' : '#18191e');
  ctx.fillStyle = barGrad;
  ctx.fillRect(browserX, barY, browserW, topBarH);
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.fillRect(browserX, barY + topBarH, browserW, 1);

  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(browserX + 18 + i * 13, barY + topBarH * 0.5, 3.8, 0, Math.PI * 2);
    ctx.fillStyle = i === 0 ? 'rgba(255,255,255,0.26)' : 'rgba(255,255,255,0.15)';
    ctx.fill();
  }

  const badgeLabel = isDemoMode ? 'LIVE' : 'AUDIT';
  const badgeCol = isDemoMode ? SEMANTIC.green : SEMANTIC.red;
  const urlBarX = browserX + 60;
  const urlBarW = browserW - 142;
  fillRoundRect(ctx, urlBarX, barY + 7, urlBarW, 26, 6, 'rgba(7, 8, 12, 0.58)');
  strokeRoundRect(ctx, urlBarX, barY + 7, urlBarW, 26, 6, 'rgba(255,255,255,0.07)', 1);
  let urlTextX = urlBarX + 10;
  if (faviconImg) {
    ctx.drawImage(faviconImg, urlTextX, barY + 12, 16, 16);
    urlTextX += 22;
  }
  ctx.font = `500 12px ${FONT_MONO}`;
  ctx.fillStyle = '#aeb6c4';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillText(truncateText(ctx, targetUrl, urlBarX + urlBarW - urlTextX - 10), urlTextX, barY + 20.5);

  drawPill(ctx, browserX + browserW - 72, barY + 8, badgeLabel, {
    bg: hexAlpha(badgeCol, 0.16),
    border: hexAlpha(badgeCol, 0.45),
    color: isDemoMode ? '#7ee787' : '#ff908a',
    height: 24,
    padX: 10,
    maxWidth: 60,
  });

  // Viewport content: REAL live website screenshot with Ken Burns micro-zoom + scroll drift
  const vpX = browserX;
  const vpY = barY + topBarH + 1;
  const vpW = browserW;
  const vpH = browserH - topBarH - 1;

  if (liveImg) {
    drawCoverImage(ctx, liveImg, vpX, vpY, vpW, vpH, 0, true, {
      progress: sceneProg,
      zoomFrom: 1.0,
      zoomTo: 1.055,
      panY: 0.28,
      reducedMotion,
    });

    // Recessed top edge shadow so bright pages sit smoothly in dark glass frame
    const topRecess = ctx.createLinearGradient(vpX, vpY, vpX, vpY + 16);
    topRecess.addColorStop(0, 'rgba(0, 0, 0, 0.25)');
    topRecess.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = topRecess;
    ctx.fillRect(vpX, vpY, vpW, 16);

    // Subtle bottom scrim so floating inspection chips stay 100% legible without cluttering the screenshot
    const scrimH = Math.min(138, vpH * 0.42);
    const scrim = ctx.createLinearGradient(0, vpY + vpH - scrimH, 0, vpY + vpH);
    scrim.addColorStop(0, 'rgba(9, 10, 14, 0)');
    scrim.addColorStop(0.45, 'rgba(9, 10, 14, 0.76)');
    scrim.addColorStop(1, 'rgba(9, 10, 14, 0.94)');
    ctx.fillStyle = scrim;
    ctx.fillRect(vpX, vpY + vpH - scrimH, vpW, scrimH);

    // Crisp non-overlapping red-pen / feature callout strip cleanly docked at bottom of capture
    const shownChips = parsedIssues.slice(0, 2);
    let cy = vpY + vpH - shownChips.length * 36 - 12;
    for (let i = 0; i < shownChips.length; i++) {
      const it = shownChips[i];
      const bp = windowSpring(localT, 0.24 + i * 0.16, 0.38, reducedMotion);
      const bAlpha = windowProgress(localT, 0.24 + i * 0.16, 0.28);
      if (bAlpha <= 0.01) continue;
      const col = it.sev === 'green' ? SEMANTIC.green : it.sev === 'amber' ? SEMANTIC.amber : SEMANTIC.red;
      ctx.save();
      ctx.globalAlpha *= bAlpha;
      const dx = (1 - bp) * -10;
      fillRoundRect(ctx, vpX + 14 + dx, cy, vpW - 28, 30, 7, 'rgba(11, 13, 18, 0.92)');
      strokeRoundRect(ctx, vpX + 14 + dx, cy, vpW - 28, 30, 7, hexAlpha(col, 0.6), 1);
      fillRoundRect(ctx, vpX + 14 + dx, cy + 5, 3, 20, 2, col);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `600 12px ${FONT_MONO}`;
      ctx.fillStyle = '#f4f5f7';
      ctx.fillText(truncateText(ctx, it.tag, vpW - 58), vpX + 26 + dx, cy + 15.5);
      ctx.restore();
      cy += 36;
    }
  } else {
    // Clean minimalist fallback page preview when offline/screenshot unavailable
    const padVp = 24;
    const innerX = vpX + padVp;
    const innerY = vpY + padVp;
    const innerW = vpW - padVp * 2;

    const heroCopy = v.originalH1 || v.siteTitle || v.h1 || scene.headline || storyboard.title;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `700 ${isPortrait ? 22 : 26}px ${FONT_SANS}`;
    ctx.fillStyle = '#eceef2';
    const h1Lines = wrapLines(ctx, heroCopy, innerW, 2);
    for (let i = 0; i < h1Lines.length; i++) {
      ctx.fillText(h1Lines[i], innerX, innerY + i * 32);
    }

    let cy = innerY + h1Lines.length * 32 + 24;
    for (let i = 0; i < parsedIssues.length; i++) {
      const it = parsedIssues[i];
      if (cy + 46 > vpY + vpH - 12) break;
      const bp = windowProgress(localT, 0.2 + i * 0.16, 0.36);
      const col = it.sev === 'green' ? SEMANTIC.green : it.sev === 'amber' ? SEMANTIC.amber : SEMANTIC.red;
      ctx.save();
      ctx.globalAlpha *= bp;
      fillRoundRect(ctx, innerX, cy, innerW, 42, 8, hexAlpha(col, 0.1));
      strokeRoundRect(ctx, innerX, cy, innerW, 42, 8, hexAlpha(col, 0.45), 1);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `500 13px ${FONT_SANS}`;
      ctx.fillStyle = '#f4f5f7';
      ctx.fillText(truncateText(ctx, it.tag, innerW - 28), innerX + 14, cy + 21);
      ctx.restore();
      cy += 52;
    }
  }
  ctx.restore();

  // Outer high-contrast glass bezel + gleaming Keynote top light sheen
  strokeRoundRect(
    ctx,
    browserX,
    browserY + winDy,
    browserW,
    browserH,
    14,
    isDemoMode ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.13)',
    1.2
  );
  drawSpecularTopLine(ctx, browserX, browserY + winDy, browserW, 14, isDemoMode ? 0.3 : 0.18);
  ctx.restore();

  // Right (or bottom) Score Ring + Key Fix / Takeaway Card (strictly clipped)
  const sideX = isPortrait ? padX : browserX + browserW + 20;
  const sideY = isPortrait ? browserY + browserH + 18 : browserY;
  const sideW = isPortrait ? availW : availW - browserW - 20;
  const sideH = isPortrait ? contentBottom - sideY : browserH;

  const gaugeP = windowProgress(localT, 0.16, 0.5);
  ctx.save();
  ctx.globalAlpha *= gaugeP;
  fillRoundRect(ctx, sideX, sideY, sideW, sideH, 14, theme.surface);
  strokeRoundRect(ctx, sideX, sideY, sideW, sideH, 14, theme.border, 1.1);
  drawSpecularTopLine(ctx, sideX, sideY, sideW, 14, 0.15);
  clipRoundRect(ctx, sideX, sideY, sideW, sideH, 14);

  // Score Ring with subtle radial glow
  const ringR = isPortrait ? 46 : 56;
  const ringCx = isPortrait ? sideX + 70 : sideX + sideW * 0.5;
  const ringCy = isPortrait ? sideY + 72 : sideY + 90;
  const animScore = targetScore * easeOut(clamp((localT - 0.12) / Math.max(0.8, dur * 0.4), 0, 1));

  const ringAura = ctx.createRadialGradient(ringCx, ringCy, ringR * 0.4, ringCx, ringCy, ringR * 1.45);
  ringAura.addColorStop(0, hexAlpha(scoreColor, 0.14));
  ringAura.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = ringAura;
  ctx.beginPath();
  ctx.arc(ringCx, ringCy, ringR * 1.45, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.arc(ringCx, ringCy, ringR, 0, Math.PI * 2);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)';
  ctx.lineWidth = 8;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(
    ringCx,
    ringCy,
    ringR,
    -Math.PI / 2,
    -Math.PI / 2 + (Math.PI * 2 * animScore) / 100
  );
  ctx.strokeStyle = scoreColor;
  ctx.lineWidth = 8;
  ctx.lineCap = 'round';
  ctx.stroke();

  ctx.font = `700 ${isPortrait ? 26 : 34}px ${FONT_SANS}`;
  ctx.fillStyle = theme.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(Math.round(animScore)), ringCx, ringCy - 4);
  ctx.font = `600 10px ${FONT_MONO}`;
  ctx.fillStyle = theme.muted;
  ctx.fillText('/ 100', ringCx, ringCy + 20);

  // Fix / Highlight Callout
  const fixX = isPortrait ? sideX + 138 : sideX + 20;
  const fixY = isPortrait ? sideY + 22 : ringCy + ringR + 28;
  const fixW = isPortrait ? sideW - 156 : sideW - 40;
  const fixP = windowProgress(localT, 0.36, 0.42);

  ctx.save();
  ctx.globalAlpha *= fixP;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillStyle = isDemoMode ? theme.accent : SEMANTIC.green;
  ctx.fillText(isDemoMode ? 'HIGHLIGHT' : 'THE FIX', fixX, fixY);

  const firstFix = parsedIssues.find((it) => it.fix)?.fix || '';
  const fixText =
    v.rewrite ||
    v.after ||
    v.fix ||
    firstFix ||
    scene.body ||
    'Lead with concrete product proof in under 8 words.';
  ctx.font = `600 ${isPortrait ? 15 : 17}px ${FONT_SANS}`;
  ctx.fillStyle = theme.text;
  const fLines = wrapLines(ctx, String(fixText), fixW, isPortrait ? 3 : 4);
  for (let i = 0; i < fLines.length; i++) {
    ctx.fillText(fLines[i], fixX, fixY + 24 + i * 24);
  }
  ctx.restore();
  ctx.restore();

  // RoastPage brutal severity stamp (COOKED / CRITICAL / SHIP BLOCKED / SHIP READY)
  if (!isDemoMode) {
    const stampLabel =
      v.verdict ||
      (targetScore < 50 ? 'COOKED' : targetScore < 68 ? 'SHIP BLOCKED' : targetScore < 80 ? 'CRITICAL' : 'SHIP READY');
    const stampCol = targetScore < 68 ? SEMANTIC.red : targetScore < 80 ? SEMANTIC.amber : SEMANTIC.green;
    const stampT = clamp((localT - Math.min(0.95, dur * 0.3)) / 0.34, 0, 1);
    drawStampBadge(
      ctx,
      isPortrait ? sideX + sideW - 86 : sideX + sideW * 0.5,
      isPortrait ? sideY + sideH - 28 : sideY + sideH - 36,
      stampLabel,
      stampCol,
      stampT,
      -0.1,
      reducedMotion
    );
  }
}

// --- Scene Renderer 6: RECEIPT (GitWrapped Thermal Paper Receipt) ---

function drawSerratedEdge(ctx, x, y, w, teeth, amp, direction) {
  const step = w / teeth;
  ctx.beginPath();
  ctx.moveTo(x, y);
  for (let i = 0; i < teeth; i++) {
    ctx.lineTo(x + (i + 0.5) * step, y + amp * direction);
    ctx.lineTo(x + (i + 1) * step, y);
  }
  ctx.lineTo(x + w, y - amp * direction);
  ctx.lineTo(x, y - amp * direction);
  ctx.closePath();
}

function renderReceiptScene(ctx, layout, scene, storyboard, theme, localT, dur, mediaMap) {
  const { W, H, isPortrait, padX, contentTop, contentBottom, reducedMotion } = layout;
  const v = scene.visual || {};
  const studioId = theme.studioId || resolveStudioId(storyboard);
  const avatarImg =
    getMediaImage(mediaMap, v.avatarUrl) ||
    getMediaImage(mediaMap, storyboard?.media?.avatarUrl);

  // Spotify Wrapped kinetic poster energy: massive oversized stat flank on 16:9 alongside crisp thermal receipt
  const showWrappedFlank = studioId === 'gitwrapped' && !isPortrait;
  const paperW = isPortrait ? Math.min(540, W - padX * 2) : showWrappedFlank ? 490 : 520;
  const paperH = Math.min(contentBottom - contentTop - 16, isPortrait ? 860 : 510);
  const paperX = showWrappedFlank ? W - padX - paperW - 10 : Math.round((W - paperW) * 0.5);
  const printSlide = (1 - windowSpring(localT, 0.04, 0.54, reducedMotion)) * 34;
  const paperY = Math.round((contentTop + contentBottom - paperH) * 0.5 + printSlide);

  if (showWrappedFlank) {
    const flankX = padX;
    const flankW = paperX - padX - 34;
    const flankMidY = (contentTop + contentBottom) * 0.5;
    const slamP = windowSpring(localT, 0.08, 0.48, reducedMotion);
    const slamAlpha = windowProgress(localT, 0.08, 0.32);
    const metrics = getMetrics(scene, storyboard);
    const heroStat = v.heroStat || metrics[0]?.value || 'TOP 0.1%';
    const heroLabel = v.heroStatLabel || metrics[0]?.label || 'NIGHT OWL RANK';

    ctx.save();
    ctx.globalAlpha *= slamAlpha;
    const dx = (1 - slamP) * -22;

    drawPill(ctx, flankX + dx, flankMidY - 148, 'WRAPPED EDITION', {
      bg: 'rgba(29, 185, 84, 0.18)',
      border: 'rgba(29, 185, 84, 0.52)',
      color: '#4ade80',
      dotColor: '#1db954',
      height: 28,
      padX: 12,
      maxWidth: flankW,
    });

    // Massive oversized Spotify Wrapped stat slam
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = `800 84px ${FONT_SANS}`;
    ctx.fillStyle = '#fafafa';
    ctx.fillText(truncateText(ctx, String(heroStat).toUpperCase(), flankW), flankX + dx, flankMidY - 106);

    // Tri-color Wrapped graphic accent bars
    const barW = Math.min(flankW - 20, 260) * slamP;
    fillRoundRect(ctx, flankX + dx, flankMidY - 8, barW * 0.42, 6, 3, '#1db954');
    fillRoundRect(ctx, flankX + dx + barW * 0.45, flankMidY - 8, barW * 0.3, 6, 3, '#ff2e93');
    fillRoundRect(ctx, flankX + dx + barW * 0.78, flankMidY - 8, barW * 0.22, 6, 3, '#7c3aed');

    ctx.font = `700 13px ${FONT_MONO}`;
    ctx.fillStyle = '#ff8ec7';
    ctx.fillText(truncateText(ctx, String(heroLabel).toUpperCase(), flankW), flankX + dx, flankMidY + 12);

    const subText = scene.headline || storyboard.title || 'Certified late-night shipper';
    ctx.font = `600 22px ${FONT_SANS}`;
    ctx.fillStyle = '#e4e4e7';
    const subLines = wrapLines(ctx, subText, flankW, 3);
    for (let i = 0; i < subLines.length; i++) {
      ctx.fillText(subLines[i], flankX + dx, flankMidY + 42 + i * 30);
    }
    ctx.restore();
  }

  ctx.save();
  ctx.globalAlpha *= windowProgress(localT, 0.02, 0.35);

  // Soft studio drop shadow
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 36;
  ctx.shadowOffsetY = 16;
  ctx.fillStyle = '#f4f3ee';
  ctx.fillRect(paperX, paperY + 8, paperW, paperH - 16);
  ctx.shadowColor = 'transparent';

  // Serrated top & bottom thermal paper edges
  ctx.fillStyle = '#f4f3ee';
  drawSerratedEdge(ctx, paperX, paperY + 8, paperW, 34, 6, -1);
  ctx.fill();
  drawSerratedEdge(ctx, paperX, paperY + paperH - 8, paperW, 34, 6, 1);
  ctx.fill();

  const ink = '#121316';
  const inkMuted = '#595d67';
  const inkRed = '#c92a2a';
  const innerX = paperX + 28;
  const innerW = paperW - 56;
  let y = paperY + 24;

  // Receipt header with optional real GitHub avatar
  if (avatarImg && isPortrait) {
    drawCircularAvatar(ctx, avatarImg, paperX + paperW * 0.5, y + 22, 22, storyboard.input, {
      surface: '#e6e4dc',
      text: ink,
    });
    y += 54;
  } else if (avatarImg) {
    drawCircularAvatar(ctx, avatarImg, innerX + 18, y + 18, 18, storyboard.input, {
      surface: '#e6e4dc',
      text: ink,
    });
  }
  ctx.fillStyle = ink;
  ctx.font = `700 18px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('GITWRAPPED RECEIPT', paperX + paperW * 0.5, y);
  y += 24;

  const subject = String(v.handle || v.user || v.username || storyboard.input || 'developer');
  ctx.font = `500 12px ${FONT_MONO}`;
  ctx.fillStyle = inkMuted;
  ctx.fillText(
    truncateText(ctx, `SUBJECT: ${subject.toUpperCase()}  |  LIVE AUDIT`, innerW),
    paperX + paperW * 0.5,
    y
  );
  y += 22;

  // Dashed divider
  ctx.strokeStyle = '#c8c6be';
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(innerX, y);
  ctx.lineTo(innerX + innerW, y);
  ctx.stroke();
  ctx.setLineDash([]);
  y += 16;

  // Itemized receipt lines
  const rawRows = v.items || v.lineItems || v.stats || getMetrics(scene, storyboard);
  const rows = (Array.isArray(rawRows) ? rawRows : [])
    .slice(0, isPortrait ? 6 : 4)
    .map((r) => ({
      label: String(r.label || r.name || 'STAT').toUpperCase(),
      value: String(r.value ?? r.count ?? '--'),
    }));
  if (!rows.length) {
    rows.push(
      { label: 'TOTAL COMMITS', value: '142' },
      { label: '00:00-05:00 HOURS', value: '38%' },
      { label: 'TOP CLICHE', value: '"fix"' }
    );
  }

  ctx.font = `600 13px ${FONT_MONO}`;
  for (let i = 0; i < rows.length; i++) {
    const rp = windowProgress(localT, 0.14 + i * 0.08, 0.32);
    ctx.save();
    ctx.globalAlpha *= rp;
    ctx.textAlign = 'left';
    ctx.fillStyle = ink;
    ctx.fillText(truncateText(ctx, rows[i].label, innerW * 0.62), innerX, y);
    ctx.textAlign = 'right';
    ctx.fillText(truncateText(ctx, rows[i].value, innerW * 0.36), innerX + innerW, y);
    ctx.restore();
    y += 24;
  }

  // 24-Hour Commit Sparkline (highlighting 00:00 - 05:00 goblin hours!)
  y += 10;
  ctx.textAlign = 'left';
  ctx.font = `700 11px ${FONT_MONO}`;
  ctx.fillStyle = inkMuted;
  ctx.fillText('24H COMMIT CLOCK (00-05H GOBLIN ZONE)', innerX, y);
  y += 18;

  let hours = Array.isArray(v.hours || v.hourHistogram || v.commitHours)
    ? (v.hours || v.hourHistogram || v.commitHours).slice(0, 24).map((n) => Math.max(0, Number(n) || 0))
    : null;
  if (!hours || hours.length < 24) {
    const seed = hashCode(subject);
    hours = Array.from({ length: 24 }, (_, h) => {
      const goblinBoost = h <= 4 ? 7 : h >= 14 && h <= 22 ? 6 : 2;
      return ((seed + h * 47) % 6) + goblinBoost;
    });
  }
  const maxH = Math.max(1, ...hours);
  const sparkH = isPortrait ? 92 : 68;
  const barGap = 4;
  const barW = (innerW - barGap * 23) / 24;
  const sparkReveal = windowProgress(localT, 0.25, 0.55);

  for (let h = 0; h < 24; h++) {
    const isGoblin = h >= 0 && h <= 5;
    const bh = Math.max(4, (hours[h] / maxH) * sparkH * sparkReveal);
    const bx = innerX + h * (barW + barGap);
    const by = y + sparkH - bh;
    ctx.fillStyle = isGoblin ? inkRed : '#22242a';
    ctx.fillRect(bx, by, barW, bh);
  }
  y += sparkH + 6;
  ctx.font = `500 10px ${FONT_MONO}`;
  ctx.fillStyle = inkRed;
  ctx.textAlign = 'left';
  ctx.fillText('00:00', innerX, y);
  ctx.fillStyle = inkMuted;
  ctx.textAlign = 'center';
  ctx.fillText('12:00', innerX + innerW * 0.5, y);
  ctx.textAlign = 'right';
  ctx.fillText('23:00', innerX + innerW, y);
  y += 22;

  // Top Languages Bar
  const rawLangs = Array.isArray(v.languages) && v.languages.length
    ? v.languages
    : [
        { name: 'TypeScript', pct: 48 },
        { name: 'JavaScript', pct: 31 },
        { name: 'Other', pct: 21 },
      ];
  const langs = rawLangs.slice(0, 4).map((l, idx) =>
    typeof l === 'string'
      ? { name: l, pct: Math.round(100 / Math.min(4, rawLangs.length)) }
      : { name: String(l.name || l.lang || `Lang ${idx + 1}`), pct: Number(l.pct ?? l.share ?? l.percent ?? 25) }
  );
  const totalPct = Math.max(1, langs.reduce((a, b) => a + Math.max(1, b.pct), 0));
  const shades = ['#121316', '#4a4e57', '#868b96', '#b8bcc4'];
  let lx = innerX;
  const langReveal = windowProgress(localT, 0.36, 0.45);
  for (let i = 0; i < langs.length; i++) {
    const sw = (Math.max(1, langs[i].pct) / totalPct) * innerW * langReveal;
    ctx.fillStyle = shades[i % shades.length];
    ctx.fillRect(lx, y, Math.max(2, sw - 2), 10);
    lx += sw;
  }
  y += 16;
  ctx.font = `500 11px ${FONT_MONO}`;
  ctx.fillStyle = inkMuted;
  ctx.textAlign = 'left';
  ctx.fillText(
    truncateText(
      ctx,
      langs.map((l) => `${l.name} ${Math.round(l.pct)}%`).join('  /  '),
      innerW
    ),
    innerX,
    y
  );

  // Barcode at bottom of receipt
  const barTop = paperY + paperH - 54;
  const bSeed = hashCode(subject + storyboard.title);
  ctx.fillStyle = ink;
  for (let i = 0; i < 42; i++) {
    const w = ((bSeed + i * 19) % 3) + 1;
    const bx = innerX + (i / 42) * innerW;
    if ((bSeed + i * 7) % 4 !== 0) {
      ctx.fillRect(bx, barTop, w, 24);
    }
  }

  // Angled Ink Verdict Stamp landing smoothly
  const stampText = String(v.stamp || v.verdict || scene.kicker || 'CERTIFIED 3AM SHIPPER').toUpperCase();
  const stampT = clamp((localT - Math.min(1.1, dur * 0.36)) / 0.32, 0, 1);
  if (stampT > 0.01) {
    const sp = easeOut(stampT);
    const scale = lerp(1.32, 1.0, sp);
    ctx.save();
    ctx.translate(paperX + paperW - 146, paperY + paperH - 108);
    ctx.rotate(-0.14);
    ctx.scale(scale, scale);
    ctx.globalAlpha *= sp * 0.9;
    ctx.font = `800 14px ${FONT_MONO}`;
    const label = truncateText(ctx, stampText, 210);
    const sw = ctx.measureText(label).width + 24;
    strokeRoundRect(ctx, -sw * 0.5, -18, sw, 36, 4, inkRed, 2.5);
    ctx.fillStyle = inkRed;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 1);
    ctx.restore();
  }

  ctx.restore();
}

// --- Scene Renderer 7: TREE (VS Code File Explorer + Open Entrypoint) ---

function renderTreeScene(ctx, layout, scene, storyboard, theme, localT, dur) {
  const { W, H, isPortrait, padX, contentTop, contentBottom } = layout;
  const availW = W - padX * 2;
  const v = scene.visual || {};

  // Header
  const headP = windowProgress(localT, 0.04, 0.4);
  ctx.save();
  ctx.globalAlpha *= headP;
  ctx.font = `700 ${isPortrait ? 30 : 34}px ${FONT_SANS}`;
  ctx.fillStyle = theme.text;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillText(truncateText(ctx, scene.headline || 'Read These 5 Files First', availW), padX, contentTop);
  ctx.restore();

  const ideTop = contentTop + (isPortrait ? 48 : 52);
  const ideH = contentBottom - ideTop;
  const statusH = 26;

  // Normalize entrypoint files (prefer rich v.entrypoints over bare v.files path strings)
  const rawFiles =
    (Array.isArray(v.entrypoints) && v.entrypoints.length ? v.entrypoints : null) ||
    v.files ||
    v.tree ||
    [];
  let files = Array.isArray(rawFiles)
    ? rawFiles.slice(0, 6).map((f, idx) => {
        if (typeof f === 'string') {
          return { path: f, role: `Entrypoint ${idx + 1}`, snippet: '' };
        }
        return {
          path: String(f.path || f.filename || f.name || `src/file${idx + 1}.ts`),
          role: String(
            f.role || f.reason || f.summary || f.description || f.layer || `Entrypoint ${idx + 1}`
          ),
          snippet: String(f.snippet || f.code || ''),
        };
      })
    : [];

  if (!files.length) {
    files = [
      { path: 'README.md', role: 'Project overview & invariants', snippet: '' },
      { path: 'package.json', role: 'Scripts, dependencies, targets', snippet: '' },
      { path: 'src/index.ts', role: 'Primary runtime entrypoint', snippet: '' },
      { path: 'src/core/state.ts', role: 'Core state transitions', snippet: '' },
      { path: 'tests/verify.mjs', role: 'End-to-end verification suite', snippet: '' },
    ];
  }

  const initialIdx = v.activeFile
    ? Math.max(0, files.findIndex((f) => f.path === v.activeFile))
    : 0;
  const stepOffset = Math.floor(
    clamp((localT - 0.25) / Math.max(0.8, dur * 0.78), 0, 0.999) * files.length
  );
  const activeIdx = (initialIdx + stepOffset) % Math.max(1, files.length);
  const activeFile = files[activeIdx];

  const ideP = windowProgress(localT, 0.08, 0.44);
  ctx.save();
  ctx.globalAlpha *= ideP;
  fillRoundRect(ctx, padX, ideTop, availW, ideH, 12, '#1f1f1f');
  strokeRoundRect(ctx, padX, ideTop, availW, ideH, 12, '#2f2f2f', 1);
  clipRoundRect(ctx, padX, ideTop, availW, ideH, 12);

  const sidebarW = isPortrait ? availW : Math.round(availW * 0.34);
  const sidebarH = isPortrait ? Math.min(270, ideH * 0.44) : ideH - statusH;

  // Sidebar surface
  fillRoundRect(ctx, padX + 1, ideTop + 1, sidebarW - 2, sidebarH, 0, '#181818');
  ctx.fillStyle = '#2b2b2b';
  if (isPortrait) {
    ctx.fillRect(padX, ideTop + sidebarH, availW, 1);
  } else {
    ctx.fillRect(padX + sidebarW, ideTop, 1, ideH - statusH);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillStyle = '#858585';
  ctx.fillText('EXPLORER', padX + 16, ideTop + 14);

  const rowStart = ideTop + 40;
  const rowH = Math.min(40, Math.floor((sidebarH - 50) / Math.max(1, files.length)));
  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const ry = rowStart + i * rowH;
    const isAct = i === activeIdx;
    const fp = windowProgress(localT, 0.14 + i * 0.08, 0.32);

    ctx.save();
    ctx.globalAlpha *= fp;
    if (isAct) {
      fillRoundRect(ctx, padX + 8, ry, sidebarW - 16, rowH - 4, 6, hexAlpha(theme.accent, 0.16));
      fillRoundRect(ctx, padX + 8, ry + 5, 3, rowH - 14, 2, theme.accent);
    }

    // Crisp vector file glyph (zero emojis!)
    const gx = padX + 20;
    const gy = ry + (rowH - 4) * 0.5 - 6;
    ctx.strokeStyle = isAct ? theme.accent : '#858585';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(gx, gy, 10, 12);

    ctx.textAlign = 'left';
    ctx.font = `${isAct ? 600 : 400} 13px ${FONT_MONO}`;
    ctx.fillStyle = isAct ? '#f4f4f5' : '#a8a8a8';
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateText(ctx, f.path, sidebarW - 78), gx + 18, ry + (rowH - 4) * 0.5);

    ctx.font = `600 10px ${FONT_MONO}`;
    ctx.fillStyle = isAct ? theme.accent : '#646464';
    ctx.textAlign = 'right';
    ctx.fillText(`0${i + 1}`, padX + sidebarW - 16, ry + (rowH - 4) * 0.5);
    ctx.restore();
  }

  // Editor Pane
  const edX = isPortrait ? padX : padX + sidebarW + 1;
  const edY = isPortrait ? ideTop + sidebarH + 1 : ideTop;
  const edW = isPortrait ? availW : availW - sidebarW - 1;
  const edH = isPortrait ? ideH - sidebarH - statusH - 1 : ideH - statusH;

  // Open Tab Bar (multi-tab VS Code IDE bar + file breadcrumb)
  const tabH = 36;
  fillRoundRect(ctx, edX, edY, edW - 1, tabH, 0, '#181818');
  ctx.fillStyle = '#2b2b2b';
  ctx.fillRect(edX, edY + tabH, edW, 1);

  const tabLabel = activeFile.path.split('/').pop() || activeFile.path;
  ctx.font = `500 12.5px ${FONT_MONO}`;
  const tabW = Math.min(edW - 24, ctx.measureText(tabLabel).width + 42);
  ctx.fillStyle = '#1f1f1f';
  ctx.fillRect(edX, edY, tabW, tabH + 1);
  ctx.fillStyle = theme.accent;
  ctx.fillRect(edX, edY, tabW, 2);
  ctx.fillStyle = '#f4f4f5';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(truncateText(ctx, tabLabel, tabW - 22), edX + 14, edY + tabH * 0.5);

  // Adjacent inactive VS Code neighbor tab for authentic IDE walkthrough look
  const nextFile = files[(activeIdx + 1) % files.length];
  if (nextFile && nextFile !== activeFile && edW - tabW > 130) {
    const nextLbl = nextFile.path.split('/').pop() || nextFile.path;
    const nextW = Math.min(edW - tabW - 14, ctx.measureText(nextLbl).width + 34);
    ctx.fillStyle = '#262626';
    ctx.fillRect(edX + tabW, edY, 1, tabH);
    ctx.fillStyle = '#7e8590';
    ctx.fillText(truncateText(ctx, nextLbl, nextW - 18), edX + tabW + 14, edY + tabH * 0.5);
  }

  // Breadcrumb bar (repo > dir > file)
  const crumbH = 24;
  const crumbY = edY + tabH + 1;
  fillRoundRect(ctx, edX, crumbY, edW - 1, crumbH, 0, '#1c1c1e');
  ctx.fillStyle = '#27272a';
  ctx.fillRect(edX, crumbY + crumbH, edW, 1);
  const crumbPath = activeFile.path.split('/').join('  >  ');
  ctx.font = `500 11px ${FONT_MONO}`;
  ctx.fillStyle = '#8b949e';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(truncateText(ctx, crumbPath, edW - 28), edX + 14, crumbY + crumbH * 0.5);

  // Code / Architecture Lines with glowing active-line highlight
  const rawCode =
    activeFile.snippet ||
    v.code ||
    v.quint ||
    v.spec ||
    [
      `// ${activeFile.path}`,
      `// Role: ${activeFile.role}`,
      '',
      `export const entrypoint = "${activeFile.path}";`,
      `export const order = ${activeIdx + 1};`,
      `// Connected modules: ${files.map((x) => x.path.split('/').pop()).join(' -> ')}`,
    ].join('\n');
  const codeLines = String(rawCode).split('\n').slice(0, isPortrait ? 8 : 10);

  const codeTop = crumbY + crumbH + 12;
  const lineH = 25;
  const highlightLineIdx = Math.min(
    Math.max(0, codeLines.length - 1),
    Math.floor(clamp(localT / Math.max(0.8, dur), 0, 0.999) * Math.max(1, codeLines.length))
  );
  for (let i = 0; i < codeLines.length; i++) {
    const cy = codeTop + i * lineH;
    if (cy + lineH > edY + edH - 52) break;
    if (i === highlightLineIdx) {
      ctx.fillStyle = hexAlpha(theme.accent, 0.12);
      ctx.fillRect(edX, cy - 1, edW - 1, lineH);
      ctx.fillStyle = theme.accent;
      ctx.fillRect(edX, cy - 1, 2.5, lineH);
    }
    ctx.font = `400 12px ${FONT_MONO}`;
    ctx.fillStyle = i === highlightLineIdx ? '#c9d1d9' : '#5a5a5a';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(i + 1), edX + 34, cy + 12);

    const text = codeLines[i];
    const isComment = text.trim().startsWith('//') || text.trim().startsWith('#');
    ctx.textAlign = 'left';
    ctx.font = `400 13px ${FONT_MONO}`;
    ctx.fillStyle = isComment ? '#6a9955' : i === highlightLineIdx ? '#ffffff' : '#d4d4d4';
    ctx.fillText(truncateText(ctx, text, edW - 64), edX + 48, cy + 12);
  }

  // Animated dependency flow strip inside bottom of editor pane
  const flowY = edY + edH - 42;
  const flowCount = Math.min(files.length, isPortrait ? 3 : 4);
  const chipW = Math.min(148, (edW - 36 - (flowCount - 1) * 28) / flowCount);
  for (let i = 0; i < flowCount; i++) {
    const fx = edX + 18 + i * (chipW + 28);
    const isCurrent = i === activeIdx % flowCount;
    fillRoundRect(
      ctx,
      fx,
      flowY,
      chipW,
      26,
      6,
      isCurrent ? theme.accentTint : 'rgba(255,255,255,0.04)'
    );
    strokeRoundRect(
      ctx,
      fx,
      flowY,
      chipW,
      26,
      6,
      isCurrent ? theme.accent : '#323232',
      1
    );
    ctx.font = `500 11px ${FONT_MONO}`;
    ctx.fillStyle = isCurrent ? theme.text : '#9a9a9a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(truncateText(ctx, files[i].path.split('/').pop(), chipW - 14), fx + chipW * 0.5, flowY + 13.5);
    if (i < flowCount - 1) {
      drawArrowCurve(
        ctx,
        fx + chipW + 2,
        flowY + 13,
        fx + chipW + 26,
        flowY + 13,
        theme.accent,
        windowProgress(localT, 0.28 + i * 0.15, 0.4),
        1.5
      );
    }
  }

  // Bottom IDE status bar (VS Code blue accent bar for RepoTour)
  const sbY = ideTop + ideH - statusH;
  const isRepoTour = (theme.studioId || resolveStudioId(storyboard)) === 'repotour';
  fillRoundRect(ctx, padX + 1, sbY, availW - 2, statusH - 1, 0, isRepoTour ? '#007acc' : '#141416');
  ctx.fillStyle = isRepoTour ? 'rgba(255,255,255,0.16)' : '#2b2b2b';
  ctx.fillRect(padX, sbY, availW, 1);
  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillStyle = isRepoTour ? '#ffffff' : '#9aa0ac';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    truncateText(ctx, `main  |  ${activeFile.role}`, availW - 140),
    padX + 14,
    sbY + statusH * 0.5
  );
  ctx.textAlign = 'right';
  ctx.fillText(`UTF-8  |  ${resolveAppName(storyboard)}`, padX + availW - 14, sbY + statusH * 0.5);

  ctx.restore();
}

// --- Scene Renderer 8: QUOTE / KINETIC (High-Retention Kinetic Typography + TLDRReel Highlighter) ---

function renderKineticScene(ctx, layout, scene, storyboard, theme, localT, dur, mediaMap) {
  const { W, H, isPortrait, padX, contentTop, contentBottom, reducedMotion } = layout;
  const availW = W - padX * 2;
  const v = scene.visual || {};
  const media = storyboard?.media || {};
  const studioId = theme.studioId || resolveStudioId(storyboard);
  const isTldr = studioId === 'tldrreel';
  const isWrapped = studioId === 'gitwrapped';
  const sceneProg = clamp(localT / Math.max(0.5, dur), 0, 1);

  const attachedImg =
    getMediaImage(mediaMap, v.screenshotUrl) ||
    getMediaImage(mediaMap, v.imageUrl);
  const faviconImg = getMediaImage(mediaMap, media.faviconUrl);
  const splitMedia = !isPortrait && Boolean(attachedImg);
  const textAvailW = splitMedia ? Math.round(availW * 0.54) : availW;

  const primaryText = scene.headline || scene.body || storyboard.title || 'Key Takeaway';
  const words = String(primaryText).trim().split(/\s+/).filter(Boolean);
  const highlightSet = new Set(
    String(v.highlight || v.emphasis || '')
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean)
  );

  // Subtle editorial index watermark
  ctx.save();
  ctx.font = `700 ${isPortrait ? 120 : 150}px ${FONT_SANS}`;
  ctx.fillStyle = isWrapped ? 'rgba(29,185,84,0.06)' : 'rgba(255,255,255,0.028)';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillText(String(v.beatNumber || scene.kicker || '').slice(0, 6), W - padX, contentTop - 10);
  ctx.restore();

  // Compute kinetic word-wrapped layout
  const fontSize = isPortrait
    ? words.length > 10
      ? 38
      : 48
    : splitMedia
      ? 42
      : words.length > 12
        ? 46
        : 58;
  const lineH = fontSize * 1.24;
  ctx.font = `700 ${fontSize}px ${FONT_SANS}`;
  const spaceW = ctx.measureText(' ').width;
  const maxW = splitMedia ? textAvailW : isPortrait ? availW : availW * 0.88;

  const lines = [];
  let curLine = [];
  let curW = 0;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const ww = ctx.measureText(w).width;
    if (curLine.length && curW + spaceW + ww > maxW) {
      lines.push(curLine);
      curLine = [{ text: w, width: ww, idx: i }];
      curW = ww;
    } else {
      curLine.push({ text: w, width: ww, idx: i });
      curW += (curLine.length > 1 ? spaceW : 0) + ww;
    }
  }
  if (curLine.length) lines.push(curLine);
  const visibleLines = lines.slice(0, isPortrait ? 5 : 4);

  const bullets = Array.isArray(v.bullets) && v.bullets.length ? v.bullets.slice(0, 3) : [];
  const subLines =
    !bullets.length && scene.body && scene.body !== primaryText
      ? (() => {
          ctx.font = `400 ${isPortrait ? 18 : 20}px ${FONT_SANS}`;
          return wrapLines(ctx, scene.body, splitMedia ? textAvailW : isPortrait ? availW : availW * 0.78, 3);
        })()
      : [];

  const portraitMediaH = isPortrait && attachedImg ? 250 : 0;
  const bulletBlockH = bullets.length ? 22 + bullets.length * 42 : 0;
  const formulaH = v.formula ? 48 : 0;
  const totalH =
    visibleLines.length * lineH +
    (portraitMediaH ? portraitMediaH + 22 : 0) +
    bulletBlockH +
    formulaH +
    (subLines.length ? 24 + subLines.length * 29 : 0) +
    52;
  let y = Math.max(contentTop + 12, (contentTop + contentBottom - totalH) * 0.5);

  // Top studio accent bar (TLDRReel magazine masthead / Wrapped tri-color / standard accent rule)
  const ruleP = windowProgress(localT, 0.02, 0.36);
  if (isTldr) {
    ctx.save();
    ctx.globalAlpha *= ruleP;
    ctx.fillStyle = '#facc15';
    ctx.fillRect(padX, y + 6, 40 * ruleP, 4);
    ctx.font = `700 11px ${FONT_MONO}`;
    ctx.fillStyle = '#d4d4d8';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(
      truncateText(ctx, `EDITORIAL BRIEF // ${stripKickerPrefix(scene.kicker || 'KEY BEAT').toUpperCase()}`, textAvailW - 56),
      padX + 52,
      y + 8
    );
    ctx.restore();
    y += 30;
  } else if (isWrapped) {
    fillRoundRect(ctx, padX, y, 42 * ruleP, 5, 2.5, '#1db954');
    fillRoundRect(ctx, padX + 48, y, 30 * ruleP, 5, 2.5, '#ff2e93');
    fillRoundRect(ctx, padX + 84, y, 22 * ruleP, 5, 2.5, '#7c3aed');
    y += 26;
  } else {
    fillRoundRect(ctx, padX, y, 52 * ruleP, 4, 2, theme.accent);
    y += 26;
  }

  // Word-by-word kinetic reveal synced smoothly across 65% of scene duration
  const revealSpan = Math.max(0.6, dur * 0.62);
  const totalWords = Math.max(1, words.length);
  ctx.font = `700 ${fontSize}px ${FONT_SANS}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  for (let r = 0; r < visibleLines.length; r++) {
    let x = padX;
    for (const token of visibleLines[r]) {
      const startAt = 0.06 + (token.idx / totalWords) * revealSpan;
      const rawWp = clamp((localT - startAt) / 0.28, 0, 1);
      const wp = reducedMotion ? easeOut(rawWp) : easeSpring(rawWp);
      const wAlpha = easeOut(clamp(rawWp * 1.4, 0, 1));
      const clean = token.text.toLowerCase().replace(/[^a-z0-9%$]/g, '');
      const isEmph =
        highlightSet.has(clean) ||
        /\d+%?|\$\d+/.test(token.text) ||
        (highlightSet.size === 0 &&
          (token.idx === words.length - 1 || (isTldr && token.idx >= Math.max(0, words.length - 2))));

      ctx.save();
      ctx.globalAlpha *= lerp(0.14, 1.0, wAlpha);
      const dy = (1 - wp) * (reducedMotion ? 6 : 12);
      if (isEmph && rawWp > 0.28 && (isTldr || isLightHex(theme.accent))) {
        // Animated highlighter-marker sweep left-to-right behind key phrases
        const sweep = easeOut(clamp((localT - startAt) / 0.34, 0, 1));
        const hlColor = isTldr ? '#facc15' : theme.accent;
        fillRoundRect(ctx, x - 6, y + dy - 1, (token.width + 12) * sweep, fontSize + 5, 7, hlColor);
        ctx.fillStyle = sweep > 0.4 ? '#09090b' : theme.text;
      } else if (isEmph && rawWp > 0.32) {
        ctx.fillStyle = isWrapped ? '#1db954' : theme.accent;
      } else {
        ctx.fillStyle = theme.text;
      }
      ctx.fillText(token.text, x, y + dy);
      ctx.restore();
      x += token.width + spaceW;
    }
    y += lineH;
  }

  // Portrait attached real media preview
  if (portraitMediaH && attachedImg) {
    y += 18;
    const mp = windowSpring(localT, 0.2, 0.48, reducedMotion);
    const mAlpha = windowProgress(localT, 0.2, 0.34);
    ctx.save();
    ctx.globalAlpha *= mAlpha;
    drawFramedMedia(ctx, attachedImg, padX, y + (1 - mp) * 12, availW, portraitMediaH, {
      theme,
      title: inferMediaTitle(storyboard, scene),
      badge: 'LIVE',
      faviconImg,
      progress: sceneProg,
      reducedMotion,
      anchorTop: true,
      radius: 14,
      chromeHeight: 28,
    });
    ctx.restore();
    y += portraitMediaH + 4;
  }

  // Rapid 3-point card stack or clean supporting body
  const cardRowW = splitMedia ? textAvailW : isPortrait ? availW : availW * 0.84;
  if (bullets.length) {
    y += 18;
    for (let i = 0; i < bullets.length; i++) {
      const bp = windowSpring(localT, 0.3 + i * 0.11, 0.42, reducedMotion);
      const bAlpha = windowProgress(localT, 0.3 + i * 0.11, 0.3);
      ctx.save();
      ctx.globalAlpha *= bAlpha;
      const by = y + i * 42 + (1 - bp) * 10;
      fillRoundRect(ctx, padX, by, cardRowW, 34, 8, theme.surface);
      strokeRoundRect(ctx, padX, by, cardRowW, 34, 8, theme.border, 1);
      fillRoundRect(ctx, padX, by + 7, 3.5, 20, 2, isTldr ? '#facc15' : theme.accent);
      ctx.font = `600 11px ${FONT_MONO}`;
      ctx.fillStyle = isTldr ? '#facc15' : theme.accent;
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(`0${i + 1}`, padX + 14, by + 17.5);
      ctx.font = `500 ${isPortrait ? 15 : 16}px ${FONT_SANS}`;
      ctx.fillStyle = theme.text;
      ctx.fillText(
        truncateText(ctx, String(bullets[i]), cardRowW - 56),
        padX + 42,
        by + 17.5
      );
      ctx.restore();
    }
    y += bullets.length * 42;
  } else if (subLines.length) {
    y += 20;
    const sp = windowProgress(localT, 0.36, 0.44);
    ctx.save();
    ctx.globalAlpha *= sp;
    ctx.font = `400 ${isPortrait ? 18 : 20}px ${FONT_SANS}`;
    ctx.fillStyle = theme.muted;
    for (let i = 0; i < subLines.length; i++) {
      ctx.fillText(subLines[i], padX, y + i * 29 + (1 - sp) * 8);
    }
    ctx.restore();
    y += subLines.length * 29;
  }

  if (v.formula) {
    y += 14;
    const fp = windowProgress(localT, 0.44, 0.4);
    ctx.save();
    ctx.globalAlpha *= fp;
    fillRoundRect(ctx, padX, y, cardRowW, 36, 8, theme.surface);
    strokeRoundRect(ctx, padX, y, cardRowW, 36, 8, theme.accentBorder, 1);
    ctx.font = `500 13px ${FONT_MONO}`;
    ctx.fillStyle = theme.text;
    ctx.textBaseline = 'middle';
    ctx.fillText(
      truncateText(ctx, String(v.formula), cardRowW - 28),
      padX + 14,
      y + 18.5
    );
    ctx.restore();
    y += 38;
  }

  // Landscape split framed media preview when attached to a kinetic scene
  if (splitMedia && attachedImg) {
    const mp = windowSpring(localT, 0.16, 0.52, reducedMotion);
    const mAlpha = windowProgress(localT, 0.16, 0.36);
    const fx = padX + textAvailW + 28;
    const fw = W - padX - fx;
    const fh = Math.min(340, contentBottom - contentTop - 40);
    const fy = Math.round((contentTop + contentBottom - fh) * 0.5 + (1 - mp) * 14);
    ctx.save();
    ctx.globalAlpha *= mAlpha;
    drawFramedMedia(ctx, attachedImg, fx, fy, fw, fh, {
      theme,
      title: inferMediaTitle(storyboard, scene),
      badge: 'LIVE',
      faviconImg,
      progress: sceneProg,
      reducedMotion,
      anchorTop: true,
      radius: 14,
      chromeHeight: 30,
    });
    ctx.restore();
  }

  // Bottom citation + scene progress rule
  const barY = Math.min(contentBottom - 16, y + 34);
  const barW = splitMedia ? textAvailW : availW;
  const source = v.source || storyboard.input || storyboard.title;
  if (source) {
    ctx.font = `500 12px ${FONT_MONO}`;
    ctx.fillStyle = theme.muted;
    ctx.textBaseline = 'bottom';
    ctx.textAlign = 'left';
    ctx.fillText(truncateText(ctx, `SOURCE // ${source}`, barW), padX, barY - 10);
  }
  fillRoundRect(ctx, padX, barY, barW, 3, 2, 'rgba(255,255,255,0.08)');
  fillRoundRect(ctx, padX, barY, barW * sceneProg, 3, 2, isTldr ? '#facc15' : theme.accent);
}

// --- Scene Renderer 9: CTA (Studio-Iconic Closing End Card) ---

function renderCtaScene(ctx, layout, scene, storyboard, theme, localT, dur) {
  const { W, H, isPortrait, padX, contentTop, contentBottom, reducedMotion } = layout;
  const availW = W - padX * 2;
  const v = scene.visual || {};
  const studioId = theme.studioId || resolveStudioId(storyboard);
  const cx = W * 0.5;
  const midY = (contentTop + contentBottom) * 0.5;

  const markP = windowProgress(localT, 0.04, 0.55);
  drawStudioMark(ctx, cx, midY - (isPortrait ? 156 : 132), isPortrait ? 64 : 58, theme.accent, markP);

  // Headline with crisp spring settle
  const hP = windowSpring(localT, 0.14, 0.48, reducedMotion);
  const hAlpha = windowProgress(localT, 0.14, 0.36);
  const hSize = isPortrait ? 44 : 52;
  ctx.save();
  ctx.globalAlpha *= hAlpha;
  ctx.font = `700 ${hSize}px ${FONT_SANS}`;
  ctx.fillStyle = theme.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const hLines = wrapLines(ctx, scene.headline || 'Ship Verified. Show the Work.', availW * 0.88, 2);
  let y = midY - (isPortrait ? 92 : 74);
  for (let i = 0; i < hLines.length; i++) {
    ctx.fillText(hLines[i], cx, y + i * (hSize * 1.15) + (1 - hP) * 14);
  }
  ctx.restore();
  y += hLines.length * (hSize * 1.15) + 18;

  // Tagline
  const tagText = scene.body || v.tagline || storyboard.subtitle || resolveAppName(storyboard);
  const tP = windowProgress(localT, 0.28, 0.44);
  ctx.save();
  ctx.globalAlpha *= tP;
  ctx.font = `400 ${isPortrait ? 18 : 20}px ${FONT_SANS}`;
  ctx.fillStyle = theme.muted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const tLines = wrapLines(ctx, tagText, availW * 0.78, 2);
  for (let i = 0; i < tLines.length; i++) {
    ctx.fillText(tLines[i], cx, y + i * 28);
  }
  ctx.restore();
  y += tLines.length * 28 + 30;

  // Prominent URL / Command Pill (with terminal prompt on VibeDrop)
  const rawPill =
    v.url ||
    v.ctaUrl ||
    v.command ||
    resolveAppHost(storyboard);
  const pillText =
    studioId === 'vibedrop' && !String(rawPill).startsWith('$')
      ? `$ ${rawPill}`
      : String(rawPill);
  const pP = windowSpring(localT, 0.4, 0.44, reducedMotion);
  const pAlpha = windowProgress(localT, 0.4, 0.34);
  ctx.save();
  ctx.globalAlpha *= pAlpha;
  ctx.font = `600 ${isPortrait ? 15 : 16}px ${FONT_MONO}`;
  const safePill = truncateText(ctx, pillText, availW - 60);
  const pw = Math.min(availW, ctx.measureText(safePill).width + 56);
  const ph = 48;
  const px = cx - pw * 0.5;
  const py = y + (1 - pP) * 10;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.44)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 10;
  fillRoundRect(ctx, px, py, pw, ph, 11, theme.surface);
  ctx.shadowColor = 'transparent';
  strokeRoundRect(ctx, px, py, pw, ph, 11, theme.accent, 1.5);
  drawSpecularTopLine(ctx, px, py, pw, 11, 0.22);
  ctx.fillStyle = studioId === 'vibedrop' ? '#6ee7b7' : theme.text;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(safePill, cx, py + ph * 0.5 + 0.5);
  ctx.restore();

  // Studio-iconic closing receipt/verdict stamps
  const stampT = clamp((localT - 0.58) / 0.36, 0, 1);
  if (studioId === 'dayrecap') {
    drawStampBadge(ctx, cx + (isPortrait ? 150 : 250), midY - (isPortrait ? 148 : 118), 'SHIPPED TODAY', SEMANTIC.green, stampT, -0.14, reducedMotion);
  } else if (studioId === 'shiplog') {
    drawStampBadge(ctx, cx + (isPortrait ? 150 : 250), midY - (isPortrait ? 148 : 118), 'MERGED', SEMANTIC.purple, stampT, -0.12, reducedMotion);
  } else if (studioId === 'prwalk') {
    drawStampBadge(ctx, cx + (isPortrait ? 150 : 250), midY - (isPortrait ? 148 : 118), 'APPROVED // LGTM', SEMANTIC.green, stampT, -0.1, reducedMotion);
  } else if (studioId === 'releasecast') {
    drawStampBadge(ctx, cx + (isPortrait ? 150 : 250), midY - (isPortrait ? 148 : 118), 'LIVE RELEASE', '#ef4444', stampT, -0.08, reducedMotion);
  }
}

// --- Top Studio HUD, Corner Live Audio-Level Waveform Pill & Karaoke Bottom Captions ---

function renderStudioHud(ctx, layout, storyboard, scenes, sceneIndex, localT, theme, totalProgress = 0) {
  const { W, H, isPortrait, padX } = layout;
  const topY = isPortrait ? 34 : 24;
  const scene = scenes[sceneIndex];
  const studioId = theme.studioId || resolveStudioId(storyboard);
  const baseBadge = storyboard.badge || resolveAppName(storyboard).toUpperCase();
  const badge =
    studioId === 'releasecast'
      ? 'LIVE RELEASE'
      : studioId === 'vibedrop'
        ? `$ ${baseBadge.toLowerCase()}`
        : baseBadge;

  ctx.save();
  const bw = drawPill(ctx, padX, topY, badge, {
    bg: studioId === 'releasecast' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(11, 13, 18, 0.82)',
    border: studioId === 'releasecast' ? 'rgba(239, 68, 68, 0.55)' : 'rgba(255, 255, 255, 0.14)',
    color: studioId === 'releasecast' ? '#fecaca' : studioId === 'vibedrop' ? '#6ee7b7' : theme.text,
    dotColor: studioId === 'releasecast' ? '#ef4444' : theme.accent,
    height: 28,
    maxWidth: isPortrait ? 210 : 250,
  });

  const cleanKicker = stripKickerPrefix(scene?.kicker);
  if (cleanKicker && !isPortrait) {
    ctx.font = `500 12px ${FONT_MONO}`;
    ctx.fillStyle = theme.muted;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      truncateText(ctx, cleanKicker.toUpperCase(), 320),
      padX + bw + 14,
      topY + 14.5
    );
  }

  // Right: scene counter + upgraded segmented timeline progress with glowing tip
  const total = scenes.length;
  const segCount = Math.max(1, total);
  const segAreaW = isPortrait ? 150 : 210;
  const segGap = 5;
  const segW = (segAreaW - segGap * (segCount - 1)) / segCount;
  const segX0 = W - padX - segAreaW;
  const segY = topY + 12;

  for (let i = 0; i < segCount; i++) {
    const sx = segX0 + i * (segW + segGap);
    fillRoundRect(ctx, sx, segY, segW, 4, 2, 'rgba(255, 255, 255, 0.14)');
    if (i < sceneIndex) {
      fillRoundRect(ctx, sx, segY, segW, 4, 2, theme.accent);
    } else if (i === sceneIndex) {
      const p = clamp(localT / Math.max(0.5, scene.durationSec), 0, 1);
      const fillW = Math.max(3, segW * p);
      fillRoundRect(ctx, sx, segY, fillW, 4, 2, theme.accent);
      // Subtle leading tip dot
      ctx.beginPath();
      ctx.arc(sx + fillW, segY + 2, 3, 0, Math.PI * 2);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
    }
  }

  ctx.font = `600 11px ${FONT_MONO}`;
  ctx.fillStyle = theme.muted;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText(
    `${String(sceneIndex + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`,
    segX0 - 12,
    topY + 14.5
  );

  // Clean 2.5px bottom-edge global progress hairline
  const edgeY = H - 3;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
  ctx.fillRect(0, edgeY, W, 3);
  ctx.fillStyle = theme.accent;
  ctx.fillRect(0, edgeY, W * clamp(totalProgress, 0, 1), 3);
  ctx.restore();
}

function renderAudioWaveformPill(ctx, layout, scene, localT, theme, isLivePlayback, isMuted) {
  if (!isLivePlayback || isMuted) return;
  const narration = String(scene?.narration || '').replace(/\s+/g, ' ').trim();
  if (!narration) return;

  const spokenDuration =
    scene?._voiceBuffer && Number(scene._voiceBuffer.duration) > 0.3
      ? scene._voiceBuffer.duration
      : scene.durationSec * 0.92;
  if (localT > spokenDuration + 0.35) return;

  const fadeIn = easeOut(clamp(localT / 0.18, 0, 1));
  const fadeOut = clamp((spokenDuration + 0.3 - localT) / 0.25, 0, 1);
  const alpha = fadeIn * fadeOut;
  if (alpha <= 0.02) return;

  const { W, H, isPortrait, padX, reducedMotion } = layout;
  const pillW = 94;
  const pillH = 28;
  // Zero-collision corner placement: bottom-right on 16:9, top-right under progress rail on 9:16
  const x = W - padX - pillW;
  const y = isPortrait ? 68 : H - 28 - pillH;

  const bars = sampleWaveformBars(scene, localT, 7, reducedMotion);

  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 4;
  fillRoundRect(ctx, x, y, pillW, pillH, pillH * 0.5, 'rgba(9, 11, 16, 0.88)');
  ctx.shadowColor = 'transparent';
  strokeRoundRect(ctx, x, y, pillW, pillH, pillH * 0.5, 'rgba(255, 255, 255, 0.14)', 1);

  // Subtle live accent dot
  ctx.beginPath();
  ctx.arc(x + 13, y + pillH * 0.5, 3, 0, Math.PI * 2);
  ctx.fillStyle = theme.accent;
  ctx.fill();

  // 7 rounded animated EQ bars synced to voice RMS envelope
  const barAreaX = x + 23;
  const barW = 3;
  const barGap = 3.5;
  const maxBarH = 14;
  const centerY = y + pillH * 0.5;
  for (let i = 0; i < bars.length; i++) {
    const bh = Math.max(3, maxBarH * bars[i]);
    const bx = barAreaX + i * (barW + barGap);
    fillRoundRect(ctx, bx, centerY - bh * 0.5, barW, bh, 1.5, i === 3 ? '#ffffff' : theme.accent);
  }

  // Crisp micro "VO" tag
  ctx.font = `700 9.5px ${FONT_MONO}`;
  ctx.fillStyle = '#aeb6c4';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.fillText('VO', x + pillW - 10, centerY + 0.5);
  ctx.restore();
}

function renderSyncedCaptions(ctx, layout, scene, localT, theme) {
  const narration = String(scene?.narration || '').replace(/\s+/g, ' ').trim();
  if (!narration) return;

  const { W, H, isPortrait, padX } = layout;
  const words = narration.split(' ');
  if (!words.length) return;

  // Weight words by character length for natural speech timing
  const weights = words.map((w) => Math.max(3, w.length + 1));
  const totalWeight = weights.reduce((a, b) => a + b, 0);
  const spokenDuration =
    scene?._voiceBuffer && Number(scene._voiceBuffer.duration) > 0.3
      ? scene._voiceBuffer.duration
      : scene.durationSec * 0.92;
  const speechProgress = clamp(localT / Math.max(0.6, spokenDuration), 0, 1);
  let targetWeight = speechProgress * totalWeight;
  let activeWord = 0;
  let activeWordLocalP = 1;
  for (let i = 0; i < weights.length; i++) {
    if (targetWeight <= weights[i]) {
      activeWord = i;
      activeWordLocalP = clamp(targetWeight / Math.max(1, weights[i]), 0, 1);
      break;
    }
    targetWeight -= weights[i];
    activeWord = i;
  }

  // Group into clean readable phrases so captions stay 1-2 lines max
  const wordsPerChunk = isPortrait ? 7 : 10;
  const chunkIdx = Math.floor(activeWord / wordsPerChunk);
  const startIdx = chunkIdx * wordsPerChunk;
  const chunkWords = words.slice(startIdx, startIdx + wordsPerChunk);

  const fontSize = isPortrait ? 20 : 21;
  const normalFont = `500 ${fontSize}px ${FONT_SANS}`;
  const activeFont = `700 ${fontSize}px ${FONT_SANS}`;
  ctx.save();
  ctx.font = normalFont;
  const spaceW = Math.max(7, Math.ceil(ctx.measureText(' ').width * 1.18));
  // Reserve clean corner clearance on 16:9 so captions NEVER touch the bottom-right waveform pill
  const maxBoxW = isPortrait ? W - padX * 2 - 40 : Math.min(860, W - padX * 2 - 224);

  // Wrap chunk into max 2 lines using exact drawn width + pill padding per token
  const lines = [];
  let line = [];
  let lw = 0;
  for (let i = 0; i < chunkWords.length; i++) {
    const text = chunkWords[i];
    const globalIdx = startIdx + i;
    const isCurrent = globalIdx === activeWord;
    ctx.font = isCurrent ? activeFont : normalFont;
    const textW = ctx.measureText(text).width;
    const padXTok = isCurrent ? 7 : 0;
    const slotW = textW + padXTok * 2;
    if (line.length && lw + spaceW + slotW > maxBoxW) {
      lines.push({ tokens: line, width: lw });
      line = [{ text, textW, padXTok, slotW, globalIdx }];
      lw = slotW;
    } else {
      line.push({ text, textW, padXTok, slotW, globalIdx });
      lw += (line.length > 1 ? spaceW : 0) + slotW;
    }
  }
  if (line.length) lines.push({ tokens: line, width: lw });
  const drawLines = lines.slice(0, 2);

  const lineH = fontSize * 1.38;
  const maxLineW = Math.max(...drawLines.map((l) => l.width), 120);
  const pillPadX = 22;
  const pillPadY = 12;
  const boxW = Math.min(maxBoxW + pillPadX * 2, maxLineW + pillPadX * 2);
  const boxH = drawLines.length * lineH + pillPadY * 2 - 4;
  const boxX = (W - boxW) * 0.5;
  const boxY = H - (isPortrait ? 52 : 28) - boxH;

  // Crisp frosted dark glass backdrop so captions NEVER clash with bright screenshots
  ctx.shadowColor = 'rgba(0, 0, 0, 0.54)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  fillRoundRect(ctx, boxX, boxY, boxW, boxH, 14, 'rgba(8, 10, 14, 0.90)');
  ctx.shadowColor = 'transparent';
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  strokeRoundRect(ctx, boxX, boxY, boxW, boxH, 14, 'rgba(255, 255, 255, 0.14)', 1);
  drawSpecularTopLine(ctx, boxX, boxY, boxW, 14, 0.18);

  const wordPop = easeOut(clamp(activeWordLocalP * 3.5, 0, 1));
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  for (let r = 0; r < drawLines.length; r++) {
    const row = drawLines[r];
    let x = (W - row.width) * 0.5;
    const cy = boxY + pillPadY + r * lineH + fontSize * 0.5;
    for (const tok of row.tokens) {
      const isCurrent = tok.globalIdx === activeWord;
      const isSpoken = tok.globalIdx < activeWord;
      if (isCurrent) {
        const pillH = fontSize * 1.28;
        const fillAlpha = lerp(0.55, 0.96, wordPop);
        fillRoundRect(
          ctx,
          x,
          cy - pillH * 0.5,
          tok.slotW,
          pillH,
          7,
          hexAlpha(theme.accent, fillAlpha)
        );
        ctx.font = activeFont;
        ctx.fillStyle = theme.onAccent;
      } else {
        ctx.font = normalFont;
        ctx.fillStyle = isSpoken ? '#f6f7f9' : '#949eb0';
      }
      ctx.fillText(tok.text, x + tok.padXTok, cy);
      x += tok.slotW + spaceW;
    }
  }
  ctx.restore();
}

// --- Scene Dispatcher ---

function renderSceneLayer(
  ctx,
  layout,
  scene,
  sceneIndex,
  totalScenes,
  storyboard,
  theme,
  localT,
  mediaMap
) {
  const dur = Math.max(1.5, scene.durationSec);
  const kind = resolveSceneKind(scene, sceneIndex, totalScenes);
  const studioId = theme.studioId || resolveStudioId(storyboard);

  drawBackdrop(ctx, layout, theme, kind, studioId);
  drawStudioBackdropMotion(ctx, layout, theme, studioId, localT, dur, storyboard);

  ctx.save();
  resetTextState(ctx);
  applyCalmCamera(ctx, layout, scene, clamp(localT / dur, 0, 1));

  switch (kind) {
    case 'hero':
      renderHeroScene(ctx, layout, scene, storyboard, theme, localT, dur, mediaMap);
      break;
    case 'timeline':
      renderTimelineScene(ctx, layout, scene, storyboard, theme, localT, dur, mediaMap);
      break;
    case 'diff':
      renderDiffScene(ctx, layout, scene, storyboard, theme, localT, dur);
      break;
    case 'diagram':
      renderDiagramScene(ctx, layout, scene, storyboard, theme, localT, dur);
      break;
    case 'roast':
      renderRoastScene(ctx, layout, scene, storyboard, theme, localT, dur, mediaMap);
      break;
    case 'receipt':
      renderReceiptScene(ctx, layout, scene, storyboard, theme, localT, dur, mediaMap);
      break;
    case 'tree':
      renderTreeScene(ctx, layout, scene, storyboard, theme, localT, dur);
      break;
    case 'cta':
      renderCtaScene(ctx, layout, scene, storyboard, theme, localT, dur);
      break;
    case 'kinetic':
    default:
      renderKineticScene(ctx, layout, scene, storyboard, theme, localT, dur, mediaMap);
      break;
  }
  ctx.restore();
}

// --- WebM Codec Negotiation ---

function pickWebmMimeType() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return '';
  }
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // Check next candidate
    }
  }
  return '';
}

// --- Main Exported Player Factory ---

export function createStoryboardPlayer(canvas, opts = {}) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    throw new Error('createStoryboardPlayer requires a valid HTMLCanvasElement.');
  }

  const ctx = canvas.getContext('2d');
  const audio = opts.audio || null;
  const onTimeUpdate = typeof opts.onTimeUpdate === 'function' ? opts.onTimeUpdate : null;
  const onSceneChange = typeof opts.onSceneChange === 'function' ? opts.onSceneChange : null;
  const onEnded = typeof opts.onEnded === 'function' ? opts.onEnded : null;
  const onVoiceStatus = typeof opts.onVoiceStatus === 'function' ? opts.onVoiceStatus : null;

  let storyboard = null;
  let timeline = [];
  let theme = resolveTheme(DEFAULT_THEME);
  let aspect = '16:9';
  let currentVoice = normalizeVoiceId(opts.voice, 'andrew');
  let explicitVoice = opts.voice ? currentVoice : null;
  let voiceStatus = { state: 'idle', engine: null, voice: currentVoice };
  let ttsFallbackMode = false;
  let voiceGeneration = 0;
  let voiceAbortController = null;
  let duration = 0;
  let currentTime = 0;
  let sceneIndex = 0;
  let playing = false;
  let exporting = false;
  let destroyed = false;
  let rafId = 0;
  let lastFrameMs = 0;
  let lastTriggeredScene = -1;
  let lastSpokenScene = -1;
  let playSessionToken = 0;
  let activeRecorder = null;
  const inflightTts = new Map();
  const reducedMotionQuery =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
  let reducedMotion = Boolean(reducedMotionQuery && reducedMotionQuery.matches);
  const handleReducedMotionChange = (ev) => {
    reducedMotion = Boolean(ev && ev.matches);
    if (!destroyed && !playing && !exporting) {
      renderFrameAt(currentTime);
    }
  };
  if (reducedMotionQuery && typeof reducedMotionQuery.addEventListener === 'function') {
    reducedMotionQuery.addEventListener('change', handleReducedMotionChange);
  }
  const mediaImages =
    typeof globalThis !== 'undefined' && globalThis.__APP_MEDIA_CACHE__ instanceof Map
      ? globalThis.__APP_MEDIA_CACHE__
      : new Map();
  if (typeof globalThis !== 'undefined' && !(globalThis.__APP_MEDIA_CACHE__ instanceof Map)) {
    globalThis.__APP_MEDIA_CACHE__ = mediaImages;
  }

  function preloadStoryboardMedia(sb) {
    if (!sb || typeof Image === 'undefined') return;
    const urls = new Set();
    const m = sb.media || {};
    for (const u of [m.screenshotUrl, m.heroImageUrl, m.avatarUrl, m.faviconUrl]) {
      if (typeof u === 'string' && u.trim()) urls.add(u.trim());
    }
    if (Array.isArray(sb.scenes)) {
      for (const sc of sb.scenes) {
        const v = sc?.visual || {};
        for (const u of [v.screenshotUrl, v.imageUrl, v.avatarUrl]) {
          if (typeof u === 'string' && u.trim()) urls.add(u.trim());
        }
        for (const list of [v.commits, v.items, v.entries, v.events]) {
          if (Array.isArray(list)) {
            for (const c of list) {
              const av = c?.avatarUrl || c?.authorAvatar;
              if (typeof av === 'string' && av.trim()) urls.add(av.trim());
            }
          }
        }
      }
    }

    try {
      Object.defineProperty(sb, '_mediaImages', {
        value: mediaImages,
        enumerable: false,
        configurable: true,
      });
    } catch {
      // Frozen object; skip attachment cleanly
    }

    for (const url of urls) {
      if (mediaImages.has(url)) continue;
      try {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          if (!destroyed && !playing && !exporting && storyboard === sb) {
            renderFrameAt(currentTime);
          }
        };
        img.onerror = () => {
          // Leave unloaded safely; never taint canvas
        };
        mediaImages.set(url, img);
        img.src = url;
      } catch {
        // Ignore invalid image URL
      }
    }
  }

  function emitVoiceStatus(next) {
    voiceStatus = {
      state: next.state || 'idle',
      engine: next.engine ?? null,
      voice: next.voice || currentVoice,
      loaded: next.loaded ?? 0,
      total: next.total ?? 0,
    };
    if (onVoiceStatus) {
      try {
        onVoiceStatus({ ...voiceStatus });
      } catch {
        // Guard listener errors
      }
    }
  }

  function recomputeTimeline(anchorToCurrent = true) {
    if (!timeline.length) {
      duration = 0;
      return;
    }
    const prevIdx = clamp(sceneIndex, 0, timeline.length - 1);
    const prevLocal =
      anchorToCurrent && timeline[prevIdx]
        ? clamp(currentTime - timeline[prevIdx].start, 0, timeline[prevIdx].durationSec)
        : 0;

    let cursor = 0;
    for (let i = 0; i < timeline.length; i++) {
      const sc = timeline[i];
      sc.start = cursor;
      sc.end = cursor + sc.durationSec;
      cursor = sc.end;
    }
    duration = cursor;

    if (anchorToCurrent && timeline[prevIdx]) {
      currentTime = clamp(timeline[prevIdx].start + prevLocal, 0, duration);
      sceneIndex = prevIdx;
    }
  }

  let serverTtsAvailable = null;
  let serverTtsProbePromise = null;

  function canFetchTts() {
    return (
      typeof window !== 'undefined' &&
      typeof fetch === 'function' &&
      audio &&
      typeof audio.decodeAudio === 'function'
    );
  }

  async function checkServerTtsAvailable() {
    if (serverTtsAvailable !== null) return serverTtsAvailable;
    if (serverTtsProbePromise) return serverTtsProbePromise;
    serverTtsProbePromise = (async () => {
      try {
        const res = await fetch('/api/tts/status', { method: 'GET' });
        if (!res.ok) {
          serverTtsAvailable = true;
          return true;
        }
        const data = await res.json().catch(() => null);
        if (data && (data.ok === false || data.engine === 'browser-speech')) {
          serverTtsAvailable = false;
          return false;
        }
        serverTtsAvailable = true;
        return true;
      } catch {
        serverTtsAvailable = true;
        return true;
      } finally {
        serverTtsProbePromise = null;
      }
    })();
    return serverTtsProbePromise;
  }

  async function fetchSceneVoice(text, voiceId, signal) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return { buffer: null, engine: null, fallback: false };

    const cacheKey = `${voiceId}:${clean}`;
    const cached = voiceBufferCache.get(cacheKey);
    if (cached && cached.buffer) {
      return {
        buffer: cached.buffer,
        engine: cached.engine,
        envelope: cached.envelope || null,
        fallback: false,
      };
    }

    if (inflightTts.has(cacheKey)) {
      return inflightTts.get(cacheKey);
    }

    const req = (async () => {
      try {
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: clean.slice(0, 580), voice: voiceId, rate: '+0%' }),
          signal,
        });
        if (res.status === 501) {
          return { buffer: null, engine: 'browser-speech', fallback: true };
        }
        if (!res.ok) {
          return { buffer: null, engine: 'browser-speech', fallback: true };
        }
        const engine = res.headers.get('x-tts-engine') || 'edge-tts';
        const arrayBuf = await res.arrayBuffer();
        if (!arrayBuf || arrayBuf.byteLength < 64) {
          return { buffer: null, engine: 'browser-speech', fallback: true };
        }
        const decoded = await audio.decodeAudio(arrayBuf);
        if (!decoded) {
          return { buffer: null, engine: 'browser-speech', fallback: true };
        }
        const envelope = computeVoiceEnvelope(decoded, VOICE_ENV_RATE);
        setCachedVoice(cacheKey, { buffer: decoded, engine, envelope });
        return { buffer: decoded, engine, envelope, fallback: false };
      } catch (err) {
        if (err && err.name === 'AbortError') {
          return { buffer: null, engine: null, aborted: true };
        }
        return { buffer: null, engine: 'browser-speech', fallback: true };
      } finally {
        inflightTts.delete(cacheKey);
      }
    })();

    inflightTts.set(cacheKey, req);
    return req;
  }

  function applySceneVoiceBuffer(sc, decoded, engine, envelope = null) {
    if (!sc || !decoded) return;
    sc._voiceBuffer = decoded;
    sc._voiceEngine = engine || 'edge-tts';
    sc._voiceEnvelope = envelope || computeVoiceEnvelope(decoded, VOICE_ENV_RATE);
    sc._voiceEnvRate = VOICE_ENV_RATE;
    const needed = Math.max(sc.baseDurationSec || 1.5, decoded.duration + 0.65);
    if (Math.abs(needed - sc.durationSec) > 0.05) {
      sc.durationSec = needed;
      recomputeTimeline(true);
      if (onTimeUpdate) {
        try {
          onTimeUpdate(currentTime, duration, sceneIndex);
        } catch {
          // Guard listener errors
        }
      }
    }
  }

  function cancelVoicePrefetch() {
    voiceGeneration += 1;
    if (voiceAbortController) {
      try {
        voiceAbortController.abort();
      } catch {
        // Ignore
      }
      voiceAbortController = null;
    }
  }

  function prefetchVoices() {
    cancelVoicePrefetch();
    ttsFallbackMode = false;

    const gen = voiceGeneration;
    const voiceId = currentVoice;

    // Reset per-scene voice state before attaching fresh fetches
    for (const sc of timeline) {
      sc._voiceBuffer = null;
      sc._voiceEngine = null;
      sc._voiceEnvelope = null;
      sc._voicePromise = null;
      sc.durationSec = sc.baseDurationSec;
    }
    recomputeTimeline(true);

    const narrScenes = timeline.filter(
      (sc) => String(sc?.narration || '').replace(/\s+/g, ' ').trim().length > 0
    );

    if (!narrScenes.length) {
      emitVoiceStatus({ state: 'idle', engine: null, voice: voiceId, loaded: 0, total: 0 });
      return Promise.resolve();
    }

    if (!canFetchTts()) {
      const hasSpeech =
        typeof window !== 'undefined' &&
        typeof window.speechSynthesis !== 'undefined';
      ttsFallbackMode = hasSpeech;
      emitVoiceStatus({
        state: hasSpeech ? 'fallback' : 'idle',
        engine: hasSpeech ? 'browser-speech' : null,
        voice: voiceId,
        loaded: 0,
        total: narrScenes.length,
      });
      return Promise.resolve();
    }

    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    voiceAbortController = controller;
    const signal = controller ? controller.signal : undefined;

    let loadedCount = 0;
    let detectedEngine = null;

    // Synchronously attach any already-cached buffers first
    for (const sc of narrScenes) {
      const clean = String(sc.narration).replace(/\s+/g, ' ').trim();
      const cached = voiceBufferCache.get(`${voiceId}:${clean}`);
      if (cached && cached.buffer) {
        applySceneVoiceBuffer(sc, cached.buffer, cached.engine, cached.envelope || null);
        detectedEngine = detectedEngine || cached.engine;
        loadedCount += 1;
      }
    }

    if (loadedCount === narrScenes.length) {
      emitVoiceStatus({
        state: 'ready',
        engine: detectedEngine || 'edge-tts',
        voice: voiceId,
        loaded: loadedCount,
        total: narrScenes.length,
      });
      return Promise.resolve();
    }

    if (serverTtsAvailable === false) {
      ttsFallbackMode = true;
      emitVoiceStatus({
        state: 'fallback',
        engine: 'browser-speech',
        voice: voiceId,
        loaded: 0,
        total: narrScenes.length,
      });
      return Promise.resolve();
    }

    return (async () => {
      if (serverTtsAvailable === null) {
        const available = await checkServerTtsAvailable();
        if (destroyed || gen !== voiceGeneration) return;
        if (!available) {
          ttsFallbackMode = true;
          emitVoiceStatus({
            state: 'fallback',
            engine: 'browser-speech',
            voice: voiceId,
            loaded: 0,
            total: narrScenes.length,
          });
          return;
        }
      }

      emitVoiceStatus({
        state: 'loading',
        engine: detectedEngine,
        voice: voiceId,
        loaded: loadedCount,
        total: narrScenes.length,
      });

      const tasks = narrScenes.map((sc) => {
        if (sc._voiceBuffer) {
          sc._voicePromise = Promise.resolve(sc._voiceBuffer);
          return sc._voicePromise;
        }
        const p = fetchSceneVoice(sc.narration, voiceId, signal).then((res) => {
          if (destroyed || gen !== voiceGeneration || res.aborted) return null;
          if (res.buffer) {
            applySceneVoiceBuffer(sc, res.buffer, res.engine, res.envelope || null);
            detectedEngine = detectedEngine || res.engine;
            loadedCount += 1;
            emitVoiceStatus({
              state: loadedCount >= narrScenes.length ? 'ready' : 'loading',
              engine: detectedEngine || 'edge-tts',
              voice: voiceId,
              loaded: loadedCount,
              total: narrScenes.length,
            });
            return res.buffer;
          }
          if (res.fallback) {
            serverTtsAvailable = false;
            ttsFallbackMode = true;
            if (controller && !controller.signal.aborted) {
              try {
                controller.abort();
              } catch {
                // Ignore
              }
            }
            emitVoiceStatus({
              state: 'fallback',
              engine: 'browser-speech',
              voice: voiceId,
              loaded: loadedCount,
              total: narrScenes.length,
            });
          }
          return null;
        });
        sc._voicePromise = p;
        return p;
      });

      await Promise.allSettled(tasks);
      if (destroyed || gen !== voiceGeneration) return;
      if (loadedCount > 0 && !ttsFallbackMode) {
        emitVoiceStatus({
          state: 'ready',
          engine: detectedEngine || 'edge-tts',
          voice: voiceId,
          loaded: loadedCount,
          total: narrScenes.length,
        });
      } else if (loadedCount === 0) {
        ttsFallbackMode = true;
        emitVoiceStatus({
          state: 'fallback',
          engine: 'browser-speech',
          voice: voiceId,
          loaded: 0,
          total: narrScenes.length,
        });
      }
    })();
  }

  function speakScene(idx, offsetSec = 0) {
    if (!audio || destroyed) return;
    if (typeof audio.isVoiceEnabled === 'function' && !audio.isVoiceEnabled()) return;
    const sc = timeline[idx];
    if (!sc) return;
    const narration = String(sc.narration || '').replace(/\s+/g, ' ').trim();
    if (!narration) {
      if (typeof audio.stopVoice === 'function') audio.stopVoice();
      lastSpokenScene = idx;
      return;
    }

    if (sc._voiceBuffer && typeof audio.playVoiceBuffer === 'function') {
      lastSpokenScene = idx;
      audio.playVoiceBuffer(sc._voiceBuffer, { offset: offsetSec });
      return;
    }

    if (ttsFallbackMode && typeof audio.speakBrowserFallback === 'function') {
      lastSpokenScene = idx;
      if (offsetSec < Math.max(2.0, sc.durationSec - 1.2)) {
        audio.speakBrowserFallback(narration);
      }
      return;
    }

    // Buffer still downloading: trigger automatically once it decodes if still on this scene
    if (sc._voicePromise && typeof sc._voicePromise.then === 'function') {
      const token = playSessionToken;
      sc._voicePromise.then((buf) => {
        if (destroyed || !playing || exporting || token !== playSessionToken) return;
        if (sceneIndex !== idx || lastSpokenScene === idx) return;
        const loc = findSceneAt(currentTime);
        if (buf && typeof audio.playVoiceBuffer === 'function') {
          lastSpokenScene = idx;
          audio.playVoiceBuffer(buf, { offset: loc.localT });
        } else if (ttsFallbackMode && typeof audio.speakBrowserFallback === 'function') {
          lastSpokenScene = idx;
          audio.speakBrowserFallback(narration);
        }
      });
    }
  }

  function normalizeAspect(raw) {
    return String(raw || '').trim() === '9:16' ? '9:16' : '16:9';
  }

  function getLayout() {
    const isPortrait = aspect === '9:16';
    const W = isPortrait ? 720 : 1280;
    const H = isPortrait ? 1280 : 720;
    const padX = isPortrait ? 44 : 72;
    const contentTop = isPortrait ? 104 : 84;
    const contentBottom = isPortrait ? H - 178 : H - 122;
    return { W, H, isPortrait, padX, contentTop, contentBottom, reducedMotion };
  }

  function syncCanvasSize() {
    const { W, H } = getLayout();
    if (canvas.width !== W || canvas.height !== H) {
      canvas.width = W;
      canvas.height = H;
    }
  }

  function findSceneAt(t) {
    if (!timeline.length) return { index: 0, localT: 0 };
    const clamped = clamp(t, 0, Math.max(0, duration - 0.0001));
    for (let i = 0; i < timeline.length; i++) {
      if (clamped < timeline[i].end || i === timeline.length - 1) {
        return { index: i, localT: Math.max(0, clamped - timeline[i].start) };
      }
    }
    const last = timeline.length - 1;
    return { index: last, localT: timeline[last].durationSec };
  }

  function renderFrameAt(t) {
    if (destroyed || !ctx) return;
    syncCanvasSize();
    const layout = getLayout();

    ctx.save();
    resetTextState(ctx);
    ctx.globalAlpha = 1;

    if (!storyboard || !timeline.length) {
      drawBackdrop(ctx, layout, theme, 'hero', theme.studioId || '');
      drawStudioMark(ctx, layout.W * 0.5, layout.H * 0.5 - 16, 52, theme.accent, 1);
      ctx.font = `500 14px ${FONT_MONO}`;
      ctx.fillStyle = theme.muted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText('READY FOR STORYBOARD', layout.W * 0.5, layout.H * 0.5 + 24);
      ctx.restore();
      return;
    }

    const { index, localT } = findSceneAt(t);
    const scene = timeline[index];
    const isPausedPreview = !playing && !exporting;
    const isLivePlayback = playing || exporting;
    const isAudioMuted = Boolean(audio && typeof audio.isMuted === 'function' && audio.isMuted());
    const totalProgress = duration > 0 ? clamp(t / duration, 0, 1) : 0;

    // When paused (Frame 0 on load or clicking a scene pill at localT = 0),
    // skip the cross-dissolve and settle into a crisp composed poster pose so
    // the canvas is never blank or stuck showing the previous scene.
    if (isPausedPreview) {
      const settledT =
        localT < 1.15 ? Math.min(scene.durationSec * 0.68, 1.85) : localT;
      renderSceneLayer(
        ctx,
        layout,
        scene,
        index,
        timeline.length,
        storyboard,
        theme,
        settledT,
        mediaImages
      );
    } else if (index > 0 && localT < DISSOLVE_SEC) {
      // Smooth cubic/spring crossfade + subtle scale transition during live playback / export
      const prev = timeline[index - 1];
      const rawBlend = clamp(localT / DISSOLVE_SEC, 0, 1);
      const blend = easeStudio(rawBlend);
      const inEase = reducedMotion ? blend : easeOut(rawBlend);
      ctx.save();
      if (!reducedMotion) {
        const outScale = lerp(1.0, 0.986, blend);
        ctx.save();
        ctx.translate(layout.W * 0.5, layout.H * 0.5);
        ctx.scale(outScale, outScale);
        ctx.translate(-layout.W * 0.5, -layout.H * 0.5);
        renderSceneLayer(
          ctx,
          layout,
          prev,
          index - 1,
          timeline.length,
          storyboard,
          theme,
          prev.durationSec,
          mediaImages
        );
        ctx.restore();

        const inScale = lerp(1.016, 1.0, inEase);
        const inLift = lerp(8, 0, inEase);
        ctx.save();
        ctx.globalAlpha = blend;
        ctx.translate(layout.W * 0.5, layout.H * 0.5 + inLift);
        ctx.scale(inScale, inScale);
        ctx.translate(-layout.W * 0.5, -layout.H * 0.5);
        renderSceneLayer(
          ctx,
          layout,
          scene,
          index,
          timeline.length,
          storyboard,
          theme,
          localT,
          mediaImages
        );
        ctx.restore();
      } else {
        renderSceneLayer(
          ctx,
          layout,
          prev,
          index - 1,
          timeline.length,
          storyboard,
          theme,
          prev.durationSec,
          mediaImages
        );
        ctx.globalAlpha = blend;
        renderSceneLayer(
          ctx,
          layout,
          scene,
          index,
          timeline.length,
          storyboard,
          theme,
          localT,
          mediaImages
        );
      }
      ctx.restore();
    } else {
      renderSceneLayer(
        ctx,
        layout,
        scene,
        index,
        timeline.length,
        storyboard,
        theme,
        localT,
        mediaImages
      );
    }

    // Crisp steady top HUD + live corner waveform pill + karaoke bottom captions
    renderStudioHud(ctx, layout, storyboard, timeline, index, localT, theme, totalProgress);
    renderAudioWaveformPill(ctx, layout, scene, localT, theme, isLivePlayback, isAudioMuted);
    renderSyncedCaptions(ctx, layout, scene, localT, theme);
    ctx.restore();
  }

  function emitStateChange(prevSceneIdx) {
    if (onTimeUpdate) {
      try {
        onTimeUpdate(currentTime, duration, sceneIndex);
      } catch {
        // Guard listener errors
      }
    }
    if (prevSceneIdx !== sceneIndex && onSceneChange) {
      try {
        onSceneChange(sceneIndex, timeline[sceneIndex] || null);
      } catch {
        // Guard listener errors
      }
    }
  }

  function triggerSceneSfx(idx) {
    if (!audio || typeof audio.playSfx !== 'function') return;
    if (idx === lastTriggeredScene) return;
    const sc = timeline[idx];
    if (!sc) return;
    lastTriggeredScene = idx;
    if (sc.sfx) {
      audio.playSfx(sc.sfx);
    }
  }

  function stopLoop() {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  }

  function tick(nowMs) {
    if (destroyed || !playing || exporting) return;
    const dt = lastFrameMs ? Math.min(0.1, Math.max(0, (nowMs - lastFrameMs) / 1000)) : 0;
    lastFrameMs = nowMs;

    const prevIdx = sceneIndex;
    currentTime = Math.min(duration, currentTime + dt);
    const loc = findSceneAt(currentTime);
    sceneIndex = loc.index;

    if (sceneIndex !== prevIdx) {
      triggerSceneSfx(sceneIndex);
      speakScene(sceneIndex, 0);
    }

    renderFrameAt(currentTime);
    emitStateChange(prevIdx);

    if (currentTime >= duration - 0.001) {
      playing = false;
      playSessionToken += 1;
      lastSpokenScene = -1;
      stopLoop();
      if (audio && typeof audio.stopVoice === 'function') {
        audio.stopVoice();
      }
      if (audio && typeof audio.stopBed === 'function') {
        audio.stopBed();
      }
      if (onEnded) {
        try {
          onEnded();
        } catch {
          // Guard listener errors
        }
      }
      return;
    }

    rafId = requestAnimationFrame(tick);
  }

  function load(nextStoryboard, loadOpts = {}) {
    pause();
    cancelVoicePrefetch();
    storyboard = nextStoryboard && typeof nextStoryboard === 'object' ? nextStoryboard : null;
    theme = resolveTheme(storyboard?.theme, resolveStudioId(storyboard));
    aspect = normalizeAspect(loadOpts?.aspect || storyboard?.aspect || aspect);

    if (loadOpts && loadOpts.voice) {
      currentVoice = normalizeVoiceId(loadOpts.voice, defaultVoiceForStoryboard(storyboard));
      explicitVoice = currentVoice;
    } else if (explicitVoice) {
      currentVoice = explicitVoice;
    } else {
      currentVoice = defaultVoiceForStoryboard(storyboard);
    }

    const rawScenes = Array.isArray(storyboard?.scenes) ? storyboard.scenes : [];
    let cursor = 0;
    timeline = rawScenes.map((sc, idx) => {
      const d = Math.max(1.5, Number(sc?.durationSec) || 4.5);
      const entry = {
        ...sc,
        id: sc?.id || `scene-${idx + 1}`,
        baseDurationSec: d,
        durationSec: d,
        start: cursor,
        end: cursor + d,
        _voiceBuffer: null,
        _voiceEngine: null,
        _voicePromise: null,
      };
      cursor += d;
      return entry;
    });

    if (!timeline.length && storyboard) {
      timeline = [
        {
          id: 'scene-1',
          kind: 'hero',
          baseDurationSec: 5,
          durationSec: 5,
          start: 0,
          end: 5,
          kicker: storyboard.badge || 'STUDIO',
          headline: storyboard.title || resolveAppName(storyboard),
          body: storyboard.subtitle || '',
          narration: storyboard.subtitle || '',
          sfx: 'whoosh',
          camera: 'push',
          visual: {},
          _voiceBuffer: null,
          _voiceEngine: null,
          _voicePromise: null,
        },
      ];
      cursor = 5;
    }

    duration = cursor;
    currentTime = 0;
    sceneIndex = 0;
    lastTriggeredScene = -1;
    lastSpokenScene = -1;

    syncCanvasSize();
    if (storyboard) {
      preloadStoryboardMedia(storyboard);
    }
    renderFrameAt(0);
    emitStateChange(-1);

    // Prefetch all scene voiceovers in parallel immediately on load
    if (timeline.length) {
      prefetchVoices();
    } else {
      emitVoiceStatus({ state: 'idle', engine: null, voice: currentVoice, loaded: 0, total: 0 });
    }
  }

  function startPlaybackLoop(token) {
    if (destroyed || !playing || exporting || token !== playSessionToken) return;
    const loc = findSceneAt(currentTime);
    sceneIndex = loc.index;
    lastFrameMs = performance.now();
    triggerSceneSfx(sceneIndex);
    speakScene(sceneIndex, loc.localT);
    stopLoop();
    rafId = requestAnimationFrame(tick);
  }

  function play() {
    if (destroyed || exporting || !timeline.length) return;
    if (currentTime >= duration - 0.05) {
      currentTime = 0;
      sceneIndex = 0;
      lastTriggeredScene = -1;
      lastSpokenScene = -1;
    }
    if (audio && typeof audio.unlock === 'function') {
      audio.unlock();
    }
    if (audio && typeof audio.startBed === 'function') {
      audio.startBed();
    }

    playing = true;
    playSessionToken += 1;
    const token = playSessionToken;
    const loc = findSceneAt(currentTime);
    sceneIndex = loc.index;
    const curScene = timeline[sceneIndex];
    const voiceEnabled =
      !audio || typeof audio.isVoiceEnabled !== 'function' || audio.isVoiceEnabled();
    const needsWait =
      voiceEnabled &&
      curScene &&
      String(curScene.narration || '').trim().length > 0 &&
      !curScene._voiceBuffer &&
      !ttsFallbackMode &&
      curScene._voicePromise;

    if (needsWait) {
      Promise.race([curScene._voicePromise, sleepMs(1800)]).then(() => {
        startPlaybackLoop(token);
      });
      return;
    }

    startPlaybackLoop(token);
  }

  function pause() {
    playing = false;
    playSessionToken += 1;
    lastSpokenScene = -1;
    stopLoop();
    if (audio && typeof audio.stopVoice === 'function') {
      audio.stopVoice();
    }
    if (audio && typeof audio.stopBed === 'function') {
      audio.stopBed();
    }
  }

  function togglePlay() {
    if (playing) {
      pause();
    } else {
      play();
    }
    return playing;
  }

  function seek(seconds) {
    if (destroyed || exporting || !timeline.length) return;
    const prevIdx = sceneIndex;
    currentTime = clamp(Number(seconds) || 0, 0, duration);
    const loc = findSceneAt(currentTime);
    sceneIndex = loc.index;
    lastTriggeredScene = playing ? sceneIndex : -1;
    lastSpokenScene = -1;
    if (playing) {
      speakScene(sceneIndex, loc.localT);
    } else if (audio && typeof audio.stopVoice === 'function') {
      audio.stopVoice();
    }
    renderFrameAt(currentTime);
    emitStateChange(prevIdx);
  }

  function seekScene(index) {
    if (destroyed || exporting || !timeline.length) return;
    const clampedIdx = clamp(Math.floor(Number(index) || 0), 0, timeline.length - 1);
    const target =
      clampedIdx > 0 ? Math.min(duration, timeline[clampedIdx].start + 0.0005) : 0;
    seek(target);
  }

  function setVoice(voiceId) {
    const resolved = normalizeVoiceId(voiceId, currentVoice);
    explicitVoice = resolved;
    const changed = resolved !== currentVoice;
    currentVoice = resolved;
    if (!changed && voiceStatus.state === 'ready') {
      return Promise.resolve();
    }
    if (audio && typeof audio.stopVoice === 'function') {
      audio.stopVoice();
    }
    lastSpokenScene = -1;
    const wasPlaying = playing;
    const prefetchPromise = timeline.length ? prefetchVoices() : Promise.resolve();
    if (wasPlaying && !exporting && timeline.length) {
      const token = ++playSessionToken;
      const loc = findSceneAt(currentTime);
      const sc = timeline[loc.index];
      if (sc && sc._voicePromise && !sc._voiceBuffer) {
        Promise.race([sc._voicePromise, sleepMs(1800)]).then(() => {
          if (!destroyed && playing && !exporting && token === playSessionToken) {
            const curLoc = findSceneAt(currentTime);
            speakScene(curLoc.index, curLoc.localT);
          }
        });
      } else {
        speakScene(loc.index, loc.localT);
      }
    }
    return prefetchPromise;
  }

  function getVoice() {
    return currentVoice;
  }

  function setAspect(nextAspect) {
    aspect = normalizeAspect(nextAspect);
    syncCanvasSize();
    renderFrameAt(currentTime);
  }

  function getState() {
    return {
      playing,
      currentTime,
      duration,
      sceneIndex,
      aspect,
      sceneCount: timeline.length,
      sceneStarts: timeline.map((s) => s.start),
      sceneDurations: timeline.map((s) => s.durationSec),
      exporting,
      voice: currentVoice,
      voiceStatus: { ...voiceStatus },
    };
  }

  async function exportWebM(exportOpts = {}) {
    if (destroyed) {
      throw new Error('Player has been destroyed.');
    }
    if (!storyboard || !timeline.length) {
      throw new Error('Load a storyboard before exporting WebM.');
    }
    if (exporting) {
      throw new Error('A WebM export is already in progress.');
    }
    if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
      throw new Error(
        'WebM export is not supported in this browser (MediaRecorder or canvas.captureStream unavailable).'
      );
    }

    const onProgress =
      typeof exportOpts?.onProgress === 'function' ? exportOpts.onProgress : null;
    const mimeType = pickWebmMimeType();

    const prevTime = currentTime;
    pause();
    exporting = true;

    if (audio && typeof audio.unlock === 'function') {
      await audio.unlock();
    }

    // Ensure all pending neural voice buffers finish decoding before recording starts
    const pendingVoices = timeline.map((sc) => sc._voicePromise).filter(Boolean);
    if (pendingVoices.length) {
      await Promise.race([Promise.allSettled(pendingVoices), sleepMs(12000)]);
    }
    recomputeTimeline(false);

    syncCanvasSize();
    renderFrameAt(0);

    const videoStream = canvas.captureStream(30);
    const combinedTracks = [...videoStream.getVideoTracks()];
    const audioStream =
      audio && typeof audio.getMediaStream === 'function' ? audio.getMediaStream() : null;
    if (audioStream) {
      for (const track of audioStream.getAudioTracks()) {
        combinedTracks.push(track);
      }
    }
    const stream = new MediaStream(combinedTracks);

    const recorderOpts = {
      videoBitsPerSecond: 6_000_000,
      audioBitsPerSecond: 128_000,
    };
    if (mimeType) {
      recorderOpts.mimeType = mimeType;
    }

    let recorder;
    try {
      recorder = new MediaRecorder(stream, recorderOpts);
    } catch {
      recorder = new MediaRecorder(stream);
    }
    activeRecorder = recorder;

    const chunks = [];
    let exportRaf = 0;

    return new Promise((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        if (exportRaf) {
          cancelAnimationFrame(exportRaf);
          exportRaf = 0;
        }
        if (audio && typeof audio.stopVoice === 'function') {
          audio.stopVoice();
        }
        if (audio && typeof audio.stopBed === 'function') {
          audio.stopBed();
        }
        for (const t of videoStream.getTracks()) {
          try {
            t.stop();
          } catch {
            // Ignore
          }
        }
        activeRecorder = null;
        exporting = false;
        currentTime = prevTime;
        const loc = findSceneAt(currentTime);
        sceneIndex = loc.index;
        lastTriggeredScene = -1;
        renderFrameAt(currentTime);
      };

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunks.push(ev.data);
        }
      };

      recorder.onerror = (ev) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error(ev?.error?.message || 'MediaRecorder failed while encoding WebM.'));
      };

      recorder.onstop = () => {
        if (settled) return;
        settled = true;
        const outType = recorder.mimeType || mimeType || 'video/webm';
        cleanup();
        if (onProgress) onProgress(1);
        resolve(new Blob(chunks, { type: outType }));
      };

      const startMs = performance.now();
      let lastExportScene = -1;

      if (audio && typeof audio.startBed === 'function') {
        audio.startBed();
      }
      if (onProgress) onProgress(0);
      recorder.start(250);

      const step = (nowMs) => {
        if (destroyed || settled) return;
        const elapsed = (nowMs - startMs) / 1000;
        const t = Math.min(duration, elapsed);
        const loc = findSceneAt(t);

        if (loc.index !== lastExportScene) {
          lastExportScene = loc.index;
          const sc = timeline[loc.index];
          if (sc?.sfx && audio && typeof audio.playSfx === 'function') {
            audio.playSfx(sc.sfx);
          }
          if (sc?._voiceBuffer && audio && typeof audio.playVoiceBuffer === 'function') {
            audio.playVoiceBuffer(sc._voiceBuffer, { offset: 0 });
          } else if (audio && typeof audio.stopVoice === 'function') {
            audio.stopVoice();
          }
        }

        currentTime = t;
        sceneIndex = loc.index;
        renderFrameAt(t);
        if (onProgress) {
          onProgress(clamp(t / Math.max(0.1, duration), 0, 0.99));
        }

        if (elapsed >= duration + 0.12) {
          try {
            if (recorder.state !== 'inactive') {
              recorder.stop();
            }
          } catch (err) {
            if (!settled) {
              settled = true;
              cleanup();
              reject(err);
            }
          }
          return;
        }
        exportRaf = requestAnimationFrame(step);
      };

      exportRaf = requestAnimationFrame(step);
    });
  }

  function destroy() {
    destroyed = true;
    if (reducedMotionQuery && typeof reducedMotionQuery.removeEventListener === 'function') {
      reducedMotionQuery.removeEventListener('change', handleReducedMotionChange);
    }
    cancelVoicePrefetch();
    pause();
    if (activeRecorder && activeRecorder.state !== 'inactive') {
      try {
        activeRecorder.stop();
      } catch {
        // Ignore
      }
    }
    activeRecorder = null;
    storyboard = null;
    timeline = [];
  }

  // Paint crisp idle frame immediately
  syncCanvasSize();
  renderFrameAt(0);

  return {
    load,
    play,
    pause,
    seek,
    seekScene,
    togglePlay,
    setAspect,
    setVoice,
    getVoice,
    getState,
    exportWebM,
    destroy,
  };
}
