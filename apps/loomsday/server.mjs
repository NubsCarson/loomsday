// Standalone Node ESM server for Loomsday Directory (port 4180)
// Links to all 11 independent standalone apps and serves the Universal Agent Skill.
// Zero external npm dependencies; Node 20+ / 26+ ESM.

import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOL_IDS, TOOL_LIST, APP_PORTS } from '../../packages/core/tools.js';
import { buildWellKnownSkillsIndex } from '../../packages/core/skill-bundle.mjs';

const APP_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(APP_DIR, '..', '..');
const PUBLIC_DIR = path.join(APP_DIR, 'public');
const SKILL_ENGINE_DIR = path.join(ROOT_DIR, 'packages', 'skill-engine');
const CORE_DIR = path.join(ROOT_DIR, 'packages', 'core');
const UI_DIR = path.join(ROOT_DIR, 'packages', 'ui');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 4180);

const TOOL_ID_SET = new Set(TOOL_IDS);
const GENERAL_SKILL_ALIASES = new Set(['SKILL.md', 'general.md', 'master.md']);
const ALLOWED_SKILL_FILES = new Set([
  'SKILL.md',
  'general.md',
  'master.md',
  'probe.mjs',
  'voice-auto.py',
  'sfx.mjs',
  'media-fetch.mjs',
  'stage-template.tsx',
  'dayrecap-scan.mjs',
  ...TOOL_IDS.map((id) => `${id}.md`),
]);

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

function resolveAppUrls(env = process.env) {
  const urls = {};
  const host = env.APP_BASE_HOST || '127.0.0.1';
  for (const id of TOOL_IDS) {
    const envKey = `APP_URL_${id.toUpperCase()}`;
    const override = env[envKey] ? String(env[envKey]).trim().replace(/\/+$/, '') : '';
    urls[id] = override || `http://${host}:${APP_PORTS[id]}`;
  }
  return urls;
}

function buildOgBlock({ origin }) {
  const title = "Loomsday — It's like Doomsday for Loom.";
  const description =
    'Drop a link or idea. Skip the 4-minute screen recording — launch 11 standalone studios with neural voiceover, real screenshots, and one hardware-detecting SKILL.md.';
  const lines = [
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeAttr(description)}">`,
    '<meta name="theme-color" content="#0e0e0e">',
    `<link rel="canonical" href="${escapeAttr(`${origin}/`)}">`,
    '<meta property="og:type" content="website">',
    '<meta property="og:site_name" content="Loomsday">',
    `<meta property="og:title" content="${escapeAttr(title)}">`,
    `<meta property="og:description" content="${escapeAttr(description)}">`,
    `<meta property="og:url" content="${escapeAttr(`${origin}/`)}">`,
    `<meta property="og:image" content="${escapeAttr(`${origin}/og.png`)}">`,
    '<meta property="og:image:width" content="1200">',
    '<meta property="og:image:height" content="630">',
    '<meta name="twitter:card" content="summary_large_image">',
    `<meta name="twitter:title" content="${escapeAttr(title)}">`,
    `<meta name="twitter:description" content="${escapeAttr(description)}">`,
    `<meta name="twitter:image" content="${escapeAttr(`${origin}/og.png`)}">`,
    '<link rel="manifest" href="/site.webmanifest">',
  ];
  return `<!-- OG:START -->\n  ${lines.join('\n  ')}\n  <!-- OG:END -->`;
}

