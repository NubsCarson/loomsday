// Standalone Cloudflare Worker factory for one app (Workers Static Assets + D1)
// 100% route, OG, skill, and API parity with packages/core/create-server.mjs.

import { getTool, getAppMeta } from './tools.js';
import { analyzeTool } from './fetchers.js';
import { proxySafeImage, validatePublicUrl, MediaError } from './media.mjs';

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const LINK_ID_RE = /^[0-9A-Za-z]{4,32}$/;

const SKILL_MIME = {
  '.md': 'text/markdown; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.py': 'text/x-python; charset=utf-8',
  '.tsx': 'text/plain; charset=utf-8',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

const MAX_TTS_CHARS = 600;
const MAX_SCREENSHOT_BYTES = 4 * 1024 * 1024;
const SCREENSHOT_TIMEOUT_MS = 12_000;
const TTS_CACHE_MAX_AGE = 86_400; // 24 hours
const SCREENSHOT_CACHE_MAX_AGE = 3_600; // 1 hour

const WORKER_TTS_VOICES = Object.freeze({
  andrew: Object.freeze({
    id: 'andrew',
    label: 'Andrew (Warm Studio)',
    neuralVoice: 'en-US-AndrewMultilingualNeural',
    aura2Speaker: 'apollo',
    aura1Speaker: 'orpheus',
    aliases: ['guy', 'en-us-andrewmultilingualneural', 'en-us-andrewneural', 'en-us-guyneural', 'apollo'],
  }),
  brian: Object.freeze({
    id: 'brian',
    label: 'Brian (Deep Narrator)',
    neuralVoice: 'en-US-BrianMultilingualNeural',
    aura2Speaker: 'orion',
    aura1Speaker: 'orion',
    aliases: ['steffan', 'en-us-brianmultilingualneural', 'en-us-brianneural', 'en-us-steffanneural', 'orion'],
  }),
  emma: Object.freeze({
    id: 'emma',
    label: 'Emma (Crisp Editorial)',
    neuralVoice: 'en-US-EmmaMultilingualNeural',
    aura2Speaker: 'thalia',
    aura1Speaker: 'asteria',
    aliases: ['en-us-emmamultilingualneural', 'en-us-emmaneural', 'en-us-arianeural', 'thalia'],
  }),
  ava: Object.freeze({
    id: 'ava',
    label: 'Ava (Natural Expressive)',
    neuralVoice: 'en-US-AvaMultilingualNeural',
    aura2Speaker: 'luna',
    aura1Speaker: 'luna',
    aliases: ['en-us-avamultilingualneural', 'en-us-avaneural', 'en-us-jennyneural', 'luna'],
  }),
  ryan: Object.freeze({
    id: 'ryan',
    label: 'Ryan (British Studio)',
    neuralVoice: 'en-GB-RyanNeural',
    aura2Speaker: 'arcas',
    aura1Speaker: 'arcas',
    aliases: ['en-gb-ryanneural', 'arcas'],
  }),
});

const WORKER_VOICE_ALIASES = Object.freeze({
  guy: 'andrew',
  steffan: 'brian',
});

const WORKER_TTS_VOICE_LIST = Object.freeze(
  Object.values(WORKER_TTS_VOICES).map(({ id, label, neuralVoice, aura2Speaker }) =>
    Object.freeze({ id, label, neuralVoice, speaker: aura2Speaker }),
  ),
);

function resolveWorkerVoice(rawVoice) {
  const key = String(rawVoice || '').trim().toLowerCase();
  if (!key) return WORKER_TTS_VOICES.andrew;
  const mappedId = WORKER_VOICE_ALIASES[key] || key;
  if (WORKER_TTS_VOICES[mappedId]) return WORKER_TTS_VOICES[mappedId];
  const matched = Object.values(WORKER_TTS_VOICES).find(
    (v) =>
      v.neuralVoice.toLowerCase() === key ||
      v.aura2Speaker === key ||
      v.aliases.includes(key),
  );
  return matched || WORKER_TTS_VOICES.andrew;
}

function normalizeWorkerRate(rate) {
  const raw = String(rate ?? '+0%').trim();
  const match = raw.match(/^([+-]?)(\d{1,2})%$/);
  if (!match) return '+0%';
  const sign = match[1] === '-' ? -1 : 1;
  const num = Math.max(-40, Math.min(50, sign * Number(match[2])));
  return `${num >= 0 ? '+' : ''}${num}%`;
}

function validateWorkerTtsText(rawText) {
  if (typeof rawText !== 'string') {
    return { ok: false, error: 'Narration text must be a non-empty string' };
  }
  const clean = rawText
    .replace(/[\u0000-\u001F\u007F]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) {
    return { ok: false, error: 'Narration text is required' };
  }
  if (clean.length > MAX_TTS_CHARS) {
    return {
      ok: false,
      error: `Narration text exceeds maximum length of ${MAX_TTS_CHARS} characters`,
    };
  }
  return { ok: true, text: clean };
}

async function sha256Hex(input) {
  const data = new TextEncoder().encode(String(input));
  const digest = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < bytes.length; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function getEdgeCache() {
  try {
    if (typeof caches !== 'undefined' && caches && caches.default) {
      return caches.default;
    }
  } catch {
    // Ignore environments without Cloudflare Cache API
  }
  return null;
}

function isValidMp3Bytes(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 256) return false;
  const isId3 = bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33;
  const isMpegSync =
    bytes[0] === 0xff &&
    (bytes[1] & 0xe0) === 0xe0 &&
    (bytes[1] & 0x18) !== 0x08 &&
    (bytes[1] & 0x06) !== 0x00;
  return isId3 || isMpegSync;
}

function sniffRasterImageType(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 12) return null;
  // PNG
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  // JPEG
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  // WebP
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  // AVIF
  if (
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70 &&
    bytes[8] === 0x61 &&
    bytes[9] === 0x76 &&
    bytes[10] === 0x69
  ) {
    return 'image/avif';
  }
  return null;
}

