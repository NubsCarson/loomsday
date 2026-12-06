// Standalone Node ESM HTTP server factory for a single app (full route & API parity with create-worker.mjs)
// Zero external npm dependencies; Node 20+ / 26+ ESM.

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { webcrypto } from 'node:crypto';
import { getTool, getAppMeta } from './tools.js';
import { analyzeTool } from './fetchers.js';
import {
  buildStandaloneSkill,
  buildWellKnownSkillsIndex,
  getAllowedSkillFiles,
  resolveSkillSourceFile,
} from './skill-bundle.mjs';
import { synthesizeSpeech, getTtsStatus, TtsInputError } from './tts.mjs';
import {
  proxySafeImage,
  captureLiveScreenshot,
  validatePublicUrl,
  MediaError,
} from './media.mjs';

const BASE62 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
const LINK_ID_RE = /^[0-9A-Za-z]{4,32}$/;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.py': 'text/x-python; charset=utf-8',
  '.tsx': 'text/plain; charset=utf-8',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

function generateLinkId(length = 8) {
  const bytes = new Uint8Array(length);
  webcrypto.getRandomValues(bytes);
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

function sendJson(res, status, data, extraHeaders = {}) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

function sendHtml(res, status, html, extraHeaders = {}) {
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'text/html; charset=utf-8',
    ...extraHeaders,
  });
  res.end(html);
}

function readBody(req, maxBytes = 384 * 1024) {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function serveFile(res, filePath, method, extraHeaders = {}) {
  try {
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) return false;
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': contentType,
      'Content-Length': stat.size,
      ...extraHeaders,
    });
    if (method === 'HEAD') {
      res.end();
      return true;
    }
    const content = await fs.readFile(filePath);
    res.end(content);
    return true;
  } catch {
    return false;
  }
}

/**
 * Create (and optionally start) a completely standalone HTTP server for one app.
 * @param {{ appId: string, port?: number, host?: string, appDir: string, rootDir: string, autoStart?: boolean }} config
 */
