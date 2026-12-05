// SSRF-safe Media Proxy & Headless Live Screenshot Engine
// Zero external npm dependencies.
// proxySafeImage() uses Web Standard Fetch APIs only (works in Node ESM & Cloudflare Workers).
// captureLiveScreenshot() lazily loads Node built-ins and local Chromium/Chrome/Edge on host.

import { validatePublicUrl } from './fetchers.js';

const MEDIA_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const IMAGE_TIMEOUT_MS = 8000;
const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB
const MAX_REDIRECT_HOPS = 3;
const DEFAULT_SHOT_TTL_MS = 30 * 60 * 1000; // 30 minutes
const DEFAULT_SHOT_TIMEOUT_MS = 14000;

export { validatePublicUrl };

export class MediaError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.name = 'MediaError';
    this.statusCode = statusCode;
  }
}

function isNodeRuntime() {
  return (
    typeof process !== 'undefined' &&
    Boolean(process.versions && process.versions.node)
  );
}

function isPrivateIpAddress(ip) {
  const s = String(ip || '').toLowerCase().trim();
  if (!s) return true;
  const ipv4 = s.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b] = ipv4.slice(1).map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (s.includes(':')) {
    if (
      s === '::' ||
      s === '::1' ||
      s.startsWith('fc') ||
      s.startsWith('fd') ||
      s.startsWith('fe8') ||
      s.startsWith('fe9') ||
      s.startsWith('fea') ||
      s.startsWith('feb') ||
      s.startsWith('::ffff:')
    ) {
      return true;
    }
  }
  return false;
}

async function assertPublicDnsIfNode(hostname) {
  if (!isNodeRuntime()) return;
  try {
    const dnsMod = 'node:' + 'dns/promises';
    const dns = await import(dnsMod);
    const records = await dns.lookup(hostname, { all: true });
    if (!Array.isArray(records) || records.length === 0) return;
    for (const rec of records) {
      if (isPrivateIpAddress(rec.address)) {
        throw new MediaError('Target hostname resolved to a private or loopback IP', 400);
      }
    }
  } catch (err) {
    if (err instanceof MediaError) throw err;
    // Allow fetch to report genuine DNS failures cleanly
  }
}

/**
 * Sniff image format from raw bytes so we never serve HTML/JS disguised as an image.
 * @param {Uint8Array} bytes
 * @returns {string | null}
 */
function sniffImageContentType(bytes) {
  if (!bytes || bytes.byteLength < 4) return null;
  const b0 = bytes[0];
  const b1 = bytes[1];
  const b2 = bytes[2];
  const b3 = bytes[3];

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.byteLength >= 8 &&
    b0 === 0x89 &&
    b1 === 0x50 &&
    b2 === 0x4e &&
    b3 === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }

  // JPEG: FF D8 FF
  if (b0 === 0xff && b1 === 0xd8 && b2 === 0xff) {
    return 'image/jpeg';
  }

  // GIF: GIF87a / GIF89a
  if (
    bytes.byteLength >= 6 &&
    b0 === 0x47 &&
    b1 === 0x49 &&
    b2 === 0x46 &&
    b3 === 0x38 &&
    (bytes[4] === 0x37 || bytes[4] === 0x39) &&
    bytes[5] === 0x61
  ) {
    return 'image/gif';
  }

  // WebP: RIFF....WEBP
  if (
    bytes.byteLength >= 12 &&
    b0 === 0x52 &&
    b1 === 0x49 &&
    b2 === 0x46 &&
    b3 === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }

  // ICO / CUR: 00 00 01 00 or 00 00 02 00
  if (b0 === 0x00 && b1 === 0x00 && (b2 === 0x01 || b2 === 0x02) && b3 === 0x00) {
    return 'image/x-icon';
  }

  // BMP: 42 4D
  if (b0 === 0x42 && b1 === 0x4d) {
    return 'image/bmp';
  }

  // AVIF / HEIC: ....ftypavif / ....ftypavis
  if (
    bytes.byteLength >= 12 &&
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

  // SVG: starts with <svg or <?xml ... <svg (must not contain <html or <script)
  const headLen = Math.min(bytes.byteLength, 512);
  let headText = '';
  try {
    headText = new TextDecoder('utf-8', { fatal: false })
      .decode(bytes.subarray(0, headLen))
      .replace(/^\uFEFF/, '')
      .trimStart();
  } catch {
    headText = '';
  }
  if (/^(?:<\?xml[\s\S]{0,240}?)?(?:<!--[\s\S]{0,240}?-->\s*)*<svg\b/i.test(headText)) {
    const fullProbe = new TextDecoder('utf-8', { fatal: false }).decode(
      bytes.subarray(0, Math.min(bytes.byteLength, 16384)),
    );
    if (!/<script\b/i.test(fullProbe)) {
      return 'image/svg+xml';
    }
  }

  return null;
}