async function extractWorkersAiAudioBytes(aiResult) {
  if (!aiResult) return null;
  if (aiResult instanceof Uint8Array) return aiResult;
  if (aiResult instanceof ArrayBuffer) return new Uint8Array(aiResult);
  if (ArrayBuffer.isView(aiResult)) {
    return new Uint8Array(aiResult.buffer, aiResult.byteOffset, aiResult.byteLength);
  }
  if (typeof Response !== 'undefined' && aiResult instanceof Response) {
    if (!aiResult.ok) {
      throw new Error(`Workers AI audio returned HTTP ${aiResult.status}`);
    }
    return new Uint8Array(await aiResult.arrayBuffer());
  }
  if (typeof aiResult.arrayBuffer === 'function') {
    if ('ok' in aiResult && aiResult.ok === false) {
      throw new Error(`Workers AI audio returned HTTP ${aiResult.status || 502}`);
    }
    return new Uint8Array(await aiResult.arrayBuffer());
  }
  if (typeof ReadableStream !== 'undefined' && aiResult instanceof ReadableStream) {
    return new Uint8Array(await new Response(aiResult).arrayBuffer());
  }
  if (aiResult && typeof aiResult.getReader === 'function') {
    return new Uint8Array(await new Response(aiResult).arrayBuffer());
  }
  if (typeof aiResult.audio === 'string' && aiResult.audio.length > 0) {
    const bin = atob(aiResult.audio);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  }
  return null;
}

