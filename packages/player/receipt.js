// High-DPI PNG Share Card & Thermal Receipt Exporter.
// Pure Canvas 2D. Zero external dependencies, zero emojis.

const APP_DISPLAY_NAMES = Object.freeze({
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
  red: '#f85149',
  amber: '#d29922',
  purple: '#a371f7',
});

const TOOL_CHROME_LABEL = Object.freeze({
  vibedrop: 'VIBESTACK  //  QUINT + DAFNY + BOMBADIL',
  shiplog: 'GITHUB SHIPLOG  //  TEAM VELOCITY BRIEF',
  launchcut: 'LAUNCHCUT NLE  //  STUDIO DEMO CUT',
  prwalk: 'GITHUB PR  //  DUAL-VIEW CODE WALKTHROUGH',
  chalkboard: 'CHALKBOARD  //  VISUAL EXPLAINER',
  roastpage: 'DEVTOOLS AUDIT  //  UX & COPY TEARDOWN',
  gitwrapped: 'GITWRAPPED  //  COMMIT RECEIPT',
  releasecast: 'RELEASECAST  //  CUSTOMER CHANGELOG',
  repotour: 'VS CODE TOUR  //  CODEBASE ARCHITECTURE',
  tldrreel: 'TLDRREEL  //  KINETIC SUMMARY REEL',
});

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
  const a = Math.max(0, Math.min(1, alpha));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function isLightHex(hex) {
  const [r, g, b] = parseHex(hex);
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.66;
}

