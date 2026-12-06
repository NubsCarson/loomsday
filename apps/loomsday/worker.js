// Standalone Cloudflare Worker for Loomsday Directory (Workers Static Assets)
// Full route parity with apps/loomsday/server.mjs.

import { TOOL_IDS, TOOL_LIST, APP_PORTS } from '../../packages/core/tools.js';

const TOOL_ID_SET = new Set(TOOL_IDS);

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

function resolveAppUrls(env = {}) {
  const urls = {};
  const host = env?.APP_BASE_HOST || '127.0.0.1';
  for (const id of TOOL_IDS) {
    const envKey = `APP_URL_${id.toUpperCase()}`;
    const override = env?.[envKey] ? String(env[envKey]).trim().replace(/\/+$/, '') : '';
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

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = url.origin;
    const pathname = url.pathname;
    const method = request.method;

    if (pathname === '/api/health' && (method === 'GET' || method === 'HEAD')) {
      return jsonResponse({
        ok: true,
        app: 'loomsday',
        directory: true,
        apps: TOOL_LIST.length,
        runtime: 'cloudflare-worker',
      });
    }

    if (pathname === '/api/apps' && (method === 'GET' || method === 'HEAD')) {
      const appUrls = resolveAppUrls(env);
      return jsonResponse({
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
      return jsonResponse({ error: 'API route not found' }, 404);
    }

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

    if (pathname.startsWith('/skills/') && (method === 'GET' || method === 'HEAD')) {
      const file = pathname.slice('/skills/'.length);
      if (!ALLOWED_SKILL_FILES.has(file)) {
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

    // Shortcut redirects: /<toolId> (optional trailing slash) -> standalone app origin preserving query string
    if (method === 'GET' || method === 'HEAD') {
      const slugMatch = pathname.match(/^\/([a-z0-9-]+)\/?$/i);
      if (slugMatch) {
        const slug = slugMatch[1].toLowerCase();
        if (TOOL_ID_SET.has(slug)) {
          const appUrls = resolveAppUrls(env);
          const location = `${appUrls[slug]}/${url.search}`;
          return new Response(null, {
            status: 302,
            headers: {
              ...SECURITY_HEADERS,
              Location: location,
              'Cache-Control': 'no-store',
            },
          });
        }
      }
    }

    if ((pathname === '/' || pathname === '/index.html') && (method === 'GET' || method === 'HEAD')) {
      const templateRes = await env.ASSETS.fetch(new Request(`${origin}/index.html`));
      if (!templateRes.ok) {
        return new Response('Missing index.html', { status: 500, headers: SECURITY_HEADERS });
      }
      const template = await templateRes.text();
      const bootData = {
        app: 'loomsday',
        directory: true,
        origin,
        appUrls: resolveAppUrls(env),
      };
      const html = injectHtml(template, { origin, bootData });
      return new Response(method === 'HEAD' ? null : html, {
        status: 200,
        headers: {
          ...SECURITY_HEADERS,
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache',
        },
      });
    }

    return env.ASSETS.fetch(request);
  },
};