function injectHtml(template, { origin, bootData }) {
  let html = template;
  const ogBlock = buildOgBlock({ origin });
  if (/<!--\s*OG:START\s*-->[\s\S]*?<!--\s*OG:END\s*-->/.test(html)) {
    html = html.replace(/<!--\s*OG:START\s*-->[\s\S]*?<!--\s*OG:END\s*-->/, ogBlock);
  } else {
    html = html.replace('</head>', `  ${ogBlock}\n</head>`);
  }

  const bootScript =
    `<!-- BOOT:START -->\n` +
    `  <script id="directory-boot" type="application/json">${safeJsonForScript(bootData)}</script>\n` +
    `  <script>try{window.__DIRECTORY_BOOT__=JSON.parse(document.getElementById('directory-boot').textContent)}catch(e){}</script>\n` +
    `  <!-- BOOT:END -->`;

  if (/<!--\s*BOOT:START\s*-->[\s\S]*?<!--\s*BOOT:END\s*-->/.test(html)) {
    html = html.replace(/<!--\s*BOOT:START\s*-->[\s\S]*?<!--\s*BOOT:END\s*-->/, bootScript);
  } else {
    html = html.replace('</body>', `  ${bootScript}\n</body>`);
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

export function createDirectoryServer({ host = HOST, port = PORT, autoStart = true } = {}) {
  const listenHost = String(host || '127.0.0.1');
  const listenPort = Number(port || 4180);

  function getOrigin(req) {
    const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
    const reqHost = req.headers['x-forwarded-host'] || req.headers.host || `${listenHost}:${listenPort}`;
    return `${proto}://${reqHost}`;
  }

  async function handleRequest(req, res) {
    const method = req.method || 'GET';
    const origin = getOrigin(req);
    const url = new URL(req.url || '/', origin);
    const pathname = url.pathname;

    if (pathname === '/api/health' && (method === 'GET' || method === 'HEAD')) {
      return sendJson(res, 200, {
        ok: true,
        app: 'loomsday',
        directory: true,
        apps: TOOL_LIST.length,
        port: listenPort,
        runtime: 'node',
      });
    }

    if (pathname === '/api/apps' && (method === 'GET' || method === 'HEAD')) {
      const appUrls = resolveAppUrls(process.env);
      return sendJson(res, 200, {
        apps: TOOL_LIST.map((t) => ({
          id: t.id,
          name: t.name,
          category: t.category,
          chromeLabel: t.chromeLabel,
          tagline: t.tagline,
          port: APP_PORTS[t.id],
          url: appUrls[t.id],
          skillUrl: `${appUrls[t.id]}/SKILL.md`,
        })),
      });
    }

    if (pathname.startsWith('/api/')) {
      return sendJson(res, 404, { error: 'API route not found' });
    }

    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { ...SECURITY_HEADERS, Allow: 'GET, HEAD' });
      res.end('Method Not Allowed');
      return;
    }

    // Agent Skills well-known discovery manifest (v0.2.0 + legacy Hermes /.well-known/skills/index.json)
    if (pathname === '/.well-known/agent-skills/index.json' || pathname === '/.well-known/skills/index.json') {
      try {
        const skillMarkdown = await fs.readFile(path.join(SKILL_ENGINE_DIR, 'SKILL.md'), 'utf8');
        const manifest = buildWellKnownSkillsIndex({
          name: 'loomsday',
          description:
            'Universal hardware-adaptive AI video and VibeStack studio engine for 11 standalone apps.',
          skillMarkdown,
          files: Array.from(ALLOWED_SKILL_FILES).map((f) => `skills/${f}`),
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

    // Universal general SKILL.md
    if (pathname === '/SKILL.md') {
      const ok = await serveFile(res, path.join(SKILL_ENGINE_DIR, 'SKILL.md'), method, {
        'Cache-Control': 'public, max-age=300',
      });
      if (!ok) {
        res.writeHead(404, SECURITY_HEADERS);
        res.end('SKILL.md not found');
      }
      return;
    }

    // Allowlisted /skills/:file (general skill, executables, and all 11 app recipes)
    if (pathname.startsWith('/skills/')) {
      const file = pathname.slice('/skills/'.length);
      if (!ALLOWED_SKILL_FILES.has(file)) {
        res.writeHead(404, SECURITY_HEADERS);
        res.end('Skill file not found');
        return;
      }
      const sourceName = GENERAL_SKILL_ALIASES.has(file) ? 'SKILL.md' : file;
      const baseDir = path.resolve(SKILL_ENGINE_DIR);
      const resolved = path.resolve(baseDir, sourceName);
      if (!resolved.startsWith(baseDir + path.sep)) {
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

    // Shared browser catalog, agent deeplinks & icons
    if (pathname === '/lib/tools.js') {
      const ok = await serveFile(res, path.join(CORE_DIR, 'tools.js'), method, {
        'Cache-Control': 'public, max-age=60',
      });
      if (ok) return;
    }

    if (pathname === '/lib/agent-deeplinks.js') {
      const ok = await serveFile(res, path.join(CORE_DIR, 'agent-deeplinks.js'), method, {
        'Cache-Control': 'public, max-age=60',
      });
      if (ok) return;
    }

    if (pathname === '/icons.js') {
      const ok = await serveFile(res, path.join(UI_DIR, 'icons.js'), method, {
        'Cache-Control': 'public, max-age=60',
      });
      if (ok) return;
    }

    // Shortcut redirects: /<toolId> (optional trailing slash) -> standalone app origin preserving query string
    const slugMatch = pathname.match(/^\/([a-z0-9-]+)\/?$/i);
    if (slugMatch) {
      const slug = slugMatch[1].toLowerCase();
      if (TOOL_ID_SET.has(slug)) {
        const appUrls = resolveAppUrls(process.env);
        const location = `${appUrls[slug]}/${url.search}`;
        res.writeHead(302, {
          ...SECURITY_HEADERS,
          Location: location,
          'Cache-Control': 'no-store',
        });
        res.end();
        return;
      }
    }

    // Directory homepage (/ or /index.html)
    if (pathname === '/' || pathname === '/index.html') {
      const template = await fs.readFile(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
      const bootData = {
        app: 'loomsday',
        directory: true,
        origin,
        appUrls: resolveAppUrls(process.env),
      };
      const html = injectHtml(template, { origin, bootData });
      res.writeHead(200, {
        ...SECURITY_HEADERS,
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache',
      });
      res.end(method === 'HEAD' ? undefined : html);
      return;
    }

    // Static assets inside apps/loomsday/public/
    const relPath = pathname.replace(/^\/+/, '');
    const resolvedPublic = path.resolve(PUBLIC_DIR);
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
      console.error('[loomsday directory] Unhandled error:', err);
      if (!res.headersSent) {
        res.writeHead(500, { ...SECURITY_HEADERS, 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Internal server error' }));
      }
    });
  });

  function start() {
    return new Promise((resolve) => {
      server.listen(listenPort, listenHost, () => {
        console.log(`[loomsday] Loomsday Directory listening on http://${listenHost}:${listenPort}`);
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

  return { server, host: listenHost, port: listenPort, start, close };
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  createDirectoryServer();
}