async function synthesizeWorkersAiMp3(env, text, voiceObj) {
  const attempts = [
    { model: '@cf/deepgram/aura-2-en', speaker: voiceObj.aura2Speaker },
    { model: '@cf/deepgram/aura-1', speaker: voiceObj.aura1Speaker },
  ];

  let lastErr = null;
  for (const attempt of attempts) {
    try {
      const result = await env.AI.run(
        attempt.model,
        {
          text,
          speaker: attempt.speaker,
          encoding: 'mp3',
        },
        { returnRawResponse: true },
      );
      const bytes = await extractWorkersAiAudioBytes(result);
      if (isValidMp3Bytes(bytes)) {
        return { bytes, model: attempt.model, speaker: attempt.speaker };
      }
      lastErr = new Error(`${attempt.model} returned invalid MP3 payload`);
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr || new Error('Workers AI TTS synthesis failed');
}

function sleepMs(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchBoundedImageBytes(
  targetUrl,
  { timeoutMs = SCREENSHOT_TIMEOUT_MS, rejectFinalUrlRe = null } = {},
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(targetUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        Accept: 'image/png,image/jpeg,image/webp,image/*;q=0.8',
        'User-Agent': 'StandaloneVideoStudio/1.0',
      },
    });
    if (!res.ok) return null;
    if (rejectFinalUrlRe && res.url && rejectFinalUrlRe.test(res.url)) {
      return null;
    }

    const lenHeader = Number(res.headers.get('content-length') || 0);
    if (Number.isFinite(lenHeader) && lenHeader > MAX_SCREENSHOT_BYTES) {
      return null;
    }

    const chunks = [];
    let total = 0;
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (!value || value.byteLength === 0) continue;
          total += value.byteLength;
          if (total > MAX_SCREENSHOT_BYTES) {
            try {
              await reader.cancel();
            } catch {
              // Ignore cancel errors
            }
            return null;
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }
    } else {
      const ab = await res.arrayBuffer();
      if (ab.byteLength > MAX_SCREENSHOT_BYTES) return null;
      total = ab.byteLength;
      chunks.push(new Uint8Array(ab));
    }

    if (total < 1024) return null;
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const contentType = sniffRasterImageType(bytes);
    if (!contentType) return null;
    return { bytes, contentType };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function captureEdgeScreenshot(publicUrlString) {
  const providers = [
    {
      name: 'microlink',
      url:
        `https://api.microlink.io/?url=${encodeURIComponent(publicUrlString)}` +
        '&screenshot=true&meta=false&embed=screenshot.url&viewport.width=1280&viewport.height=720',
      attempts: 1,
      retryDelaysMs: [],
      timeoutMs: 8_000,
    },
    {
      name: 'thumio',
      url: `https://image.thum.io/get/width/1280/crop/720/noanimate/${publicUrlString}`,
      attempts: 3,
      retryDelaysMs: [850, 1200],
      timeoutMs: 14_000,
      maxElapsedToRetryMs: 6_500,
    },
    {
      name: 'mshots',
      url: `https://s0.wp.com/mshots/v1/${encodeURIComponent(publicUrlString)}?w=1280&h=720`,
      attempts: 4,
      retryDelaysMs: [1500, 1500, 1800],
      timeoutMs: 8_000,
      maxElapsedToRetryMs: 6_500,
      rejectFinalUrlRe: /\/mshots\/v1\/default\b/i,
    },
  ];

  for (const provider of providers) {
    for (let attempt = 0; attempt < provider.attempts; attempt += 1) {
      const startedAt = Date.now();
      const shot = await fetchBoundedImageBytes(provider.url, {
        timeoutMs: provider.timeoutMs,
        rejectFinalUrlRe: provider.rejectFinalUrlRe || null,
      });
      if (shot) {
        return { ...shot, provider: provider.name };
      }
      const elapsed = Date.now() - startedAt;
      const hasMoreAttempts = attempt + 1 < provider.attempts;
      if (!hasMoreAttempts) break;
      if (provider.maxElapsedToRetryMs && elapsed >= provider.maxElapsedToRetryMs) {
        break;
      }
      const delayMs = provider.retryDelaysMs[attempt] ?? 900;
      await sleepMs(delayMs);
    }
  }
  return null;
}

function storeInEdgeCache(edgeCache, cacheKey, cacheResponse, ctx) {
  if (!edgeCache || !cacheKey || !cacheResponse) return;
  const putPromise = Promise.resolve()
    .then(() => edgeCache.put(cacheKey, cacheResponse))
    .catch(() => {});
  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(putPromise);
  }
}

function generateLinkId(length = 8) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += BASE62[bytes[i] % BASE62.length];
  }
  return out;
}

function escapeAttr(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function buildOgBlock({ title, description, siteName, url, imageUrl, themeColor, noindex = false }) {
  const lines = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeAttr(description)}">`,
    `<meta name="theme-color" content="${escapeAttr(themeColor || '#0e0e0e')}">`,
    ...(noindex
      ? ['<meta name="robots" content="noindex, nofollow">']
      : [`<link rel="canonical" href="${escapeAttr(url)}">`]),
    '<meta property="og:type" content="website">',
    `<meta property="og:site_name" content="${escapeAttr(siteName)}">`,
    `<meta property="og:title" content="${escapeAttr(title)}">`,
    `<meta property="og:description" content="${escapeAttr(description)}">`,
    `<meta property="og:url" content="${escapeAttr(url)}">`,
    `<meta property="og:image" content="${escapeAttr(imageUrl)}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${escapeAttr(title)}">`,
    `<meta name="twitter:description" content="${escapeAttr(description)}">`,
    `<meta name="twitter:image" content="${escapeAttr(imageUrl)}">`,
    '<link rel="manifest" href="/site.webmanifest">',
  ];
  return `<!-- OG:START -->\n  ${lines.join('\n  ')}\n  <!-- OG:END -->`;
}