export function createAppServer({ appId, port, host, appDir, rootDir, autoStart = true }) {
  const cleanAppId = String(appId || '').trim().toLowerCase();
  const tool = getTool(cleanAppId);
  const appMeta = getAppMeta(cleanAppId);
  if (!tool || !appMeta) {
    throw new Error(`Unknown standalone appId "${appId}"`);
  }

  const listenHost = process.env.HOST || host || '127.0.0.1';
  const listenPort = Number(process.env.PORT || port || tool.port);

  const appPublicDir = path.join(appDir, 'public');
  const appDataDir = path.join(appDir, 'data');
  const linksFile = path.join(appDataDir, 'links.json');

  const uiDir = path.join(rootDir, 'packages', 'ui');
  const playerDir = path.join(rootDir, 'packages', 'player');
  const coreDir = path.join(rootDir, 'packages', 'core');
  const skillEngineDir = path.join(rootDir, 'packages', 'skill-engine');
  const ttsCacheDir = path.join(rootDir, '.cache', 'tts');
  const shotCacheDir = path.join(rootDir, '.cache', 'shots');

  const sharedAssetMap = new Map([
    ['/styles.css', path.join(uiDir, 'styles.css')],
    ['/app.js', path.join(uiDir, 'app.js')],
    ['/icons.js', path.join(uiDir, 'icons.js')],
    ['/audio.js', path.join(playerDir, 'audio.js')],
    ['/player.js', path.join(playerDir, 'player.js')],
    ['/receipt.js', path.join(playerDir, 'receipt.js')],
    ['/lib/tools.js', path.join(coreDir, 'tools.js')],
    ['/lib/agent-deeplinks.js', path.join(coreDir, 'agent-deeplinks.js')],
  ]);

  let linksCache = null;
  let writeChain = Promise.resolve();

  async function loadLinksMap() {
    if (linksCache) return linksCache;
    linksCache = new Map();
    try {
      const raw = await fs.readFile(linksFile, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        for (const [id, rec] of Object.entries(parsed)) {
          if (rec && typeof rec === 'object') {
            linksCache.set(id, rec);
          }
        }
      }
    } catch {
      // First run or missing links.json — start empty
    }
    return linksCache;
  }

  function persistLinksMap() {
    writeChain = writeChain.then(async () => {
      const map = await loadLinksMap();
      await fs.mkdir(appDataDir, { recursive: true });
      const obj = Object.fromEntries(map.entries());
      const tmpFile = `${linksFile}.tmp`;
      await fs.writeFile(tmpFile, JSON.stringify(obj, null, 2), 'utf8');
      await fs.rename(tmpFile, linksFile);
    });
    return writeChain;
  }

  function getOrigin(req) {
    const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
    const reqHost = req.headers['x-forwarded-host'] || req.headers.host || `${listenHost}:${listenPort}`;
    return `${proto}://${reqHost}`;
  }

  async function readIndexTemplate() {
    return fs.readFile(path.join(appPublicDir, 'index.html'), 'utf8');
  }

  async function handleRequest(req, res) {
    const method = req.method || 'GET';
    const origin = getOrigin(req);
    const url = new URL(req.url || '/', origin);
    const pathname = url.pathname;

    // Health endpoint
    if (pathname === '/api/health' && (method === 'GET' || method === 'HEAD')) {
      return sendJson(res, 200, {
        ok: true,
        app: cleanAppId,
        name: tool.name,
        standalone: true,
        port: listenPort,
        runtime: 'node',
      });
    }

    // SSRF-safe external image proxy (keeps <canvas> untainted for WebM & PNG exports)
    if (pathname === '/api/media' && (method === 'GET' || method === 'HEAD')) {
      const rawUrl = url.searchParams.get('url') || '';
      if (!rawUrl.trim()) {
        return sendJson(res, 400, { error: 'Query parameter "url" is required' });
      }
      try {
        const result = await proxySafeImage(rawUrl);
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': result.contentType,
          'Content-Length': result.buffer.length,
          'Access-Control-Allow-Origin': '*',
          'Cross-Origin-Resource-Policy': 'cross-origin',
          'Cache-Control': 'public, max-age=3600',
        });
        res.end(method === 'HEAD' ? undefined : result.buffer);
        return;
      } catch (err) {
        if (err instanceof MediaError || (err?.statusCode >= 400 && err?.statusCode < 600)) {
          return sendJson(res, err.statusCode, { error: err.message });
        }
        return sendJson(res, 502, { error: 'Unable to fetch remote image' });
      }
    }

    // Live headless Chromium screenshot endpoint (disk-cached in .cache/shots/)
    if (pathname === '/api/screenshot' && (method === 'GET' || method === 'HEAD')) {
      const rawUrl = url.searchParams.get('url') || '';
      const checked = validatePublicUrl(rawUrl);
      if (!checked.ok) {
        return sendJson(res, 400, { error: checked.reason || 'Invalid public URL' });
      }
      try {
        const shot = await captureLiveScreenshot(checked.url.toString(), shotCacheDir);
        if (!shot || !shot.buffer || shot.buffer.length === 0) {
          return sendJson(res, 404, { ok: false, error: 'Live screenshot unavailable' });
        }
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': shot.contentType || 'image/jpeg',
          'Content-Length': shot.buffer.length,
          'Access-Control-Allow-Origin': '*',
          'Cross-Origin-Resource-Policy': 'cross-origin',
          'Cache-Control': 'public, max-age=1800',
          'X-Screenshot-Cache': shot.cached ? 'hit' : 'miss',
        });
        res.end(method === 'HEAD' ? undefined : shot.buffer);
        return;
      } catch {
        return sendJson(res, 404, { ok: false, error: 'Live screenshot unavailable' });
      }
    }

    // TTS status endpoint
    if (pathname === '/api/tts/status' && (method === 'GET' || method === 'HEAD')) {
      const status = await getTtsStatus();
      return sendJson(res, 200, status);
    }

    // Neural TTS synthesis endpoint
    if (pathname === '/api/tts' && method === 'POST') {
      let body;
      try {
        const raw = await readBody(req, 16 * 1024);
        body = raw ? JSON.parse(raw) : {};
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Invalid JSON body' });
      }

      try {
        const result = await synthesizeSpeech({
          text: body?.text,
          voice: body?.voice,
          rate: body?.rate,
          cacheDir: ttsCacheDir,
        });
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': result.contentType,
          'Content-Length': result.buffer.length,
          'Cache-Control': 'public, max-age=86400',
          'X-TTS-Engine': result.engine,
          'X-TTS-Cache': result.cached ? 'hit' : 'miss',
          'X-TTS-Voice': result.voice,
        });
        res.end(result.buffer);
        return;
      } catch (err) {
        if (err instanceof TtsInputError || err?.statusCode === 400) {
          return sendJson(res, 400, { error: err.message });
        }
        return sendJson(res, 503, {
          ok: false,
          fallback: 'browser-speech',
          error: err?.message || 'TTS synthesis unavailable',
        });
      }
    }

    // Live analyze API (defaults tool to this standalone appId)
    if (pathname === '/api/analyze' && method === 'POST') {
      let body;
      try {
        const raw = await readBody(req, 64 * 1024);
        body = raw ? JSON.parse(raw) : {};
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Invalid JSON body' });
      }

      const toolId = String(body.tool || cleanAppId).trim().toLowerCase();
      const input = String(body.input || '').trim();
      const options = body.options && typeof body.options === 'object' ? body.options : {};

      if (!getTool(toolId)) {
        return sendJson(res, 400, { error: `Unknown app tool: "${toolId}"` });
      }
      if (!input) {
        return sendJson(res, 400, { error: 'Input is required' });
      }

      try {
        const storyboard = await analyzeTool({
          tool: toolId,
          input,
          options,
          origin,
          env: process.env,
        });
        return sendJson(res, 200, storyboard);
      } catch (err) {
        return sendJson(res, 500, { error: err.message || 'Analysis failed' });
      }
    }

    // Create persistent share link inside apps/<appId>/data/links.json
    if (pathname === '/api/links' && method === 'POST') {
      let body;
      try {
        const raw = await readBody(req, 384 * 1024);
        body = raw ? JSON.parse(raw) : {};
      } catch (err) {
        return sendJson(res, 400, { error: err.message || 'Invalid JSON body' });
      }

      const toolId = String(body.tool || cleanAppId).trim().toLowerCase();
      const input = String(body.input || '').trim();
      const options = body.options && typeof body.options === 'object' ? body.options : {};
      const storyboard = body.storyboard;

      const resolvedTool = getTool(toolId);
      if (!resolvedTool) {
        return sendJson(res, 400, { error: `Unknown app tool: "${toolId}"` });
      }
      if (!input || !storyboard || typeof storyboard !== 'object' || !Array.isArray(storyboard.scenes)) {
        return sendJson(res, 400, { error: 'Valid input and storyboard with scenes are required' });
      }

      const map = await loadLinksMap();
      let id = generateLinkId(8);
      while (map.has(id)) {
        id = generateLinkId(8);
      }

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

      map.set(id, record);
      await persistLinksMap();

      const sharePath = `/share/${id}`;
      return sendJson(res, 201, {
        id,
        app: cleanAppId,
        sharePath,
        shareUrl: `${origin}${sharePath}`,
        skillPath: '/SKILL.md',
        recipePath: `/skills/${toolId}.md`,
        generalSkillPath: '/skills/general.md',
        createdAt: record.createdAt,
      });
    }

    // Fetch saved share link JSON
    const apiLinkMatch = pathname.match(/^\/api\/links\/([0-9A-Za-z]+)$/);
    if (apiLinkMatch && method === 'GET') {
      const id = apiLinkMatch[1];
      if (!LINK_ID_RE.test(id)) {
        return sendJson(res, 404, { error: 'Link not found' });
      }
      const map = await loadLinksMap();
      const record = map.get(id);
      if (!record) {
        return sendJson(res, 404, { error: 'Link not found' });
      }
      return sendJson(res, 200, {
        ...record,
        app: cleanAppId,
        sharePath: `/share/${id}`,
        skillPath: '/SKILL.md',
        recipePath: `/skills/${record.tool || cleanAppId}.md`,
        generalSkillPath: '/skills/general.md',
      });
    }

    if (pathname.startsWith('/api/')) {
      return sendJson(res, 404, { error: 'API route not found' });
    }

    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { ...SECURITY_HEADERS, Allow: 'GET, HEAD, POST' });
      res.end('Method Not Allowed');
      return;
    }

    // Agent Skills well-known discovery manifest (v0.2.0 + legacy Hermes /.well-known/skills/index.json)
    if (pathname === '/.well-known/agent-skills/index.json' || pathname === '/.well-known/skills/index.json') {
      try {
        const skillMarkdown = await buildStandaloneSkill({ appId: cleanAppId, skillEngineDir });
        const manifest = buildWellKnownSkillsIndex({
          name: tool.id,
          description: tool.stealthMeta?.description || tool.tagline,
          skillMarkdown,
          files: getAllowedSkillFiles(cleanAppId).map((f) => `skills/${f}`),
        });
        const buf = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': 'application/json; charset=utf-8',
          'Content-Length': buf.length,
          'Cache-Control': 'public, max-age=300',
          'Access-Control-Allow-Origin': '*',
        });
        res.end(method === 'HEAD' ? undefined : buf);
      } catch {
        res.writeHead(500, SECURITY_HEADERS);
        res.end('Well-known skills index unavailable');
      }
      return;
    }

    // Standalone combined app skill (GET /SKILL.md)
    if (pathname === '/SKILL.md') {
      try {
        const skillMarkdown = await buildStandaloneSkill({ appId: cleanAppId, skillEngineDir });
        const buf = Buffer.from(skillMarkdown, 'utf8');
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          'Content-Type': 'text/markdown; charset=utf-8',
          'Content-Length': buf.length,
          'Cache-Control': 'public, max-age=300',
        });
        res.end(method === 'HEAD' ? undefined : buf);
      } catch {
        res.writeHead(404, SECURITY_HEADERS);
        res.end('SKILL.md not found');
      }
      return;
    }

    // Allowlisted skill executables, recipe, and general skill (/skills/:file)
    if (pathname.startsWith('/skills/')) {
      const file = pathname.slice('/skills/'.length);
      const resolved = resolveSkillSourceFile(skillEngineDir, cleanAppId, file);
      if (!resolved) {
        res.writeHead(404, SECURITY_HEADERS);
        res.end('Skill file not found');
        return;
      }
      const ok = await serveFile(res, resolved, method, {
        'Cache-Control': 'public, max-age=300',
      });
      if (!ok) {
        res.writeHead(404, SECURITY_HEADERS);
        res.end('Skill file not found');
      }
      return;
    }

    // Share page (/share/:id)
    const shareMatch = pathname.match(/^\/share\/([0-9A-Za-z]+)\/?$/);
    if (shareMatch) {
      const id = shareMatch[1];
      const template = await readIndexTemplate();
      const map = await loadLinksMap();
      const record = LINK_ID_RE.test(id) ? map.get(id) : null;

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
        return sendHtml(res, 404, html, {
          'X-Robots-Tag': 'noindex, nofollow',
          'Cache-Control': 'no-store',
        });
      }

      const isPreview = url.searchParams.get('preview') === '1';
      if (!isPreview && method === 'GET') {
        record.views = (record.views || 0) + 1;
        await persistLinksMap();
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

      return sendHtml(res, 200, html, {
        'X-Robots-Tag': 'noindex, nofollow',
        'Cache-Control': 'no-store',
      });
    }

    // Standalone app home (/ or /index.html)
    if (pathname === '/' || pathname === '/index.html') {
      const template = await readIndexTemplate();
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
      return sendHtml(res, 200, html, { 'Cache-Control': 'no-cache' });
    }

    // Shared UI, player, and core browser modules
    const sharedFilePath = sharedAssetMap.get(pathname);
    if (sharedFilePath) {
      const ok = await serveFile(res, sharedFilePath, method, {
        'Cache-Control': 'public, max-age=60',
      });
      if (ok) return;
    }

    // App-specific static assets inside apps/<appId>/public/
    const relPath = pathname.replace(/^\/+/, '');
    const resolvedPublic = path.resolve(appPublicDir);
    const safePath = path.resolve(resolvedPublic, relPath);
    if (safePath.startsWith(resolvedPublic + path.sep)) {
      const ok = await serveFile(res, safePath, method, {
        'Cache-Control': 'public, max-age=300',
      });
      if (ok) return;
    }

    res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
  }

  const server = http.createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      console.error(`[${cleanAppId} server] Unhandled error:`, err);
      if (!res.headersSent) {
        res.writeHead(500, { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Internal server error' }));
      }
    });
  });

  function start() {
    return new Promise((resolve) => {
      server.listen(listenPort, listenHost, () => {
        console.log(`[${cleanAppId}] ${tool.name} listening on http://${listenHost}:${listenPort}`);
        resolve(server);
      });
    });
  }

  function close() {
    return new Promise((resolve) => {
      server.close(() => resolve());
    });
  }

  if (autoStart) {
    start();
    const shutdown = () => {
      server.close(() => process.exit(0));
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  }

  return {
    server,
    appId: cleanAppId,
    tool,
    host: listenHost,
    port: listenPort,
    start,
    close,
  };
}
