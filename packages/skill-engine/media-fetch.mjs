#!/usr/bin/env node
// Real media & DPR=2 screenshot fetcher for local studio video production.
// Zero external dependencies. Works on Windows, macOS, and Linux.
// Downloads real favicons, og:images, GitHub user/org avatars, repo social cards,
// and captures crisp DPR=2 real app screenshots via local Chromium/Chrome/Edge.
//
// Usage:
//   node skills/media-fetch.mjs --url https://meatproxy.help --out public/media [--mobile] [--json]
//   node skills/media-fetch.mjs --github NubsCarson/meatproxy --out public/media [--contributors] [--json]
//   node skills/media-fetch.mjs --github NubsCarson --out public/media [--json]

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawnSync } from 'node:child_process';

const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';
const USER_AGENT = 'StudioMediaFetch/1.0 (+local-video-skill)';
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 10000;

function isPrivateIpv4(ip) {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function isPrivateIpv6(ip) {
  const low = ip.toLowerCase().replace(/^\[|\]$/g, '');
  if (low === '::' || low === '::1') return true;
  if (low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe8') || low.startsWith('fe9') || low.startsWith('fea') || low.startsWith('feb')) {
    return true;
  }
  const mapped = low.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIpv4(mapped[1]);
  return false;
}

export function validateTargetUrl(rawUrl, { allowLocal = false } = {}) {
  let u;
  try {
    u = new URL(String(rawUrl || '').trim());
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`);
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') {
    throw new Error(`Unsupported URL protocol "${u.protocol}" (only http/https allowed).`);
  }
  if (u.username || u.password) {
    throw new Error('URLs with embedded credentials are not allowed.');
  }
  if (!allowLocal) {
    const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === 'metadata.google.internal'
    ) {
      throw new Error(`Blocked local/private hostname: ${host}`);
    }
    const ipType = net.isIP(host);
    if (ipType === 4 && isPrivateIpv4(host)) {
      throw new Error(`Blocked private/loopback IPv4: ${host}`);
    }
    if (ipType === 6 && isPrivateIpv6(host)) {
      throw new Error(`Blocked private/loopback IPv6: ${host}`);
    }
  }
  return u;
}

function detectImageExt(buf, contentType = '', urlPath = '') {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 12 && buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') return 'webp';
  if (buf.length >= 6 && buf.subarray(0, 4).toString('ascii') === 'GIF8') return 'gif';
  if (buf.length >= 4 && buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00) return 'ico';
  const head = buf.subarray(0, 256).toString('utf8').trimStart();
  if (/^(<\?xml[\s\S]*?)?<svg[\s>]/i.test(head)) return 'svg';

  const ct = String(contentType || '').toLowerCase();
  if (ct.includes('image/png')) return 'png';
  if (ct.includes('image/jpeg') || ct.includes('image/jpg')) return 'jpg';
  if (ct.includes('image/webp')) return 'webp';
  if (ct.includes('image/svg')) return 'svg';
  if (ct.includes('image/x-icon') || ct.includes('image/vnd.microsoft.icon')) return 'ico';

  const m = String(urlPath || '').toLowerCase().match(/\.(png|jpe?g|webp|svg|ico|gif)(?:$|\?)/);
  if (m) return m[1] === 'jpeg' ? 'jpg' : m[1];
  return null;
}

async function fetchWithTimeout(url, opts = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...opts,
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        ...(opts.headers || {}),
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function downloadImage(rawUrl, outDir, baseName, { allowLocal = false } = {}) {
  try {
    const target = validateTargetUrl(rawUrl, { allowLocal });
    const resp = await fetchWithTimeout(target.toString(), {
      headers: { Accept: 'image/avif,image/webp,image/png,image/jpeg,image/svg+xml,image/*;q=0.8,*/*;q=0.2' },
    });
    if (!resp.ok) return null;
    const ct = resp.headers.get('content-type') || '';
    const arrBuf = await resp.arrayBuffer();
    if (!arrBuf || arrBuf.byteLength === 0 || arrBuf.byteLength > MAX_IMAGE_BYTES) return null;
    const buf = Buffer.from(arrBuf);
    const ext = detectImageExt(buf, ct, target.pathname);
    if (!ext) return null;
    // Validate redirected destination if it changed host
    if (resp.url && resp.url !== target.toString()) {
      validateTargetUrl(resp.url, { allowLocal });
    }
    const fileName = `${baseName}.${ext}`;
    const fullPath = path.join(outDir, fileName);
    fs.writeFileSync(fullPath, buf);
    return {
      file: fileName,
      path: fullPath,
      bytes: buf.length,
      ext,
      contentType: ct.split(';')[0].trim() || `image/${ext}`,
      sourceUrl: resp.url || target.toString(),
    };
  } catch {
    return null;
  }
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .trim();
}

function parseMetaFromHtml(html, baseUrl) {
  const getAttr = (tag, attr) => {
    const re = new RegExp(`${attr}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i');
    const m = tag.match(re);
    return m ? decodeHtmlEntities(m[1] ?? m[2] ?? m[3] ?? '') : '';
  };

  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1].replace(/\s+/g, ' ')) : '';

  let ogImage = '';
  let twitterImage = '';
  let description = '';
  const icons = [];

  for (const m of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = m[0];
    const prop = (getAttr(tag, 'property') || getAttr(tag, 'name')).toLowerCase();
    const content = getAttr(tag, 'content');
    if (!prop || !content) continue;
    if (prop === 'og:image' || prop === 'og:image:secure_url') ogImage = ogImage || content;
    else if (prop === 'twitter:image') twitterImage = twitterImage || content;
    else if (prop === 'description' || prop === 'og:description') description = description || content;
  }

  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    const rel = getAttr(tag, 'rel').toLowerCase();
    const href = getAttr(tag, 'href');
    if (!href) continue;
    if (rel.includes('apple-touch-icon')) icons.push({ priority: 1, href });
    else if (rel.includes('icon')) icons.push({ priority: href.endsWith('.svg') ? 0 : 2, href });
  }
  icons.sort((a, b) => a.priority - b.priority);

  const resolve = (href) => {
    if (!href) return null;
    try {
      return new URL(href, baseUrl).toString();
    } catch {
      return null;
    }
  };

  const challengeDetected =
    /just a moment|verify you are human|attention required|checking your browser|cf-turnstile|g-recaptcha|hcaptcha/i.test(
      `${title}\n${html.slice(0, 6000)}`
    );

  return {
    title,
    description,
    ogImageUrl: resolve(ogImage || twitterImage),
    iconUrls: [
      ...icons.map((i) => resolve(i.href)).filter(Boolean),
      resolve('/favicon.svg'),
      resolve('/apple-touch-icon.png'),
      resolve('/favicon.ico'),
    ].filter((v, idx, arr) => v && arr.indexOf(v) === idx),
    challengeDetected,
  };
}

