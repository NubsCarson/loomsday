// Monorepo End-to-End Verification Suite (10 Standalone Apps + Loomsday Directory)
// Builds all 11 apps/*/dist/ bundles, runs static & hardware-probe audits,
// launches apps/loomsday (:4180) and all 10 standalone servers (:4181-4189, :4191),
// verifies every route, /<slug> shortcut redirects, skill endpoints, /api/tts, /api/media, /api/screenshot,
// live analyzer, share link, bespoke assets, and strict isolation of the 10 standalone apps
// (zero directory/Hub leaks), then shuts down all 11 servers cleanly. Zero external deps.

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { APP_PORTS, TOOLS } from '../packages/core/tools.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const HOST = '127.0.0.1';
const DIRECTORY_PORT = 4180;
const STANDALONE_FORBIDDEN_BRAND_RE = /clipstack|loomsday/i;
const FORBIDDEN_HUB_RE = /STUDIO DIRECTORY|Back to .*Hub|&larr;\s*Hub/i;
const NUMERIC_KICKER_RE = /^\d{1,2}\s*\//;

const APPS = [
  {
    id: 'vibedrop',
    port: APP_PORTS.vibedrop,
    input: TOOLS.vibedrop.examples[0].value,
    options: { scope: 'full-stack', chainVideo: 'yes' },
  },
  {
    id: 'shiplog',
    port: APP_PORTS.shiplog,
    input: TOOLS.shiplog.examples[0].value,
    options: { timeframe: '30d', tone: 'crisp' },
  },
  {
    id: 'launchcut',
    port: APP_PORTS.launchcut,
    input: TOOLS.launchcut.examples[0].value,
    options: { pacing: '35s', aspect: '16:9' },
  },
  {
    id: 'prwalk',
    port: APP_PORTS.prwalk,
    input: TOOLS.prwalk.examples[0].value,
    options: { perspective: 'reviewer' },
  },
  {
    id: 'chalkboard',
    port: APP_PORTS.chalkboard,
    input: TOOLS.chalkboard.examples[0].value,
    options: { pace: '3b1b' },
  },
  {
    id: 'roastpage',
    port: APP_PORTS.roastpage,
    input: TOOLS.roastpage.examples[0].value,
    options: { spice: 'yc' },
  },
  {
    id: 'gitwrapped',
    port: APP_PORTS.gitwrapped,
    input: TOOLS.gitwrapped.examples[0].value,
    options: { tone: 'savage' },
  },
  {
    id: 'releasecast',
    port: APP_PORTS.releasecast,
    input: TOOLS.releasecast.examples[0].value,
    options: { audience: 'customers' },
  },
  {
    id: 'repotour',
    port: APP_PORTS.repotour,
    input: TOOLS.repotour.examples[0].value,
    options: { lens: 'read5' },
  },
  {
    id: 'tldrreel',
    port: APP_PORTS.tldrreel,
    input: TOOLS.tldrreel.examples[0].value,
    options: { aspect: '9:16' },
  },
];

const SHARED_ASSETS = [
  { path: '/favicon.svg', type: 'image/svg+xml' },
  { path: '/favicon-32.png', type: 'image/png', png: true },
  { path: '/favicon-192.png', type: 'image/png', png: true },
  { path: '/apple-touch-icon.png', type: 'image/png', png: true },
  { path: '/og.png', type: 'image/png', png: true },
  { path: '/site.webmanifest', type: 'application/manifest+json' },
  { path: '/robots.txt', type: 'text/plain' },
  { path: '/sitemap.xml', type: 'application/xml' },
  { path: '/styles.css', type: 'text/css' },
  { path: '/app.js', type: 'text/javascript' },
  { path: '/icons.js', type: 'text/javascript' },
  { path: '/audio.js', type: 'text/javascript' },
  { path: '/player.js', type: 'text/javascript' },
  { path: '/receipt.js', type: 'text/javascript' },
  { path: '/lib/tools.js', type: 'text/javascript' },
];