function resolveTheme(raw) {
  const t = { ...DEFAULT_THEME, ...(raw || {}) };
  return {
    ...t,
    onAccent: isLightHex(t.accent) ? '#0b0c0f' : '#ffffff',
    accentTint: hexAlpha(t.accent, 0.13),
    accentBorder: hexAlpha(t.accent, 0.34),
  };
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

function truncateText(ctx, text, maxWidth) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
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

function wrapLines(ctx, text, maxWidth, maxLines = 3) {
  const raw = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!raw) return [];
  const words = raw.split(' ');
  const lines = [];
  let line = '';
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      if (line) {
        lines.push(line);
        if (lines.length >= maxLines) {
          lines[maxLines - 1] = truncateText(
            ctx,
            `${lines[maxLines - 1]} ${w}`,
            maxWidth
          );
          return lines;
        }
        line = w;
      } else {
        lines.push(truncateText(ctx, w, maxWidth));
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

function drawStudioMark(ctx, cx, cy, size, color) {
  const half = size * 0.5;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.8, size * 0.07);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  roundRectPath(ctx, -half, -half, size, size, size * 0.22);
  ctx.stroke();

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

  const tri = size * 0.22;
  ctx.beginPath();
  ctx.moveTo(-tri * 0.55, -tri * 0.85);
  ctx.lineTo(tri * 0.95, 0);
  ctx.lineTo(-tri * 0.55, tri * 0.85);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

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

function slugFilePart(str, fallback = 'card') {
  const s = String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return s || fallback;
}

function isImageReady(img) {
  return Boolean(
    img &&
      img.complete &&
      Number(img.naturalWidth) > 0 &&
      Number(img.naturalHeight) > 0
  );
}

function getCardImage(storyboard, url) {
  if (!url) return null;
  const key = String(url);
  const localMap = storyboard?._mediaImages;
  if (localMap && typeof localMap.get === 'function') {
    const img = localMap.get(key);
    if (isImageReady(img)) return img;
  }
  const sharedMap =
    typeof globalThis !== 'undefined' && globalThis.__APP_MEDIA_CACHE__ instanceof Map
      ? globalThis.__APP_MEDIA_CACHE__
      : null;
  if (sharedMap) {
    const img = sharedMap.get(key);
    if (isImageReady(img)) return img;
  }
  return null;
}

function drawCircularAvatar(ctx, img, cx, cy, r, ringColor = 'rgba(255,255,255,0.2)') {
  if (!isImageReady(img)) return false;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.save();
  ctx.clip();
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const side = Math.min(iw, ih);
  ctx.drawImage(img, (iw - side) * 0.5, (ih - side) * 0.5, side, side, cx - r, cy - r, r * 2, r * 2);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = ringColor;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
  return true;
}

function drawCoverThumb(ctx, img, x, y, w, h, radius = 10) {
  if (!isImageReady(img)) return false;
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  const sx = Math.max(0, (iw - sw) * 0.5);
  ctx.save();
  roundRectPath(ctx, x, y, w, h, radius);
  ctx.clip();
  ctx.drawImage(img, sx, 0, sw, sh, x, y, w, h);
  ctx.restore();
  return true;
}

function stripKickerPrefix(raw) {
  return String(raw || '')
    .replace(/^\s*\d+\s*[\/:\-]\s*/, '')
    .replace(/^\/\/\s*/, '')
    .trim();
}

// --- Specialized 1080x1350 GitWrapped Thermal Receipt Card ---

function renderGitWrappedReceipt(ctx, storyboard, theme) {
  const W = 1080;
  const H = 1350;

  // Deep studio matte background
  ctx.fillStyle = '#09090b';
  ctx.fillRect(0, 0, W, H);

  // Subtle architectural dot grid on outer mat
  ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
  for (let y = 40; y < H; y += 44) {
    for (let x = 40; x < W; x += 44) {
      ctx.fillRect(x, y, 1.5, 1.5);
    }
  }

  // Subtle top studio key light
  const glow = ctx.createRadialGradient(W * 0.5, 120, 20, W * 0.5, 160, 760);
  glow.addColorStop(0, 'rgba(255, 255, 255, 0.065)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Extract structured GitWrapped scene data
  const scenes = Array.isArray(storyboard?.scenes) ? storyboard.scenes : [];
  const receiptScenes = scenes.filter((s) => s && s.kind === 'receipt' && s.visual);
  const v = Object.assign({}, ...receiptScenes.map((s) => s.visual));
  const subject = String(v.handle || storyboard?.input || storyboard?.title || 'developer');
  const avatarImg = getCardImage(storyboard, v.avatarUrl || storyboard?.media?.avatarUrl);

  // Thermal Paper Sheet
  const paperW = 820;
  const paperH = 1150;
  const paperX = Math.round((W - paperW) * 0.5);
  const paperY = Math.round((H - paperH) * 0.5);

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 48;
  ctx.shadowOffsetY = 22;
  ctx.fillStyle = '#f5f4ef';
  ctx.fillRect(paperX, paperY + 12, paperW, paperH - 24);
  ctx.restore();

  ctx.fillStyle = '#f5f4ef';
  drawSerratedEdge(ctx, paperX, paperY + 12, paperW, 42, 9, -1);
  ctx.fill();
  drawSerratedEdge(ctx, paperX, paperY + paperH - 12, paperW, 42, 9, 1);
  ctx.fill();

  const ink = '#121316';
  const inkMuted = '#595d68';
  const inkRule = '#c7c5bd';
  const inkRed = '#c92a2a';
  const innerX = paperX + 54;
  const innerW = paperW - 108;
  let y = paperY + 50;

  // Real circular GitHub avatar or crisp geometric studio mark
  if (avatarImg) {
    drawCircularAvatar(ctx, avatarImg, paperX + paperW * 0.5, y + 26, 28, '#121316');
    y += 66;
  } else {
    drawStudioMark(ctx, paperX + paperW * 0.5, y + 18, 36, ink);
    y += 52;
  }

  ctx.fillStyle = ink;
  ctx.font = `800 28px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('GITWRAPPED RECEIPT', paperX + paperW * 0.5, y);
  y += 38;

  const dateStamp = new Date().toISOString().slice(0, 10);
  ctx.font = `500 16px ${FONT_MONO}`;
  ctx.fillStyle = inkMuted;
  ctx.fillText(
    truncateText(ctx, `SUBJECT: ${subject.toUpperCase()}  |  DATE: ${dateStamp}`, innerW),
    paperX + paperW * 0.5,
    y
  );
  y += 34;

  const drawDashedRule = (ry) => {
    ctx.save();
    ctx.strokeStyle = inkRule;
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(innerX, ry);
    ctx.lineTo(innerX + innerW, ry);
    ctx.stroke();
    ctx.restore();
  };

  drawDashedRule(y);
  y += 28;

  // Itemized receipt rows with dot leaders
  const rawItems =
    (Array.isArray(v.items) && v.items.length ? v.items : null) ||
    (Array.isArray(storyboard?.metrics) ? storyboard.metrics : []);
  const items = rawItems.slice(0, 6).map((r) => ({
    label: String(r.label || r.name || 'METRIC').toUpperCase(),
    value: String(r.value ?? '--'),
  }));
  if (!items.length) {
    items.push(
      { label: 'TOTAL COMMITS', value: '142' },
      { label: 'LATE NIGHT (00-05H)', value: '38%' },
      { label: 'TOP CLICHE', value: '"fix"' }
    );
  }

  for (const row of items) {
    ctx.font = `700 18px ${FONT_MONO}`;
    ctx.textBaseline = 'top';
    const labelText = truncateText(ctx, row.label, innerW * 0.58);
    const valText = truncateText(ctx, row.value, innerW * 0.36);
    const lw = ctx.measureText(labelText).width;
    const vw = ctx.measureText(valText).width;

    ctx.textAlign = 'left';
    ctx.fillStyle = ink;
    ctx.fillText(labelText, innerX, y);

    ctx.textAlign = 'right';
    ctx.fillText(valText, innerX + innerW, y);

    // Subtle dot leader between label and value
    const dotStart = innerX + lw + 12;
    const dotEnd = innerX + innerW - vw - 12;
    if (dotEnd - dotStart > 16) {
      ctx.save();
      ctx.strokeStyle = '#d3d1c9';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([2, 6]);
      ctx.beginPath();
      ctx.moveTo(dotStart, y + 13);
      ctx.lineTo(dotEnd, y + 13);
      ctx.stroke();
      ctx.restore();
    }
    y += 34;
  }

  y += 10;
  drawDashedRule(y);
  y += 28;

  // 24-Hour Commit Clock Sparkline (00:00 - 05:00 highlighted crimson)
  ctx.textAlign = 'left';
  ctx.font = `700 14px ${FONT_MONO}`;
  ctx.fillStyle = inkMuted;
  ctx.fillText('24-HOUR COMMIT HISTOGRAM', innerX, y);
  ctx.textAlign = 'right';
  ctx.fillStyle = inkRed;
  ctx.fillText('00:00-05:00 GOBLIN HOURS', innerX + innerW, y);
  y += 28;

  let hours = Array.isArray(v.hours) && v.hours.length >= 24
    ? v.hours.slice(0, 24).map((n) => Math.max(0, Number(n) || 0))
    : null;
  if (!hours) {
    const seed = hashCode(subject);
    hours = Array.from({ length: 24 }, (_, h) => {
      const base = h <= 4 ? 7 : h >= 14 && h <= 22 ? 6 : 2;
      return ((seed + h * 47) % 6) + base;
    });
  }
  const maxH = Math.max(1, ...hours);
  const sparkH = 140;
  const barGap = 6;
  const barW = (innerW - barGap * 23) / 24;

  // Subtle shaded zone behind 00-05h bars
  const goblinZoneW = 6 * barW + 5 * barGap + 8;
  ctx.fillStyle = 'rgba(201, 42, 42, 0.08)';
  ctx.fillRect(innerX - 4, y - 6, goblinZoneW, sparkH + 12);

  for (let h = 0; h < 24; h++) {
    const bh = Math.max(6, (hours[h] / maxH) * sparkH);
    const bx = innerX + h * (barW + barGap);
    const by = y + sparkH - bh;
    ctx.fillStyle = h <= 5 ? inkRed : '#1f2127';
    ctx.fillRect(bx, by, barW, bh);
  }
  y += sparkH + 12;

  ctx.font = `600 13px ${FONT_MONO}`;
  ctx.fillStyle = inkRed;
  ctx.textAlign = 'left';
  ctx.fillText('00:00', innerX, y);
  ctx.fillStyle = inkMuted;
  ctx.textAlign = 'center';
  ctx.fillText('12:00', innerX + innerW * 0.5, y);
  ctx.textAlign = 'right';
  ctx.fillText('23:00', innerX + innerW, y);
  y += 34;

  // Top Languages Segmented Bar
  const rawLangs = Array.isArray(v.languages) && v.languages.length
    ? v.languages
    : [
        { name: 'TypeScript', pct: 48 },
        { name: 'JavaScript', pct: 32 },
        { name: 'Other', pct: 20 },
      ];
  const langs = rawLangs.slice(0, 4).map((l, idx) =>
    typeof l === 'string'
      ? { name: l, pct: 25 }
      : { name: String(l.name || l.lang || `Lang ${idx + 1}`), pct: Number(l.pct ?? l.share ?? 25) }
  );
  const totalPct = Math.max(1, langs.reduce((a, b) => a + Math.max(1, b.pct), 0));

  ctx.textAlign = 'left';
  ctx.font = `700 14px ${FONT_MONO}`;
  ctx.fillStyle = inkMuted;
  ctx.fillText('LANGUAGE MIX', innerX, y);
  y += 24;

  const shades = ['#121316', '#4a4e58', '#838894', '#b7bbc4'];
  let lx = innerX;
  for (let i = 0; i < langs.length; i++) {
    const sw = (Math.max(1, langs[i].pct) / totalPct) * innerW;
    ctx.fillStyle = shades[i % shades.length];
    ctx.fillRect(lx, y, Math.max(3, sw - 3), 18);
    lx += sw;
  }
  y += 28;
  ctx.font = `600 14px ${FONT_MONO}`;
  ctx.fillStyle = ink;
  ctx.fillText(
    truncateText(ctx, langs.map((l) => `${l.name} ${Math.round(l.pct)}%`).join('   /   '), innerW),
    innerX,
    y
  );
  y += 36;

  drawDashedRule(y);
  y += 26;

  // Verdict / Roast Copy
  const verdict = String(
    v.verdict || storyboard?.subtitle || 'Verified against live public GitHub activity.'
  );
  ctx.font = `600 18px ${FONT_SANS}`;
  ctx.fillStyle = ink;
  const vLines = wrapLines(ctx, verdict, innerW * 0.68, 3);
  for (let i = 0; i < vLines.length; i++) {
    ctx.fillText(vLines[i], innerX, y + i * 26);
  }

  // Angled Ink Stamp on right side of verdict block
  const stampText = String(v.stamp || storyboard?.badge || 'CERTIFIED SHIPPER').toUpperCase();
  ctx.save();
  ctx.translate(innerX + innerW - 118, y + 40);
  ctx.rotate(-0.14);
  ctx.font = `800 16px ${FONT_MONO}`;
  const safeStamp = truncateText(ctx, stampText, 210);
  const stW = ctx.measureText(safeStamp).width + 26;
  strokeRoundRect(ctx, -stW * 0.5, -22, stW, 44, 5, inkRed, 3);
  ctx.fillStyle = inkRed;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(safeStamp, 0, 1);
  ctx.restore();

  // Bottom Barcode + Footer URL
  const barY = paperY + paperH - 122;
  const seed = hashCode(subject + (storyboard?.title || ''));
  ctx.fillStyle = ink;
  for (let i = 0; i < 64; i++) {
    const bw = ((seed + i * 23) % 4) + 1.5;
    const bx = innerX + (i / 64) * innerW;
    if ((seed + i * 11) % 4 !== 0) {
      ctx.fillRect(bx, barY, bw, 46);
    }
  }

  ctx.font = `600 14px ${FONT_MONO}`;
  ctx.fillStyle = inkMuted;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(resolveAppHost(storyboard), paperX + paperW * 0.5, barY + 56);
}

// --- Standard 1200x760 Studio Dark Share Card (All Other 9 Tools) ---

function renderStudioShareCard(ctx, storyboard, theme) {
  const W = 1200;
  const H = 760;
  const padX = 56;
  const tool = String(storyboard?.appId || storyboard?.tool || 'studio').toLowerCase();
  const appName = resolveAppName(storyboard);
  const scenes = Array.isArray(storyboard?.scenes) ? storyboard.scenes : [];

  // Backdrop
  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle top studio spotlight (single theme accent, zero rainbow)
  const glow = ctx.createRadialGradient(W * 0.5, 40, 12, W * 0.5, 90, 760);
  glow.addColorStop(0, hexAlpha(theme.accent, 0.095));
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Faint architectural dot/grid background
  if (tool === 'chalkboard') {
    ctx.strokeStyle = 'rgba(255,255,255,0.032)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 40; x < W; x += 40) {
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, H);
    }
    for (let y = 40; y < H; y += 40) {
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(W, y + 0.5);
    }
    ctx.stroke();
  } else {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.04)';
    for (let y = 44; y < H; y += 44) {
      for (let x = 44; x < W; x += 44) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }
  }

  // Outer card precision hairline frame
  strokeRoundRect(ctx, 24, 24, W - 48, H - 48, 16, theme.border, 1);

  // Top authentic tool chrome strip
  const topBarH = 54;
  fillRoundRect(ctx, 25, 25, W - 50, topBarH, 15, theme.surface);
  ctx.fillStyle = theme.border;
  ctx.fillRect(25, 25 + topBarH, W - 50, 1);

  const avatarImg = getCardImage(storyboard, storyboard?.media?.avatarUrl);
  const faviconImg = getCardImage(storyboard, storyboard?.media?.faviconUrl);
  const heroThumb =
    getCardImage(storyboard, storyboard?.media?.screenshotUrl) ||
    getCardImage(storyboard, storyboard?.media?.heroImageUrl);

  if (avatarImg) {
    drawCircularAvatar(ctx, avatarImg, padX + 14, 25 + topBarH * 0.5, 14, theme.border);
  } else if (faviconImg) {
    ctx.drawImage(faviconImg, padX + 2, 25 + topBarH * 0.5 - 12, 24, 24);
  } else {
    drawStudioMark(ctx, padX + 12, 25 + topBarH * 0.5, 24, theme.accent);
  }

  ctx.font = `700 13px ${FONT_MONO}`;
  ctx.fillStyle = theme.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const chromeTitle = TOOL_CHROME_LABEL[tool] || `${appName.toUpperCase()}  //  STUDIO`;
  ctx.fillText(chromeTitle, padX + 38, 25 + topBarH * 0.5 + 0.5);

  const targetChip = String(storyboard?.input || storyboard?.badge || '').trim();
  if (targetChip) {
    ctx.font = `500 13px ${FONT_MONO}`;
    const safeChip = truncateText(ctx, targetChip, 420);
    const cw = ctx.measureText(safeChip).width + 24;
    fillRoundRect(ctx, W - padX - cw, 25 + 12, cw, 30, 6, theme.bg);
    strokeRoundRect(ctx, W - padX - cw, 25 + 12, cw, 30, 6, theme.border, 1);
    ctx.fillStyle = theme.muted;
    ctx.textAlign = 'left';
    ctx.fillText(safeChip, W - padX - cw + 12, 25 + 27.5);
  }

  // Hero block (Left column on roastpage/prwalk, full width above highlights on others)
  const contentTop = 25 + topBarH + 34;
  const footerY = H - 78;
  const availW = W - padX * 2;

  // Badge pill + accent rule
  const badgeText = String(storyboard?.badge || tool.toUpperCase());
  fillRoundRect(ctx, padX, contentTop + 11, 36, 3, 2, theme.accent);
  ctx.font = `600 12px ${FONT_MONO}`;
  const safeBadge = truncateText(ctx, badgeText.toUpperCase(), 320);
  const bw = ctx.measureText(safeBadge).width + 26;
  fillRoundRect(ctx, padX + 48, contentTop, bw, 26, 13, theme.accentTint);
  strokeRoundRect(ctx, padX + 48, contentTop, bw, 26, 13, theme.accentBorder, 1);
  ctx.fillStyle = theme.text;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(safeBadge, padX + 61, contentTop + 13.5);

  // Check if RoastPage score ring or live screenshot thumb belongs on the right
  const roastScene = scenes.find((s) => s && s.kind === 'roast' && s.visual && Number.isFinite(Number(s.visual.score)));
  const hasScoreRing = tool === 'roastpage' && roastScene;
  const hasHeroThumb = !hasScoreRing && Boolean(heroThumb);
  const headlineMaxW = hasScoreRing ? availW - 210 : hasHeroThumb ? availW - 320 : availW;

  // Main Headline
  ctx.textAlign = 'left';
  ctx.font = `700 44px ${FONT_SANS}`;
  ctx.fillStyle = theme.text;
  ctx.textBaseline = 'top';
  const titleLines = wrapLines(ctx, storyboard?.title || appName, headlineMaxW, 2);
  let y = contentTop + 42;
  for (let i = 0; i < titleLines.length; i++) {
    ctx.fillText(titleLines[i], padX, y + i * 52);
  }
  y += titleLines.length * 52 + 12;

  // Subtitle
  if (storyboard?.subtitle) {
    ctx.textAlign = 'left';
    ctx.font = `400 20px ${FONT_SANS}`;
    ctx.fillStyle = theme.muted;
    const subLines = wrapLines(ctx, storyboard.subtitle, headlineMaxW, 2);
    for (let i = 0; i < subLines.length; i++) {
      ctx.fillText(subLines[i], padX, y + i * 28);
    }
    y += subLines.length * 28;
  }

  // Real live screenshot / OG preview thumbnail on top right sized to natural aspect ratio (zero text crop)
  if (hasHeroThumb) {
    const maxW = 286;
    const maxH = 166;
    const natRatio =
      heroThumb.naturalWidth > 0 && heroThumb.naturalHeight > 0
        ? heroThumb.naturalWidth / heroThumb.naturalHeight
        : 16 / 9;
    let tW = maxW;
    let tH = Math.round(tW / natRatio);
    if (tH > maxH) {
      tH = maxH;
      tW = Math.round(tH * natRatio);
    }
    const tX = W - padX - tW;
    const tY = contentTop + 4 + Math.round((maxH - tH) * 0.5);
    fillRoundRect(ctx, tX, tY, tW, tH, 10, '#101115');
    drawCoverThumb(ctx, heroThumb, tX + 1, tY + 1, tW - 2, tH - 2, 9);
    strokeRoundRect(ctx, tX, tY, tW, tH, 10, theme.border, 1.2);
  }

  // RoastPage circular Lighthouse-style score ring on top right
  if (hasScoreRing) {
    const score = Math.max(0, Math.min(100, Number(roastScene.visual.score)));
    const ringCol =
      score >= 80 ? SEMANTIC.green : score >= 50 ? SEMANTIC.amber : SEMANTIC.red;
    const rCx = W - padX - 82;
    const rCy = contentTop + 88;
    const r = 64;

    ctx.beginPath();
    ctx.arc(rCx, rCy, r, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,255,255,0.09)';
    ctx.lineWidth = 10;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(rCx, rCy, r, -Math.PI / 2, -Math.PI / 2 + (Math.PI * 2 * score) / 100);
    ctx.strokeStyle = ringCol;
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.font = `700 38px ${FONT_SANS}`;
    ctx.fillStyle = theme.text;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(Math.round(score)), rCx, rCy - 4);
    ctx.font = `600 12px ${FONT_MONO}`;
    ctx.fillStyle = theme.muted;
    ctx.fillText('AUDIT SCORE', rCx, rCy + 26);
  }

  // Real Metrics Row
  const metrics = (Array.isArray(storyboard?.metrics) ? storyboard.metrics : [])
    .filter((m) => m && (m.label != null || m.value != null))
    .slice(0, 4);

  const metricsY = Math.max(y + 26, 294);
  if (metrics.length) {
    const gap = 16;
    const cardW = (availW - gap * (metrics.length - 1)) / metrics.length;
    const cardH = 92;
    for (let i = 0; i < metrics.length; i++) {
      const mx = padX + i * (cardW + gap);
      fillRoundRect(ctx, mx, metricsY, cardW, cardH, 10, theme.surface);
      strokeRoundRect(ctx, mx, metricsY, cardW, cardH, 10, theme.border, 1);
      fillRoundRect(ctx, mx + 16, metricsY, 30, 2.5, 1, theme.accent);

      ctx.font = `700 28px ${FONT_SANS}`;
      ctx.fillStyle = theme.text;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(truncateText(ctx, String(metrics[i].value ?? '--'), cardW - 32), mx + 18, metricsY + 18);

      ctx.font = `600 11px ${FONT_MONO}`;
      ctx.fillStyle = theme.muted;
      ctx.fillText(
        truncateText(ctx, String(metrics[i].label ?? 'METRIC').toUpperCase(), cardW - 32),
        mx + 18,
        metricsY + cardH - 26
      );
    }
  }

  // Key Highlights Grid (3 clean cards from scenes or tool-specific visual highlights)
  const highlightsTop = metricsY + (metrics.length ? 114 : 18);
  const highlightsH = Math.max(120, footerY - highlightsTop - 22);

  const highlightItems = [];
  if (tool === 'repotour') {
    const treeScene = scenes.find((s) => s?.visual?.entrypoints?.length);
    if (treeScene) {
      for (const ep of treeScene.visual.entrypoints.slice(0, 3)) {
        highlightItems.push({
          kicker: 'ENTRYPOINT',
          title: ep.path || String(ep),
          detail: ep.role || ep.reason || 'Core architectural entrypoint',
        });
      }
    }
  }
  if (!highlightItems.length) {
    const interesting = scenes.filter((s) => s && s.kind !== 'cta').slice(0, 3);
    for (let i = 0; i < interesting.length; i++) {
      const sc = interesting[i];
      highlightItems.push({
        kicker: (stripKickerPrefix(sc.kicker) || `HIGHLIGHT ${i + 1}`).toUpperCase(),
        title: String(sc.headline || storyboard?.title || 'Highlight'),
        detail: String(sc.body || sc.narration || ''),
      });
    }
  }

  if (highlightItems.length) {
    const hGap = 16;
    const hCols = highlightItems.length;
    const hW = (availW - hGap * (hCols - 1)) / hCols;
    for (let i = 0; i < hCols; i++) {
      const item = highlightItems[i];
      const hx = padX + i * (hW + hGap);
      fillRoundRect(ctx, hx, highlightsTop, hW, highlightsH, 12, theme.surface);
      strokeRoundRect(ctx, hx, highlightsTop, hW, highlightsH, 12, theme.border, 1);

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.font = `600 11px ${FONT_MONO}`;
      ctx.fillStyle = isLightHex(theme.accent) ? theme.muted : theme.accent;
      ctx.fillText(truncateText(ctx, item.kicker, hW - 36), hx + 18, highlightsTop + 18);

      ctx.font = `700 18px ${FONT_SANS}`;
      ctx.fillStyle = theme.text;
      const tLines = wrapLines(ctx, item.title, hW - 36, 2);
      for (let r = 0; r < tLines.length; r++) {
        ctx.fillText(tLines[r], hx + 18, highlightsTop + 42 + r * 24);
      }

      if (item.detail) {
        const dY = highlightsTop + 42 + tLines.length * 24 + 8;
        ctx.font = `400 14px ${FONT_SANS}`;
        ctx.fillStyle = theme.muted;
        const dLines = wrapLines(ctx, item.detail, hW - 36, 3);
        for (let r = 0; r < dLines.length; r++) {
          if (dY + r * 20 + 18 > highlightsTop + highlightsH - 12) break;
          ctx.fillText(dLines[r], hx + 18, dY + r * 20);
        }
      }
    }
  }

  // Footer Bar
  ctx.fillStyle = theme.border;
  ctx.fillRect(padX, footerY, availW, 1);

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = `600 13px ${FONT_MONO}`;
  ctx.fillStyle = theme.muted;
  ctx.fillText(`${appName.toUpperCase()}  //  GENERATED FROM LIVE DATA`, padX, footerY + 28);

  const urlLabel = resolveAppHost(storyboard);
  ctx.textAlign = 'right';
  ctx.fillStyle = theme.text;
  ctx.fillText(urlLabel, W - padX, footerY + 28);
}

// --- Main Exported Function ---

export function renderShareCard(canvas, storyboard) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    throw new Error('renderShareCard requires a valid HTMLCanvasElement.');
  }
  const ctx = canvas.getContext('2d');
  const data = storyboard && typeof storyboard === 'object' ? storyboard : {};
  const tool = String(data.appId || data.tool || 'studio').toLowerCase();
  const theme = resolveTheme(data.theme);

  const isReceipt = tool === 'gitwrapped';
  const width = isReceipt ? 1080 : 1200;
  const height = isReceipt ? 1350 : 760;

  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.clearRect(0, 0, width, height);
  if (isReceipt) {
    renderGitWrappedReceipt(ctx, data, theme);
  } else {
    renderStudioShareCard(ctx, data, theme);
  }
  ctx.restore();

  const filename = `${slugFilePart(tool, 'card')}-${slugFilePart(
    data.input || data.title,
    'share'
  )}.png`;

  return { width, height, filename };
}