export function findChromiumExecutable() {
  const candidates = [];
  const home = os.homedir();

  // 1. Playwright browser cache first (consistent headless behavior)
  const pwRoots = [];
  if (process.env.PLAYWRIGHT_BROWSERS_PATH && process.env.PLAYWRIGHT_BROWSERS_PATH !== '0') {
    pwRoots.push(process.env.PLAYWRIGHT_BROWSERS_PATH);
  }
  if (IS_WIN) {
    const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
    pwRoots.push(path.join(localAppData, 'ms-playwright'));
  } else if (IS_MAC) {
    pwRoots.push(path.join(home, 'Library', 'Caches', 'ms-playwright'));
  } else {
    pwRoots.push(path.join(home, '.cache', 'ms-playwright'));
  }

  for (const root of pwRoots) {
    try {
      if (!fs.existsSync(root)) continue;
      const dirs = fs
        .readdirSync(root)
        .filter((d) => /^chromium-\d+/.test(d))
        .sort()
        .reverse();
      for (const d of dirs) {
        if (IS_WIN) {
          candidates.push(path.join(root, d, 'chrome-win64', 'chrome.exe'));
          candidates.push(path.join(root, d, 'chrome-win', 'chrome.exe'));
        } else if (IS_MAC) {
          candidates.push(path.join(root, d, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'));
          candidates.push(path.join(root, d, 'chrome-mac-arm64', 'Google Chrome for Testing.app', 'Contents', 'MacOS', 'Google Chrome for Testing'));
        } else {
          candidates.push(path.join(root, d, 'chrome-linux', 'chrome'));
          candidates.push(path.join(root, d, 'chrome-linux64', 'chrome'));
        }
      }
    } catch {
      // ignore
    }
  }

  // 2. System Chrome / Edge / Chromium
  if (IS_WIN) {
    const pf = process.env.PROGRAMFILES || '';
    const pf86 = process.env['PROGRAMFILES(X86)'] || '';
    if (pf) candidates.push(path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    if (pf86) candidates.push(path.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    if (pf86) candidates.push(path.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
    if (pf) candidates.push(path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
  } else if (IS_MAC) {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
    candidates.push('/Applications/Chromium.app/Contents/MacOS/Chromium');
    candidates.push('/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge');
  } else {
    candidates.push('/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable');
  }

  for (const bin of candidates) {
    try {
      if (bin && fs.existsSync(bin)) return bin;
    } catch {
      // ignore
    }
  }
  return null;
}

export function captureScreenshotDpr2(url, outPath, { width = 1440, height = 810, dpr = 2, waitMs = 3500 } = {}) {
  const bin = findChromiumExecutable();
  if (!bin) return { ok: false, reason: 'No local Chromium/Chrome/Edge executable found.' };

  const args = [
    '--headless=new',
    '--disable-gpu',
    '--disable-extensions',
    '--disable-background-networking',
    '--no-first-run',
    '--no-default-browser-check',
    '--hide-scrollbars',
    `--force-device-scale-factor=${dpr}`,
    `--window-size=${width},${height}`,
    `--virtual-time-budget=${waitMs}`,
    `--screenshot=${outPath}`,
    url,
  ];
  if (!IS_WIN && !IS_MAC) args.splice(1, 0, '--no-sandbox');

  const res = spawnSync(bin, args, {
    encoding: 'utf8',
    timeout: 25000,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  if (fs.existsSync(outPath)) {
    const st = fs.statSync(outPath);
    if (st.size > 1024) {
      return {
        ok: true,
        file: path.basename(outPath),
        path: outPath,
        bytes: st.size,
        width: width * dpr,
        height: height * dpr,
        cssViewport: `${width}x${height}`,
        dpr,
        browser: path.basename(bin),
      };
    }
  }
  return {
    ok: false,
    reason: (res.stderr || res.error?.message || `Chromium exited with code ${res.status}`).trim().slice(0, 240),
  };
}

async function fetchGitHubJson(apiPath) {
  const headers = { Accept: 'application/vnd.github+json', 'User-Agent': USER_AGENT };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const resp = await fetchWithTimeout(`https://api.github.com/${apiPath.replace(/^\/+/, '')}`, { headers });
  if (!resp.ok) return null;
  return resp.json();
}

function parseGitHubSpec(raw) {
  const clean = String(raw || '')
    .trim()
    .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
    .replace(/^@/, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '');
  const parts = clean.split('/').filter(Boolean);
  if (parts.length >= 2) return { kind: 'repo', owner: parts[0], repo: parts[1] };
  if (parts.length === 1) return { kind: 'user', owner: parts[0], repo: null };
  throw new Error(`Invalid GitHub handle or owner/repo: ${raw}`);
}

export async function fetchWebsiteMedia(rawUrl, outDir, { allowLocal = false, mobile = false, skipScreenshot = false } = {}) {
  const target = validateTargetUrl(rawUrl, { allowLocal });
  fs.mkdirSync(outDir, { recursive: true });

  const manifest = {
    schemaVersion: '1.0',
    mode: 'website',
    fetchedAt: new Date().toISOString(),
    url: target.toString(),
    title: '',
    description: '',
    blockedByChallenge: false,
    assets: {
      favicon: null,
      ogImage: null,
      screenshotDesktop: null,
      screenshotMobile: null,
    },
    warnings: [],
  };

  let html = '';
  let finalUrl = target.toString();
  try {
    const resp = await fetchWithTimeout(target.toString(), {
      headers: { Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5' },
    });
    finalUrl = resp.url || target.toString();
    validateTargetUrl(finalUrl, { allowLocal });
    if (resp.ok) {
      html = (await resp.text()).slice(0, 250000);
    } else {
      manifest.warnings.push(`HTML fetch returned HTTP ${resp.status}`);
    }
  } catch (err) {
    manifest.warnings.push(`HTML fetch failed: ${err?.message || err}`);
  }

  const meta = parseMetaFromHtml(html, finalUrl);
  manifest.url = finalUrl;
  manifest.title = meta.title;
  manifest.description = meta.description;
  manifest.blockedByChallenge = meta.challengeDetected;

  if (meta.challengeDetected) {
    manifest.warnings.push('Target URL appears gated by a CAPTCHA or anti-bot challenge; stopping without bypassing.');
    fs.writeFileSync(path.join(outDir, 'media-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    return manifest;
  }

  if (meta.ogImageUrl) {
    manifest.assets.ogImage = await downloadImage(meta.ogImageUrl, outDir, 'og-image', { allowLocal });
  }
  for (const iconUrl of meta.iconUrls) {
    const got = await downloadImage(iconUrl, outDir, 'favicon', { allowLocal });
    if (got) {
      manifest.assets.favicon = got;
      break;
    }
  }

  if (!skipScreenshot) {
    const deskPath = path.join(outDir, 'screenshot-desktop.png');
    const desk = captureScreenshotDpr2(finalUrl, deskPath, { width: 1440, height: 810, dpr: 2 });
    if (desk.ok) manifest.assets.screenshotDesktop = desk;
    else manifest.warnings.push(`Desktop screenshot unavailable: ${desk.reason}`);

    if (mobile) {
      const mobPath = path.join(outDir, 'screenshot-mobile.png');
      const mob = captureScreenshotDpr2(finalUrl, mobPath, { width: 390, height: 844, dpr: 2 });
      if (mob.ok) manifest.assets.screenshotMobile = mob;
      else manifest.warnings.push(`Mobile screenshot unavailable: ${mob.reason}`);
    }
  }

  fs.writeFileSync(path.join(outDir, 'media-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

export async function fetchGitHubMedia(spec, outDir, { contributors = false } = {}) {
  const parsed = parseGitHubSpec(spec);
  fs.mkdirSync(outDir, { recursive: true });

  const manifest = {
    schemaVersion: '1.0',
    mode: 'github',
    fetchedAt: new Date().toISOString(),
    target: parsed.repo ? `${parsed.owner}/${parsed.repo}` : parsed.owner,
    assets: {
      avatar: null,
      repoOg: null,
      contributorAvatars: [],
    },
    warnings: [],
  };

  let avatarUrl = null;
  if (parsed.kind === 'repo') {
    const repo = await fetchGitHubJson(`repos/${parsed.owner}/${parsed.repo}`);
    if (repo?.owner?.avatar_url) avatarUrl = repo.owner.avatar_url;
    else manifest.warnings.push('GitHub repo metadata lookup failed or rate-limited.');

    const ogUrl = `https://opengraph.githubassets.com/1/${parsed.owner}/${parsed.repo}`;
    manifest.assets.repoOg = await downloadImage(ogUrl, outDir, 'repo-og');

    if (contributors) {
      const list = await fetchGitHubJson(`repos/${parsed.owner}/${parsed.repo}/contributors?per_page=4`);
      if (Array.isArray(list)) {
        for (const c of list) {
          if (!c?.login || !c?.avatar_url) continue;
          const safe = c.login.replace(/[^a-z0-9_-]/gi, '_');
          const saved = await downloadImage(c.avatar_url, outDir, `contributor-${safe}`);
          if (saved) manifest.assets.contributorAvatars.push({ login: c.login, ...saved });
        }
      }
    }
  } else {
    const user = await fetchGitHubJson(`users/${parsed.owner}`);
    if (user?.avatar_url) avatarUrl = user.avatar_url;
    else manifest.warnings.push('GitHub user lookup failed or rate-limited.');
  }

  if (avatarUrl) {
    manifest.assets.avatar = await downloadImage(avatarUrl, outDir, 'avatar');
  }

  fs.writeFileSync(path.join(outDir, 'media-manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

function parseCliArgs(argv) {
  const opts = {
    url: '',
    github: '',
    outDir: path.resolve('public/media'),
    allowLocal: false,
    mobile: false,
    contributors: false,
    skipScreenshot: false,
    json: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url' && argv[i + 1]) opts.url = argv[++i];
    else if (a === '--github' && argv[i + 1]) opts.github = argv[++i];
    else if (a === '--out' && argv[i + 1]) opts.outDir = path.resolve(argv[++i]);
    else if (a === '--allow-local') opts.allowLocal = true;
    else if (a === '--mobile') opts.mobile = true;
    else if (a === '--contributors') opts.contributors = true;
    else if (a === '--skip-screenshot') opts.skipScreenshot = true;
    else if (a === '--json') opts.json = true;
  }
  return opts;
}

const isMain = (() => {
  if (!process.argv[1]) return false;
  try {
    return path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
  } catch {
    return false;
  }
})();

if (isMain) {
  const opts = parseCliArgs(process.argv.slice(2));
  if (!opts.url && !opts.github) {
    process.stderr.write(
      'Usage:\n' +
        '  node skills/media-fetch.mjs --url <https://...> [--out public/media] [--mobile] [--allow-local] [--json]\n' +
        '  node skills/media-fetch.mjs --github <owner/repo|user> [--out public/media] [--contributors] [--json]\n'
    );
    process.exit(1);
  }
  const result = opts.url
    ? await fetchWebsiteMedia(opts.url, opts.outDir, opts)
    : await fetchGitHubMedia(opts.github, opts.outDir, opts);

  if (opts.json) {
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } else {
    const summary = Object.entries(result.assets)
      .filter(([, v]) => Boolean(v) && (!Array.isArray(v) || v.length > 0))
      .map(([k, v]) => (Array.isArray(v) ? `${k}=${v.length}` : `${k}=${v.file} (${v.bytes} B)`))
      .join(', ');
    process.stdout.write(`Media fetched -> ${opts.outDir}: ${summary || 'none'}\n`);
    if (result.warnings.length) {
      for (const w of result.warnings) process.stdout.write(`  warning: ${w}\n`);
    }
  }
}