function concatChunks(chunks, totalBytes) {
  const out = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return typeof Buffer !== 'undefined' ? Buffer.from(out.buffer, out.byteOffset, out.byteLength) : out;
}

/**
 * Fetch an external public image safely (SSRF-checked on every redirect hop,
 * 8s timeout, 4 MB cap, magic-byte & content-type verified).
 * Returns { buffer, contentType, bytes, url } suitable for Canvas-safe CORS proxying.
 *
 * @param {string} rawUrl
 * @param {{ timeoutMs?: number, maxBytes?: number }} [opts]
 * @returns {Promise<{ buffer: Uint8Array, contentType: string, bytes: number, url: string }>}
 */
export async function proxySafeImage(
  rawUrl,
  { timeoutMs = IMAGE_TIMEOUT_MS, maxBytes = MAX_IMAGE_BYTES } = {},
) {
  let currentUrl = String(rawUrl || '').trim();
  if (!currentUrl) {
    throw new MediaError('Missing url parameter', 400);
  }

  for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop += 1) {
    const check = validatePublicUrl(currentUrl);
    if (!check.ok) {
      throw new MediaError(check.error || 'Blocked or invalid image URL', 400);
    }

    await assertPublicDnsIfNode(check.url.hostname);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(check.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': MEDIA_USER_AGENT,
          Accept: 'image/avif,image/webp,image/png,image/jpeg,image/svg+xml,image/x-icon,image/*;q=0.8,*/*;q=0.1',
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (loc && hop < MAX_REDIRECT_HOPS) {
          currentUrl = new URL(loc, check.url).toString();
          continue;
        }
        throw new MediaError('Too many image redirects', 502);
      }

      if (!res.ok) {
        const code = res.status === 404 || res.status === 410 ? 404 : 502;
        throw new MediaError(`Upstream image returned HTTP ${res.status}`, code);
      }

      const contentLenHeader = Number(res.headers.get('content-length') || 0);
      if (Number.isFinite(contentLenHeader) && contentLenHeader > maxBytes) {
        throw new MediaError('Image exceeds 4 MB limit', 413);
      }

      const chunks = [];
      let totalBytes = 0;

      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            if (!value || value.byteLength === 0) continue;
            totalBytes += value.byteLength;
            if (totalBytes > maxBytes) {
              try {
                await reader.cancel();
              } catch {
                // Ignore stream cancel error
              }
              throw new MediaError('Image exceeds 4 MB limit', 413);
            }
            chunks.push(value);
          }
        } finally {
          reader.releaseLock();
        }
      } else {
        const ab = await res.arrayBuffer();
        if (ab.byteLength > maxBytes) {
          throw new MediaError('Image exceeds 4 MB limit', 413);
        }
        totalBytes = ab.byteLength;
        chunks.push(new Uint8Array(ab));
      }

      if (totalBytes < 4) {
        throw new MediaError('Empty image payload', 404);
      }

      const buffer = concatChunks(chunks, totalBytes);
      const rawContentType = String(res.headers.get('content-type') || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      const sniffed = sniffImageContentType(buffer);

      // Require either a valid image magic signature, or an image/* header that isn't HTML
      let contentType = sniffed;
      if (!contentType) {
        if (rawContentType.startsWith('image/')) {
          const probe = new TextDecoder('utf-8', { fatal: false }).decode(
            buffer.subarray(0, Math.min(buffer.byteLength, 256)),
          );
          if (/<!doctype\s+html|<html\b|<script\b/i.test(probe)) {
            throw new MediaError('Upstream response is HTML, not an image', 415);
          }
          contentType = rawContentType;
        } else {
          throw new MediaError(
            `Unsupported media type "${rawContentType || 'unknown'}"`,
            415,
          );
        }
      }

      return {
        buffer,
        contentType,
        bytes: buffer.byteLength,
        url: check.url.toString(),
      };
    } catch (err) {
      if (err instanceof MediaError) throw err;
      if (err && err.name === 'AbortError') {
        throw new MediaError('Image fetch timed out', 504);
      }
      throw new MediaError(String(err?.message || 'Image fetch failed'), 502);
    } finally {
      clearTimeout(timer);
    }
  }

  throw new MediaError('Too many image redirects', 502);
}