const DIRECTORY_ASSETS = [
  { path: '/favicon.svg', type: 'image/svg+xml' },
  { path: '/favicon-32.png', type: 'image/png', png: true },
  { path: '/favicon-192.png', type: 'image/png', png: true },
  { path: '/apple-touch-icon.png', type: 'image/png', png: true },
  { path: '/og.png', type: 'image/png', png: true },
  { path: '/site.webmanifest', type: 'application/manifest+json' },
  { path: '/robots.txt', type: 'text/plain' },
  { path: '/sitemap.xml', type: 'application/xml' },
  { path: '/styles.css', type: 'text/css' },
  { path: '/app.js', type: 'text/javascript' },
  { path: '/icons.js', type: 'text/javascript' },
  { path: '/lib/tools.js', type: 'text/javascript' },
];

let passed = 0;
let failed = 0;

async function test(name, fn) {
  const start = Date.now();
  try {
    await fn();
    passed += 1;
    console.log(`  PASS  ${name} (${Date.now() - start}ms)`);
  } catch (err) {
    failed += 1;
    console.error(`  FAIL  ${name}`);
    console.error(`        ${err && err.stack ? err.stack : String(err)}`);
  }
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function hasPngSignature(buf) {
  return (
    buf.length > 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  );
}

function hasJpegSignature(buf) {
  return buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
}

function hasAudioSignature(buf, ct) {
  if (buf.length < 16) return false;
  if (ct.includes('audio/wav') || ct.includes('audio/x-wav')) {
    return buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WAVE';
  }
  const isId3 = buf.slice(0, 3).toString('ascii') === 'ID3';
  const isFrameSync = buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
  return isId3 || isFrameSync;
}

function extractMeta(html, attrName, attrVal) {
  const re = new RegExp(`<meta\\s+[^>]*${attrName}="${attrVal}"[^>]*content="([^"]*)"`, 'i');
  const m = html.match(re);
  if (m) return m[1];
  const rev = new RegExp(`<meta\\s+[^>]*content="([^"]*)"[^>]*${attrName}="${attrVal}"`, 'i');
  const m2 = html.match(rev);
  return m2 ? m2[1] : null;
}

async function waitForHealth(baseUrl, timeoutMs = 10000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return;
    } catch {
      // Still starting
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  throw new Error(`Timed out waiting for ${baseUrl}/api/health`);
}

async function stopChild(child) {
  if (!child || child.exitCode !== null) return;
  await new Promise((resolve) => {
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore
      }
      resolve();
    }, 2500);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    try {
      child.kill('SIGTERM');
    } catch {
      clearTimeout(timer);
      resolve();
    }
  });
}