function injectHtml(template, { ogBlock, bootData, payloadData = null }) {
  let html = template;

  if (/<!--\s*OG:START\s*-->[\s\S]*?<!--\s*OG:END\s*-->/.test(html)) {
    html = html.replace(/<!--\s*OG:START\s*-->[\s\S]*?<!--\s*OG:END\s*-->/, ogBlock);
  } else {
    html = html.replace('</head>', `  ${ogBlock}\n</head>`);
  }

  const bootScript =
    `<!-- BOOT:START -->\n` +
    `  <script id="initial-boot" type="application/json">${safeJsonForScript(bootData)}</script>\n` +
    `  <script>try{window.__APP_BOOT__=JSON.parse(document.getElementById('initial-boot').textContent)}catch(e){}</script>\n` +
    `  <!-- BOOT:END -->`;

  if (/<!--\s*BOOT:START\s*-->[\s\S]*?<!--\s*BOOT:END\s*-->/.test(html)) {
    html = html.replace(/<!--\s*BOOT:START\s*-->[\s\S]*?<!--\s*BOOT:END\s*-->/, bootScript);
  } else {
    html = html.replace('</body>', `  ${bootScript}\n</body>`);
  }

  const payloadScript = payloadData
    ? `<!-- PAYLOAD:START -->\n  <script id="initial-payload" type="application/json">${safeJsonForScript(payloadData)}</script>\n  <!-- PAYLOAD:END -->`
    : '<!-- PAYLOAD:START -->\n  <!-- PAYLOAD:END -->';

  if (/<!--\s*PAYLOAD:START\s*-->[\s\S]*?<!--\s*PAYLOAD:END\s*-->/.test(html)) {
    html = html.replace(/<!--\s*PAYLOAD:START\s*-->[\s\S]*?<!--\s*PAYLOAD:END\s*-->/, payloadScript);
  } else if (payloadData) {
    html = html.replace('</body>', `  ${payloadScript}\n</body>`);
  }

  return html;
}

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...SECURITY_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function htmlResponse(html, status = 200, extraHeaders = {}) {
  return new Response(html, {
    status,
    headers: {
      ...SECURITY_HEADERS,
      'Content-Type': 'text/html; charset=utf-8',
      ...extraHeaders,
    },
  });
}

async function loadIndexTemplate(env, origin) {
  const res = await env.ASSETS.fetch(new Request(`${origin}/index.html`));
  if (!res.ok) {
    throw new Error('Missing index.html in Workers Static Assets');
  }
  return res.text();
}

/**
 * Create a Cloudflare Worker module export for one standalone app.
 * @param {{ appId: string }} config
 */