// ---------------------------------------------------------------------------
// Live Headless Screenshot Capture (Node-only, zero npm dependencies)
// ---------------------------------------------------------------------------

let cachedBrowserBin = undefined;
const inFlightShots = new Map();

async function fileExists(fsMod, p) {
  if (!p) return false;
  try {
    await fsMod.access(p);
    return true;
  } catch {
    return false;
  }
}

async function detectBrowserBinary() {
  if (cachedBrowserBin !== undefined) return cachedBrowserBin;
  if (!isNodeRuntime()) {
    cachedBrowserBin = null;
    return null;
  }

  const fsMod = await import('node:' + 'fs/promises');
  const pathMod = await import('node:' + 'path');
  const osMod = await import('node:' + 'os');

  const candidates = [];
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH) {
    candidates.push(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH);
  }

  const platform = process.platform;
  if (platform === 'win32') {
    const pf = process.env.PROGRAMFILES || 'C:\\Program Files';
    const pf86 = process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';
    const local = process.env.LOCALAPPDATA || '';
    candidates.push(
      pathMod.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      pathMod.join(pf86, 'Google', 'Chrome', 'Application', 'chrome.exe'),
      local ? pathMod.join(local, 'Google', 'Chrome', 'Application', 'chrome.exe') : '',
      pathMod.join(pf86, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      pathMod.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    );
    // Also check Playwright-installed Chromium bundles in LOCALAPPDATA/ms-playwright
    if (local) {
      const pwRoot = pathMod.join(local, 'ms-playwright');
      try {
        const entries = await fsMod.readdir(pwRoot);
        for (const name of entries.sort().reverse()) {
          if (name.startsWith('chromium-')) {
            candidates.push(pathMod.join(pwRoot, name, 'chrome-win', 'chrome.exe'));
            candidates.push(pathMod.join(pwRoot, name, 'chrome-win64', 'chrome.exe'));
          } else if (name.startsWith('chromium_headless_shell-')) {
            candidates.push(pathMod.join(pwRoot, name, 'chrome-win', 'headless_shell.exe'));
            candidates.push(
              pathMod.join(pwRoot, name, 'chrome-headless-shell-win64', 'chrome-headless-shell.exe'),
            );
          }
        }
      } catch {
        // No ms-playwright directory
      }
    }
  } else if (platform === 'darwin') {
    candidates.push(
      '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
      '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
      '/Applications/Chromium.app/Contents/MacOS/Chromium',
    );
    const pwRoot = pathMod.join(osMod.homedir(), 'Library', 'Caches', 'ms-playwright');
    try {
      const entries = await fsMod.readdir(pwRoot);
      for (const name of entries.sort().reverse()) {
        if (name.startsWith('chromium-')) {
          candidates.push(
            pathMod.join(pwRoot, name, 'chrome-mac', 'Chromium.app', 'Contents', 'MacOS', 'Chromium'),
          );
        }
      }
    } catch {
      // No ms-playwright directory
    }
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
      '/usr/bin/microsoft-edge',
    );
    const pwRoot = pathMod.join(osMod.homedir(), '.cache', 'ms-playwright');
    try {
      const entries = await fsMod.readdir(pwRoot);
      for (const name of entries.sort().reverse()) {
        if (name.startsWith('chromium-')) {
          candidates.push(pathMod.join(pwRoot, name, 'chrome-linux', 'chrome'));
        }
      }
    } catch {
      // No ms-playwright directory
    }
  }

  for (const bin of candidates) {
    if (bin && (await fileExists(fsMod, bin))) {
      cachedBrowserBin = bin;
      return bin;
    }
  }

  cachedBrowserBin = null;
  return null;
}

