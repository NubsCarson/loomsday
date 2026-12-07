// Monorepo End-to-End Verification Suite (11 Standalone Apps + Loomsday Directory)
// Builds all 12 apps/*/dist/ bundles, runs static, wrangler, hardware-probe, dayrecap-scan,
// Cloudflare Worker Aura-2 TTS mock, and agent-deeplinks (desktop/ios/android) checks,
// launches apps/loomsday (:4180) and all 11 standalone servers (:4181-4189, :4191, :4192),
// verifies every route, /<slug> shortcut redirects, /.well-known/* manifests, skill endpoints,
// /api/tts, /api/media, /api/screenshot, live analyzer, share links, bespoke assets, and strict
// isolation of all 11 standalone apps (zero directory/Hub leaks), then shuts down cleanly.

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { APP_PORTS, TOOLS } from '../packages/core/tools.js';
import {
  detectPlatform,
  buildAgentLauncher,
  buildCompactSkillCommand,
  extractRepoContext,
} from '../packages/core/agent-deeplinks.js';
import { createAppWorker } from '../packages/core/create-worker.mjs';
import { redactSensitive } from '../packages/skill-engine/dayrecap-scan.mjs';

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
    options: { timeframe: '30d', tone: 'team-sync' },
  },
  {
    id: 'launchcut',
    port: APP_PORTS.launchcut,
    input: TOOLS.launchcut.examples[0].value,
    options: { pacing: 'crisp', aspect: '16:9' },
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
    options: { audience: 'customer' },
  },
  {
    id: 'repotour',
    port: APP_PORTS.repotour,
    input: TOOLS.repotour.examples[0].value,
    options: { lens: 'onboarding' },
  },
  {
    id: 'tldrreel',
    port: APP_PORTS.tldrreel,
    input: TOOLS.tldrreel.examples[0].value,
    options: { aspect: '9:16' },
  },
  {
    id: 'dayrecap',
    port: APP_PORTS.dayrecap,
    input: TOOLS.dayrecap.examples[1]?.value || 'torvalds',
    options: { window: '24h', aspect: '16:9', tone: 'standup' },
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
  { path: '/lib/agent-deeplinks.js', type: 'text/javascript' },
  { path: '/.well-known/agent-skills/index.json', type: 'application/json' },
  { path: '/.well-known/skills/index.json', type: 'application/json' },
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
  { path: '/lib/agent-deeplinks.js', type: 'text/javascript' },
  { path: '/.well-known/agent-skills/index.json', type: 'application/json' },
  { path: '/.well-known/skills/index.json', type: 'application/json' },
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

function hasMp3Signature(buf) {
  if (buf.length < 16) return false;
  const isId3 = buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33;
  const isFrameSync =
    buf[0] === 0xff &&
    (buf[1] & 0xe0) === 0xe0 &&
    (buf[1] & 0x18) !== 0x08 &&
    (buf[1] & 0x06) !== 0x00;
  return isId3 || isFrameSync;
}

function hasAudioSignature(buf, ct) {
  if (buf.length < 16) return false;
  if (ct.includes('audio/wav') || ct.includes('audio/x-wav')) {
    return buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WAVE';
  }
  return hasMp3Signature(buf);
}

function makeSyntheticMp3Bytes(size = 4608) {
  const bytes = new Uint8Array(size);
  // ID3v2.3 header ("ID3") followed by valid MPEG-1 Layer III frame sync bytes
  bytes[0] = 0x49;
  bytes[1] = 0x44;
  bytes[2] = 0x33;
  bytes[3] = 0x03;
  bytes[4] = 0x00;
  bytes[10] = 0xff;
  bytes[11] = 0xfb;
  bytes[12] = 0x90;
  bytes[13] = 0x00;
  for (let i = 14; i < size; i += 1) {
    bytes[i] = (i * 31) & 0xff;
  }
  return bytes;
}

function extractMeta(html, attrName, attrVal) {
  const re = new RegExp(`<meta\\s+[^>]*${attrName}="${attrVal}"[^>]*content="([^"]*)"`, 'i');
  const m = html.match(re);
  if (m) return m[1];
  const rev = new RegExp(`<meta\\s+[^>]*content="([^"]*)"[^>]*${attrName}="${attrVal}"`, 'i');
  const m2 = html.match(rev);
  return m2 ? m2[1] : null;
}

async function verifyWellKnownManifest(base, expectedName) {
  for (const endpoint of ['/.well-known/agent-skills/index.json', '/.well-known/skills/index.json']) {
    const res = await fetch(`${base}${endpoint}`);
    assert.equal(res.status, 200, `${expectedName}${endpoint} returned ${res.status}`);
    assert.equal(
      res.headers.get('access-control-allow-origin'),
      '*',
      `${expectedName}${endpoint} missing Access-Control-Allow-Origin: *`,
    );
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    assert.ok(ct.includes('application/json'), `${expectedName}${endpoint} bad ct: ${ct}`);
    const body = await res.json();
    assert.ok(
      typeof body.$schema === 'string' && body.$schema.includes('agentskills.io/discovery/0.2.0'),
      `${expectedName}${endpoint} missing Agent Skills v0.2.0 $schema`,
    );
    assert.ok(Array.isArray(body.skills) && body.skills.length >= 1, `${expectedName}${endpoint} missing skills[]`);
    const entry = body.skills[0];
    assert.equal(entry.name, expectedName, `${expectedName}${endpoint} wrong skill name: ${entry.name}`);
    assert.equal(entry.url, '/SKILL.md', `${expectedName}${endpoint} wrong skill url: ${entry.url}`);
    assert.match(entry.digest, /^sha256:[0-9a-f]{64}$/, `${expectedName}${endpoint} invalid sha256 digest`);
    assert.ok(Array.isArray(entry.files) && entry.files.includes('SKILL.md'), `${expectedName}${endpoint} missing files[]`);
  }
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
  console.log('[verify] Running 12-app monorepo build, static/wrangler audits, dayrecap-scan, worker AI TTS, deeplinks, and live suite...');

  await test('Build all 12 apps (apps/loomsday + 11 standalone apps) via scripts/build-all.mjs', async () => {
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
      'lib/agent-deeplinks.js',
      '.well-known/agent-skills/index.json',
      '.well-known/skills/index.json',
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
      'skills/dayrecap-scan.mjs',
      ...APPS.map((a) => `skills/${a.id}.md`),
    ];
    for (const rel of dirRequired) {
      const full = path.join(dirDist, rel);
      assert.ok(fs.existsSync(full), `Missing apps/loomsday/dist/${rel}`);
      assert.ok(fs.statSync(full).size > 0, `Empty apps/loomsday/dist/${rel}`);
    }

    // 2. All 11 standalone apps dist/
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
        'lib/agent-deeplinks.js',
        '.well-known/agent-skills/index.json',
        '.well-known/skills/index.json',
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
        ...(app.id === 'vibedrop' ? ['skills/launchcut.md'] : []),
        ...(app.id === 'dayrecap' ? ['skills/dayrecap-scan.mjs'] : []),
      ];
      for (const rel of required) {
        const full = path.join(distDir, rel);
        assert.ok(fs.existsSync(full), `Missing apps/${app.id}/dist/${rel}`);
        assert.ok(fs.statSync(full).size > 0, `Empty apps/${app.id}/dist/${rel}`);
      }
    }
  });

  await test('All 12 wrangler.jsonc configs declare /.well-known/* and standalone AI bindings', async () => {
    const dirWrangler = JSON.parse(
      fs.readFileSync(path.join(ROOT, 'apps', 'loomsday', 'wrangler.jsonc'), 'utf8'),
    );
    assert.ok(
      Array.isArray(dirWrangler.assets?.run_worker_first) &&
        dirWrangler.assets.run_worker_first.includes('/.well-known/*'),
      'loomsday wrangler.jsonc missing /.well-known/* in run_worker_first',
    );
    for (const app of APPS) {
      assert.ok(
        dirWrangler.assets.run_worker_first.includes(`/${app.id}`),
        `loomsday wrangler.jsonc missing /${app.id} in run_worker_first`,
      );
      const cfg = JSON.parse(
        fs.readFileSync(path.join(ROOT, 'apps', app.id, 'wrangler.jsonc'), 'utf8'),
      );
      assert.equal(cfg.ai?.binding, 'AI', `${app.id} wrangler.jsonc missing ai.binding = "AI"`);
      assert.ok(
        Array.isArray(cfg.assets?.run_worker_first) &&
          cfg.assets.run_worker_first.includes('/.well-known/*'),
        `${app.id} wrangler.jsonc missing /.well-known/* in run_worker_first`,
      );
    }
  });

  await test('packages/skill-engine/probe.mjs --json detects host hardware cleanly', async () => {
    const out = execFileSync(
      process.execPath,
      [path.join(ROOT, 'packages', 'skill-engine', 'probe.mjs'), '--json'],
      { cwd: ROOT, encoding: 'utf8' },
    );
    const data = JSON.parse(out);
    assert.ok(data.system && data.system.osName, 'Missing system.osName');
    assert.ok(data.gpu && data.gpu.backend, 'Missing gpu.backend');
    assert.ok(data.profile && data.profile.voiceTier, 'Missing profile.voiceTier');
    assert.ok(data.profile.videoEncoder, 'Missing profile.videoEncoder');
  });

  await test('packages/skill-engine/dayrecap-scan.mjs --json runs cleanly with strict secret redaction', async () => {
    const out = execFileSync(
      process.execPath,
      [path.join(ROOT, 'packages', 'skill-engine', 'dayrecap-scan.mjs'), '--json', '--roots', ROOT],
      { cwd: ROOT, encoding: 'utf8' },
    );
    const report = JSON.parse(out);
    assert.equal(report.schemaVersion, '1.0');
    assert.equal(report.privacy?.redactionApplied, true);
    assert.equal(report.privacy?.rawPromptsIncluded, false);
    assert.equal(report.privacy?.envFilesRead, false);
    assert.ok(typeof report.summary?.localCommits === 'number');
    assert.ok(Array.isArray(report.git?.activeRepos));
    assert.ok(Array.isArray(report.agents?.byTool) && report.agents.byTool.length === 4);

    // Ensure scanned JSON itself leaks zero home paths or credentials
    const leakHomeRe = /[A-Za-z]:\\Users\\|[A-Za-z]:\/Users\/|\/Users\/[A-Za-z0-9._-]+\/|\/home\/[A-Za-z0-9._-]+\//;
    const leakSecretRe = /\b(sk-[A-Za-z0-9]{16,}|ghp_[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|xoxb-[A-Za-z0-9-]+|AIza[0-9A-Za-z-_]{30,})\b/;
    assert.ok(!leakHomeRe.test(out), 'dayrecap-scan --json leaked a local user home path');
    assert.ok(!leakSecretRe.test(out), 'dayrecap-scan --json leaked a credential token');

    // Unit-check redactSensitive against dynamically built synthetic secrets/PII
    const fakeOpenAi = ['sk', '-', 'proj', '-', 'AbCdEf1234567890GhIjKl'].join('');
    const fakeGh = ['ghp', '_', 'A1b2C3d4E5f6G7h8I9j0K1l2'].join('');
    const fakeWinPath = ['C:', '\\', 'Users', '\\', 'alice', '\\', 'code', '\\', 'app'].join('');
    const fakeEmail = ['alice', '@', 'example.org'].join('');
    const fakeIp = ['10', '0', '4', '19'].join('.');
    const fakeEnv = ['API_KEY', '=', 'superSecretValue987654'].join('');
    const sample = `Push ${fakeOpenAi} ${fakeGh} ${fakeWinPath} ${fakeEmail} ${fakeIp} ${fakeEnv}`;
    const cleaned = redactSensitive(sample, 300);
    assert.ok(!cleaned.includes(fakeOpenAi), 'redactSensitive failed to redact sk- key');
    assert.ok(!cleaned.includes(fakeGh), 'redactSensitive failed to redact ghp_ token');
    assert.ok(!cleaned.includes('alice'), 'redactSensitive failed to redact home username/email');
    assert.ok(!cleaned.includes(fakeIp), 'redactSensitive failed to redact IPv4');
    assert.ok(!cleaned.includes('superSecretValue987654'), 'redactSensitive failed to redact inline env secret');
    assert.ok(cleaned.includes('[REDACTED_KEY]'), 'Missing [REDACTED_KEY] marker');
    assert.ok(cleaned.includes('[REDACTED_GH_TOKEN]'), 'Missing [REDACTED_GH_TOKEN] marker');
  });

  await test('create-worker.mjs POST /api/tts + /api/tts/status with mocked env.AI (Aura-2, Aura-1 fallback, 501 without AI)', async () => {
    const worker = createAppWorker({ appId: 'shiplog' });
    const fakeMp3 = makeSyntheticMp3Bytes(4800);
    const aiCalls = [];

    const mockEnv = {
      AI: {
        async run(model, input, opts) {
          aiCalls.push({ model, input, opts });
          return new Response(fakeMp3, {
            status: 200,
            headers: { 'Content-Type': 'audio/mpeg' },
          });
        },
      },
      ASSETS: {
        async fetch(req) {
          const u = new URL(req.url);
          if (u.pathname === '/.well-known/agent-skills/index.json') {
            return new Response(JSON.stringify({ skills: [{ name: 'shiplog', url: '/SKILL.md' }] }), {
              status: 200,
              headers: { 'Content-Type': 'application/json' },
            });
          }
          return new Response('Not found', { status: 404 });
        },
      },
    };

    // 1. GET /api/tts/status with env.AI bound
    const statusRes = await worker.fetch(new Request('https://shiplog.nubs.site/api/tts/status'), mockEnv);
    assert.equal(statusRes.status, 200);
    const statusJson = await statusRes.json();
    assert.equal(statusJson.ok, true);
    assert.equal(statusJson.engine, 'cloudflare-aura-2');
    assert.deepEqual(
      statusJson.voices.map((v) => v.id),
      ['andrew', 'brian', 'emma', 'ava', 'ryan'],
    );

    // 2. POST /api/tts with env.AI bound -> Aura-2 MP3 + X-TTS-Engine: cloudflare-aura-2
    const ttsRes = await worker.fetch(
      new Request('https://shiplog.nubs.site/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'ShipLog shipped 12 commits today.', voice: 'andrew', rate: '+0%' }),
      }),
      mockEnv,
    );
    assert.equal(ttsRes.status, 200);
    assert.equal(ttsRes.headers.get('content-type'), 'audio/mpeg');
    assert.equal(ttsRes.headers.get('x-tts-engine'), 'cloudflare-aura-2');
    assert.equal(ttsRes.headers.get('x-tts-voice'), 'andrew');
    assert.equal(ttsRes.headers.get('x-tts-cache'), 'MISS');
    const mp3Buf = Buffer.from(await ttsRes.arrayBuffer());
    assert.ok(mp3Buf.length > 4000, `Mocked worker MP3 too small: ${mp3Buf.length}`);
    assert.ok(hasMp3Signature(mp3Buf), 'Mocked worker MP3 signature invalid');
    assert.equal(aiCalls.length, 1);
    assert.equal(aiCalls[0].model, '@cf/deepgram/aura-2-en');
    assert.equal(aiCalls[0].input.speaker, 'apollo');
    assert.equal(aiCalls[0].input.encoding, 'mp3');

    // 3. Backward-compat alias (guy -> andrew / apollo, steffan -> brian / orion)
    const aliasRes = await worker.fetch(
      new Request('https://shiplog.nubs.site/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'Testing alias speaker mapping.', voice: 'steffan' }),
      }),
      mockEnv,
    );
    assert.equal(aliasRes.status, 200);
    assert.equal(aliasRes.headers.get('x-tts-voice'), 'brian');
    assert.equal(aiCalls[1].input.speaker, 'orion');

    // 4. Fallback to @cf/deepgram/aura-1 when aura-2-en throws
    const fallbackModels = [];
    const fallbackEnv = {
      AI: {
        async run(model, input) {
          fallbackModels.push({ model, speaker: input.speaker });
          if (model === '@cf/deepgram/aura-2-en') throw new Error('Simulated Aura-2 outage');
          return fakeMp3;
        },
      },
    };
    const fbRes = await worker.fetch(
      new Request('https://shiplog.nubs.site/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'Fallback test line.', voice: 'emma' }),
      }),
      fallbackEnv,
    );
    assert.equal(fbRes.status, 200);
    assert.equal(fbRes.headers.get('x-tts-engine'), 'cloudflare-aura-2');
    assert.equal(fallbackModels.length, 2);
    assert.equal(fallbackModels[0].model, '@cf/deepgram/aura-2-en');
    assert.equal(fallbackModels[1].model, '@cf/deepgram/aura-1');

    // 5. Missing env.AI returns HTTP 501 browser-speech cleanly
    const noAiRes = await worker.fetch(
      new Request('https://shiplog.nubs.site/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: 'No AI binding.' }),
      }),
      {},
    );
    assert.equal(noAiRes.status, 501);
    const noAiJson = await noAiRes.json();
    assert.equal(noAiJson.ok, false);
    assert.equal(noAiJson.fallback, 'browser-speech');

    // 6. Worker /.well-known/* returns CORS *
    const wkRes = await worker.fetch(
      new Request('https://shiplog.nubs.site/.well-known/agent-skills/index.json'),
      mockEnv,
    );
    assert.equal(wkRes.status, 200);
    assert.equal(wkRes.headers.get('access-control-allow-origin'), '*');
  });

  await test('Zero emojis, zero leaked paths/secrets across repo, and ZERO loomsday/clipstack leaks in packages/ or 11 standalone apps (src + dist)', async () => {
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

    // Also audit built dist/ text artifacts of all 11 standalone apps for brand leaks
    const walkDist = (dir) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) walkDist(full);
        else if (!binExts.has(path.extname(ent.name).toLowerCase())) {
          const rel = path.relative(ROOT, full).replace(/\\/g, '/');
          const text = fs.readFileSync(full, 'utf8');
          if (STANDALONE_FORBIDDEN_BRAND_RE.test(text)) {
            issues.push(`DIST_BRAND_LEAK:${rel}`);
          }
        }
      }
    };
    for (const app of APPS) {
      walkDist(path.join(ROOT, 'apps', app.id, 'dist'));
    }

    assert.equal(issues.length, 0, `Static audit failed: ${issues.join(', ')}`);
  });

  await test('packages/core/agent-deeplinks.js unit checks for desktop, ios, and android (Shaw v0.1.103+)', async () => {
    assert.equal(
      detectPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/134.0.0.0'),
      'desktop',
    );
    assert.equal(
      detectPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'),
      'ios',
    );
    assert.equal(
      detectPlatform('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/134.0.0.0 Mobile'),
      'android',
    );

    const ctx = extractRepoContext('https://github.com/NubsCarson/meatproxy/pull/12');
    assert.equal(ctx.repo, 'NubsCarson/meatproxy');
    assert.equal(ctx.originUrl, 'https://github.com/NubsCarson/meatproxy.git');

    const compact = buildCompactSkillCommand({
      origin: 'https://shiplog.nubs.site',
      input: 'NubsCarson/meatproxy',
    });
    assert.ok(compact.length <= 240, `compact command exceeded 240 chars: ${compact.length}`);
    assert.ok(compact.includes('https://shiplog.nubs.site/SKILL.md'));

    const baseOpts = {
      prompt: `${compact} + 100% & test\nline2`,
      input: 'NubsCarson/meatproxy',
      origin: 'https://shiplog.nubs.site',
      skillSlug: 'shiplog',
      appName: 'ShipLog',
    };

    // --- Desktop platform ---
    const desktop = buildAgentLauncher({ ...baseOpts, platform: 'desktop' });
    assert.equal(desktop.platform, 'desktop');
    assert.deepEqual(
      desktop.primary.map((a) => a.id),
      ['antigravity', 'claude-code', 'codex', 'grok-bot', 'grok-build'],
    );
    const dById = Object.fromEntries(desktop.all.map((a) => [a.id, a]));
    assert.ok(dById.antigravity.url.startsWith('antigravity://open?prompt='));
    assert.equal(dById.antigravity.downloadUrl, 'https://antigravity.google/download/#antigravity-2');
    assert.ok(dById['claude-code'].url.startsWith('https://claude.ai/code/new?'));
    assert.ok(dById['claude-code'].url.includes('repo=NubsCarson%2Fmeatproxy'));
    assert.ok(dById['claude-code'].url.endsWith('#no_universal_links'));
    const codexWork = dById.codex.modes.find((m) => m.id === 'work');
    assert.ok(dById.codex.url.startsWith('codex://new?'));
    assert.ok(dById.codex.url.includes('originUrl=https%3A%2F%2Fgithub.com%2FNubsCarson%2Fmeatproxy.git'));
    assert.ok(codexWork.url.startsWith('codex://threads/new?mode=work&prompt='));
    assert.ok(dById['grok-bot'].url.startsWith('https://cursor.com/grok-bot/link/v1/prompt?text='));
    assert.ok(!dById['grok-bot'].url.includes('%0A'), 'Grok Bot prompt must strip newlines');
    assert.ok(dById['grok-build'].url.startsWith('https://cursor.com/link/prompt?text='));
    assert.ok(dById['grok-build'].directUri.startsWith('cursor://anysphere.cursor-deeplink/prompt?text='));
    assert.ok(dById['grok-build'].directUri.includes('%252B'), 'Direct cursor:// URI must double-encode +');
    assert.ok(dById.hermes.url.startsWith('hermes://skill/install?identifier=well-known%3A'));
    assert.equal(dById.hermes.downloadUrl, 'https://hermes-agent.nousresearch.com/desktop');
    assert.ok(dById.openclaw.url.startsWith('openclaw://agent?message='));
    assert.ok(
      decodeURIComponent(dById.openclaw.url.split('message=')[1]).length <= 240,
      'OpenClaw message must stay <= 240 chars',
    );
    assert.equal(dById.kimi.downloadUrl, 'https://www.kimi.com/en/products/kimi-work#download');
    assert.equal(dById.zcode.downloadUrl, 'https://zcode.z.ai/en/docs/install#download');
    assert.equal(dById['meta-muse'].url, 'https://agent.meta.ai/chat');
    assert.equal(dById.opencode.downloadUrl, 'https://opencode.ai/desktop#download');
    for (const id of ['kimi', 'zcode', 'meta-muse', 'opencode']) {
      assert.ok(desktop.more.some((a) => a.id === id), `Expected ${id} in catalog.more`);
      assert.ok(dById[id].icon && dById[id].icon.includes('<svg'), `Missing monochrome SVG icon for ${id}`);
    }
    assert.ok(dById['chatgpt-web'].url.includes('disable_auto_send=1'));
    assert.ok(dById['grok-web'].url.includes('stay_in_browser=true'));

    // --- iOS platform ---
    const ios = buildAgentLauncher({ ...baseOpts, platform: 'ios' });
    assert.equal(ios.platform, 'ios');
    const iById = Object.fromEntries(ios.all.map((a) => [a.id, a]));
    assert.equal(iById.antigravity.url, 'https://antigravity.google.com/');
    assert.equal(iById.antigravity.downloadUrl, 'https://antigravity.google/download/#antigravity-2');
    assert.ok(iById['claude-code'].url.startsWith('claude://code/new?'));
    assert.ok(iById['claude-code'].downloadUrl.includes('apps.apple.com'));
    assert.equal(iById.codex.url, 'https://chatgpt.com/app/codex');
    assert.equal(iById.codex.modes.find((m) => m.id === 'chatgpt')?.url, 'https://chatgpt.com/#native');
    assert.ok(iById['grok-bot'].url.startsWith('grokbot://app/v1/prompt?text='));
    assert.ok(iById['grok-bot'].url.length <= 2048);
    assert.equal(iById['grok-build'].url, 'https://cursor.com/agents');
    assert.ok(iById.openclaw.url.startsWith('openclaw://agent?message='));
    assert.equal(iById.kimi.url, 'https://kimi.onelink.me/BZg1/');
    assert.equal(iById['meta-muse'].url, 'https://applink.muse.ai/');
    assert.ok(iById.zcode.url.startsWith('https://zcode.z.ai/remote/'));
    assert.ok(iById.opencode.url.includes('apps.apple.com'));

    // --- Android platform ---
    const android = buildAgentLauncher({ ...baseOpts, platform: 'android' });
    assert.equal(android.platform, 'android');
    const aById = Object.fromEntries(android.all.map((a) => [a.id, a]));
    assert.equal(aById.antigravity.url, 'https://antigravity.google.com/');
    assert.ok(aById['claude-code'].url.startsWith('claude://code/new?'));
    assert.ok(aById['claude-code'].downloadUrl.includes('play.google.com'));
    assert.equal(aById.codex.url, 'https://chatgpt.com/app/codex');
    assert.equal(aById.codex.modes.find((m) => m.id === 'chatgpt')?.url, 'https://chatgpt.com/open-app');
    assert.ok(aById['grok-bot'].url.startsWith('grokbot://app/v1/prompt?text='));
    assert.equal(aById['grok-build'].url, 'https://cursor.com/agents');
    assert.ok(aById.openclaw.url.includes('play.google.com'), 'OpenClaw Android must fall back to Play Store');
    assert.equal(aById.kimi.url, 'https://kimi.onelink.me/BZg1/');
    assert.equal(aById['meta-muse'].url, 'https://agent.meta.ai/chat');
    assert.equal(aById.opencode.url, 'opencode://');
    assert.ok(aById.opencode.downloadUrl.includes('play.google.com'));
  });

  const children = [];
  try {
    // Spawn Loomsday Directory on :4180
    const dirProc = spawn(process.execPath, [path.join(ROOT, 'apps', 'loomsday', 'server.mjs')], {
      cwd: ROOT,
      env: { ...process.env, HOST, PORT: String(DIRECTORY_PORT) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    children.push({ id: 'loomsday', proc: dirProc });

    // Spawn all 11 standalone apps on :4181-4189, :4191, & :4192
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

    // --- 12th App: Loomsday Directory (:4180) ---
    const dirBase = `http://${HOST}:${DIRECTORY_PORT}`;

    await test(`[loomsday:${DIRECTORY_PORT}] directory /, /api/health, /api/apps (11), /<slug> 302 redirects, /.well-known/*, /SKILL.md, /skills/*, assets`, async () => {
      const hRes = await fetch(`${dirBase}/api/health`);
      assert.equal(hRes.status, 200);
      const health = await hRes.json();
      assert.equal(health.ok, true);
      assert.equal(health.app, 'loomsday');
      assert.equal(health.directory, true);
      assert.equal(health.apps, 11);

      const appsRes = await fetch(`${dirBase}/api/apps`);
      assert.equal(appsRes.status, 200);
      const appsJson = await appsRes.json();
      assert.ok(Array.isArray(appsJson.apps) && appsJson.apps.length === 11);
      assert.ok(appsJson.apps.some((a) => a.id === 'dayrecap' && a.port === 4192));

      const pageRes = await fetch(`${dirBase}/`);
      assert.equal(pageRes.status, 200);
      const html = await pageRes.text();
      assert.ok(html.includes('Loomsday'), 'Directory / missing Loomsday title');
      assert.ok(html.includes("It's like Doomsday for Loom."), 'Directory / missing motto');
      assert.ok(html.includes('__DIRECTORY_BOOT__'), 'Directory / missing __DIRECTORY_BOOT__');

      // Well-known Agent Skills discovery manifests
      await verifyWellKnownManifest(dirBase, 'loomsday');

      // Shortcut redirects: /<slug>, trailing slash, and query string preservation
      const redirShiplog = await fetch(`${dirBase}/shiplog`, { redirect: 'manual' });
      assert.equal(redirShiplog.status, 302, `/shiplog expected 302, got ${redirShiplog.status}`);
      assert.equal(redirShiplog.headers.get('location'), `http://${HOST}:${APP_PORTS.shiplog}/`);

      const redirTrail = await fetch(`${dirBase}/dayrecap/`, { redirect: 'manual' });
      assert.equal(redirTrail.status, 302, `/dayrecap/ expected 302, got ${redirTrail.status}`);
      assert.equal(redirTrail.headers.get('location'), `http://${HOST}:${APP_PORTS.dayrecap}/`);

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
        '/skills/dayrecap-scan.mjs',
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

    await test('POST /api/tts returns real neural MP3 locally (X-TTS-Engine: edge-tts, >4KB valid MP3) + cached hit + 400 validation', async () => {
      const statusRes = await fetch(`${shiplogBase}/api/tts/status`);
      assert.equal(statusRes.status, 200);
      const statusBody = await statusRes.json();
      assert.equal(statusBody.ok, true);
      assert.deepEqual(
        statusBody.voices.map((v) => v.id),
        ['andrew', 'brian', 'emma', 'ava', 'ryan'],
      );

      const line = 'ShipLog turns live GitHub commits into a crisp team recap with neural voiceover.';
      const res1 = await fetch(`${shiplogBase}/api/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: line, voice: 'andrew', rate: '+0%' }),
      });
      assert.equal(res1.status, 200);
      const ct = (res1.headers.get('content-type') || '').toLowerCase();
      const engine = res1.headers.get('x-tts-engine');
      assert.ok(
        engine && ['edge-tts', 'qwen3'].includes(engine),
        `Expected neural X-TTS-Engine (edge-tts or qwen3), got: ${engine}`,
      );
      if (engine === 'edge-tts') {
        assert.ok(ct.includes('audio/mpeg'), `Expected audio/mpeg for edge-tts, got: ${ct}`);
      } else {
        assert.ok(ct.includes('audio/mpeg') || ct.includes('audio/wav'), `Unexpected TTS ct: ${ct}`);
      }
      const buf1 = Buffer.from(await res1.arrayBuffer());
      assert.ok(buf1.length > 4000, `TTS audio too small: ${buf1.length} bytes`);
      assert.ok(hasAudioSignature(buf1, ct), 'Invalid MP3/WAV signature');
      if (engine === 'edge-tts') {
        assert.ok(hasMp3Signature(buf1), 'Invalid MP3 magic bytes for edge-tts');
      }

      const t2 = Date.now();
      const res2 = await fetch(`${shiplogBase}/api/tts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: line, voice: 'guy', rate: '+0%' }),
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

    // --- All 11 Standalone Apps Full Contract Suite ---
    const ogTitles = new Set();
    const faviconHashes = new Set();
    const ogPngHashes = new Set();

    for (const app of APPS) {
      const base = `http://${HOST}:${app.port}`;

      await test(`[${app.id}:${app.port}] health, standalone /, /.well-known/*, unique OG, zero Hub/Loomsday/ClipStack leaks`, async () => {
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

        await verifyWellKnownManifest(base, app.id);

        const ogTitle = extractMeta(html, 'property', 'og:title');
        assert.ok(ogTitle && ogTitle.length > 4, `${app.id} missing og:title`);
        assert.ok(!ogTitles.has(ogTitle), `Duplicate og:title on ${app.id}: ${ogTitle}`);
        ogTitles.add(ogTitle);
      });

      await test(`[${app.id}:${app.port}] /SKILL.md + all /skills/* + traversal guard`, async () => {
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
          ...(app.id === 'vibedrop' ? ['/skills/launchcut.md'] : []),
          ...(app.id === 'dayrecap' ? ['/skills/dayrecap-scan.mjs'] : []),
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

      await test(`[${app.id}:${app.port}] POST /api/analyze (real media, clean kickers) + share + assets`, async () => {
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

    await test('All 11 standalone apps have distinct favicon.svg, og.png, and OG titles', async () => {
      assert.equal(ogTitles.size, 11);
      assert.equal(faviconHashes.size, 11);
      assert.equal(ogPngHashes.size, 11);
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
