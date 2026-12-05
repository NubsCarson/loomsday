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

      // Live headless screenshots require local Chromium runtime (graceful 404 on edge)
      if (pathname === '/api/screenshot' && (method === 'GET' || method === 'HEAD')) {
        const rawUrl = url.searchParams.get('url') || '';
        const checked = validatePublicUrl(rawUrl);
        if (!checked.ok) {
          return jsonResponse({ error: checked.reason || 'Invalid public URL' }, 400);
        }
        return jsonResponse({ ok: false, error: 'Live screenshot unavailable in Worker runtime' }, 404);
      }

      // Worker TTS status & clean 501 browser-speech fallback (no local TTS runtime on edge)
      if (pathname === '/api/tts/status' && (method === 'GET' || method === 'HEAD')) {
        return jsonResponse({
          ok: false,
          engine: 'browser-speech',
          fallback: 'browser-speech',
          voices: [
            { id: 'andrew', label: 'Andrew', neuralVoice: 'en-US-AndrewNeural' },
            { id: 'brian', label: 'Brian', neuralVoice: 'en-US-BrianNeural' },
            { id: 'emma', label: 'Emma', neuralVoice: 'en-US-EmmaNeural' },
            { id: 'guy', label: 'Guy', neuralVoice: 'en-US-GuyNeural' },
            { id: 'steffan', label: 'Steffan', neuralVoice: 'en-US-SteffanNeural' },
          ],
        });
      }

      if (pathname === '/api/tts' && method === 'POST') {
        return jsonResponse({ ok: false, fallback: 'browser-speech' }, 501);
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