/**
 * Capture a crisp 1280x720 live screenshot of a public HTTP(S) URL with disk caching.
 * Gracefully returns null if offline, SSRF-blocked, timed out, or headless browser unavailable.
 *
 * @param {string} rawUrl
 * @param {string} [cacheDir]
 * @param {{ ttlMs?: number, timeoutMs?: number, width?: number, height?: number }} [opts]
 * @returns {Promise<{ buffer: Buffer, contentType: string, filePath: string, cached: boolean } | null>}
 */
export async function captureLiveScreenshot(
  rawUrl,
  cacheDir,
  {
    ttlMs = DEFAULT_SHOT_TTL_MS,
    timeoutMs = DEFAULT_SHOT_TIMEOUT_MS,
    width = 1280,
    height = 720,
  } = {},
) {
  if (!isNodeRuntime()) return null;

  const check = validatePublicUrl(rawUrl);
  if (!check.ok) return null;

  try {
    await assertPublicDnsIfNode(check.url.hostname);
  } catch {
    return null;
  }

  const targetUrl = check.url.toString();

  const fsMod = await import('node:' + 'fs/promises');
  const pathMod = await import('node:' + 'path');
  const cryptoMod = await import('node:' + 'crypto');
  const cpMod = await import('node:' + 'child_process');
  const osMod = await import('node:' + 'os');

  const resolvedCacheDir = cacheDir || pathMod.join(process.cwd(), '.cache', 'shots');
  const hash = cryptoMod
    .createHash('sha256')
    .update(`${targetUrl}|${width}x${height}`)
    .digest('hex');
  const cacheFile = pathMod.join(resolvedCacheDir, `${hash}.jpg`);

  // Check disk cache first (30m default TTL)
  try {
    const stat = await fsMod.stat(cacheFile);
    if (stat.isFile() && stat.size >= 256 && Date.now() - stat.mtimeMs < ttlMs) {
      const buffer = await fsMod.readFile(cacheFile);
      const contentType = sniffImageContentType(buffer) || 'image/jpeg';
      return { buffer, contentType, filePath: cacheFile, cached: true };
    }
  } catch {
    // Cache miss
  }

  // Deduplicate concurrent captures for the same target
  const flightKey = `${cacheFile}`;
  if (inFlightShots.has(flightKey)) {
    return inFlightShots.get(flightKey);
  }

  const runCapture = (async () => {
    const browserBin = await detectBrowserBinary();
    if (!browserBin) return null;

    await fsMod.mkdir(resolvedCacheDir, { recursive: true });
    const uniqueSuffix = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const tmpShot = pathMod.join(resolvedCacheDir, `${hash}.${uniqueSuffix}.tmp.jpg`);
    const tmpProfile = pathMod.join(osMod.tmpdir(), `shot-prof-${uniqueSuffix}`);

    const args = [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--disable-sync',
      '--mute-audio',
      '--hide-scrollbars',
      '--force-device-scale-factor=1',
      `--user-data-dir=${tmpProfile}`,
      `--window-size=${width},${height}`,
      '--virtual-time-budget=3000',
      `--screenshot=${tmpShot}`,
      targetUrl,
    ];

    try {
      await new Promise((resolve, reject) => {
        const child = cpMod.execFile(
          browserBin,
          args,
          { timeout: timeoutMs, windowsHide: true, maxBuffer: 2 * 1024 * 1024 },
          (err) => {
            if (err) reject(err);
            else resolve();
          },
        );
        child.on('error', reject);
      });

      const buffer = await fsMod.readFile(tmpShot);
      if (!buffer || buffer.byteLength < 256) return null;
      const contentType = sniffImageContentType(buffer);
      if (!contentType || !contentType.startsWith('image/')) return null;

      // Atomically publish to disk cache
      try {
        await fsMod.rename(tmpShot, cacheFile);
      } catch {
        await fsMod.writeFile(cacheFile, buffer);
        await fsMod.unlink(tmpShot).catch(() => {});
      }

      return { buffer, contentType, filePath: cacheFile, cached: false };
    } catch {
      await fsMod.unlink(tmpShot).catch(() => {});
      return null;
    } finally {
      await fsMod.rm(tmpProfile, { recursive: true, force: true }).catch(() => {});
    }
  })();

  inFlightShots.set(flightKey, runCapture);
  try {
    return await runCapture;
  } finally {
    inFlightShots.delete(flightKey);
  }
}