async function main() {
  console.log('[verify] Running private monorepo build, static audits, TTS/media/screenshot, Loomsday (:4180), and 10-app live suite...');

  await test('Build all 11 apps (apps/loomsday + 10 standalone apps) via scripts/build-all.mjs', async () => {
    execFileSync(process.execPath, [path.join(ROOT, 'scripts', 'build-all.mjs')], {
      cwd: ROOT,
      stdio: 'pipe',
    });

    // 1. Directory app dist/
    const dirDist = path.join(ROOT, 'apps', 'loomsday', 'dist');
    const dirRequired = [
      'index.html',
      'styles.css',
      'app.js',
      'icons.js',
      'lib/tools.js',
      'favicon.svg',
      'favicon-32.png',
      'favicon-192.png',
      'apple-touch-icon.png',
      'og.png',
      'site.webmanifest',
      'robots.txt',
      'sitemap.xml',
      '_headers',
      'SKILL.md',
      'skills/general.md',
      'skills/master.md',
      'skills/probe.mjs',
      'skills/media-fetch.mjs',
      'skills/sfx.mjs',
      'skills/voice-auto.py',
      'skills/stage-template.tsx',
      ...APPS.map((a) => `skills/${a.id}.md`),
    ];
    for (const rel of dirRequired) {
      const full = path.join(dirDist, rel);
      assert.ok(fs.existsSync(full), `Missing apps/loomsday/dist/${rel}`);
      assert.ok(fs.statSync(full).size > 0, `Empty apps/loomsday/dist/${rel}`);
    }

    // 2. All 10 standalone apps dist/
    for (const app of APPS) {
      const distDir = path.join(ROOT, 'apps', app.id, 'dist');
      const required = [
        'index.html',
        'styles.css',
        'app.js',
        'icons.js',
        'audio.js',
        'player.js',
        'receipt.js',
        'lib/tools.js',
        'favicon.svg',
        'favicon-32.png',
        'favicon-192.png',
        'apple-touch-icon.png',
        'og.png',
        'site.webmanifest',
        'robots.txt',
        'sitemap.xml',
        '_headers',
        'SKILL.md',
        'skills/general.md',
        'skills/master.md',
        `skills/${app.id}.md`,
        'skills/probe.mjs',
        'skills/media-fetch.mjs',
        'skills/sfx.mjs',
        'skills/voice-auto.py',
        'skills/stage-template.tsx',
      ];
      for (const rel of required) {
        const full = path.join(distDir, rel);
        assert.ok(fs.existsSync(full), `Missing apps/${app.id}/dist/${rel}`);
        assert.ok(fs.statSync(full).size > 0, `Empty apps/${app.id}/dist/${rel}`);
      }
    }
  });

  await test('packages/skill-engine/probe.mjs --json detects host hardware cleanly', async () => {
    const out = execFileSync(
      process.execPath,
      [path.join(ROOT, 'packages', 'skill-engine', 'probe.mjs'), '--json'],
      { cwd: ROOT, encoding: 'utf8' }
    );
    const data = JSON.parse(out);
    assert.ok(data.system && data.system.osName, 'Missing system.osName');
    assert.ok(data.gpu && data.gpu.backend, 'Missing gpu.backend');
    assert.ok(data.profile && data.profile.voiceTier, 'Missing profile.voiceTier');
    assert.ok(data.profile.videoEncoder, 'Missing profile.videoEncoder');
  });

  await test('Zero emojis, zero leaked paths/secrets across repo, and ZERO ClipStack/Loomsday leaks in packages/ or 10 standalone apps', async () => {
    const skipDirs = new Set(['node_modules', '.git', 'dist', 'data', '.wrangler', '.cache', '__pycache__']);
    const skipFiles = new Set(['wrangler.local.jsonc']);
    const binExts = new Set(['.png', '.jpg', '.jpeg', '.webp', '.ico', '.wav', '.mp3', '.mp4', '.webm']);
    const emojiRe = /\p{Extended_Pictographic}/gu;
    const localPathRe = /[A-Za-z]:\\Users\\|[A-Za-z]:\/Users\/|\/Users\/[A-Za-z0-9._-]+\/|\/home\/[A-Za-z0-9._-]+\//g;
    const secretRe = /\b(sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|xoxb-[A-Za-z0-9-]+|AIza[0-9A-Za-z-_]{30,})\b/g;
    const uuidRe = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
    const issues = [];

    const walk = (dir) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        if (skipDirs.has(ent.name)) continue;
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) walk(full);
        else if (!skipFiles.has(ent.name) && !binExts.has(path.extname(ent.name).toLowerCase())) {
          const rel = path.relative(ROOT, full).replace(/\\/g, '/');
          const text = fs.readFileSync(full, 'utf8');
          if (emojiRe.test(text)) issues.push(`EMOJI:${rel}`);
          if (localPathRe.test(text)) issues.push(`PATH:${rel}`);
          if (secretRe.test(text)) issues.push(`SECRET:${rel}`);
          if (uuidRe.test(text)) issues.push(`UUID:${rel}`);
          const isStandaloneScope =
            rel.startsWith('packages/') ||
            (rel.startsWith('apps/') && !rel.startsWith('apps/loomsday/'));
          if (isStandaloneScope && STANDALONE_FORBIDDEN_BRAND_RE.test(text)) {
            issues.push(`BRAND_LEAK:${rel}`);
          }
        }
      }
    };
    walk(ROOT);
    assert.equal(issues.length, 0, `Static audit failed: ${issues.join(', ')}`);
  });

  const children = [];
  try {
    // Spawn 11th app: Loomsday Directory on :4180
    const dirProc = spawn(process.execPath, [path.join(ROOT, 'apps', 'loomsday', 'server.mjs')], {
      cwd: ROOT,
      env: { ...process.env, HOST, PORT: String(DIRECTORY_PORT) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    children.push({ id: 'loomsday', proc: dirProc });

    // Spawn all 10 standalone apps on :4181-4189 & :4191
    for (const app of APPS) {
      const proc = spawn(process.execPath, [path.join(ROOT, 'apps', app.id, 'server.mjs')], {
        cwd: ROOT,
        env: { ...process.env, HOST, PORT: String(app.port) },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      children.push({ id: app.id, proc });
    }

    await Promise.all([
      waitForHealth(`http://${HOST}:${DIRECTORY_PORT}`),
      ...APPS.map((a) => waitForHealth(`http://${HOST}:${a.port}`)),
    ]);

    // --- 11th App: Loomsday Directory (:4180) ---
    const dirBase = `http://${HOST}:${DIRECTORY_PORT}`;

    await test(`[loomsday:${DIRECTORY_PORT}] directory /, /api/health, /api/apps, /<slug> 302 redirects, /SKILL.md, all 18 /skills/*, assets`, async () => {
      const hRes = await fetch(`${dirBase}/api/health`);
      assert.equal(hRes.status, 200);
      const health = await hRes.json();
      assert.equal(health.ok, true);
      assert.equal(health.app, 'loomsday');
      assert.equal(health.directory, true);
      assert.equal(health.apps, 10);

      const appsRes = await fetch(`${dirBase}/api/apps`);
      assert.equal(appsRes.status, 200);
      const appsJson = await appsRes.json();
      assert.ok(Array.isArray(appsJson.apps) && appsJson.apps.length === 10);

      const pageRes = await fetch(`${dirBase}/`);
      assert.equal(pageRes.status, 200);
      const html = await pageRes.text();
      assert.ok(html.includes('Loomsday'), 'Directory / missing Loomsday title');
      assert.ok(html.includes("It's like Doomsday for Loom."), 'Directory / missing motto');
      assert.ok(html.includes('__DIRECTORY_BOOT__'), 'Directory / missing __DIRECTORY_BOOT__');

      // Shortcut redirects: /<slug>, trailing slash, and query string preservation
      const redirShiplog = await fetch(`${dirBase}/shiplog`, { redirect: 'manual' });
      assert.equal(redirShiplog.status, 302, `/shiplog expected 302, got ${redirShiplog.status}`);
      assert.equal(redirShiplog.headers.get('location'), `http://${HOST}:${APP_PORTS.shiplog}/`);

      const redirTrail = await fetch(`${dirBase}/shiplog/`, { redirect: 'manual' });
      assert.equal(redirTrail.status, 302, `/shiplog/ expected 302, got ${redirTrail.status}`);
      assert.equal(redirTrail.headers.get('location'), `http://${HOST}:${APP_PORTS.shiplog}/`);

      const redirQuery = await fetch(`${dirBase}/roastpage?input=https%3A%2F%2Fmeatproxy.help`, { redirect: 'manual' });
      assert.equal(redirQuery.status, 302, `/roastpage?input=... expected 302, got ${redirQuery.status}`);
      assert.equal(
        redirQuery.headers.get('location'),
        `http://${HOST}:${APP_PORTS.roastpage}/?input=https%3A%2F%2Fmeatproxy.help`,
      );

      for (const app of APPS) {
        const r = await fetch(`${dirBase}/${app.id}`, { redirect: 'manual' });
        assert.equal(r.status, 302, `/${app.id} expected 302, got ${r.status}`);
        assert.equal(r.headers.get('location'), `http://${HOST}:${app.port}/`);
      }

      const skillFiles = [
        '/SKILL.md',
        '/skills/SKILL.md',
        '/skills/general.md',
        '/skills/master.md',
        '/skills/probe.mjs',
        '/skills/media-fetch.mjs',
        '/skills/sfx.mjs',
        '/skills/voice-auto.py',
        '/skills/stage-template.tsx',
        ...APPS.map((a) => `/skills/${a.id}.md`),
      ];
      for (const ep of skillFiles) {
        const r = await fetch(`${dirBase}${ep}`);
        assert.equal(r.status, 200, `loomsday${ep} returned ${r.status}`);
        const txt = await r.text();
        assert.ok(txt.trim().length > 50, `loomsday${ep} unexpectedly short`);
      }

      const bad = await fetch(`${dirBase}/skills/..%2Fpackage.json`);
      assert.ok(bad.status === 400 || bad.status === 404, `loomsday traversal returned ${bad.status}`);

      for (const asset of DIRECTORY_ASSETS) {
        const r = await fetch(`${dirBase}${asset.path}`);
        assert.equal(r.status, 200, `loomsday${asset.path} returned ${r.status}`);
        const ct = (r.headers.get('content-type') || '').toLowerCase();
        assert.ok(ct.includes(asset.type), `loomsday${asset.path} ct="${ct}" missing "${asset.type}"`);
        const buf = Buffer.from(await r.arrayBuffer());
        assert.ok(buf.length > 0, `loomsday${asset.path} empty`);
        if (asset.png) assert.ok(hasPngSignature(buf), `loomsday${asset.path} invalid PNG`);
      }
    });

    // --- Neural TTS, Real Media Proxy, and Live Screenshot Endpoint Tests ---
    const shiplogBase = `http://${HOST}:${APP_PORTS.shiplog}`;
    const launchcutBase = `http://${HOST}:${APP_PORTS.launchcut}`;

    await test('POST /api/tts returns real neural audio (>4KB, valid magic, X-TTS-Engine) + fast cached hit + 400 validation', async () => {
      const statusRes = await fetch(`${shiplogBase}/api/tts/status`);
      assert.equal(statusRes.status, 200);
      const statusBody = await statusRes.json();
      assert.equal(statusBody.ok, true);
      assert.ok(Array.isArray(statusBody.voices) && statusBody.voices.length >= 4);

      const line = 'ShipLog turns live GitHub commits into a crisp team recap with real voiceover.';
      const res1 = await fetch(`${shiplogBase}/api/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: line, voice: 'andrew', rate: '+0%' }),
      });
      assert.equal(res1.status, 200);
      const ct = (res1.headers.get('content-type') || '').toLowerCase();
      assert.ok(ct.includes('audio/mpeg') || ct.includes('audio/wav'), `Unexpected TTS ct: ${ct}`);
      const engine = res1.headers.get('x-tts-engine');
      assert.ok(engine && ['qwen3', 'edge-tts', 'sapi'].includes(engine), `Unexpected X-TTS-Engine: ${engine}`);
      const buf1 = Buffer.from(await res1.arrayBuffer());
      assert.ok(buf1.length > 4000, `TTS audio too small: ${buf1.length} bytes`);
      assert.ok(hasAudioSignature(buf1, ct), 'Invalid MP3/WAV signature');

      const t2 = Date.now();
      const res2 = await fetch(`${shiplogBase}/api/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: line, voice: 'andrew', rate: '+0%' }),
      });
      assert.equal(res2.status, 200);
      const buf2 = Buffer.from(await res2.arrayBuffer());
      const warmMs = Date.now() - t2;
      assert.equal(buf2.length, buf1.length);
      assert.ok(warmMs < 500 || res2.headers.get('x-tts-cache') === 'hit', `Cached TTS hit too slow: ${warmMs}ms`);

      const emptyRes = await fetch(`${shiplogBase}/api/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: '   ', voice: 'andrew' }),
      });
      assert.equal(emptyRes.status, 400);

      const longRes = await fetch(`${shiplogBase}/api/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'a'.repeat(650), voice: 'andrew' }),
      });
      assert.equal(longRes.status, 400);
    });

    await test('GET /api/media proxies real GitHub avatar with CORS and blocks SSRF / non-image targets', async () => {
      const avatarUrl = encodeURIComponent('https://avatars.githubusercontent.com/u/1?v=4');
      const res = await fetch(`${shiplogBase}/api/media?url=${avatarUrl}`);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('access-control-allow-origin'), '*');
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      assert.ok(ct.startsWith('image/'), `Expected image/* content-type, got ${ct}`);
      const buf = Buffer.from(await res.arrayBuffer());
      assert.ok(buf.length > 1000 && (hasPngSignature(buf) || hasJpegSignature(buf)), 'Invalid proxied image bytes');

      const ssrfLoop = await fetch(`${shiplogBase}/api/media?url=${encodeURIComponent('http://127.0.0.1:4182/')}`);
      assert.equal(ssrfLoop.status, 400);

      const ssrfMeta = await fetch(`${shiplogBase}/api/media?url=${encodeURIComponent('http://169.254.169.254/latest/meta-data/')}`);
      assert.equal(ssrfMeta.status, 400);

      const nonImg = await fetch(`${shiplogBase}/api/media?url=${encodeURIComponent('https://meatproxy.help/')}`);
      assert.ok(nonImg.status === 415 || nonImg.status === 400, `Non-image URL returned ${nonImg.status}`);
    });

    await test('GET /api/screenshot captures real live JPEG of https://meatproxy.help and blocks SSRF', async () => {
      const target = encodeURIComponent('https://meatproxy.help');
      const res = await fetch(`${launchcutBase}/api/screenshot?url=${target}`);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('access-control-allow-origin'), '*');
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      assert.ok(ct.includes('image/jpeg') || ct.includes('image/png'), `Unexpected screenshot ct: ${ct}`);
      const buf = Buffer.from(await res.arrayBuffer());
      assert.ok(buf.length > 8000, `Screenshot unexpectedly small: ${buf.length} bytes`);
      assert.ok(hasJpegSignature(buf) || hasPngSignature(buf), 'Invalid JPEG/PNG signature');

      const ssrfShot = await fetch(`${launchcutBase}/api/screenshot?url=${encodeURIComponent('http://127.0.0.1:4183/')}`);
      assert.equal(ssrfShot.status, 400);
    });

    // --- All 10 Standalone Apps Full Contract Suite ---
    const ogTitles = new Set();
    const faviconHashes = new Set();
    const ogPngHashes = new Set();

    for (const app of APPS) {
      const base = `http://${HOST}:${app.port}`;

      await test(`[${app.id}:${app.port}] health, standalone /, unique OG, zero Hub/Loomsday/ClipStack leaks`, async () => {
        const hRes = await fetch(`${base}/api/health`);
        assert.equal(hRes.status, 200);
        const health = await hRes.json();
        assert.equal(health.ok, true);
        assert.equal(health.app, app.id);
        assert.equal(health.standalone, true);

        const res = await fetch(`${base}/`);
        assert.equal(res.status, 200);
        const html = await res.text();
        assert.ok(!STANDALONE_FORBIDDEN_BRAND_RE.test(html), `${app.id} / leaked forbidden directory brand`);
        assert.ok(!FORBIDDEN_HUB_RE.test(html), `${app.id} / leaked Hub UI`);
        assert.ok(html.includes(`data-app="${app.id}"`), `${app.id} missing data-app`);
        assert.ok(html.includes('data-standalone="true"'), `${app.id} missing data-standalone`);
        assert.ok(html.includes('__APP_BOOT__'), `${app.id} missing __APP_BOOT__`);

        const ogTitle = extractMeta(html, 'property', 'og:title');
        assert.ok(ogTitle && ogTitle.length > 4, `${app.id} missing og:title`);
        assert.ok(!ogTitles.has(ogTitle), `Duplicate og:title on ${app.id}: ${ogTitle}`);
        ogTitles.add(ogTitle);
      });

      await test(`[${app.id}:${app.port}] /SKILL.md + all /skills/* (incl. media-fetch.mjs) + traversal guard`, async () => {
        const endpoints = [
          '/SKILL.md',
          '/skills/general.md',
          '/skills/master.md',
          `/skills/${app.id}.md`,
          '/skills/probe.mjs',
          '/skills/media-fetch.mjs',
          '/skills/sfx.mjs',
          '/skills/voice-auto.py',
          '/skills/stage-template.tsx',
        ];
        for (const ep of endpoints) {
          const res = await fetch(`${base}${ep}`);
          assert.equal(res.status, 200, `${app.id}${ep} returned ${res.status}`);
          const txt = await res.text();
          assert.ok(txt.trim().length > 50, `${app.id}${ep} unexpectedly short`);
          assert.ok(!STANDALONE_FORBIDDEN_BRAND_RE.test(txt), `${app.id}${ep} leaked forbidden directory brand`);
        }
        const bad = await fetch(`${base}/skills/..%2Fpackage.json`);
        assert.ok(bad.status === 400 || bad.status === 404, `${app.id} traversal returned ${bad.status}`);
      });

      await test(`[${app.id}:${app.port}] POST /api/analyze (dank example, real media, clean kickers) + share + assets`, async () => {
        const aRes = await fetch(`${base}/api/analyze`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ input: app.input, options: app.options }),
        });
        assert.equal(aRes.status, 200, `${app.id} /api/analyze returned ${aRes.status}`);
        const sb = await aRes.json();
        assert.equal(sb.tool, app.id);
        assert.ok(sb.appName && sb.appName.length > 2, `${app.id} missing appName`);
        assert.ok(Array.isArray(sb.scenes) && sb.scenes.length >= 4, `${app.id} scenes < 4`);
        assert.ok(sb.media && typeof sb.media === 'object', `${app.id} missing media object`);
        for (const sc of sb.scenes) {
          assert.ok(!NUMERIC_KICKER_RE.test(sc.kicker || ''), `${app.id} numeric kicker prefix: ${sc.kicker}`);
          assert.ok(sc.narration && sc.narration.length >= 10, `${app.id} empty narration on ${sc.id}`);
        }
        assert.ok(sb.artifacts?.agentPrompt?.length > 40, `${app.id} missing agentPrompt`);
        assert.ok(sb.artifacts?.oneLineCommand?.length > 20, `${app.id} missing oneLineCommand`);
        assert.ok(!STANDALONE_FORBIDDEN_BRAND_RE.test(JSON.stringify(sb)), `${app.id} analyze leaked forbidden directory brand`);

        const lRes = await fetch(`${base}/api/links`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ input: app.input, options: app.options, storyboard: sb }),
        });
        assert.equal(lRes.status, 201);
        const created = await lRes.json();
        assert.match(created.id, /^[0-9A-Za-z]{8}$/);
        assert.equal(created.sharePath, `/share/${created.id}`);

        const sRes = await fetch(`${base}${created.sharePath}`);
        assert.equal(sRes.status, 200);
        assert.equal(sRes.headers.get('x-robots-tag'), 'noindex, nofollow');
        const sHtml = await sRes.text();
        assert.ok(sHtml.includes('<meta name="robots" content="noindex, nofollow">'));
        assert.ok(!STANDALONE_FORBIDDEN_BRAND_RE.test(sHtml), `${app.id} /share leaked forbidden directory brand`);
        const match = sHtml.match(/<script id="initial-payload" type="application\/json">([\s\S]*?)<\/script>/);
        assert.ok(match, `${app.id} /share missing #initial-payload`);
        const hydrated = JSON.parse(match[1]);
        assert.equal(hydrated.id, created.id);
        assert.equal(hydrated.tool, app.id);

        const gRes = await fetch(`${base}/api/links/${created.id}`);
        assert.equal(gRes.status, 200);
        const record = await gRes.json();
        assert.ok(record.views >= 1);

        const missRes = await fetch(`${base}/api/links/NoSuch99`);
        assert.equal(missRes.status, 404);

        for (const asset of SHARED_ASSETS) {
          const r = await fetch(`${base}${asset.path}`);
          assert.equal(r.status, 200, `${app.id}${asset.path} returned ${r.status}`);
          const ct = (r.headers.get('content-type') || '').toLowerCase();
          assert.ok(ct.includes(asset.type), `${app.id}${asset.path} ct="${ct}" missing "${asset.type}"`);
          const buf = Buffer.from(await r.arrayBuffer());
          assert.ok(buf.length > 0, `${app.id}${asset.path} empty`);
          if (asset.png) assert.ok(hasPngSignature(buf), `${app.id}${asset.path} invalid PNG`);
          if (asset.path === '/favicon.svg') faviconHashes.add(sha256(buf));
          if (asset.path === '/og.png') ogPngHashes.add(sha256(buf));
        }
      });
    }

    await test('All 10 standalone apps have distinct favicon.svg, og.png, and OG titles', async () => {
      assert.equal(ogTitles.size, 10);
      assert.equal(faviconHashes.size, 10);
      assert.equal(ogPngHashes.size, 10);
    });
  } finally {
    await Promise.all(children.map((c) => stopChild(c.proc)));
  }

  console.log(`\n[verify] Summary: ${passed} passed, ${failed} failed.`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error('[verify] Fatal error:', err);
  process.exit(1);
});