export function createAppWorker({ appId }) {
  const cleanAppId = String(appId || '').trim().toLowerCase();
  const tool = getTool(cleanAppId);
  const appMeta = getAppMeta(cleanAppId);
  if (!tool || !appMeta) {
    throw new Error(`Unknown standalone appId "${appId}"`);
  }

  const allowedSkillFiles = new Set([
    'probe.mjs',
    'voice-auto.py',
    'sfx.mjs',
    'media-fetch.mjs',
    'stage-template.tsx',
    'SKILL.md',
    'general.md',
    'master.md',
    `${cleanAppId}.md`,
    ...(cleanAppId === 'vibedrop' ? ['launchcut.md'] : []),
    ...(cleanAppId === 'dayrecap' ? ['dayrecap-scan.mjs'] : []),
  ]);

  // Local fallback store if wrangler dev runs without D1 bound
  const memoryFallbackLinks = new Map();

  async function saveLink(env, record) {
    if (env.DB && typeof env.DB.prepare === 'function') {
      await env.DB.prepare(
        `INSERT INTO links (id, tool, input, options_json, storyboard_json, title, subtitle, created_at, views)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0)`,
      )
        .bind(
          record.id,
          record.tool,
          record.input,
          JSON.stringify(record.options || {}),
          JSON.stringify(record.storyboard),
          record.title,
          record.subtitle,
          record.createdAt,
        )
        .run();
      return 'd1';
    }
    memoryFallbackLinks.set(record.id, record);
    return 'memory';
  }

  async function readLink(env, id) {
    if (env.DB && typeof env.DB.prepare === 'function') {
      const row = await env.DB.prepare(
        `SELECT id, tool, input, options_json, storyboard_json, title, subtitle, created_at, views
         FROM links WHERE id = ?`,
      )
        .bind(id)
        .first();
      if (!row) return null;
      return {
        id: row.id,
        tool: row.tool,
        input: row.input,
        options: JSON.parse(row.options_json || '{}'),
        storyboard: JSON.parse(row.storyboard_json),
        title: row.title,
        subtitle: row.subtitle,
        createdAt: row.created_at,
        views: row.views || 0,
      };
    }
    return memoryFallbackLinks.get(id) || null;
  }

  async function incrementLinkViews(env, id) {
    if (env.DB && typeof env.DB.prepare === 'function') {
      await env.DB.prepare('UPDATE links SET views = views + 1 WHERE id = ?').bind(id).run();
      return;
    }
    const existing = memoryFallbackLinks.get(id);
    if (existing) existing.views = (existing.views || 0) + 1;
  }

  return {
    async fetch(request, env, ctx) {
      const url = new URL(request.url);
      const origin = url.origin;
      const pathname = url.pathname;
      const method = request.method;

      // Health endpoint
      if (pathname === '/api/health' && (method === 'GET' || method === 'HEAD')) {
        return jsonResponse({
          ok: true,
          app: cleanAppId,
          name: tool.name,
          standalone: true,
          runtime: 'cloudflare-worker',
        });
      }

      // SSRF-safe external image proxy (keeps <canvas> untainted for WebM & PNG exports)
      if (pathname === '/api/media' && (method === 'GET' || method === 'HEAD')) {
        const rawUrl = url.searchParams.get('url') || '';
        if (!rawUrl.trim()) {
          return jsonResponse({ error: 'Query parameter "url" is required' }, 400);
        }
        try {
          const result = await proxySafeImage(rawUrl);
          return new Response(method === 'HEAD' ? null : result.buffer, {
            status: 200,
            headers: {
              ...SECURITY_HEADERS,
              'Content-Type': result.contentType,
              'Content-Length': String(result.buffer.byteLength),
              'Access-Control-Allow-Origin': '*',
              'Cross-Origin-Resource-Policy': 'cross-origin',
              'Cache-Control': 'public, max-age=3600',
            },
          });
        } catch (err) {
          if (err instanceof MediaError || (err?.statusCode >= 400 && err?.statusCode < 600)) {
            return jsonResponse({ error: err.message }, err.statusCode);
          }
          return jsonResponse({ error: 'Unable to fetch remote image' }, 502);
        }
      }

      // Edge 1280x720 screenshot endpoint (strict SSRF validation + Microlink -> thum.io + 1h Cache API)
      if (pathname === '/api/screenshot' && (method === 'GET' || method === 'HEAD')) {
        const rawUrl = url.searchParams.get('url') || '';
        const checked = validatePublicUrl(rawUrl);
        if (!checked.ok) {
          return jsonResponse({ error: checked.error || checked.reason || 'Invalid public URL' }, 400);
        }

        const safeUrl = checked.url.toString();
        const edgeCache = getEdgeCache();
        const shotHash = await sha256Hex(safeUrl);
        const cacheKey = new Request(`${origin}/__cache/screenshot/${shotHash}`, { method: 'GET' });

        if (edgeCache) {
          try {
            const cached = await edgeCache.match(cacheKey);
            if (cached && cached.ok) {
              const headers = new Headers(cached.headers);
              Object.entries(SECURITY_HEADERS).forEach(([k, v]) => headers.set(k, v));
              headers.set('Access-Control-Allow-Origin', '*');
              headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
              headers.set('Cache-Control', `public, max-age=${SCREENSHOT_CACHE_MAX_AGE}`);
              headers.set('X-Screenshot-Cache', 'HIT');
              return new Response(method === 'HEAD' ? null : cached.body, {
                status: 200,
                headers,
              });
            }
          } catch {
            // Proceed to live fetch on cache read error
          }
        }

        const shot = await captureEdgeScreenshot(safeUrl);
        if (!shot) {
          return jsonResponse({ ok: false, error: 'Live screenshot unavailable' }, 502);
        }

        const baseHeaders = {
          ...SECURITY_HEADERS,
          'Content-Type': shot.contentType,
          'Content-Length': String(shot.bytes.byteLength),
          'Access-Control-Allow-Origin': '*',
          'Cross-Origin-Resource-Policy': 'cross-origin',
          'Cache-Control': `public, max-age=${SCREENSHOT_CACHE_MAX_AGE}`,
          'X-Screenshot-Provider': shot.provider,
        };

        if (edgeCache) {
          storeInEdgeCache(
            edgeCache,
            cacheKey,
            new Response(shot.bytes, { status: 200, headers: baseHeaders }),
            ctx,
          );
        }

        return new Response(method === 'HEAD' ? null : shot.bytes, {
          status: 200,
          headers: {
            ...baseHeaders,
            'X-Screenshot-Cache': 'MISS',
          },
        });
      }

      // Cloudflare Workers AI neural TTS status (Deepgram Aura-2 when env.AI is bound)
      if (pathname === '/api/tts/status' && (method === 'GET' || method === 'HEAD')) {
        const hasAi = Boolean(env?.AI && typeof env.AI.run === 'function');
        return jsonResponse({
          ok: hasAi,
          engine: hasAi ? 'cloudflare-aura-2' : 'browser-speech',
          ...(hasAi ? {} : { fallback: 'browser-speech' }),
          voices: WORKER_TTS_VOICE_LIST,
        });
      }

      // Cloudflare Workers AI neural TTS synthesis (@cf/deepgram/aura-2-en -> @cf/deepgram/aura-1)
      if (pathname === '/api/tts' && method === 'POST') {
        if (!env?.AI || typeof env.AI.run !== 'function') {
          return jsonResponse({ ok: false, fallback: 'browser-speech' }, 501);
        }

        let body;
        try {
          body = await request.json();
        } catch {
          return jsonResponse({ error: 'Invalid JSON body' }, 400);
        }

        const validated = validateWorkerTtsText(body?.text);
        if (!validated.ok) {
          return jsonResponse({ error: validated.error }, 400);
        }

        const voiceObj = resolveWorkerVoice(body?.voice);
        const safeRate = normalizeWorkerRate(body?.rate);
        const cacheHash = await sha256Hex(JSON.stringify([voiceObj.id, safeRate, validated.text]));
        const edgeCache = getEdgeCache();
        const cacheKey = new Request(`${origin}/__cache/tts/${cacheHash}.mp3`, { method: 'GET' });

        if (edgeCache) {
          try {
            const cached = await edgeCache.match(cacheKey);
            if (cached && cached.ok) {
              const headers = new Headers(cached.headers);
              Object.entries(SECURITY_HEADERS).forEach(([k, v]) => headers.set(k, v));
              headers.set('Content-Type', 'audio/mpeg');
              headers.set('Cache-Control', `public, max-age=${TTS_CACHE_MAX_AGE}`);
              headers.set('X-TTS-Engine', 'cloudflare-aura-2');
              headers.set('X-TTS-Cache', 'HIT');
              headers.set('X-TTS-Voice', voiceObj.id);
              return new Response(cached.body, { status: 200, headers });
            }
          } catch {
            // Proceed to synthesis on cache read error
          }
        }

        try {
          const result = await synthesizeWorkersAiMp3(env, validated.text, voiceObj);
          const baseHeaders = {
            ...SECURITY_HEADERS,
            'Content-Type': 'audio/mpeg',
            'Content-Length': String(result.bytes.byteLength),
            'Cache-Control': `public, max-age=${TTS_CACHE_MAX_AGE}`,
            'X-TTS-Engine': 'cloudflare-aura-2',
            'X-TTS-Voice': voiceObj.id,
            'X-TTS-Model': result.model,
          };

          if (edgeCache) {
            storeInEdgeCache(
              edgeCache,
              cacheKey,
              new Response(result.bytes, { status: 200, headers: baseHeaders }),
              ctx,
            );
          }

          return new Response(result.bytes, {
            status: 200,
            headers: {
              ...baseHeaders,
              'X-TTS-Cache': 'MISS',
            },
          });
        } catch (err) {
          return jsonResponse(
            {
              ok: false,
              fallback: 'browser-speech',
              error: err?.message || 'Workers AI TTS synthesis failed',
            },
            503,
          );
        }
      }

      // Live analyze API (defaults tool to this standalone appId)
      if (pathname === '/api/analyze' && method === 'POST') {
        let body;
        try {
          body = await request.json();
        } catch {
          return jsonResponse({ error: 'Invalid JSON body' }, 400);
        }

        const toolId = String(body?.tool || cleanAppId).trim().toLowerCase();
        const input = String(body?.input || '').trim();
        const options = body?.options && typeof body.options === 'object' ? body.options : {};

        if (!getTool(toolId)) {
          return jsonResponse({ error: `Unknown app tool: "${toolId}"` }, 400);
        }
        if (!input) {
          return jsonResponse({ error: 'Input is required' }, 400);
        }

        try {
          const storyboard = await analyzeTool({
            tool: toolId,
            input,
            options,
            origin,
            env,
          });
          return jsonResponse(storyboard, 200);
        } catch (err) {
          return jsonResponse({ error: err?.message || 'Analysis failed' }, 500);
        }
      }

      // Create persistent share link
      if (pathname === '/api/links' && method === 'POST') {
        let body;
        try {
          body = await request.json();
        } catch {
          return jsonResponse({ error: 'Invalid JSON body' }, 400);
        }

        const toolId = String(body?.tool || cleanAppId).trim().toLowerCase();
        const input = String(body?.input || '').trim();
        const options = body?.options && typeof body.options === 'object' ? body.options : {};
        const storyboard = body?.storyboard;

        const resolvedTool = getTool(toolId);
        if (!resolvedTool) {
          return jsonResponse({ error: `Unknown app tool: "${toolId}"` }, 400);
        }
        if (!input || !storyboard || typeof storyboard !== 'object' || !Array.isArray(storyboard.scenes)) {
          return jsonResponse(
            { error: 'Valid input and storyboard with scenes are required' },
            400,
          );
        }

        const id = generateLinkId(8);
        const record = {
          id,
          tool: toolId,
          input,
          options,
          storyboard,
          title: String(storyboard.title || resolvedTool.stealthMeta.title).slice(0, 160),
          subtitle: String(storyboard.subtitle || resolvedTool.stealthMeta.description).slice(0, 240),
          createdAt: Date.now(),
          views: 0,
        };

        const storageMode = await saveLink(env, record);
        const sharePath = `/share/${id}`;
        return jsonResponse(
          {
            id,
            app: cleanAppId,
            sharePath,
            shareUrl: `${origin}${sharePath}`,
            skillPath: '/SKILL.md',
            recipePath: `/skills/${toolId}.md`,
            generalSkillPath: '/skills/general.md',
            createdAt: record.createdAt,
          },
          201,
          { 'X-App-Storage': storageMode },
        );
      }

      // Fetch saved share link JSON
      const apiLinkMatch = pathname.match(/^\/api\/links\/([0-9A-Za-z]+)$/);
      if (apiLinkMatch && method === 'GET') {
        const id = apiLinkMatch[1];
        if (!LINK_ID_RE.test(id)) {
          return jsonResponse({ error: 'Link not found' }, 404);
        }
        const record = await readLink(env, id);
        if (!record) {
          return jsonResponse({ error: 'Link not found' }, 404);
        }
        return jsonResponse({
          ...record,
          app: cleanAppId,
          sharePath: `/share/${id}`,
          skillPath: '/SKILL.md',
          recipePath: `/skills/${record.tool || cleanAppId}.md`,
          generalSkillPath: '/skills/general.md',
        });
      }

      if (pathname.startsWith('/api/')) {
        return jsonResponse({ error: 'API route not found' }, 404);
      }

      // Agent Skills well-known discovery manifest (v0.2.0 + legacy /.well-known/skills/index.json)
      if (
        (pathname === '/.well-known/agent-skills/index.json' || pathname === '/.well-known/skills/index.json') &&
        (method === 'GET' || method === 'HEAD')
      ) {
        const assetRes = await env.ASSETS.fetch(
          new Request(`${origin}/.well-known/agent-skills/index.json`, { method }),
        );
        if (!assetRes.ok) {
          return new Response('Well-known skills index not found', { status: 404, headers: SECURITY_HEADERS });
        }
        const headers = new Headers(assetRes.headers);
        headers.set('Content-Type', 'application/json; charset=utf-8');
        headers.set('Cache-Control', 'public, max-age=300');
        headers.set('Access-Control-Allow-Origin', '*');
        Object.entries(SECURITY_HEADERS).forEach(([k, v]) => headers.set(k, v));
        return new Response(assetRes.body, { status: 200, headers });
      }

      // Standalone combined SKILL.md (pre-built into dist/SKILL.md by build-app.mjs)
      if (pathname === '/SKILL.md' && (method === 'GET' || method === 'HEAD')) {
        const assetRes = await env.ASSETS.fetch(new Request(`${origin}/SKILL.md`, { method }));
        if (!assetRes.ok) {
          return new Response('SKILL.md not found', { status: 404, headers: SECURITY_HEADERS });
        }
        const headers = new Headers(assetRes.headers);
        headers.set('Content-Type', 'text/markdown; charset=utf-8');
        headers.set('Cache-Control', 'public, max-age=300');
        Object.entries(SECURITY_HEADERS).forEach(([k, v]) => headers.set(k, v));
        return new Response(assetRes.body, { status: 200, headers });
      }

      // Allowlisted /skills/:file
      if (pathname.startsWith('/skills/') && (method === 'GET' || method === 'HEAD')) {
        const file = pathname.slice('/skills/'.length);
        if (!allowedSkillFiles.has(file)) {
          return new Response('Skill file not found', { status: 404, headers: SECURITY_HEADERS });
        }
        const assetRes = await env.ASSETS.fetch(new Request(`${origin}/skills/${file}`, { method }));
        if (!assetRes.ok) {
          return new Response('Skill file not found', { status: 404, headers: SECURITY_HEADERS });
        }
        const ext = file.slice(file.lastIndexOf('.')).toLowerCase();
        const headers = new Headers(assetRes.headers);
        headers.set('Content-Type', SKILL_MIME[ext] || 'text/plain; charset=utf-8');
        headers.set('Cache-Control', 'public, max-age=300');
        Object.entries(SECURITY_HEADERS).forEach(([k, v]) => headers.set(k, v));
        return new Response(assetRes.body, { status: 200, headers });
      }

      // Share page (/share/:id)
      const shareMatch = pathname.match(/^\/share\/([0-9A-Za-z]+)\/?$/);
      if (shareMatch && (method === 'GET' || method === 'HEAD')) {
        const id = shareMatch[1];
        const template = await loadIndexTemplate(env, origin);
        const record = LINK_ID_RE.test(id) ? await readLink(env, id) : null;

        if (!record) {
          const ogBlock = buildOgBlock({
            title: `Link Not Found — ${tool.name}`,
            description: 'This shared preview link does not exist or has expired.',
            siteName: appMeta.siteName,
            url: `${origin}/share/${id}`,
            imageUrl: `${origin}/og.png`,
            themeColor: appMeta.themeColor,
            noindex: true,
          });
          const html = injectHtml(template, {
            ogBlock,
            bootData: {
              mode: 'app',
              route: 'not-found',
              tool: cleanAppId,
              appName: tool.name,
              standalone: true,
              shareId: id,
              origin,
            },
          });
          return htmlResponse(html, 404, {
            'X-Robots-Tag': 'noindex, nofollow',
            'Cache-Control': 'no-store',
          });
        }

        const isPreview = url.searchParams.get('preview') === '1';
        if (!isPreview && method === 'GET') {
          record.views = (record.views || 0) + 1;
          if (ctx && typeof ctx.waitUntil === 'function') {
            ctx.waitUntil(incrementLinkViews(env, id));
          } else {
            await incrementLinkViews(env, id);
          }
        }

        const recordTool = getTool(record.tool) || tool;
        const ogBlock = buildOgBlock({
          title: record.title || recordTool.stealthMeta.title,
          description: record.subtitle || recordTool.stealthMeta.description,
          siteName: recordTool.stealthMeta.siteName,
          url: `${origin}/share/${id}`,
          imageUrl: `${origin}/og.png`,
          themeColor: recordTool.theme.bg,
          noindex: true,
        });

        const payload = {
          id: record.id,
          tool: record.tool || cleanAppId,
          appName: recordTool.name,
          input: record.input,
          options: record.options || {},
          storyboard: record.storyboard,
          createdAt: record.createdAt,
          views: record.views || 0,
          sharePath: `/share/${record.id}`,
          skillPath: '/SKILL.md',
          recipePath: `/skills/${record.tool || cleanAppId}.md`,
          generalSkillPath: '/skills/general.md',
        };

        const html = injectHtml(template, {
          ogBlock,
          bootData: {
            mode: 'app',
            route: 'share',
            tool: record.tool || cleanAppId,
            appName: recordTool.name,
            standalone: true,
            shareId: record.id,
            views: record.views || 0,
            origin,
          },
          payloadData: payload,
        });

        return htmlResponse(html, 200, {
          'X-Robots-Tag': 'noindex, nofollow',
          'Cache-Control': 'no-store',
        });
      }

      // Standalone app home (/ or /index.html)
      if ((pathname === '/' || pathname === '/index.html') && (method === 'GET' || method === 'HEAD')) {
        const template = await loadIndexTemplate(env, origin);
        const ogBlock = buildOgBlock({
          title: appMeta.title,
          description: appMeta.description,
          siteName: appMeta.siteName,
          url: `${origin}/`,
          imageUrl: `${origin}/og.png`,
          themeColor: appMeta.themeColor,
          noindex: false,
        });
        const html = injectHtml(template, {
          ogBlock,
          bootData: {
            mode: 'app',
            route: 'app',
            tool: cleanAppId,
            appName: tool.name,
            standalone: true,
            origin,
          },
        });
        return htmlResponse(html, 200, { 'Cache-Control': 'no-cache' });
      }

      // Fall through to Cloudflare Workers Static Assets
      return env.ASSETS.fetch(request);
    },
  };
}
