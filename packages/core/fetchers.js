// Live external data fetchers & StoryboardPayload builders
// Shared identically by local Node ESM app servers and Cloudflare Workers.
// Zero npm dependencies; uses Web Fetch API, URL, AbortController, and TextDecoder only.

import { getTool, normalizeOptions } from './tools.js';

const USER_AGENT = 'StandaloneVideoStudio/1.0';
const DEFAULT_TIMEOUT_MS = 8000;
const MAX_HTML_BYTES = 250_000;

const BUZZWORDS = [
  'revolutionary',
  'ai-powered',
  'seamless',
  'game-changing',
  'unlock',
  'next-generation',
  'next-gen',
  'supercharge',
  'disrupt',
  'disruptive',
  'leverage',
  'empower',
  'synergy',
  'elevate',
  'reimagine',
  'cutting-edge',
  'unleash',
  'world-class',
  'effortless',
  'transformative',
];

const COMMIT_CLICHES = [
  { id: 'fix', label: 'fix / bugfix', re: /\b(fix|fixed|bugfix|hotfix|quick fix)\b/i },
  { id: 'wip', label: 'wip / temp', re: /\b(wip|temp|tmp|todo|checkpoint)\b/i },
  { id: 'update', label: 'update / misc', re: /\b(update|updated|misc|stuff|changes)\b/i },
  { id: 'final', label: 'final / oops', re: /\b(final|actually|really|oops|typo)\b/i },
  { id: 'cleanup', label: 'cleanup / lint', re: /\b(cleanup|clean up|lint|format|prettier)\b/i },
];

// ---------------------------------------------------------------------------
// Generic text, URL, media-proxy, SSRF, and fetch utilities
// ---------------------------------------------------------------------------

function clamp(num, min, max) {
  return Math.max(min, Math.min(max, num));
}

function cleanText(str, maxLen = 240) {
  const s = String(str || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (s.length <= maxLen) return s;
  return s.slice(0, Math.max(0, maxLen - 3)).trimEnd() + '...';
}

function plural(n, singular, pluralWord = `${singular}s`) {
  return `${n} ${Number(n) === 1 ? singular : pluralWord}`;
}

function endSentence(str) {
  const s = String(str || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  if (/[.!?]$/.test(s)) return s.replace(/\.{2,}$/, '.');
  return `${s}.`;
}

function shortenSpoken(str, maxWords = 14) {
  const clean = String(str || '')
    .replace(/[`*_~#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return '';
  const words = clean.split(' ');
  if (words.length <= maxWords) {
    return clean.replace(/[.]+$/, '').replace(/[,:;—-]+$/, '');
  }
  // Prefer ending cleanly on an existing sentence boundary within budget
  const sentences = clean.split(/(?<=[.!?])\s+/);
  let acc = '';
  for (const sent of sentences) {
    const candidate = acc ? `${acc} ${sent}` : sent;
    if (candidate.split(' ').length <= maxWords + 2) {
      acc = candidate;
    } else {
      break;
    }
  }
  if (acc && acc.split(' ').length >= 4) {
    return acc.replace(/[.]+$/, '');
  }
  return words.slice(0, maxWords).join(' ').replace(/[,:;—.-]+$/, '');
}

function firstClause(str, maxLen = 72) {
  const s = cleanText(str, maxLen * 2);
  if (!s) return '';
  if (s.length <= maxLen) return s;
  const cut = s.split(/(?<=[.!?])\s+|\s+[—|]\s+/)[0];
  return cleanText(cut || s, maxLen);
}

function capitalize(str) {
  const s = String(str || '').trim();
  if (!s) return '';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function decodeHtmlEntities(input) {
  return String(input || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;|&apos;/gi, "'")
    .replace(/&mdash;/gi, ' — ')
    .replace(/&ndash;/gi, ' - ')
    .replace(/&hellip;/gi, '...')
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code >= 32 && code <= 126
        ? String.fromCharCode(code)
        : ' ';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code >= 32 && code <= 126
        ? String.fromCharCode(code)
        : ' ';
    });
}

function stripTags(html) {
  return decodeHtmlEntities(String(html || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function slugify(text, fallback = 'verified-app') {
  const slug = String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  return slug || fallback;
}

function pascalCase(text, fallback = 'AppState') {
  const parts = String(text || '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3);
  if (!parts.length) return fallback;
  return parts
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
    .join('');
}

function formatNumber(n) {
  const num = Number(n || 0);
  if (!Number.isFinite(num)) return '0';
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}k`;
  return String(Math.round(num));
}

function formatRelativeAge(isoDate) {
  if (!isoDate) return 'recent';
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return 'recent';
  const diffMin = Math.max(1, Math.round((Date.now() - ts) / 60000));
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 14) return `${diffDay}d ago`;
  const diffWk = Math.round(diffDay / 7);
  if (diffWk < 8) return `${diffWk}w ago`;
  return String(isoDate).slice(0, 10);
}

function humanizeCommitMessage(raw, maxLen = 78) {
  let msg = String(raw || '').split('\n')[0].trim();
  if (!msg) return 'Shipped a code update';
  msg = msg
    .replace(/^(feat|fix|chore|refactor|perf|docs|style|test|build|ci|revert)(\([^)]+\))?!?:\s*/i, '')
    .replace(/\s*\(#\d+\)\s*$/g, '')
    .replace(/[`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleanText(capitalize(msg || 'Shipped a code update'), maxLen);
}

function cleanReleaseBullet(raw, maxLen = 84) {
  let s = String(raw || '')
    .replace(/^[-*+#\s]+/, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\bby\s+@[A-Za-z0-9_-]+\s+in\s+https?:\/\/\S+/gi, '')
    .replace(/\s+in\s+https?:\/\/\S+/gi, '')
    .replace(/\s*\(#\d+\)/g, '')
    .replace(/^(feat|fix|perf|refactor|chore|docs|style|ci|build)(\([^)]+\))?!?:\s*/i, '')
    .replace(/[`*_]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleanText(capitalize(s), maxLen);
}

function toProxyMediaUrl(rawUrl) {
  if (!rawUrl) return null;
  const check = validatePublicUrl(rawUrl);
  if (!check.ok) return null;
  return `/api/media?url=${encodeURIComponent(check.url.toString())}`;
}

function toScreenshotUrl(rawUrl) {
  if (!rawUrl) return null;
  const check = validatePublicUrl(rawUrl);
  if (!check.ok) return null;
  return `/api/screenshot?url=${encodeURIComponent(check.url.toString())}`;
}

function buildGithubAvatarProxy(avatarUrl, owner) {
  if (avatarUrl) {
    const proxied = toProxyMediaUrl(avatarUrl);
    if (proxied) return proxied;
  }
  if (owner) {
    return toProxyMediaUrl(`https://github.com/${encodeURIComponent(owner)}.png?size=200`);
  }
  return null;
}

function buildGithubSocialPreviewProxy(owner, repo) {
  if (!owner || !repo) return null;
  return toProxyMediaUrl(
    `https://opengraph.githubassets.com/1/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
  );
}

function resolveAbsolutePublicUrl(candidate, baseUrl) {
  if (!candidate) return '';
  try {
    const abs = new URL(decodeHtmlEntities(String(candidate).trim()), baseUrl).toString();
    return validatePublicUrl(abs).ok ? abs : '';
  } catch {
    return '';
  }
}

function isPrivateOrBlockedHost(hostname) {
  const h = String(hostname || '')
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, '');
  if (!h) return true;
  if (
    h === 'localhost' ||
    h === '0.0.0.0' ||
    h === '::1' ||
    h === '::' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h === 'metadata.google.internal' ||
    h === 'metadata' ||
    h === 'instance-data'
  ) {
    return true;
  }
  if (/^(0x[0-9a-f]+|\d+)$/i.test(h)) return true;

  const ipv4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4) {
    const [a, b, c, d] = ipv4.slice(1).map(Number);
    if ([a, b, c, d].some((oct) => oct < 0 || oct > 255)) return true;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  if (h.includes(':')) {
    if (
      h === '::1' ||
      h.startsWith('fc') ||
      h.startsWith('fd') ||
      h.startsWith('fe8') ||
      h.startsWith('fe9') ||
      h.startsWith('fea') ||
      h.startsWith('feb') ||
      h.startsWith('::ffff:')
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Validate and normalize an external HTTP(S) URL with SSRF protection.
 * @param {string} raw
 * @returns {{ ok: boolean, url?: URL, error?: string }}
 */
export function validatePublicUrl(raw) {
  let candidate = String(raw || '').trim();
  if (!candidate) return { ok: false, error: 'Empty URL' };
  if (!/^https?:\/\//i.test(candidate)) {
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else {
      return { ok: false, error: 'URL must start with http:// or https://' };
    }
  }
  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: 'Malformed URL' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http and https URLs are allowed' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Embedded URL credentials are not allowed' };
  }
  if (isPrivateOrBlockedHost(parsed.hostname)) {
    return { ok: false, error: 'Private, loopback, or metadata hosts are blocked' };
  }
  return { ok: true, url: parsed };
}

async function fetchTextSafe(
  rawUrl,
  { timeoutMs = DEFAULT_TIMEOUT_MS, maxBytes = MAX_HTML_BYTES, headers = {} } = {},
) {
  let currentUrl = rawUrl;
  for (let hop = 0; hop <= 3; hop += 1) {
    const check = validatePublicUrl(currentUrl);
    if (!check.ok) {
      return { ok: false, status: 0, error: check.error, url: currentUrl, text: '', bytes: 0 };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(check.url.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: 'text/html, text/markdown, text/plain, application/xml;q=0.9, */*;q=0.5',
          ...headers,
        },
      });

      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location');
        if (loc && hop < 3) {
          currentUrl = new URL(loc, check.url).toString();
          continue;
        }
      }

      const contentType = res.headers.get('content-type') || '';
      let text = '';
      let bytes = 0;

      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const decoder = new TextDecoder('utf-8', { fatal: false });
        const chunks = [];
        try {
          while (bytes < maxBytes) {
            const { value, done } = await reader.read();
            if (done) break;
            if (!value) continue;
            const remaining = maxBytes - bytes;
            const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
            bytes += slice.byteLength;
            chunks.push(decoder.decode(slice, { stream: true }));
            if (bytes >= maxBytes) {
              try {
                await reader.cancel();
              } catch {
                // ignore cancel failure
              }
              break;
            }
          }
          chunks.push(decoder.decode());
        } finally {
          reader.releaseLock();
        }
        text = chunks.join('');
      } else {
        const full = await res.text();
        text = full.slice(0, maxBytes);
        bytes = text.length;
      }

      return {
        ok: res.ok,
        status: res.status,
        url: check.url.toString(),
        contentType,
        text,
        bytes,
        error: res.ok ? null : `HTTP ${res.status}`,
      };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        url: check.url.toString(),
        contentType: '',
        text: '',
        bytes: 0,
        error: err && err.name === 'AbortError' ? 'Request timed out' : String(err?.message || err),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return { ok: false, status: 0, error: 'Too many redirects', url: currentUrl, text: '', bytes: 0 };
}

async function fetchJsonSafe(
  url,
  { timeoutMs = DEFAULT_TIMEOUT_MS, headers = {}, method = 'GET', body = undefined } = {},
) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
        ...headers,
      },
      body,
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return {
      ok: res.ok,
      status: res.status,
      data,
      error: res.ok ? null : (data && data.message) || `HTTP ${res.status}`,
      rateLimitRemaining: res.headers.get('x-ratelimit-remaining'),
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      data: null,
      error: err && err.name === 'AbortError' ? 'Request timed out' : String(err?.message || err),
    };
  } finally {
    clearTimeout(timer);
  }
}

function githubHeaders(env) {
  const token =
    (env && env.GITHUB_TOKEN) ||
    (typeof process !== 'undefined' && process.env && process.env.GITHUB_TOKEN) ||
    '';
  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': USER_AGENT,
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function ghGet(path, env) {
  const url = path.startsWith('http') ? path : `https://api.github.com${path}`;
  return fetchJsonSafe(url, { headers: githubHeaders(env), timeoutMs: DEFAULT_TIMEOUT_MS });
}

function decodeBase64Utf8(b64) {
  try {
    const cleaned = String(b64 || '').replace(/\s+/g, '');
    const binary = atob(cleaned);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  } catch {
    return '';
  }
}

// ---------------------------------------------------------------------------
// GitHub target parser
// ---------------------------------------------------------------------------

export function parseGitHubTarget(raw) {
  const s = String(raw || '').trim();
  if (!s) return { kind: 'invalid' };

  const prUrl = s.match(
    /(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/(\d+)/i,
  );
  if (prUrl) {
    return {
      kind: 'pr',
      owner: prUrl[1],
      repo: prUrl[2].replace(/\.git$/i, ''),
      pullNumber: Number(prUrl[3]),
    };
  }

  const prShort = s.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)#(\d+)$/);
  if (prShort) {
    return {
      kind: 'pr',
      owner: prShort[1],
      repo: prShort[2].replace(/\.git$/i, ''),
      pullNumber: Number(prShort[3]),
    };
  }

  const relUrl = s.match(
    /(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/releases\/tag\/([^/?#\s]+)/i,
  );
  if (relUrl) {
    return {
      kind: 'release',
      owner: relUrl[1],
      repo: relUrl[2].replace(/\.git$/i, ''),
      tag: decodeURIComponent(relUrl[3]),
    };
  }

  const relShort = s.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)@([^\s]+)$/);
  if (relShort) {
    return {
      kind: 'release',
      owner: relShort[1],
      repo: relShort[2].replace(/\.git$/i, ''),
      tag: relShort[3],
    };
  }

  const repoUrl = s.match(
    /(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:[/?#].*)?$/i,
  );
  if (repoUrl) {
    return {
      kind: 'repo',
      owner: repoUrl[1],
      repo: repoUrl[2].replace(/\.git$/i, ''),
    };
  }

  const repoShort = s.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
  if (repoShort) {
    return {
      kind: 'repo',
      owner: repoShort[1],
      repo: repoShort[2].replace(/\.git$/i, ''),
    };
  }

  const userUrl = s.match(/(?:https?:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9-]+)\/?$/i);
  if (userUrl) {
    return { kind: 'user', username: userUrl[1] };
  }

  const userShort = s.match(/^@?([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)$/);
  if (userShort) {
    return { kind: 'user', username: userShort[1] };
  }

  return { kind: 'invalid' };
}

// ---------------------------------------------------------------------------
// Live Website / Markdown / arXiv / Solana Inspector
// ---------------------------------------------------------------------------

function parseMarkdownDocument(text, urlStr) {
  const lines = String(text || '').split(/\r?\n/);
  const headings = [];
  const bullets = [];
  const paragraphs = [];
  let inCode = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith('```')) {
      inCode = !inCode;
      continue;
    }
    if (inCode || !line || line === '---') continue;
    const h = line.match(/^(#{1,3})\s+(.+)$/);
    if (h) {
      headings.push(cleanText(h[2].replace(/[*`]/g, ''), 120));
      continue;
    }
    const b = line.match(/^[-*+]\s+(.+)$/);
    if (b) {
      const cleaned = cleanText(
        b[1].replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*`]/g, ''),
        180,
      );
      if (cleaned.length >= 16) bullets.push(cleaned);
      continue;
    }
    if (!line.startsWith('|') && !line.startsWith('>') && line.length >= 28) {
      const cleaned = cleanText(
        line.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*`]/g, ''),
        220,
      );
      if (cleaned.length >= 24) paragraphs.push(cleaned);
    }
  }

  const parsedUrl = new URL(urlStr);
  const title = headings[0] || parsedUrl.pathname.split('/').filter(Boolean).pop() || urlStr;
  return {
    isMarkdown: true,
    url: urlStr,
    origin: parsedUrl.origin,
    domain: parsedUrl.hostname.replace(/^www\./, ''),
    title,
    description: paragraphs[0] || bullets[0] || '',
    ogTitle: title,
    ogImage: '',
    favicon: `${parsedUrl.origin}/favicon.ico`,
    h1: headings.slice(0, 2),
    h2: headings.slice(2, 10),
    ctas: [],
    paragraphs: paragraphs.slice(0, 12),
    bullets: bullets.slice(0, 12),
    scriptCount: 0,
    stylesheetCount: 0,
    imgCount: 0,
    imgMissingAlt: 0,
    htmlBytes: text.length,
    buzzwords: [],
  };
}

function inspectHtml(html, urlStr, bytes) {
  const raw = String(html || '');
  const parsedUrl = new URL(urlStr);
  const domain = parsedUrl.hostname.replace(/^www\./, '');

  const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const title = titleMatch ? cleanText(stripTags(titleMatch[1]), 140) : domain;

  function getMeta(attr, key) {
    const patterns = [
      new RegExp(`<meta[^>]+${attr}=["']${key}["'][^>]+content="([^"]+)"`, 'i'),
      new RegExp(`<meta[^>]+${attr}=["']${key}["'][^>]+content='([^']+)'`, 'i'),
      new RegExp(`<meta[^>]+content="([^"]+)"[^>]+${attr}=["']${key}["']`, 'i'),
      new RegExp(`<meta[^>]+content='([^']+)'[^>]+${attr}=["']${key}["']`, 'i'),
    ];
    for (const re of patterns) {
      const m = raw.match(re);
      if (m) return cleanText(decodeHtmlEntities(m[1]), 280);
    }
    return '';
  }

  function extractFavicon() {
    const iconTagRe = /<link\b[^>]*rel=["'][^"']*(?:shortcut\s+icon|icon|apple-touch-icon)[^"']*["'][^>]*>/gi;
    const matches = raw.match(iconTagRe) || [];
    for (const tag of matches) {
      const hrefMatch = tag.match(/\bhref=["']([^"']+)["']/i);
      if (hrefMatch && hrefMatch[1] && !hrefMatch[1].startsWith('data:')) {
        const resolved = resolveAbsolutePublicUrl(hrefMatch[1], urlStr);
        if (resolved) return resolved;
      }
    }
    return `${parsedUrl.origin}/favicon.ico`;
  }

  const description = getMeta('name', 'description');
  const ogTitle = getMeta('property', 'og:title');
  const ogDescription = getMeta('property', 'og:description');
  const rawOgImage = getMeta('property', 'og:image') || getMeta('name', 'twitter:image');
  const ogImage = resolveAbsolutePublicUrl(rawOgImage, urlStr);
  const favicon = extractFavicon();

  const scriptCount = (raw.match(/<script\b/gi) || []).length;
  const stylesheetCount =
    (raw.match(/<link[^>]+rel=["'][^"']*stylesheet[^"']*["']/gi) || []).length +
    (raw.match(/<style\b/gi) || []).length;

  const imgTags = raw.match(/<img\b[^>]*>/gi) || [];
  const imgCount = imgTags.length;
  const imgMissingAlt = imgTags.filter((tag) => !/\balt=["'][^"']+["']/i.test(tag)).length;

  const stripped = raw
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<svg\b[\s\S]*?<\/svg>/gi, ' ')
    .replace(/<footer\b[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<([a-z0-9]+)\b[^>]*\bclass=["'][^"']*(?:sr-only|visually-hidden)[^"']*["'][^>]*>[\s\S]*?<\/\1>/gi, ' ');

  function extractTagTexts(tag, limit, minLen = 2, maxLen = 180) {
    const out = [];
    const seen = new Set();
    const re = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'gi');
    let m;
    while ((m = re.exec(stripped)) !== null && out.length < limit) {
      const txt = cleanText(stripTags(m[1]), maxLen);
      const key = txt.toLowerCase();
      if (txt.length >= minLen && !seen.has(key)) {
        seen.add(key);
        out.push(txt);
      }
    }
    return out;
  }

  const h1 = extractTagTexts('h1', 4, 2, 140);
  const h2 = extractTagTexts('h2', 8, 2, 140);
  const buttons = extractTagTexts('button', 8, 2, 44);
  const links = extractTagTexts('a', 14, 2, 40).filter(
    (t) => !/^https?:\/\//i.test(t) && t.split(' ').length <= 5,
  );
  const ctas = Array.from(new Set([...buttons, ...links])).slice(0, 8);
  const paragraphs = extractTagTexts('p', 12, 24, 220);
  const bullets = extractTagTexts('li', 12, 16, 180);

  const visibleCorpus = [title, description, ogTitle, ...h1, ...h2, ...paragraphs, ...bullets]
    .join(' ')
    .toLowerCase();

  const buzzwords = [];
  for (const term of BUZZWORDS) {
    const re = new RegExp(`\\b${term.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&')}\\b`, 'gi');
    const hits = visibleCorpus.match(re);
    if (hits && hits.length) {
      buzzwords.push({ term, count: hits.length });
    }
  }

  return {
    isMarkdown: false,
    url: urlStr,
    origin: parsedUrl.origin,
    domain,
    title,
    description: description || ogDescription || paragraphs[0] || '',
    ogTitle,
    ogImage,
    favicon,
    h1,
    h2,
    ctas,
    paragraphs,
    bullets,
    scriptCount,
    stylesheetCount,
    imgCount,
    imgMissingAlt,
    htmlBytes: bytes || raw.length,
    buzzwords,
  };
}

async function fetchAndInspectPage(rawUrl) {
  const res = await fetchTextSafe(rawUrl, { timeoutMs: DEFAULT_TIMEOUT_MS, maxBytes: MAX_HTML_BYTES });
  if (!res.ok || !res.text) {
    const fallbackUrl = validatePublicUrl(rawUrl);
    const domain = fallbackUrl.ok ? fallbackUrl.url.hostname.replace(/^www\./, '') : rawUrl;
    const origin = fallbackUrl.ok ? fallbackUrl.url.origin : '';
    return {
      fetched: false,
      error: res.error || 'Could not fetch page',
      page: {
        isMarkdown: false,
        url: fallbackUrl.ok ? fallbackUrl.url.toString() : rawUrl,
        origin,
        domain,
        title: domain,
        description: '',
        ogTitle: '',
        ogImage: '',
        favicon: origin ? `${origin}/favicon.ico` : '',
        h1: [],
        h2: [],
        ctas: [],
        paragraphs: [],
        bullets: [],
        scriptCount: 0,
        stylesheetCount: 0,
        imgCount: 0,
        imgMissingAlt: 0,
        htmlBytes: 0,
        buzzwords: [],
      },
    };
  }

  const looksMarkdown =
    /text\/(markdown|plain)/i.test(res.contentType) ||
    /\.md(\?|$)/i.test(res.url) ||
    (!/<html\b|<body\b|<!doctype/i.test(res.text.slice(0, 600)) && /^#\s+/m.test(res.text));

  const page = looksMarkdown
    ? parseMarkdownDocument(res.text, res.url)
    : inspectHtml(res.text, res.url, res.bytes);

  return { fetched: true, error: null, page };
}

function buildWebMedia(page) {
  const shotTarget = page.isMarkdown && page.origin ? page.origin : page.url;
  return {
    avatarUrl: null,
    heroImageUrl: page.ogImage ? toProxyMediaUrl(page.ogImage) : null,
    screenshotUrl: toScreenshotUrl(shotTarget),
    faviconUrl: page.favicon ? toProxyMediaUrl(page.favicon) : null,
    brandLabel: page.domain || 'Website',
  };
}

function parseArxivId(raw) {
  const s = String(raw || '').trim();
  const urlMatch = s.match(/arxiv\.org\/(?:abs|pdf)\/([0-9]{4}\.[0-9]{4,5}(?:v\d+)?)/i);
  if (urlMatch) return urlMatch[1];
  const bareMatch = s.match(/^(?:arxiv:)?([0-9]{4}\.[0-9]{4,5}(?:v\d+)?)$/i);
  if (bareMatch) return bareMatch[1];
  return null;
}

async function fetchArxivPaper(arxivId) {
  const apiUrl = `https://export.arxiv.org/api/query?id_list=${encodeURIComponent(arxivId)}`;
  const res = await fetchTextSafe(apiUrl, { timeoutMs: DEFAULT_TIMEOUT_MS, maxBytes: 120_000 });
  if (!res.ok || !res.text) {
    return { fetched: false, error: res.error || 'arXiv API unavailable', paper: null };
  }
  const entry = res.text.match(/<entry>([\s\S]*?)<\/entry>/i);
  if (!entry) {
    return { fetched: false, error: 'Paper entry not found', paper: null };
  }
  const block = entry[1];
  const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
  const summaryMatch = block.match(/<summary>([\s\S]*?)<\/summary>/i);
  const pubMatch = block.match(/<published>([\s\S]*?)<\/published>/i);
  const authors = [];
  const authorRe = /<author>\s*<name>([\s\S]*?)<\/name>/gi;
  let m;
  while ((m = authorRe.exec(block)) !== null && authors.length < 6) {
    authors.push(cleanText(stripTags(m[1]), 60));
  }
  return {
    fetched: true,
    error: null,
    paper: {
      id: arxivId,
      url: `https://arxiv.org/abs/${arxivId}`,
      title: titleMatch ? cleanText(stripTags(titleMatch[1]), 160) : `arXiv:${arxivId}`,
      abstract: summaryMatch ? cleanText(stripTags(summaryMatch[1]), 1200) : '',
      published: pubMatch ? pubMatch[1].slice(0, 10) : '',
      authors,
    },
  };
}

function classifySolanaInput(raw) {
  const s = String(raw || '').trim();
  if (/^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(s)) return { kind: 'tx', value: s };
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s)) return { kind: 'address', value: s };
  return null;
}

async function fetchSolanaData(target) {
  const rpcUrl = 'https://api.mainnet-beta.solana.com';
  const postRpc = (method, params) =>
    fetchJsonSafe(rpcUrl, {
      method: 'POST',
      timeoutMs: DEFAULT_TIMEOUT_MS,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    });

  if (target.kind === 'address') {
    const [balRes, sigRes] = await Promise.all([
      postRpc('getBalance', [target.value]),
      postRpc('getSignaturesForAddress', [target.value, { limit: 10 }]),
    ]);
    if (!balRes.ok && !sigRes.ok) {
      return { fetched: false, error: balRes.error || sigRes.error, solana: null };
    }
    const lamports = balRes.data?.result?.value ?? 0;
    const solBalance = Number((lamports / 1e9).toFixed(4));
    const sigs = Array.isArray(sigRes.data?.result) ? sigRes.data.result : [];
    const failedCount = sigs.filter((s) => s.err !== null).length;
    const latestSlot = sigs[0]?.slot || balRes.data?.result?.context?.slot || 0;
    const latestTime = sigs[0]?.blockTime
      ? new Date(sigs[0].blockTime * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
      : 'Recent';
    return {
      fetched: true,
      error: null,
      solana: {
        kind: 'address',
        address: target.value,
        short: `${target.value.slice(0, 6)}...${target.value.slice(-6)}`,
        solBalance,
        recentTxCount: sigs.length,
        failedCount,
        latestSlot,
        latestTime,
        signatures: sigs.slice(0, 5).map((s) => ({
          sig: `${s.signature.slice(0, 10)}...`,
          slot: s.slot,
          status: s.err ? 'Failed' : 'Confirmed',
        })),
      },
    };
  }

  const txRes = await postRpc('getTransaction', [
    target.value,
    { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0 },
  ]);
  const tx = txRes.data?.result;
  if (!txRes.ok || !tx) {
    return { fetched: false, error: txRes.error || 'Transaction not found', solana: null };
  }
  const feeSol = Number(((tx.meta?.fee || 0) / 1e9).toFixed(6));
  const accountKeys = tx.transaction?.message?.accountKeys || [];
  const logs = tx.meta?.logMessages || [];
  return {
    fetched: true,
    error: null,
    solana: {
      kind: 'tx',
      signature: target.value,
      short: `${target.value.slice(0, 8)}...${target.value.slice(-8)}`,
      slot: tx.slot || 0,
      status: tx.meta?.err ? 'Failed' : 'Confirmed',
      feeSol,
      accountCount: accountKeys.length,
      logCount: logs.length,
      blockTime: tx.blockTime
        ? new Date(tx.blockTime * 1000).toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
        : 'Unknown',
    },
  };
}

// ---------------------------------------------------------------------------
// Shared Artifact & Scene Helpers
// ---------------------------------------------------------------------------

function buildSkillArtifacts({ toolId, input, origin, agentPrompt, extra = {} }) {
  const tool = getTool(toolId);
  const fallbackOrigin = `http://127.0.0.1:${tool?.port || 4181}`;
  const safeOrigin = String(origin || fallbackOrigin).replace(/\/+$/, '');
  const masterSkillUrl = `${safeOrigin}/SKILL.md`;
  const skillUrl = `${safeOrigin}/skills/${toolId}.md`;
  const generalSkillUrl = `${safeOrigin}/skills/general.md`;
  const oneLineCommand =
    extra.oneLineCommand ||
    `Read ${masterSkillUrl}, run probe.mjs --json to match my hardware, and render ${tool.name} for "${cleanText(input, 120)}".`;

  return {
    vibestackSpec: extra.vibestackSpec || null,
    prCommentMd: extra.prCommentMd || null,
    githubActionYaml: extra.githubActionYaml || null,
    agentPrompt,
    oneLineCommand,
    skillUrl,
    masterSkillUrl,
    generalSkillUrl,
  };
}

function makeScene({
  id,
  kind,
  durationSec = 5,
  kicker,
  headline,
  body,
  narration,
  sfx = 'whoosh',
  camera = { zoomFrom: 1.0, zoomTo: 1.03 },
  visual = {},
}) {
  // Strip any accidental leading numeric prefix like "01 / " from kickers
  const cleanKicker = cleanText(String(kicker || '').replace(/^\d+\s*[/·.:-]\s*/, ''), 40);
  return {
    id,
    kind,
    durationSec,
    kicker: cleanKicker,
    headline: cleanText(headline, 88),
    body: cleanText(body, 200),
    narration: cleanText(narration, 200),
    sfx,
    camera,
    visual,
  };
}

// ---------------------------------------------------------------------------
// 1. VIBEDROP — Plain-English App Idea -> Bulletproof Blueprint
// ---------------------------------------------------------------------------

function selectVibeDropDomain(idea) {
  const lower = idea.toLowerCase();

  if (/\b(receipt|dinner|bill|restaurant|tip|check)\b/.test(lower)) {
    return {
      title: 'Receipt Bill Splitter',
      slug: 'receipt-splitter',
      steps: [
        { id: 's1', label: 'Snap Receipt', sub: 'Read line items' },
        { id: 's2', label: 'Tap Your Food', sub: 'Claim shared plates' },
        { id: 's3', label: 'Auto Tax & Tip', sub: 'Fair exact split' },
        { id: 's4', label: 'Settle Up', sub: 'One-tap payment link' },
      ],
      invariants: [
        'Every single cent on the receipt is accounted for — zero mystery tax left over.',
        'Tax and tip scale fairly by what each person actually ordered.',
        'Scanning the same receipt twice never creates a duplicate bill.',
        'Once everyone settles up, totals lock so numbers cannot drift.',
      ],
      stories: [
        'Snap a photo of any dinner receipt and pull out every line item automatically.',
        'Tap dishes to claim them or split shared appetizers across friends.',
        'Calculate exact tax and tip shares down to the penny with zero guesswork.',
        'Generate clean payment requests that never double-charge the table.',
      ],
    };
  }

  if (/\b(focus|roast|timer|pomodoro|distract|open x|twitter|procrastin)\b/.test(lower)) {
    return {
      title: 'Focus Roast Timer',
      slug: 'focus-roast-timer',
      steps: [
        { id: 's1', label: 'Start Sprint', sub: 'Pick 25m focus block' },
        { id: 's2', label: 'Watch Drift', sub: 'Spot distracting tabs' },
        { id: 's3', label: 'Drop a Roast', sub: 'Shame you back to work' },
        { id: 's4', label: 'Log Streak', sub: 'Track real focus hours' },
      ],
      invariants: [
        'Your timer keeps exact time even if you close or reload the browser.',
        'Opening a banned site fires one sharp roast — never an annoying spam loop.',
        'Streaks only count completed sprints, so quitting early resets the run.',
        'Your blocklist and stats stay private and saved right on your machine.',
      ],
      stories: [
        'Start a distraction-free focus sprint in one click with a custom blocklist.',
        'Catch yourself drifting onto social feeds and get an instant witty roast.',
        'Return to work automatically to save your active focus streak.',
        'Review honest daily focus stats without nagging notifications.',
      ],
    };
  }

  if (/\b(trip|group|owe|vacation|travel|splitwise|friends)\b/.test(lower)) {
    return {
      title: 'Group Trip Tracker',
      slug: 'group-trip-tracker',
      steps: [
        { id: 's1', label: 'Log Expense', sub: 'Hotel, gas, or food' },
        { id: 's2', label: 'Tag Crew', sub: 'Who joined in' },
        { id: 's3', label: 'Minimize IOUs', sub: 'Fewest transfers needed' },
        { id: 's4', label: 'Mark Paid', sub: 'Zero awkward math' },
      ],
      invariants: [
        'Everyone’s net balances always add up to exact zero — no money vanishes.',
        'Collapses messy group IOUs into the fewest possible bank transfers.',
        'Offline hotel and flight entries sync cleanly once signal comes back.',
        'Marking a transfer paid locks it so nobody pays the same debt twice.',
      ],
      stories: [
        'Log shared flights, stays, and dinners in seconds even with spotty travel Wi-Fi.',
        'See live who is ahead and who owes what without touching a spreadsheet.',
        'Simplify ten tangled IOUs down to two clean payback transfers.',
        'Confirm settled payments with a clear trail everyone trusts.',
      ],
    };
  }

  if (/\b(invoice|stripe|wallet|escrow|balance|ledger|payment|treasury|bank|billing)\b/.test(lower)) {
    return {
      title: 'Verified Money Ledger',
      slug: slugify(idea, 'money-ledger'),
      steps: [
        { id: 's1', label: 'Create Entry', sub: 'Validate amounts' },
        { id: 's2', label: 'Check Rules', sub: 'Block bad balances' },
        { id: 's3', label: 'Sync Safely', sub: 'Ignore duplicate pings' },
        { id: 's4', label: 'Lock Final', sub: 'Clean audit trail' },
      ],
      invariants: [
        'Total balances always match deposits minus payouts down to the last cent.',
        'No account can ever slip below zero after any action.',
        'Replaying the same payment webhook twice never double-credits anyone.',
        'Paid invoices stay locked and cannot silently revert to draft.',
      ],
      stories: [
        'Create and track invoices with instant local saving and crisp status tracking.',
        'Guard every transfer so negative balances and rounding leaks are impossible.',
        'Sync external payments safely even when webhooks arrive twice.',
        'Keep a tamper-proof history of every change across reloads.',
      ],
    };
  }

  if (/\b(schedule|on-call|shift|calendar|booking|rotation|queue)\b/.test(lower)) {
    return {
      title: 'Zero-Gap Scheduler',
      slug: slugify(idea, 'shift-scheduler'),
      steps: [
        { id: 's1', label: 'Set Roster', sub: 'Team availability' },
        { id: 's2', label: 'Assign Shifts', sub: 'Check overlaps' },
        { id: 's3', label: 'Verify Handoff', sub: 'Zero uncovered hours' },
        { id: 's4', label: 'Publish Live', sub: 'Instant alerts' },
      ],
      invariants: [
        'Every single hour of the week has an active person on duty.',
        'Nobody gets double-booked into overlapping shifts by mistake.',
        'Shift lengths stay capped so nobody burns out on back-to-back runs.',
        'Every handoff confirms a real owner before closing the previous shift.',
      ],
      stories: [
        'Build a fair rotation without spreadsheet collisions or silent coverage holes.',
        'Swap shifts in one click while keeping every safety rule intact.',
        'Verify zero gaps across holidays and timezone handoffs automatically.',
        'Keep the live roster synced and readable for the whole team.',
      ],
    };
  }

  const shortWords = idea
    .replace(/^(a|an|the)\s+/i, '')
    .split(/\s+/)
    .slice(0, 4)
    .join(' ')
    .replace(/\s+(with|for|that|and|of|in|to|by|on)$/i, '');

  return {
    title: capitalize(shortWords || 'Your App'),
    slug: slugify(shortWords, 'verified-app'),
    steps: [
      { id: 's1', label: 'Capture Input', sub: 'Fast clean entry' },
      { id: 's2', label: 'Check Rules', sub: 'Catch bad states early' },
      { id: 's3', label: 'Save Locally', sub: 'Zero lost edits' },
      { id: 's4', label: 'Sync & Share', sub: 'Works everywhere' },
    ],
    invariants: [
      'Invalid actions are blocked upfront instead of breaking screens later.',
      'Clicking submit twice never creates duplicate records or weird glitches.',
      'Every write checks ownership before anything gets saved.',
      'Offline edits sync cleanly with zero lost work when you reconnect.',
    ],
    stories: [
      'Complete the main user flow in seconds with immediate feedback.',
      'Prevent invalid state jumps with clear, friendly inline guidance.',
      'Keep an exact history of changes across refreshes and devices.',
      'Handle double clicks, flaky Wi-Fi, and retries without breaking.',
    ],
  };
}

async function buildVibeDrop({ input, options, origin }) {
  const tool = getTool('vibedrop');
  const idea = cleanText(input || tool.placeholder, 240);
  const domain = selectVibeDropDomain(idea);
  const slug = domain.slug;
  const modName = `${pascalCase(domain.title, 'Core')}State`;
  const scope = options.scope || 'full-stack';
  const chainVideo = options.chainVideo !== 'no';

  const quintCode = `module ${modName} {
  type RecordId = str
  type Status = Draft | Active | Settled | Archived

  type Item = {
    id: RecordId,
    amount: int,
    status: Status,
    version: int,
  }

  var items: RecordId -> Item
  var processedEvents: Set[str]

  action init = all {
    items' = Map(),
    processedEvents' = Set(),
  }

  action createItem(id: RecordId, amount: int, eventId: str): bool = all {
    amount >= 0,
    not(items.keys().contains(id)),
    not(processedEvents.contains(eventId)),
    items' = items.put(id, { id: id, amount: amount, status: Draft, version: 1 }),
    processedEvents' = processedEvents.union(Set(eventId)),
  }

  val nonNegativeInvariant =
    items.keys().forall(k => items.get(k).amount >= 0)

  val positiveVersionInvariant =
    items.keys().forall(k => items.get(k).version >= 1)
}`;

  const bootstrapCmd = `pnpm dlx --package=https://github.com/lalalune/vibestack/releases/latest/download/create-vibestack.tgz create-vibestack ${slug}`;
  const adoptCmd = `pnpm add -D https://github.com/lalalune/vibestack/releases/latest/download/vibestack.tgz && pnpm exec vibestack init`;

  const bombadilJourneys = [
    'Cold open -> complete core action -> reload and confirm nothing disappeared.',
    'Rapid double-click submit -> confirm zero duplicate entries created.',
    'Trigger edge-case input -> confirm crisp message and clean recovery.',
  ];

  const specMarkdown = [
    `# ${domain.title} (${slug}) — VibeStack Blueprint`,
    '',
    `> Idea: ${idea}`,
    `> Target: ${scope} | Verified with Quint + Dafny + Effect + Bombadil`,
    '',
    '## Core User Flows',
    ...domain.stories.map((s, i) => `${i + 1}. ${s}`),
    '',
    '## Ironclad Safety Rules',
    ...domain.invariants.map((inv, idx) => `${idx + 1}. ${inv}`),
    '',
    '## Starter State Machine (Quint)',
    '```quint',
    quintCode,
    '```',
    '',
    '## Automated UI Checks (Bombadil)',
    ...bombadilJourneys.map((j) => `- ${j}`),
    '',
    '## Build & Verify Commands',
    '```bash',
    bootstrapCmd,
    `cd ${slug}`,
    'pnpm exec vibestack doctor --install',
    'pnpm check',
    'pnpm dev',
    '```',
  ].join('\n');

  const safeOrigin = String(origin || 'http://127.0.0.1:4181').replace(/\/+$/, '');
  const launchcutPrompt = chainVideo
    ? `Once pnpm check passes and pnpm dev runs locally, follow ${safeOrigin}/skills/launchcut.md to capture real screens of ${slug} and render a crisp 35s launch video.`
    : null;

  const scenes = [
    makeScene({
      id: 'hero',
      kind: 'hero',
      durationSec: 4.8,
      kicker: 'THE IDEA',
      headline: domain.title,
      body: idea,
      narration: `One sentence in, a bulletproof app plan out. Let us map ${domain.title}.`,
      sfx: 'boom',
      visual: {
        tags: ['4 Safety Rules', '4 User Flows', scope],
        metrics: [
          { label: 'Guardrails', value: String(domain.invariants.length) },
          { label: 'Core Steps', value: String(domain.steps.length) },
          { label: 'Target', value: scope },
        ],
      },
    }),
    makeScene({
      id: 'flow',
      kind: 'diagram',
      durationSec: 5.5,
      kicker: 'HOW IT WORKS',
      headline: 'Four clean steps from open to done',
      body: domain.steps.map((s) => s.label).join(' -> '),
      narration: `Before touching fragile UI, we lock down the four exact steps users take.`,
      sfx: 'whoosh',
      visual: {
        nodes: domain.steps,
        edges: [
          { from: 's1', to: 's2', label: 'next' },
          { from: 's2', to: 's3', label: 'check' },
          { from: 's3', to: 's4', label: 'done' },
        ],
      },
    }),
    makeScene({
      id: 'rules',
      kind: 'kinetic',
      durationSec: 5.5,
      kicker: 'THE GUARDRAILS',
      headline: 'Four bugs made impossible upfront',
      body: domain.invariants[0],
      narration: endSentence(shortenSpoken(domain.invariants[0], 15)),
      sfx: 'pop',
      visual: {
        bullets: domain.invariants.slice(0, 3),
        source: `${domain.title} Safety Rules`,
      },
    }),
    makeScene({
      id: 'model',
      kind: 'diff',
      durationSec: 5.5,
      kicker: 'STATE CHECK',
      headline: `Verified rules for ${slug}`,
      body: 'Every action passes automated safety checks before saving a single change.',
      narration: `These rules run automatically on every build, catching math bugs and double clicks early.`,
      sfx: 'keys',
      visual: {
        file: `spec/${slug}.qnt`,
        risk: 'PROVEN SAFE',
        lines: quintCode.split('\n').slice(0, 12).map((text, idx) => ({
          num: idx + 1,
          type: text.includes('val ') || text.includes('not(') || text.includes('>= 0') ? 'add' : 'ctx',
          text,
        })),
      },
    }),
    makeScene({
      id: 'cta',
      kind: 'cta',
      durationSec: 4.5,
      kicker: chainVideo ? 'BUILD AND LAUNCH' : 'READY TO BUILD',
      headline: `Ship ${domain.title}`,
      body: chainVideo
        ? 'Hand this blueprint to your coding agent, verify it, and cut the launch video.'
        : 'Copy the one-line prompt and let your coding agent build it cleanly.',
      narration: `Copy the blueprint and watch your coding agent ship ${domain.title} cleanly.`,
      sfx: 'ding',
      visual: {
        command: bootstrapCmd,
        url: 'https://vibestack.fun/SKILL.md',
        badge: chainVideo ? 'Blueprint + Launch Cut' : 'Blueprint Ready',
      },
    }),
  ];

  const agentPrompt = [
    `Build a verified VibeStack app for: "${idea}".`,
    `Follow https://vibestack.fun/SKILL.md and ${safeOrigin}/SKILL.md.`,
    '',
    '1. Scaffold:',
    bootstrapCmd,
    '',
    '2. Implement the blueprint below and verify with pnpm check:',
    '',
    specMarkdown,
    ...(launchcutPrompt ? ['', '3. Launch Video:', launchcutPrompt] : []),
  ].join('\n');

  const oneLineCommand = `Read https://vibestack.fun/SKILL.md and ${safeOrigin}/SKILL.md, scaffold ${slug}, implement "${idea}", and pass pnpm check.`;

  return {
    tool: tool.id,
    input: idea,
    options,
    title: `VibeDrop: ${domain.title}`,
    subtitle: idea,
    badge: 'App Blueprint',
    aspect: tool.defaultAspect,
    theme: tool.theme,
    media: {
      avatarUrl: null,
      heroImageUrl: null,
      screenshotUrl: null,
      faviconUrl: null,
      brandLabel: domain.title,
    },
    metrics: [
      { label: 'App Slug', value: slug },
      { label: 'Safety Rules', value: `${domain.invariants.length} locked` },
      { label: 'Core Steps', value: String(domain.steps.length) },
      { label: 'Target', value: scope },
    ],
    scenes,
    artifacts: buildSkillArtifacts({
      toolId: tool.id,
      input: idea,
      origin,
      agentPrompt,
      extra: { vibestackSpec: specMarkdown, oneLineCommand },
    }),
    liveData: {
      source: 'synthesized',
      fetched: true,
      fetchedAt: new Date().toISOString(),
      note: `Built plain-English app blueprint and verified rules for ${domain.title}.`,
      raw: {
        slug,
        title: domain.title,
        moduleName: modName,
        bootstrapCmd,
        adoptCmd,
        specMarkdown,
        quintCode,
        invariants: domain.invariants,
        stories: domain.stories,
        bombadilJourneys,
        launchcutPrompt,
      },
    },
  };
}

// ---------------------------------------------------------------------------
// 2. SHIPLOG — Plain-English GitHub Team Recap (Real Avatars, Zero Fake Stats)
// ---------------------------------------------------------------------------

function summarizePlainThemes(commitSummaries) {
  const buckets = [
    { label: 'design polish', short: 'Design', re: /\b(ui|css|design|redesign|layout|style|theme|hero|button|cta|icon|visual|frontend|page)\b/i, count: 0 },
    { label: 'social previews', short: 'Sharing', re: /\b(og|twitter|meta|seo|social|marketing|share|card|preview|invite)\b/i, count: 0 },
    { label: 'reliability fixes', short: 'Fixes', re: /\b(perf|fast|speed|cache|fix|bug|crash|memory|slice|error|stability|test)\b/i, count: 0 },
    { label: 'new features', short: 'Features', re: /\b(add|new|support|feat|introduce|model|handler|api|route|skill|cli)\b/i, count: 0 },
    { label: 'documentation', short: 'Docs', re: /\b(readme|doc|guide|migration|comment|typo|example|spec|skill\.md)\b/i, count: 0 },
  ];

  for (const c of commitSummaries) {
    let matched = false;
    for (const b of buckets) {
      if (b.re.test(c.rawMessage || c.message)) {
        b.count += 1;
        matched = true;
      }
    }
    if (!matched) buckets[3].count += 1;
  }

  const active = buckets.filter((b) => b.count > 0).sort((a, b) => b.count - a.count);
  const top = active.slice(0, 2).map((b) => b.label);
  const phrase =
    top.length === 0
      ? 'core product updates'
      : top.length === 1
        ? top[0]
        : `${top[0]} and ${top[1]}`;
  const bars = active.slice(0, 4).map((b) => ({ label: b.short, value: b.count }));
  return { phrase, bars };
}

async function buildShipLog({ input, options, origin, env }) {
  const tool = getTool('shiplog');
  const parsed = parseGitHubTarget(input || tool.placeholder);
  const owner = parsed.owner || 'NubsCarson';
  const repo = parsed.repo || 'meatproxy';
  const fullName = `${owner}/${repo}`;
  const timeframe = options.timeframe || '30d';
  const daysMap = { '24h': 1, '7d': 7, '14d': 14, '30d': 30 };
  const days = daysMap[timeframe] || 30;
  const sinceIso = new Date(Date.now() - days * 86400 * 1000).toISOString();

  const [repoRes, windowCommitsRes, prsRes] = await Promise.all([
    ghGet(`/repos/${owner}/${repo}`, env),
    ghGet(`/repos/${owner}/${repo}/commits?since=${encodeURIComponent(sinceIso)}&per_page=30`, env),
    ghGet(`/repos/${owner}/${repo}/pulls?state=closed&sort=updated&direction=desc&per_page=15`, env),
  ]);

  let commits = Array.isArray(windowCommitsRes.data) ? windowCommitsRes.data : [];
  let windowLabel = timeframe === '24h' ? 'Past 24 hours' : `Past ${days} days`;
  if (commits.length === 0) {
    const latestRes = await ghGet(`/repos/${owner}/${repo}/commits?per_page=15`, env);
    if (Array.isArray(latestRes.data) && latestRes.data.length > 0) {
      commits = latestRes.data;
      windowLabel = `Latest ${plural(commits.length, 'update')}`;
    }
  }

  const repoInfo = repoRes.ok && repoRes.data ? repoRes.data : null;
  const closedPrs = Array.isArray(prsRes.data) ? prsRes.data : [];
  const mergedPrs = closedPrs.filter((pr) => Boolean(pr.merged_at));

  const fetched = Boolean(repoInfo || commits.length > 0);
  const note = fetched
    ? `Loaded live GitHub activity for ${fullName} (${windowLabel}).`
    : `GitHub API returned ${repoRes.error || windowCommitsRes.error || 'unavailable'} — built clean recap outline.`;

  const ownerAvatarUrl = buildGithubAvatarProxy(repoInfo?.owner?.avatar_url, owner);
  const heroImageUrl = buildGithubSocialPreviewProxy(owner, repo);

  const authorMap = new Map();
  const commitSummaries = commits.slice(0, 12).map((c) => {
    const rawMsg = String(c.commit?.message || '').split('\n')[0];
    const message = humanizeCommitMessage(rawMsg, 74);
    const author = c.author?.login || c.commit?.author?.name || owner;
    const authorAvatar = buildGithubAvatarProxy(c.author?.avatar_url, c.author?.login || '');
    const isoDate = c.commit?.author?.date || '';
    const date = isoDate.slice(0, 10);
    const age = formatRelativeAge(isoDate);

    const prev = authorMap.get(author) || { name: author, count: 0, avatarUrl: authorAvatar };
    prev.count += 1;
    if (!prev.avatarUrl && authorAvatar) prev.avatarUrl = authorAvatar;
    authorMap.set(author, prev);

    return {
      sha: String(c.sha || '').slice(0, 7),
      message,
      rawMessage: rawMsg,
      author,
      avatarUrl: authorAvatar,
      date,
      age,
    };
  });

  if (commitSummaries.length === 0) {
    commitSummaries.push({
      sha: 'main',
      message: `Latest updates shipped to ${repo}`,
      rawMessage: `Latest updates shipped to ${repo}`,
      author: owner,
      avatarUrl: ownerAvatarUrl,
      date: new Date().toISOString().slice(0, 10),
      age: 'recent',
    });
    authorMap.set(owner, { name: owner, count: 1, avatarUrl: ownerAvatarUrl });
  }

  const topAuthors = [...authorMap.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  const leadAuthor = topAuthors[0]?.name || owner;
  const { phrase: themePhrase, bars: themeBars } = summarizePlainThemes(commitSummaries);

  const stars = repoInfo ? formatNumber(repoInfo.stargazers_count) : '--';
  const primaryLang = repoInfo?.language || 'Code';
  const desc = cleanText(
    repoInfo?.description || `What ${fullName} actually shipped over the ${windowLabel.toLowerCase()}.`,
    150,
  );

  const topHighlight0 = commitSummaries[0]?.message || 'Fresh product improvements';
  const topHighlight1 = commitSummaries[1]?.message || '';
  const leadSummary =
    topAuthors.length === 1
      ? leadAuthor
      : `${topAuthors.length} builders led by ${leadAuthor}`;

  // Clean public commit items (strictly real data — ZERO fake line deltas)
  const publicCommits = commitSummaries.map(({ rawMessage, ...rest }) => rest);

  const scenes = [
    makeScene({
      id: 'hero',
      kind: 'hero',
      durationSec: 4.8,
      kicker: 'THE RECAP',
      headline: fullName,
      body: desc,
      narration: `Here is what shipped on ${repo}: ${plural(commits.length, 'update')} from ${leadSummary}.`,
      sfx: 'boom',
      visual: {
        repo: fullName,
        avatarUrl: ownerAvatarUrl,
        tags: [primaryLang, windowLabel, `${stars} stars`],
        metrics: [
          { label: 'Updates', value: String(commits.length) },
          { label: 'Merged PRs', value: String(mergedPrs.length) },
          { label: 'Builders', value: String(topAuthors.length) },
        ],
      },
    }),
    makeScene({
      id: 'velocity',
      kind: 'timeline',
      durationSec: 5.8,
      kicker: 'WHAT MOVED',
      headline: `${plural(commits.length, 'update')} in the ${windowLabel.toLowerCase()}`,
      body: `Biggest focus went into ${themePhrase}, led by @${leadAuthor}.`,
      narration: `Momentum centered on ${themePhrase}, with ${leadAuthor} driving the pace.`,
      sfx: 'whoosh',
      visual: {
        bars: themeBars,
        authors: topAuthors,
        commits: publicCommits.slice(0, 4),
      },
    }),
    makeScene({
      id: 'highlights',
      kind: 'timeline',
      durationSec: 5.8,
      kicker: 'STANDOUT WINS',
      headline: topHighlight0,
      body: topHighlight1
        ? `Followed up with: ${topHighlight1}.`
        : `Shipped directly to ${repoInfo?.default_branch || 'main'} by @${leadAuthor}.`,
      narration: topHighlight1
        ? `Top highlights: ${shortenSpoken(topHighlight0, 8)}, plus ${shortenSpoken(topHighlight1, 7)}.`
        : `Headline update: ${shortenSpoken(topHighlight0, 12)}.`,
      sfx: 'pop',
      visual: {
        commits: publicCommits.slice(0, 4),
        authors: topAuthors,
      },
    }),
    makeScene({
      id: 'prs',
      kind: 'diff',
      durationSec: 5.2,
      kicker: mergedPrs.length > 0 ? 'MERGED WORK' : 'FAST LANE',
      headline:
        mergedPrs.length > 0
          ? `${plural(mergedPrs.length, 'pull request')} merged cleanly`
          : 'Straight to main, zero waiting around',
      body:
        mergedPrs.length > 0
          ? `Latest merged: ${humanizeCommitMessage(mergedPrs[0].title, 82)}.`
          : `All ${plural(commits.length, 'update')} went straight to ${repoInfo?.default_branch || 'main'} with zero review drag.`,
      narration:
        mergedPrs.length > 0
          ? `${plural(mergedPrs.length, 'pull request')} merged, including ${shortenSpoken(humanizeCommitMessage(mergedPrs[0].title, 60), 9)}.`
          : `Zero committee meetings here — ${plural(commits.length, 'update')} shipped straight to the main branch.`,
      sfx: 'click',
      visual: {
        file: `${fullName} · ${repoInfo?.default_branch || 'main'}`,
        risk: mergedPrs.length > 0 ? `${mergedPrs.length} MERGED` : 'DIRECT SHIP',
        lines: (mergedPrs.length > 0
          ? mergedPrs.slice(0, 6).map((pr, i) => ({
              num: pr.number || i + 1,
              type: 'add',
              text: `#${pr.number} ${humanizeCommitMessage(pr.title, 66)} (@${pr.user?.login || 'dev'})`,
            }))
          : publicCommits.slice(0, 6).map((c, i) => ({
              num: i + 1,
              type: 'add',
              text: `${c.sha} ${c.message} (${c.age})`,
            }))),
      },
    }),
    makeScene({
      id: 'cta',
      kind: 'cta',
      durationSec: 4.5,
      kicker: 'THE WRAP',
      headline: fullName,
      body: `${plural(commits.length, 'real update')} in the ${windowLabel.toLowerCase()}. Share this clip and skip the status meeting.`,
      narration: `That is the ${repo} recap. Drop this clip in Slack and skip the status call.`,
      sfx: 'ding',
      visual: {
        url: `https://github.com/${fullName}`,
        badge: `${plural(commits.length, 'update')} · ${windowLabel}`,
        tagline: desc,
      },
    }),
  ];

  const agentPrompt = [
    `Render a sharp, plain-English ${timeframe} ShipLog video for GitHub repo ${fullName}.`,
    `Updates (${windowLabel}): ${commits.length} | Merged PRs: ${mergedPrs.length} | Focus: ${themePhrase}.`,
    'Top updates:',
    ...publicCommits.slice(0, 6).map((c) => `- ${c.sha} (${c.author}, ${c.age}): ${c.message}`),
    '',
    `Follow ${String(origin || 'http://127.0.0.1:4182').replace(/\/+$/, '')}/SKILL.md for real GitHub avatars, crisp narration, and 16:9 + 9:16 MP4 export.`,
  ].join('\n');

  return {
    tool: tool.id,
    input: fullName,
    options,
    title: `ShipLog: ${fullName}`,
    subtitle: `${plural(commits.length, 'update')} · ${themePhrase}`,
    badge: windowLabel,
    aspect: tool.defaultAspect,
    theme: tool.theme,
    media: {
      avatarUrl: ownerAvatarUrl,
      heroImageUrl,
      screenshotUrl: null,
      faviconUrl: null,
      brandLabel: fullName,
    },
    metrics: [
      { label: 'Updates', value: String(commits.length) },
      { label: 'Merged PRs', value: String(mergedPrs.length) },
      { label: 'Builders', value: String(topAuthors.length) },
      { label: 'Stars', value: stars },
    ],
    scenes,
    artifacts: buildSkillArtifacts({
      toolId: tool.id,
      input: fullName,
      origin,
      agentPrompt,
    }),
    liveData: {
      source: 'github',
      fetched,
      fetchedAt: new Date().toISOString(),
      note,
      raw: {
        repo: fullName,
        description: desc,
        avatarUrl: ownerAvatarUrl,
        stars: repoInfo?.stargazers_count ?? 0,
        forks: repoInfo?.forks_count ?? 0,
        language: primaryLang,
        defaultBranch: repoInfo?.default_branch || 'main',
        timeframe,
        windowLabel,
        themePhrase,
        commits: publicCommits,
        pullRequests: mergedPrs.slice(0, 8).map((pr) => ({
          number: pr.number,
          title: humanizeCommitMessage(pr.title, 90),
          author: pr.user?.login || 'dev',
          avatarUrl: buildGithubAvatarProxy(pr.user?.avatar_url, pr.user?.login),
          mergedAt: (pr.merged_at || '').slice(0, 10),
        })),
        authors: topAuthors,
      },
    },
  };
}

// ---------------------------------------------------------------------------
// 3. LAUNCHCUT — Live Website Screenshot -> 35s Product Launch Cut
// ---------------------------------------------------------------------------

async function buildLaunchCut({ input, options, origin }) {
  const tool = getTool('launchcut');
  const rawUrl = String(input || tool.placeholder).trim();
  const { fetched, error, page } = await fetchAndInspectPage(rawUrl);

  const rawHero = page.h1[0] || page.ogTitle || page.title || page.domain;
  const heroHeading = firstClause(rawHero, 68);
  const subCopy = firstClause(
    page.description ||
      page.paragraphs[0] ||
      `See how ${page.domain} turns slow work into one clean step.`,
    140,
  );
  const primaryCta = cleanText(page.ctas[0] || `Try ${page.domain}`, 30);
  const featureHeadings = [...page.h2, ...page.bullets]
    .map((x) => firstClause(x, 66))
    .filter((x) => x.length >= 8)
    .slice(0, 4);
  const aspect = options.aspect || tool.defaultAspect;
  const pacing = options.pacing || 'crisp';
  const sceneDur = pacing === 'social' ? 4 : pacing === 'studio' ? 6.5 : 5;
  const media = buildWebMedia(page);

  const brandName = page.domain.split('.')[0];
  const prettyBrand = capitalize(brandName || page.domain);

  const scenes = [
    makeScene({
      id: 'hook',
      kind: 'hero',
      durationSec: sceneDur,
      kicker: 'THE LAUNCH',
      headline: heroHeading,
      body: subCopy,
      narration: `Meet ${prettyBrand}. ${endSentence(shortenSpoken(subCopy, 13))}`,
      sfx: 'boom',
      visual: {
        url: page.url,
        tags: [page.domain, primaryCta, pacing],
        metrics: [
          { label: 'Site', value: page.domain },
          { label: 'Main Action', value: cleanText(primaryCta, 22) },
          { label: 'Cut', value: pacing },
        ],
      },
    }),
    makeScene({
      id: 'problem',
      kind: 'kinetic',
      durationSec: sceneDur,
      kicker: 'THE FRICTION',
      headline: 'Good tools skip the setup tax.',
      body:
        firstClause(page.paragraphs[1], 140) ||
        `Most workflows bury simple tasks under ten tabs and slow menus.`,
      narration: `Nobody wants ten tabs and clunky setup just to finish one simple job.`,
      sfx: 'whoosh',
      visual: {
        words: ['Less', 'friction.', 'Faster', 'results.'],
        source: page.domain,
        bullets: [
          'Opens straight to the work',
          cleanText(subCopy, 86),
          `Live now at ${page.domain}`,
        ],
      },
    }),
    makeScene({
      id: 'hero-demo',
      kind: 'roast',
      durationSec: sceneDur + 1,
      kicker: 'LIVE LOOK',
      headline: `Inside ${page.domain}`,
      body: `Open the live app and click "${primaryCta}" — zero hoops.`,
      narration: `Here is ${prettyBrand} live on screen. Clean layout, clear headline, one obvious click.`,
      sfx: 'click',
      visual: {
        mode: 'demo',
        url: page.url,
        originalH1: heroHeading,
        ctaText: primaryCta,
        score: 96,
        callouts: [
          { label: 'HEADLINE', detail: cleanText(heroHeading, 48), severity: 'ok' },
          { label: 'ACTION', detail: cleanText(primaryCta, 36), severity: 'ok' },
          {
            label: 'HIGHLIGHT',
            detail: cleanText(featureHeadings[0] || subCopy, 52),
            severity: 'ok',
          },
        ],
      },
    }),
    makeScene({
      id: 'key-flow',
      kind: 'diagram',
      durationSec: sceneDur,
      kicker: 'HOW IT WORKS',
      headline: featureHeadings[0] || `How ${prettyBrand} works`,
      body:
        featureHeadings.slice(0, 3).join(' · ') ||
        'Open the site, hit the main action, and walk away with a finished result.',
      narration: `Three simple beats: open ${prettyBrand}, run ${shortenSpoken(primaryCta, 4)}, and get your result.`,
      sfx: 'pop',
      visual: {
        nodes: [
          { id: 'in', label: 'Open Site', sub: page.domain },
          { id: 'act', label: 'Core Action', sub: cleanText(primaryCta, 24) },
          {
            id: 'out',
            label: 'Finished Result',
            sub: cleanText(featureHeadings[0] || 'Ready to share', 24),
          },
        ],
        edges: [
          { from: 'in', to: 'act', label: '1 click' },
          { from: 'act', to: 'out', label: 'instant' },
        ],
      },
    }),
    makeScene({
      id: 'proof',
      kind: 'timeline',
      durationSec: sceneDur,
      kicker: 'WHY IT STANDS OUT',
      headline: featureHeadings[1] || 'Built fast. Built focused.',
      body: `${prettyBrand} keeps the interface tight so visitors get value on the first visit.`,
      narration: `No bloated menus or guesswork — ${prettyBrand} puts the best part right in front of you.`,
      sfx: 'whoosh',
      visual: {
        commits: (featureHeadings.length
          ? featureHeadings
          : [heroHeading, subCopy, `Live at ${page.domain}`]
        )
          .slice(0, 4)
          .map((f, i) => ({
            sha: ['HOOK', 'FLOW', 'SPEED', 'SHIP'][i % 4],
            message: cleanText(f, 70),
            author: page.domain,
          })),
      },
    }),
    makeScene({
      id: 'cta',
      kind: 'cta',
      durationSec: sceneDur,
      kicker: 'TRY IT LIVE',
      headline: page.domain,
      body: `${primaryCta} — open now at ${page.domain}.`,
      narration: `Check out ${prettyBrand} right now at ${page.domain}.`,
      sfx: 'ding',
      visual: {
        url: page.url,
        badge: primaryCta,
        tagline: heroHeading,
      },
    }),
  ];

  const totalSec = Math.round(scenes.reduce((sum, s) => sum + s.durationSec, 0));
  const agentPrompt = [
    `Render a crisp ${totalSec}s LaunchCut product video for ${page.url}.`,
    `Headline: "${heroHeading}" | Primary CTA: "${primaryCta}"`,
    `Summary: "${subCopy}"`,
    `Highlights: ${featureHeadings.join(' | ') || 'Hero + Core Flow'}`,
    '',
    `Follow ${String(origin || 'http://127.0.0.1:4183').replace(/\/+$/, '')}/SKILL.md:`,
    '- Capture REAL live screens via media-fetch.mjs / Playwright at DPR=2 (zero wireframe mockups).',
    '- Keep voiceover conversational and punchy (8-14 words per beat), calm camera pushes, 16:9 + 9:16 MP4.',
  ].join('\n');

  return {
    tool: tool.id,
    input: page.url,
    options,
    title: `LaunchCut: ${page.domain}`,
    subtitle: heroHeading,
    badge: `${totalSec}s Launch Cut`,
    aspect,
    theme: tool.theme,
    media,
    metrics: [
      { label: 'Runtime', value: `${totalSec}s` },
      { label: 'Scenes', value: String(scenes.length) },
      { label: 'Primary CTA', value: cleanText(primaryCta, 20) },
      { label: 'Site', value: page.domain },
    ],
    scenes,
    artifacts: buildSkillArtifacts({
      toolId: tool.id,
      input: page.url,
      origin,
      agentPrompt,
    }),
    liveData: {
      source: 'web',
      fetched,
      fetchedAt: new Date().toISOString(),
      note: fetched
        ? `Inspected live site ${page.url} with real screenshot and brand media.`
        : `Could not reach ${rawUrl} (${error}) — built ready-to-capture storyboard.`,
      raw: {
        url: page.url,
        domain: page.domain,
        title: page.title,
        h1: page.h1,
        h2: page.h2,
        description: subCopy,
        ctas: page.ctas,
        ogImage: page.ogImage,
        favicon: page.favicon,
        totalSec,
      },
    },
  };
}

// ---------------------------------------------------------------------------
// 4. PRWALK — Real GitHub PR Diff & Plain-English Walkthrough
// ---------------------------------------------------------------------------

function classifyFileRisk(filename, additions, deletions) {
  const f = String(filename || '').toLowerCase();
  const churn = (additions || 0) + (deletions || 0);
  const reasons = [];
  let score = 0;

  if (/\b(auth|oauth|jwt|session|token|crypto|security|rbac|perm|middleware)\b/.test(f)) {
    score += 45;
    reasons.push('Touches security or permissions');
  }
  if (/\b(sql|schema|migration|prisma|drizzle|db|database|query)\b/.test(f)) {
    score += 40;
    reasons.push('Changes data storage');
  }
  if (/(package-lock|pnpm-lock|yarn\.lock|cargo\.lock|poetry\.lock|go\.sum)$/.test(f)) {
    score += 25;
    reasons.push('Dependency lockfile change');
  }
  if (/(wrangler|dockerfile|github\/workflows|\.env|config|nginx|terraform)/.test(f)) {
    score += 30;
    reasons.push('Build or deploy config');
  }
  if (/\b(handler|router|core|runtime|memory|blob|slice|server|engine)\b/.test(f)) {
    score += 22;
    reasons.push('Core engine behavior');
  }
  if (/\b(dialog|modal|animation|ui|component|style|css)\b/.test(f)) {
    score += 12;
    reasons.push('User-facing interface polish');
  }
  if (churn >= 150) {
    score += 20;
    reasons.push(`Large rewrite (${churn} lines)`);
  } else if (churn >= 50) {
    score += 10;
    reasons.push(`Meaningful edit (${churn} lines)`);
  }

  const level = score >= 45 ? 'HIGH' : score >= 20 ? 'MEDIUM' : 'LOW';
  return {
    level,
    score: clamp(score, 5, 95),
    reasons: reasons.length ? reasons : ['Focused code update'],
  };
}

async function buildPrWalk({ input, options, origin, env }) {
  const tool = getTool('prwalk');
  const parsed = parseGitHubTarget(input || tool.placeholder);
  const owner = parsed.owner || 'honojs';
  const repo = parsed.repo || 'hono';
  const pullNumber = parsed.pullNumber || 5693;
  const fullName = `${owner}/${repo}`;
  const prUrl = `https://github.com/${fullName}/pull/${pullNumber}`;
  const perspective = options.perspective || 'reviewer';

  const [prRes, filesRes] = await Promise.all([
    ghGet(`/repos/${owner}/${repo}/pulls/${pullNumber}`, env),
    ghGet(`/repos/${owner}/${repo}/pulls/${pullNumber}/files?per_page=30`, env),
  ]);

  const pr = prRes.ok && prRes.data ? prRes.data : null;
  const rawFiles = Array.isArray(filesRes.data) ? filesRes.data : [];
  const fetched = Boolean(pr);

  const rawPrTitle = pr?.title || `Pull Request #${pullNumber} in ${fullName}`;
  const prTitle = humanizeCommitMessage(rawPrTitle, 88);
  const prAuthor = pr?.user?.login || owner;
  const prAuthorAvatar = buildGithubAvatarProxy(pr?.user?.avatar_url, prAuthor);
  const heroImageUrl = buildGithubSocialPreviewProxy(owner, repo);
  const prState = pr?.merged ? 'Merged' : pr?.state === 'closed' ? 'Closed' : 'Open';
  const additions = pr?.additions ?? rawFiles.reduce((s, f) => s + (f.additions || 0), 0);
  const deletions = pr?.deletions ?? rawFiles.reduce((s, f) => s + (f.deletions || 0), 0);
  const changedFilesCount = pr?.changed_files ?? rawFiles.length;

  const analyzedFiles = rawFiles.map((f) => {
    const risk = classifyFileRisk(f.filename, f.additions, f.deletions);
    const patchLines = String(f.patch || '')
      .split('\n')
      .filter((line) => line.length > 0)
      .slice(0, 11)
      .map((line, i) => ({
        num: i + 1,
        type: line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : 'ctx',
        text: cleanText(line, 88),
      }));
    return {
      filename: f.filename,
      shortName: f.filename.split('/').pop() || f.filename,
      status: f.status || 'modified',
      additions: f.additions || 0,
      deletions: f.deletions || 0,
      riskLevel: risk.level,
      riskScore: risk.score,
      reasons: risk.reasons,
      patchLines,
    };
  });

  analyzedFiles.sort(
    (a, b) => b.riskScore - a.riskScore || b.additions + b.deletions - (a.additions + a.deletions),
  );
  const hotspots = analyzedFiles.slice(0, 5);
  const topFile = hotspots[0] || {
    filename: 'src/index.ts',
    shortName: 'index.ts',
    additions: additions || 0,
    deletions: deletions || 0,
    riskLevel: 'LOW',
    riskScore: 15,
    reasons: ['Main changed file'],
    patchLines: [
      { num: 1, type: 'ctx', text: `// Pull Request #${pullNumber} in ${fullName}` },
      { num: 2, type: 'add', text: '+ Run gh pr diff locally to inspect every line' },
    ],
  };

  const blastRadius =
    changedFilesCount >= 20 || hotspots.some((h) => h.riskLevel === 'HIGH')
      ? 'Wide'
      : changedFilesCount >= 6
        ? 'Focused'
        : 'Tiny';

  const prCommentMd = [
    `### PRWalk Summary — ${fullName} #${pullNumber}`,
    '',
    `- **What changed:** ${prTitle}`,
    `- **Status:** ${prState} | **Author:** @${prAuthor}`,
    `- **Scope:** \`+${additions}\` / \`-${deletions}\` across **${changedFilesCount} files** (${blastRadius} blast radius)`,
    '',
    '#### Where to Look First',
    ...(hotspots.length
      ? hotspots.map(
          (h) =>
            `- \`${h.filename}\` (**${h.riskLevel}**, \`+${h.additions}/-${h.deletions}\`) — ${h.reasons.join(', ')}`,
        )
      : ['- Run `gh pr diff` locally to inspect modified files.']),
    '',
    '#### Quick Check Before Merging',
    '- [ ] Confirm the main changed file keeps existing behavior intact',
    '- [ ] Double-check error and edge-case paths',
    '- [ ] Verify tests cover the new logic',
  ].join('\n');

  function makePerspectiveScenes(mode) {
    const isReviewer = mode === 'reviewer';
    return [
      makeScene({
        id: 'hero',
        kind: 'hero',
        durationSec: 4.8,
        kicker: isReviewer ? 'REVIEW BRIEF' : 'AUTHOR TOUR',
        headline: prTitle,
        body: `${fullName} #${pullNumber} by @${prAuthor} · ${plural(changedFilesCount, 'file')} · +${additions} / -${deletions}`,
        narration: isReviewer
          ? `Pull request ${pullNumber} in ${repo}: ${plural(changedFilesCount, 'file')} changed with a ${blastRadius.toLowerCase()} footprint.`
          : `Walking through pull request ${pullNumber} in ${repo} so reviewers know exactly where to look.`,
        sfx: 'boom',
        visual: {
          repo: `${fullName} #${pullNumber}`,
          avatarUrl: prAuthorAvatar,
          tags: [prState, `+${additions} -${deletions}`, `${blastRadius} Scope`],
          metrics: [
            { label: 'Files', value: String(changedFilesCount) },
            { label: 'Added', value: `+${additions}` },
            { label: 'Removed', value: `-${deletions}` },
          ],
        },
      }),
      makeScene({
        id: 'blast-radius',
        kind: 'diagram',
        durationSec: 5.5,
        kicker: 'BLAST RADIUS',
        headline: `${blastRadius} footprint across ${plural(changedFilesCount, 'file')}`,
        body:
          hotspots
            .slice(0, 3)
            .map((h) => `${h.shortName} (${h.reasons[0]})`)
            .join(' · ') || 'Tightly scoped change set',
        narration: isReviewer
          ? `Do not read files alphabetically — start right where the core behavior shifts.`
          : `Lead your description with these key files so nobody wastes time hunting context.`,
        sfx: 'whoosh',
        visual: {
          nodes: (hotspots.length ? hotspots.slice(0, 4) : [topFile]).map((h, idx) => ({
            id: `f${idx}`,
            label: cleanText(h.shortName, 22),
            sub: `+${h.additions}/-${h.deletions} · ${h.riskLevel}`,
          })),
          edges: [
            { from: 'f0', to: 'f1', label: 'touches' },
            { from: 'f1', to: 'f2', label: 'updates' },
          ].filter((_, i) => i < Math.max(0, hotspots.length - 1)),
        },
      }),
      makeScene({
        id: 'hotspot',
        kind: 'diff',
        durationSec: 6.2,
        kicker: isReviewer ? 'LOOK HERE FIRST' : 'THE MAIN CHANGE',
        headline: topFile.shortName,
        body: `${topFile.reasons[0]} — ${topFile.additions} lines added, ${topFile.deletions} removed.`,
        narration: isReviewer
          ? `Check ${topFile.shortName} first. It carries the biggest logic change in this pull request.`
          : `Here is the heart of the update inside ${topFile.shortName}, kept clean and easy to follow.`,
        sfx: 'keys',
        visual: {
          file: topFile.filename,
          risk: `${topFile.riskLevel} PRIORITY`,
          perspective: mode,
          lines: topFile.patchLines.length
            ? topFile.patchLines
            : [
                { num: 1, type: 'ctx', text: `// ${topFile.filename} (+${topFile.additions}, -${topFile.deletions})` },
                { num: 2, type: 'add', text: `+ ${topFile.reasons[0]}` },
              ],
        },
      }),
      makeScene({
        id: 'files-breakdown',
        kind: 'timeline',
        durationSec: 5.5,
        kicker: 'CHANGED FILES',
        headline: 'Where the edits actually landed',
        body: hotspots
          .slice(0, 3)
          .map((h) => `${h.shortName} (+${h.additions}/-${h.deletions})`)
          .join(' · '),
        narration: isReviewer
          ? `Once ${topFile.shortName} checks out, the rest of these files are fast sanity checks.`
          : `The supporting edits stay cleanly separated so the diff reads top to bottom.`,
        sfx: 'pop',
        visual: {
          commits: (hotspots.length ? hotspots : [topFile]).slice(0, 4).map((h) => ({
            sha: h.riskLevel,
            message: h.filename,
            author: h.reasons[0],
            additions: h.additions,
            deletions: h.deletions,
          })),
        },
      }),
      makeScene({
        id: 'cta',
        kind: 'cta',
        durationSec: 4.5,
        kicker: 'THE VERDICT',
        headline: isReviewer ? 'Ready to review fast' : 'Ready to ship cleanly',
        body: `Copy the Markdown summary straight into GitHub pull request #${pullNumber}.`,
        narration: isReviewer
          ? `Drop the summary right onto pull request ${pullNumber} and speed up the merge.`
          : `Paste this walkthrough on your pull request so reviewers approve in half the time.`,
        sfx: 'ding',
        visual: {
          url: prUrl,
          badge: `${prState} · #${pullNumber}`,
          tagline: prTitle,
        },
      }),
    ];
  }

  const reviewerScenes = makePerspectiveScenes('reviewer');
  const authorScenes = makePerspectiveScenes('author');

  const agentPrompt = [
    `Render a sharp plain-English PRWalk video for ${prUrl}.`,
    `PR #${pullNumber}: "${prTitle}" by @${prAuthor} (${prState}, +${additions}/-${deletions}, ${changedFilesCount} files).`,
    `Perspective: ${perspective}.`,
    '',
    prCommentMd,
    '',
    `Follow ${String(origin || 'http://127.0.0.1:4184').replace(/\/+$/, '')}/SKILL.md to inspect real hunks via gh pr diff and export 16:9 + 9:16 MP4.`,
  ].join('\n');

  return {
    tool: tool.id,
    input: prUrl,
    options,
    title: `PR #${pullNumber}: ${cleanText(prTitle, 64)}`,
    subtitle: `${fullName} · @${prAuthor} · +${additions} / -${deletions}`,
    badge: `${prState} · ${blastRadius} Scope`,
    aspect: tool.defaultAspect,
    theme: tool.theme,
    media: {
      avatarUrl: prAuthorAvatar,
      heroImageUrl,
      screenshotUrl: null,
      faviconUrl: null,
      brandLabel: `${fullName} #${pullNumber}`,
    },
    metrics: [
      { label: 'Status', value: prState },
      { label: 'Diff', value: `+${additions}/-${deletions}` },
      { label: 'Files', value: String(changedFilesCount) },
      { label: 'Scope', value: blastRadius },
    ],
    scenes: perspective === 'author' ? authorScenes : reviewerScenes,
    artifacts: buildSkillArtifacts({
      toolId: tool.id,
      input: prUrl,
      origin,
      agentPrompt,
      extra: { prCommentMd },
    }),
    liveData: {
      source: 'github',
      fetched,
      fetchedAt: new Date().toISOString(),
      note: fetched
        ? `Loaded live pull request #${pullNumber} (${analyzedFiles.length} changed files) from ${fullName}.`
        : `GitHub API returned ${prRes.error || 'unavailable'} — built review template.`,
      raw: {
        repo: fullName,
        url: prUrl,
        number: pullNumber,
        state: prState,
        title: prTitle,
        author: prAuthor,
        avatarUrl: prAuthorAvatar,
        additions,
        deletions,
        changedFiles: changedFilesCount,
        blastRadius,
        perspective,
        hotspots,
        files: analyzedFiles.slice(0, 15),
        reviewerScenes,
        authorScenes,
      },
    },
  };
}

// ---------------------------------------------------------------------------
// 5. CHALKBOARD — Rich Normie-Clear Visual Concept Explainer
// ---------------------------------------------------------------------------

function buildChalkboardConcept(topicTitle, conceptPoints) {
  const lower = topicTitle.toLowerCase();

  if (/\b(airplane|aeroplane|plane|wing|wings|flight|lift|bernoulli)\b|\bstay in the air\b/.test(lower)) {
    return {
      brandLabel: 'How Airplanes Fly',
      hookBody: 'How a 400-ton metal tube rides invisible air at 550 miles per hour.',
      hookNarration: 'A 400-ton metal tube floating at 35,000 feet? It comes down to shoving air downward.',
      intuitionKicker: 'THE SECRET',
      intuitionHeadline: 'Wings shove huge amounts of air downward',
      intuitionBody: 'A slight upward tilt bends fast air down. By Newton’s third law, that air pushes the wing right back up.',
      intuitionNarration: 'Forget the textbook myth. Wings simply tilt into rushing air and deflect tons of it downward.',
      intuitionBullets: [
        'Engines push the plane forward through air',
        'Tilted wings deflect airflow sharply downward',
        'Air pushes back upward — creating steady lift',
      ],
      nodes: [
        { id: 'n1', label: 'Forward Speed', sub: 'Engines cut through air' },
        { id: 'n2', label: 'Tilted Wing', sub: 'Angle of attack' },
        { id: 'n3', label: 'Air Pushed Down', sub: 'Massive downwash' },
        { id: 'n4', label: 'Upward Lift', sub: 'Newton pushes back up' },
      ],
      edges: [
        { from: 'n1', to: 'n2', label: 'hits' },
        { from: 'n2', to: 'n3', label: 'bends' },
        { from: 'n3', to: 'n4', label: 'lifts' },
      ],
      formula: 'Push air down fast  =>  Air pushes the wing straight up',
      mechHeadline: 'Speed + tilt = invisible cushion',
      mechNarration: 'Fast forward speed hits a tilted wing, shoves air down, and creates upward lift.',
      contrastKicker: 'MYTH VS REALITY',
      contrastHeadline: 'Why even flat paper airplanes fly',
      comparison: [
        { left: 'Equal-Time Myth', right: 'Claims top air races to meet bottom air' },
        { left: 'Downwash + Pressure', right: 'Any tilted surface pushing air down flies' },
      ],
      contrastNarration: 'Flat paper planes fly upside down too — proving wing tilt beats the old textbook myth.',
      ruleHeadline: 'Push air down, get pushed up.',
      ruleBody: 'Higher speed plus slight wing tilt turns thin air into a solid upward force strong enough for jumbo jets.',
      ruleNarration: 'Turn enough rushing air downward every second and thin sky holds up a jumbo jet.',
      outroNarration: 'Stick your hand out a car window and tilt it up — you just built an airplane wing.',
    };
  }

  if (/\b(gps|satellite|trilateration|3 meters|atomic clock|finds you)\b/.test(lower)) {
    return {
      brandLabel: 'How GPS Works',
      hookBody: 'Your phone never talks to satellites — it just listens to flying atomic clocks.',
      hookNarration: 'Your phone never sends a signal to space. It just listens to flying atomic clocks.',
      intuitionKicker: 'THE TRICK',
      intuitionHeadline: 'Measure the delay, get exact distance',
      intuitionBody: 'Satellites broadcast the exact time at light speed. How late the beep arrives reveals your exact distance.',
      intuitionNarration: 'Radio signals fly at light speed. Measure how late a timestamp arrives to know your exact distance.',
      intuitionBullets: [
        'Every GPS satellite carries an atomic clock',
        'One billionth of a second equals one foot of distance',
        'Your phone compares timestamps from four satellites at once',
      ],
      nodes: [
        { id: 'n1', label: 'Atomic Beep', sub: 'Time stamped in orbit' },
        { id: 'n2', label: 'Signal Delay', sub: 'Light-speed travel time' },
        { id: 'n3', label: '3 Spheres Meet', sub: 'Pinpoints one Earth spot' },
        { id: 'n4', label: '4th Satellite', sub: 'Fixes phone clock drift' },
      ],
      edges: [
        { from: 'n1', to: 'n2', label: 'travels' },
        { from: 'n2', to: 'n3', label: 'measures' },
        { from: 'n3', to: 'n4', label: 'locks' },
      ],
      formula: 'Distance = Speed of Light x Delay  (1 ns off = 30 cm off)',
      mechHeadline: 'Four clocks in orbit, one blue dot',
      mechNarration: 'Three satellites narrow you to one spot on Earth. The fourth fixes your phone’s cheap clock.',
      contrastKicker: 'EINSTEIN BONUS',
      contrastHeadline: 'Why GPS breaks without relativity',
      comparison: [
        { left: 'Ignore Einstein', right: 'Orbit clocks drift 38 us/day -> 11 km off' },
        { left: 'Relativity Built In', right: 'Hardware adjusts for gravity and speed' },
      ],
      contrastNarration: 'Without Einstein’s relativity math, GPS maps would drift seven miles off every single day.',
      ruleHeadline: 'Time is distance at the speed of light.',
      ruleBody: 'Every navigation pin on your phone is really four orbiting clocks agreeing on your exact nanosecond.',
      ruleNarration: 'Being off by one billionth of a second throws your map dot off by an entire foot.',
      outroNarration: 'Every blue dot on your map is a live physics experiment happening twelve thousand miles overhead.',
    };
  }

  if (/\b(bitcoin|double.?spend|blockchain|same coin|proof of work|nakamoto)\b/.test(lower)) {
    return {
      brandLabel: 'Bitcoin & Double-Spend',
      hookBody: 'Digital files are trivial to copy. How does Bitcoin stop someone spending the same coin twice?',
      hookNarration: 'Digital files copy for free. So how do you send digital cash without a bank keeping score?',
      intuitionKicker: 'THE PROBLEM',
      intuitionHeadline: 'Make the receipt book public and welded shut',
      intuitionBody: 'Instead of one bank vault, thousands of computers share one public ledger sealed with real computing work.',
      intuitionNarration: 'Instead of trusting one bank, thousands of computers share one public ledger sealed by math.',
      intuitionBullets: [
        'Every payment is broadcast to the entire network',
        'Miners race a hard math puzzle to lock the next page',
        'Every new page fingerprints the page before it',
      ],
      nodes: [
        { id: 'n1', label: 'Broadcast Spend', sub: 'Everyone sees the tx' },
        { id: 'n2', label: 'Miners Race', sub: 'Proof-of-work puzzle' },
        { id: 'n3', label: 'Chained Block', sub: 'Fingerprint links history' },
        { id: 'n4', label: 'Longest Chain', sub: 'Rewrite costs too much' },
      ],
      edges: [
        { from: 'n1', to: 'n2', label: 'collect' },
        { from: 'n2', to: 'n3', label: 'seal' },
        { from: 'n3', to: 'n4', label: 'lock' },
      ],
      formula: 'Fake 1 old coin  =>  Must out-compute the entire planet to rewrite history',
      mechHeadline: 'History buried under real energy',
      mechNarration: 'Spend a coin, miners seal it into a block, and every new block buries it deeper in math.',
      contrastKicker: 'BANK VS BITCOIN',
      contrastHeadline: 'Trust one vault vs trust the math',
      comparison: [
        { left: 'Traditional Bank', right: 'One private ledger decides who owns what' },
        { left: 'Proof-of-Work Chain', right: 'Cheating costs more energy than the coin is worth' },
      ],
      contrastNarration: 'To spend that coin twice, a cheater would have to out-compute the entire network at once.',
      ruleHeadline: 'You cannot fake yesterday without beating the world today.',
      ruleBody: 'After six blocks, undoing one payment costs absurd electricity — turning open math into scarce digital cash.',
      ruleNarration: 'After six blocks, rewriting one payment takes absurd energy — turning pure math into scarcity.',
      outroNarration: 'No CEO, no central vault — just a public receipt book welded shut by energy and math.',
    };
  }

  if (/\braft\b|\bconsensus\b|\bsplit brain\b/.test(lower)) {
    return {
      brandLabel: 'Raft Consensus',
      hookBody: 'How a cluster of servers picks one boss — even when networks split in half.',
      hookNarration: 'How do five independent servers pick one leader without accidentally electing two bosses?',
      intuitionKicker: 'THE TRICK',
      intuitionHeadline: 'Random timers stop everyone shouting at once',
      intuitionBody: 'Every server picks a slightly different wait time. One wakes up first and asks the room for votes.',
      intuitionNarration: 'Instead of syncing clocks, every server picks a random timer so one speaks up first.',
      intuitionBullets: [
        'Each server gets one vote per election round',
        'A leader needs strictly more than half the room',
        'Heartbeats keep everyone synced once elected',
      ],
      nodes: [
        { id: 'n1', label: 'Follower', sub: 'Random wait timer' },
        { id: 'n2', label: 'Candidate', sub: 'Asks room for votes' },
        { id: 'n3', label: 'Majority Vote', sub: 'More than half agree' },
        { id: 'n4', label: 'One Leader', sub: 'Sends steady heartbeats' },
      ],
      edges: [
        { from: 'n1', to: 'n2', label: 'timeout' },
        { from: 'n2', to: 'n3', label: 'votes' },
        { from: 'n3', to: 'n4', label: 'elected' },
      ],
      formula: 'Any two majorities share at least 1 server  =>  Only 1 leader possible',
      mechHeadline: 'Why two leaders cannot both win',
      mechNarration: 'One server wakes first, asks for votes, and wins only with strictly more than half.',
      contrastKicker: 'THE CATCH',
      contrastHeadline: 'Why a simple tie breaks everything',
      comparison: [
        { left: 'Half-the-Room Rule', right: 'Network splits cleanly -> two rival bosses' },
        { left: 'Strict Majority', right: 'Overlap server refuses to vote twice' },
      ],
      contrastNarration: 'Because two strict majorities always overlap by one server, two leaders can never win together.',
      ruleHeadline: 'One vote per round plus majority overlap equals one boss.',
      ruleBody: 'Even if the network snaps clean in half, only the bigger side can ever elect a leader.',
      ruleNarration: 'Split the network in half and only the larger side can ever pick a leader.',
      outroNarration: 'Random timers plus strict majority math — simple, stubborn, and impossible to split-brain.',
    };
  }

  if (/\bquic\b|\bhttp\/3\b|\bhead-of-line\b/.test(lower)) {
    return {
      brandLabel: 'HTTP/3 & QUIC',
      hookBody: 'Why one dropped packet used to freeze your whole webpage — and how HTTP/3 fixed it.',
      hookNarration: 'Why did one tiny lost packet freeze an entire webpage? HTTP 3 finally fixed that bottleneck.',
      intuitionKicker: 'THE BOTTLENECK',
      intuitionHeadline: 'One slow lane vs independent express lanes',
      intuitionBody: 'Old TCP stuffed every file into one single line. HTTP/3 gives every file its own independent lane.',
      intuitionNarration: 'Old TCP queued every file in one lane. One fender-bender froze the entire highway.',
      intuitionBullets: [
        'TCP makes every image wait on one missing packet',
        'QUIC runs independent streams side by side',
        'Switching from Wi-Fi to 5G no longer drops your connection',
      ],
      nodes: [
        { id: 'n1', label: 'Fast Handshake', sub: 'UDP + built-in encryption' },
        { id: 'n2', label: 'Separate Lanes', sub: 'Independent streams' },
        { id: 'n3', label: '1 Packet Drops', sub: 'Only 1 lane pauses' },
        { id: 'n4', label: 'Rest Keep Moving', sub: 'Page stays snappy' },
      ],
      edges: [
        { from: 'n1', to: 'n2', label: 'opens' },
        { from: 'n2', to: 'n3', label: 'isolates' },
        { from: 'n3', to: 'n4', label: 'flows' },
      ],
      formula: '1 lost packet pauses 1 stream — never the whole connection',
      mechHeadline: 'Isolate the traffic jam to one lane',
      mechNarration: 'QUIC opens separate lanes over UDP so one lost packet never stalls the rest of the page.',
      contrastKicker: 'OLD VS NEW',
      contrastHeadline: 'Single-lane TCP vs multi-lane QUIC',
      comparison: [
        { left: 'HTTP/2 over TCP', right: 'One lost packet freezes every file behind it' },
        { left: 'HTTP/3 over QUIC', right: 'Other streams finish immediately + seamless Wi-Fi handoff' },
      ],
      contrastNarration: 'Walk out of Wi-Fi onto cellular and QUIC keeps streaming without starting over from scratch.',
      ruleHeadline: 'Never let one lost packet hold the whole page hostage.',
      ruleBody: 'Built-in encryption plus independent streams make modern mobile web browsing noticeably faster.',
      ruleNarration: 'Independent streams plus faster handshakes make flaky mobile connections feel instant.',
      outroNarration: 'Same web, smarter highway — that is why half the internet already moved to HTTP 3.',
    };
  }

  if (/\b(neural|llm|transformer|chatgpt|ai works|machine learning|attention)\b/.test(lower)) {
    return {
      brandLabel: 'How AI Models Think',
      hookBody: 'How modern AI turns raw text into remarkably coherent answers, one word at a time.',
      hookNarration: 'Modern AI is not memorizing a giant FAQ. It predicts the next piece of text using context.',
      intuitionKicker: 'THE CORE IDEA',
      intuitionHeadline: 'Context decides what word comes next',
      intuitionBody: 'Every word looks at every other word in your prompt to figure out which clues actually matter right now.',
      intuitionNarration: 'Every word checks every other word in your sentence to see which clues actually matter.',
      intuitionBullets: [
        'Text splits into small word chunks called tokens',
        'Attention links pronouns and ideas across whole pages',
        'Billions of tiny weights vote on the sharpest next word',
      ],
      nodes: [
        { id: 'n1', label: 'Split Tokens', sub: 'Words become numbers' },
        { id: 'n2', label: 'Attention Map', sub: 'Weigh every clue' },
        { id: 'n3', label: 'Score Next Word', sub: 'Rank probabilities' },
        { id: 'n4', label: 'Stream Answer', sub: 'Repeat token by token' },
      ],
      edges: [
        { from: 'n1', to: 'n2', label: 'maps' },
        { from: 'n2', to: 'n3', label: 'scores' },
        { from: 'n3', to: 'n4', label: 'picks' },
      ],
      formula: 'Read all context at once  =>  Predict the sharpest next token',
      mechHeadline: 'Attention connects the whole prompt',
      mechNarration: 'Words turn into numbers, attention links every clue together, and the model picks the best next word.',
      contrastKicker: 'OLD VS NEW',
      contrastHeadline: 'Reading word-by-word vs seeing the whole page',
      comparison: [
        { left: 'Old Models', right: 'Forgot the start of a paragraph by the end' },
        { left: 'Transformers', right: 'Connect every word to every other word in parallel' },
      ],
      contrastNarration: 'Older models forgot the start of a paragraph. Transformers see the whole page at once.',
      ruleHeadline: 'Great prediction at massive scale starts to look like reasoning.',
      ruleBody: 'Stack dozens of attention layers and train on human knowledge, and simple next-word math becomes a co-pilot.',
      ruleNarration: 'Stack enough attention layers and simple next-word prediction turns into a genuine thinking tool.',
      outroNarration: 'Next time an AI writes code or poetry, remember — it is playing high-stakes autocomplete with full context.',
    };
  }

  // Smart general breakdown for any arbitrary question, docs page, or paper
  const p0 = conceptPoints[0] ? firstClause(conceptPoints[0], 130) : '';
  const p1 = conceptPoints[1] ? firstClause(conceptPoints[1], 130) : '';
  const p2 = conceptPoints[2] ? firstClause(conceptPoints[2], 130) : '';
  const shortTopic = cleanText(topicTitle, 56);

  return {
    brandLabel: shortTopic,
    hookBody: p0 || 'Skip the heavy jargon and see the one clean idea that makes this click.',
    hookNarration: `Let us break down ${shortenSpoken(shortTopic, 9)} without the textbook jargon.`,
    intuitionKicker: 'THE BIG IDEA',
    intuitionHeadline: p0 ? firstClause(p0, 64) : 'Start with the one rule that runs the show',
    intuitionBody: p1 || 'Strip away surface details until only the core cause-and-effect engine remains.',
    intuitionNarration: p1
      ? endSentence(shortenSpoken(p1, 15))
      : 'Every complicated topic hides one surprisingly simple rule right in the middle.',
    intuitionBullets: conceptPoints.length >= 2
      ? conceptPoints.slice(0, 3).map((x) => firstClause(x, 78))
      : [
          'Spot what enters the system first',
          'Watch the single rule that transforms it',
          'See why edge cases fail without that rule',
        ],
    nodes: [
      { id: 'n1', label: 'Starting Input', sub: 'What kicks it off' },
      { id: 'n2', label: 'Core Rule', sub: 'The key mechanism' },
      { id: 'n3', label: 'Check & Balance', sub: 'Stops things breaking' },
      { id: 'n4', label: 'Final Result', sub: 'What you actually see' },
    ],
    edges: [
      { from: 'n1', to: 'n2', label: 'drives' },
      { from: 'n2', to: 'n3', label: 'checks' },
      { from: 'n3', to: 'n4', label: 'produces' },
    ],
    formula: 'Clear Input  ->  Core Rule  ->  Predictable Outcome',
    mechHeadline: 'Watch the chain reaction step by step',
    mechNarration: 'Follow the chain from start to finish: input enters, the core rule kicks in, and the output locks.',
    contrastKicker: 'WHY IT MATTERS',
    contrastHeadline: 'Guesswork vs real mental model',
    comparison: [
      { left: 'Memorizing Facts', right: 'Falls apart the moment details change' },
      { left: 'Seeing the Mechanism', right: 'Lets you predict what happens next' },
    ],
    contrastNarration: 'Memorizing buzzwords fades in a week. Seeing the actual mechanism sticks for years.',
    ruleHeadline: p2 ? firstClause(p2, 68) : 'See the rule, and the whole system makes sense.',
    ruleBody: p2 || 'Once you picture how the moving pieces push on each other, the mystery disappears.',
    ruleNarration: p2
      ? endSentence(shortenSpoken(p2, 15))
      : 'Picture how the pieces push on each other and the whole mystery clicks into place.',
    outroNarration: `Now you can explain ${shortenSpoken(shortTopic, 8)} to anyone in thirty seconds.`,
  };
}

async function buildChalkboard({ input, options, origin }) {
  const tool = getTool('chalkboard');
  const rawInput = cleanText(input || tool.placeholder, 240);
  const pace = options.pace || '3b1b';

  let sourceType = 'synthesized';
  let fetched = true;
  let note = 'Built visual explainer storyboard with step-by-step mental model.';
  let topicTitle = rawInput;
  let conceptPoints = [];
  let sourceUrl = '';
  let media = {
    avatarUrl: null,
    heroImageUrl: null,
    screenshotUrl: null,
    faviconUrl: null,
    brandLabel: cleanText(rawInput, 36),
  };

  const arxivId = parseArxivId(rawInput);
  if (arxivId) {
    sourceType = 'arxiv';
    const res = await fetchArxivPaper(arxivId);
    fetched = res.fetched;
    if (res.fetched && res.paper) {
      topicTitle = res.paper.title;
      sourceUrl = res.paper.url;
      note = `Fetched live arXiv:${arxivId} paper abstract.`;
      conceptPoints = res.paper.abstract
        .split(/(?<=[.!?])\s+/)
        .map((s) => cleanText(s, 150))
        .filter((s) => s.length >= 24)
        .slice(0, 5);
      media = {
        avatarUrl: null,
        heroImageUrl: null,
        screenshotUrl: toScreenshotUrl(res.paper.url),
        faviconUrl: toProxyMediaUrl('https://arxiv.org/favicon.ico'),
        brandLabel: `arXiv ${arxivId}`,
      };
    } else {
      note = `arXiv lookup unavailable (${res.error}).`;
    }
  } else if (/^https?:\/\//i.test(rawInput)) {
    sourceType = 'web';
    const res = await fetchAndInspectPage(rawInput);
    fetched = res.fetched;
    sourceUrl = res.page.url;
    media = buildWebMedia(res.page);
    if (res.fetched) {
      topicTitle = firstClause(res.page.h1[0] || res.page.title || res.page.domain, 76);
      note = `Extracted live lesson beats from ${res.page.url}.`;
      conceptPoints = [...res.page.h2, ...res.page.paragraphs, ...res.page.bullets]
        .filter((s) => s.length >= 16)
        .slice(0, 5);
    } else {
      note = `URL lookup unavailable (${res.error}).`;
    }
  }

  const concept = buildChalkboardConcept(topicTitle, conceptPoints);
  if (sourceType === 'synthesized') {
    media.brandLabel = concept.brandLabel;
  }

  const paceDur = pace === 'fireship' ? 4 : pace === 'deepdive' ? 6 : 5;
  const paceLabel =
    pace === 'fireship'
      ? 'Fast 100s'
      : pace === 'eli5'
        ? 'Plain English'
        : pace === 'deepdive'
          ? 'Deep Dive'
          : 'Visual Intuition';

  const scenes = [
    makeScene({
      id: 'hook',
      kind: 'hero',
      durationSec: paceDur,
      kicker: 'THE QUESTION',
      headline: topicTitle,
      body: concept.hookBody,
      narration: concept.hookNarration,
      sfx: 'boom',
      visual: {
        tags: [paceLabel, '6-Scene Lesson', sourceUrl ? 'Live Source' : 'Plain English'],
        metrics: [
          { label: 'Style', value: paceLabel },
          { label: 'Steps', value: String(concept.nodes.length) },
          { label: 'Runtime', value: `${Math.round(paceDur * 6)}s` },
        ],
      },
    }),
    makeScene({
      id: 'intuition',
      kind: 'kinetic',
      durationSec: paceDur,
      kicker: concept.intuitionKicker,
      headline: concept.intuitionHeadline,
      body: concept.intuitionBody,
      narration: concept.intuitionNarration,
      sfx: 'whoosh',
      visual: {
        bullets: concept.intuitionBullets,
        source: sourceUrl || concept.brandLabel,
      },
    }),
    makeScene({
      id: 'mechanism',
      kind: 'diagram',
      durationSec: paceDur + 1,
      kicker: 'HOW IT WORKS',
      headline: concept.mechHeadline,
      body: concept.formula,
      narration: concept.mechNarration,
      sfx: 'pop',
      visual: {
        nodes: concept.nodes,
        edges: concept.edges,
        formula: concept.formula,
      },
    }),
    makeScene({
      id: 'contrast',
      kind: 'diagram',
      durationSec: paceDur,
      kicker: concept.contrastKicker,
      headline: concept.contrastHeadline,
      body: `${concept.comparison[0].left} vs ${concept.comparison[1].left}.`,
      narration: concept.contrastNarration,
      sfx: 'click',
      visual: {
        nodes: [
          { id: 'bad', label: concept.comparison[0].left, sub: concept.comparison[0].right },
          { id: 'good', label: concept.comparison[1].left, sub: concept.comparison[1].right },
        ],
        edges: [{ from: 'bad', to: 'good', label: 'reality' }],
        comparison: concept.comparison,
      },
    }),
    makeScene({
      id: 'rule',
      kind: 'quote',
      durationSec: paceDur,
      kicker: 'THE RULE',
      headline: concept.ruleHeadline,
      body: concept.ruleBody,
      narration: concept.ruleNarration,
      sfx: 'whoosh',
      visual: {
        formula: concept.formula,
        source: sourceUrl || 'Remember This',
        bullets: concept.comparison.map((c) => `${c.left}: ${c.right}`),
      },
    }),
    makeScene({
      id: 'cta',
      kind: 'cta',
      durationSec: 4.5,
      kicker: 'LOCKED IN',
      headline: cleanText(concept.brandLabel, 60),
      body: 'Export as WebM right here or render a narrated 1080p lesson locally.',
      narration: concept.outroNarration,
      sfx: 'ding',
      visual: {
        url: sourceUrl || String(origin || 'http://127.0.0.1:4185').replace(/^https?:\/\//, ''),
        badge: paceLabel,
        tagline: concept.formula,
      },
    }),
  ];

  const agentPrompt = [
    `Create a crystal-clear Chalkboard visual explainer video for: "${topicTitle}".`,
    `Style: ${paceLabel}.`,
    ...(sourceUrl ? [`Source URL: ${sourceUrl}`] : []),
    `Core takeaway: ${concept.formula}`,
    `Visual steps: ${concept.nodes.map((n) => `${n.label} (${n.sub})`).join(' -> ')}`,
    '',
    `Follow ${String(origin || 'http://127.0.0.1:4185').replace(/\/+$/, '')}/SKILL.md for clean vector diagrams, punchy normie narration, and visual QA.`,
  ].join('\n');

  return {
    tool: tool.id,
    input: rawInput,
    options,
    title: `Chalkboard: ${cleanText(topicTitle, 64)}`,
    subtitle: `${paceLabel} · 6 clear visual beats`,
    badge: paceLabel,
    aspect: tool.defaultAspect,
    theme: tool.theme,
    media,
    metrics: [
      { label: 'Style', value: paceLabel },
      { label: 'Scenes', value: String(scenes.length) },
      { label: 'Key Steps', value: String(concept.nodes.length) },
      { label: 'Source', value: sourceType === 'synthesized' ? 'visual' : sourceType },
    ],
    scenes,
    artifacts: buildSkillArtifacts({
      toolId: tool.id,
      input: rawInput,
      origin,
      agentPrompt,
    }),
    liveData: {
      source: sourceType,
      fetched,
      fetchedAt: new Date().toISOString(),
      note,
      raw: {
        topic: topicTitle,
        pace,
        sourceUrl,
        formula: concept.formula,
        nodes: concept.nodes,
        edges: concept.edges,
        comparison: concept.comparison,
        chapters: scenes.map((s) => ({ id: s.id, kicker: s.kicker, headline: s.headline })),
      },
    },
  };
}

// ---------------------------------------------------------------------------
// 6. ROASTPAGE — Honest Site Teardown with Real Live Screenshot
// ---------------------------------------------------------------------------

async function buildRoastPage({ input, options, origin }) {
  const tool = getTool('roastpage');
  const rawUrl = String(input || tool.placeholder).trim();
  const spice = options.spice || 'yc';
  const { fetched, error, page } = await fetchAndInspectPage(rawUrl);
  const media = buildWebMedia(page);

  const originalH1 = firstClause(page.h1[0] || page.title || '(No headline found)', 80);
  const originalCta = cleanText(page.ctas[0] || '(No obvious button found)', 40);
  const htmlKb = Math.max(1, Math.round(page.htmlBytes / 1024));
  const buzzTotal = page.buzzwords.reduce((sum, b) => sum + b.count, 0);

  let clarityScore = 92;
  let metaScore = 95;
  let perfScore = 94;
  let ctaScore = 90;
  const callouts = [];

  if (!page.h1.length) {
    clarityScore -= 28;
    callouts.push({
      id: 'missing-h1',
      severity: 'critical',
      selector: 'header > h1',
      label: 'No Main Headline',
      detail: 'Visitors land and immediately have to guess what this page even does.',
      fix: `Put one sharp headline up top explaining ${page.domain} in under eight words.`,
    });
  } else if (originalH1.length > 72 || originalH1.split(/\s+/).length < 3) {
    clarityScore -= 16;
    callouts.push({
      id: 'h1-length',
      severity: 'warn',
      selector: 'h1',
      label: originalH1.length > 72 ? 'Wordy Headline' : 'Vague Headline',
      detail:
        originalH1.length > 72
          ? `The main headline runs too long to scan in three seconds.`
          : `"${originalH1}" does not tell a brand-new visitor what they actually get.`,
      fix: 'Lead with a plain-English outcome anyone understands in three seconds.',
    });
  }

  if (buzzTotal > 0) {
    clarityScore -= Math.min(30, buzzTotal * 9);
    const terms = page.buzzwords.map((b) => `"${b.term}"`).slice(0, 3).join(', ');
    callouts.push({
      id: 'buzzwords',
      severity: buzzTotal >= 3 ? 'critical' : 'warn',
      selector: 'main',
      label: `Buzzword Filler (${buzzTotal}x)`,
      detail: `Caught empty hype words like ${terms} where concrete proof should be.`,
      fix: 'Delete every hype adjective and replace it with one real fact or result.',
    });
  }

  if (!page.ogImage || !page.description) {
    metaScore -= !page.ogImage && !page.description ? 34 : 18;
    callouts.push({
      id: 'meta-og',
      severity: 'warn',
      selector: 'head meta',
      label: !page.ogImage ? 'Blank Link Preview' : 'Missing Page Summary',
      detail: !page.ogImage
        ? 'Drop this link in Slack, iMessage, or X and it shows an empty gray card.'
        : 'Search results have no crisp summary explaining why anyone should click.',
      fix: 'Add one clean preview image and a sharp one-sentence summary.',
    });
  }

  if (page.ctas.length === 0) {
    ctaScore -= 26;
    callouts.push({
      id: 'cta-missing',
      severity: 'critical',
      selector: 'main button',
      label: 'No Obvious Next Click',
      detail: 'Visitors finish reading and have no clear button telling them what to do next.',
      fix: 'Put one high-contrast button right above the fold with zero sign-up mystery.',
    });
  } else if (page.ctas.length >= 7) {
    ctaScore -= 14;
    callouts.push({
      id: 'cta-friction',
      severity: 'warn',
      selector: 'nav, main',
      label: 'Too Many Competing Links',
      detail: `${page.ctas.length} different links are fighting for attention before visitors pick one.`,
      fix: 'Tone down secondary links and make one main button impossible to miss.',
    });
  }

  if (page.scriptCount >= 12 || htmlKb >= 140) {
    perfScore -= Math.min(35, Math.round(page.scriptCount * 1.5) + (htmlKb >= 140 ? 12 : 0));
    callouts.push({
      id: 'script-bloat',
      severity: page.scriptCount >= 20 ? 'critical' : 'warn',
      selector: 'script',
      label: `Heavy Page (${page.scriptCount} scripts)`,
      detail: `${htmlKb} KB of markup plus ${page.scriptCount} scripts slow down the first impression.`,
      fix: 'Trim heavy third-party scripts so the hero loads before visitors blink.',
    });
  }

  if (page.imgMissingAlt > 0) {
    metaScore -= Math.min(16, page.imgMissingAlt * 4);
    callouts.push({
      id: 'img-alt',
      severity: 'warn',
      selector: 'img',
      label: `${page.imgMissingAlt} Unlabeled Images`,
      detail: 'Images without descriptions hurt accessibility and break quietly on slow networks.',
      fix: 'Add short plain-English descriptions to key product images.',
    });
  }

  if (callouts.length === 0) {
    callouts.push({
      id: 'tight-ship',
      severity: 'ok',
      selector: 'page',
      label: 'Surprisingly Tight Page',
      detail: `Lean ${htmlKb} KB markup, crisp headline, and zero empty buzzword filler.`,
      fix: 'Push it to 100 by putting a short live interactive preview right up top.',
    });
  }

  const subscores = {
    clarity: clamp(clarityScore, 20, 99),
    cta: clamp(ctaScore, 20, 99),
    meta: clamp(metaScore, 20, 99),
    weight: clamp(perfScore, 20, 99),
  };
  const overallScore = Math.round(
    (subscores.clarity + subscores.cta + subscores.meta + subscores.weight) / 4,
  );

  const rewrittenH1 =
    page.h1[0] && buzzTotal === 0 && originalH1.length <= 54 && originalH1.split(/\s+/).length >= 3
      ? `${originalH1} — try it live in seconds.`
      : `${capitalize(page.domain.split('.')[0])}: Skip the pitch and try the real thing now.`;
  const rewrittenCta =
    /learn more|get started|submit/i.test(originalCta) || originalCta.startsWith('(')
      ? 'Try It Live (Free)'
      : `${cleanText(originalCta, 24)} — Live Now`;

  const toneHook =
    spice === 'brutal'
      ? `No mercy teardown for ${page.domain}: ${overallScore} out of 100.`
      : spice === 'constructive'
        ? `Quick friendly audit for ${page.domain}: ${overallScore} out of 100.`
        : `Honest founder teardown for ${page.domain}: ${overallScore} out of 100.`;

  const scenes = [
    makeScene({
      id: 'hero',
      kind: 'hero',
      durationSec: 4.8,
      kicker: 'THE SCORE',
      headline: `${page.domain} scored ${overallScore}/100`,
      body: `${plural(callouts.length, 'real finding')} pulled straight from the live page.`,
      narration: `${toneHook} Here is what works and what loses visitors fast.`,
      sfx: 'boom',
      visual: {
        url: page.url,
        tags: [`Score ${overallScore}/100`, plural(page.scriptCount, 'script'), plural(buzzTotal, 'buzzword')],
        metrics: [
          { label: 'Score', value: `${overallScore}/100` },
          { label: 'Clarity', value: `${subscores.clarity}` },
          { label: 'Fluff Words', value: String(buzzTotal) },
        ],
      },
    }),
    makeScene({
      id: 'above-fold',
      kind: 'roast',
      durationSec: 5.8,
      kicker: 'FIRST IMPRESSION',
      headline: callouts[0].label,
      body: callouts[0].detail,
      narration: `First issue within five seconds: ${callouts[0].label}. ${endSentence(shortenSpoken(callouts[0].detail, 11))}`,
      sfx: 'tapestop',
      visual: {
        url: page.url,
        score: overallScore,
        subscores,
        callouts: callouts.slice(0, 3),
        originalH1,
        ctaText: originalCta,
        fix: callouts[0].fix,
      },
    }),
    makeScene({
      id: 'dom-weight',
      kind: 'roast',
      durationSec: 5.5,
      kicker: 'UNDER THE HOOD',
      headline: `${htmlKb} KB page · ${plural(page.scriptCount, 'script')} · ${plural(buzzTotal, 'fluff word')}`,
      body: callouts[1] ? `${callouts[1].label}: ${callouts[1].detail}` : callouts[0].fix,
      narration: callouts[1]
        ? `Next catch: ${callouts[1].label}. ${endSentence(shortenSpoken(callouts[1].detail, 11))}`
        : `Under the hood: ${htmlKb} kilobytes of page weight and ${plural(page.scriptCount, 'script')}.`,
      sfx: 'click',
      visual: {
        url: page.url,
        score: subscores.weight,
        subscores,
        callouts: callouts.slice(1, 4).length ? callouts.slice(1, 4) : callouts,
        originalH1,
        ctaText: originalCta,
        fix: (callouts[1] || callouts[0]).fix,
      },
    }),
    makeScene({
      id: 'rewrite',
      kind: 'diff',
      durationSec: 5.5,
      kicker: 'THE REWRITE',
      headline: 'Sharper headline, clearer click',
      body: 'Cut vague positioning and tell visitors the payoff right on the first screen.',
      narration: 'Here is a cleaner hero rewrite — drop the fluff and make the main button obvious.',
      sfx: 'keys',
      visual: {
        file: `${page.domain} — Hero Copy`,
        risk: 'QUICK WIN',
        lines: [
          { num: 1, type: 'del', text: `- Headline: ${cleanText(originalH1, 68)}` },
          { num: 2, type: 'add', text: `+ Headline: ${cleanText(rewrittenH1, 68)}` },
          { num: 3, type: 'del', text: `- Button:   ${cleanText(originalCta, 48)}` },
          { num: 4, type: 'add', text: `+ Button:   ${cleanText(rewrittenCta, 48)}` },
          { num: 5, type: 'add', text: `+ Fix:      ${cleanText(callouts[0].fix, 64)}` },
        ],
      },
    }),
    makeScene({
      id: 'cta',
      kind: 'cta',
      durationSec: 4.5,
      kicker: 'THE FIX',
      headline: `${overallScore} -> 95+ in one afternoon`,
      body: `Patch ${callouts.length === 1 ? 'this 1 spot' : `these ${callouts.length} spots`} on ${page.domain} and re-run the teardown.`,
      narration: `Fix ${callouts.length === 1 ? 'that one spot' : `those ${callouts.length} spots`} on ${page.domain} and watch way more visitors convert.`,
      sfx: 'ding',
      visual: {
        url: page.url,
        badge: `Score ${overallScore}/100`,
        tagline: rewrittenH1,
      },
    }),
  ];

  const agentPrompt = [
    `Render a sharp RoastPage website teardown video for ${page.url}.`,
    `Tone: ${spice} | Score: ${overallScore}/100 (Clarity ${subscores.clarity}, CTA ${subscores.cta}, Preview ${subscores.meta}, Speed ${subscores.weight}).`,
    'Findings:',
    ...callouts.map((c) => `- [${c.severity.toUpperCase()}] ${c.label}: ${c.detail} -> Fix: ${c.fix}`),
    `Headline rewrite: "${rewrittenH1}"`,
    `Button rewrite: "${rewrittenCta}"`,
    '',
    `Follow ${String(origin || 'http://127.0.0.1:4186').replace(/\/+$/, '')}/SKILL.md to annotate real live screenshots cleanly.`,
  ].join('\n');

  return {
    tool: tool.id,
    input: page.url,
    options,
    title: `RoastPage: ${page.domain} (${overallScore}/100)`,
    subtitle: `${plural(callouts.length, 'finding')} · Clarity ${subscores.clarity}/100`,
    badge: `Score ${overallScore}/100`,
    aspect: tool.defaultAspect,
    theme: tool.theme,
    media,
    metrics: [
      { label: 'Score', value: `${overallScore}/100` },
      { label: 'Clarity', value: `${subscores.clarity}/100` },
      { label: 'Fluff Words', value: String(buzzTotal) },
      { label: 'Scripts', value: String(page.scriptCount) },
    ],
    scenes,
    artifacts: buildSkillArtifacts({
      toolId: tool.id,
      input: page.url,
      origin,
      agentPrompt,
    }),
    liveData: {
      source: 'web',
      fetched,
      fetchedAt: new Date().toISOString(),
      note: fetched
        ? `Inspected live site ${page.url} with real screenshot and copy audit.`
        : `Could not reach ${rawUrl} (${error}) — built baseline teardown.`,
      raw: {
        url: page.url,
        domain: page.domain,
        score: overallScore,
        subscores,
        spice,
        callouts,
        buzzwords: page.buzzwords,
        htmlKb,
        scriptCount: page.scriptCount,
        stylesheetCount: page.stylesheetCount,
        originalH1,
        rewrittenH1,
        originalCta,
        rewrittenCta,
      },
    },
  };
}

// ---------------------------------------------------------------------------
// 7. GITWRAPPED — Funny GitHub Habit Receipt (Real Avatar + Real Labels/Pct)
// ---------------------------------------------------------------------------

async function buildGitWrapped({ input, options, origin, env }) {
  const tool = getTool('gitwrapped');
  const parsed = parseGitHubTarget(input || tool.placeholder);
  const tone = options.tone || 'savage';
  const isRepo = parsed.kind === 'repo' || parsed.kind === 'pr' || parsed.kind === 'release';

  const handle = parsed.username || parsed.owner || 'NubsCarson';
  const displayTarget = isRepo ? `${parsed.owner}/${parsed.repo}` : `@${handle}`;
  let fetched = false;
  let note = '';
  let totalStars = 0;
  let publicRepos = 0;
  let followers = 0;
  let rawAvatarUrl = '';
  const langMap = new Map();
  const hourHistogram = new Array(24).fill(0);
  const commitMessages = [];

  if (isRepo) {
    const [repoRes, commitsRes, contribRes] = await Promise.all([
      ghGet(`/repos/${parsed.owner}/${parsed.repo}`, env),
      ghGet(`/repos/${parsed.owner}/${parsed.repo}/commits?per_page=50`, env),
      ghGet(`/repos/${parsed.owner}/${parsed.repo}/contributors?per_page=10`, env),
    ]);
    const repoInfo = repoRes.ok ? repoRes.data : null;
    const commits = Array.isArray(commitsRes.data) ? commitsRes.data : [];
    const contribs = Array.isArray(contribRes.data) ? contribRes.data : [];
    fetched = Boolean(repoInfo || commits.length);
    note = fetched
      ? `Loaded live GitHub commit history for ${displayTarget}.`
      : `GitHub API returned ${repoRes.error || commitsRes.error || 'unavailable'}.`;
    rawAvatarUrl = repoInfo?.owner?.avatar_url || '';
    totalStars = repoInfo?.stargazers_count || 0;
    publicRepos = contribs.length || 1;
    followers = repoInfo?.forks_count || 0;
    if (repoInfo?.language) langMap.set(repoInfo.language, 10);
    for (const c of commits) {
      const msg = (c.commit?.message || '').split('\n')[0];
      if (msg) commitMessages.push(msg);
      const dt = c.commit?.author?.date;
      if (dt) {
        const hr = new Date(dt).getUTCHours();
        if (hr >= 0 && hr < 24) hourHistogram[hr] += 1;
      }
    }
  } else {
    const [userRes, reposRes, eventsRes] = await Promise.all([
      ghGet(`/users/${handle}`, env),
      ghGet(`/users/${handle}/repos?sort=updated&per_page=20`, env),
      ghGet(`/users/${handle}/events/public?per_page=50`, env),
    ]);
    const user = userRes.ok ? userRes.data : null;
    const repos = Array.isArray(reposRes.data) ? reposRes.data : [];
    const events = Array.isArray(eventsRes.data) ? eventsRes.data : [];
    fetched = Boolean(user || repos.length || events.length);
    note = fetched
      ? `Loaded live GitHub profile, ${repos.length} repos, and recent pushes for @${handle}.`
      : `GitHub API returned ${userRes.error || 'unavailable'} — built receipt template.`;

    rawAvatarUrl = user?.avatar_url || '';
    publicRepos = user?.public_repos ?? repos.length;
    followers = user?.followers ?? 0;
    for (const r of repos) {
      totalStars += r.stargazers_count || 0;
      if (r.language) {
        langMap.set(r.language, (langMap.get(r.language) || 0) + 1);
      }
    }
    for (const ev of events) {
      const dt = ev.created_at;
      if (dt) {
        const hr = new Date(dt).getUTCHours();
        if (hr >= 0 && hr < 24) hourHistogram[hr] += 1;
      }
      if (ev.type === 'PushEvent' && Array.isArray(ev.payload?.commits)) {
        for (const c of ev.payload.commits) {
          if (c.message) commitMessages.push(c.message.split('\n')[0]);
        }
      }
    }
    if (commitMessages.length < 5 && repos.length > 0) {
      const topRepo = repos[0];
      const fallbackCommits = await ghGet(
        `/repos/${topRepo.owner?.login || handle}/${topRepo.name}/commits?per_page=25`,
        env,
      );
      if (Array.isArray(fallbackCommits.data)) {
        for (const c of fallbackCommits.data) {
          const msg = (c.commit?.message || '').split('\n')[0];
          if (msg) commitMessages.push(msg);
          const dt = c.commit?.author?.date;
          if (dt) {
            const hr = new Date(dt).getUTCHours();
            if (hr >= 0 && hr < 24) hourHistogram[hr] += 1;
          }
        }
      }
    }
  }

  const avatarUrl = buildGithubAvatarProxy(rawAvatarUrl, handle);
  const heroImageUrl = isRepo ? buildGithubSocialPreviewProxy(parsed.owner, parsed.repo) : null;

  const totalSamples = hourHistogram.reduce((a, b) => a + b, 0);
  const lateNightCount = hourHistogram.slice(0, 6).reduce((a, b) => a + b, 0);
  const lateNightPct = totalSamples > 0 ? Math.round((lateNightCount / totalSamples) * 100) : 0;

  let peakHour = 14;
  let peakVal = -1;
  hourHistogram.forEach((v, idx) => {
    if (v > peakVal) {
      peakVal = v;
      peakHour = idx;
    }
  });
  const peakHourLabel = `${String(peakHour).padStart(2, '0')}:00 UTC`;

  const rawLangEntries = [...langMap.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  if (!rawLangEntries.length) rawLangEntries.push(['JavaScript', 1]);
  const langTotal = Math.max(1, rawLangEntries.reduce((s, [, cnt]) => s + cnt, 0));
  const languages = rawLangEntries.map(([name, count]) => ({
    name,
    count,
    pct: Math.max(1, Math.round((count / langTotal) * 100)),
  }));

  const cliches = COMMIT_CLICHES.map((c) => ({
    id: c.id,
    label: c.label,
    count: commitMessages.filter((m) => c.re.test(m)).length,
  })).sort((a, b) => b.count - a.count);

  const topCliche = cliches[0] && cliches[0].count > 0 ? cliches[0] : null;
  const archetype =
    lateNightPct >= 30
      ? tone === 'savage'
        ? '3 AM MAIN-BRANCH GOBLIN'
        : 'NIGHT-SHIFT SHIPPING MACHINE'
      : totalStars >= 500
        ? tone === 'savage'
          ? 'OPEN-SOURCE FINAL BOSS'
          : 'LEGENDARY BUILDER'
        : totalStars >= 50
          ? tone === 'savage'
            ? 'STAR-FARMING ARCHITECT'
            : 'OPEN-SOURCE HEAVYWEIGHT'
          : tone === 'savage'
            ? 'CAFFEINATED HOTFIX ARTIST'
            : 'RELENTLESS DAILY BUILDER';

  // Provide both `label` and `item` so player.js and receipt.js always print real row titles
  const receiptLines = [
    { label: 'MAIN LANGUAGE', item: 'MAIN LANGUAGE', value: `${languages[0].name} (${languages[0].pct}%)` },
    { label: 'PEAK HOUR', item: 'PEAK HOUR', value: peakHourLabel },
    { label: 'AFTER MIDNIGHT', item: 'AFTER MIDNIGHT', value: `${lateNightPct}% of pushes` },
    {
      label: isRepo ? 'CONTRIBUTORS' : 'PUBLIC REPOS',
      item: isRepo ? 'CONTRIBUTORS' : 'PUBLIC REPOS',
      value: String(publicRepos),
    },
    { label: 'TOTAL STARS', item: 'TOTAL STARS', value: formatNumber(totalStars) },
    {
      label: 'FAVORITE CLICHE',
      item: 'FAVORITE CLICHE',
      value: topCliche ? `"${topCliche.id}" (${topCliche.count}x)` : 'Surprisingly clean',
    },
  ];

  const spokenTarget = isRepo ? parsed.repo : handle;
  const verdictLine =
    tone === 'savage'
      ? lateNightPct >= 25
        ? `${lateNightPct}% of pushes landed after midnight. Sleep is clearly an optional feature.`
        : topCliche
          ? `Caught ${topCliche.count} "${topCliche.id}" commits in public history. Descriptive words are free.`
          : `${languages[0].name} loyalist with ${formatNumber(totalStars)} stars and zero chill.`
      : `${spokenTarget} builds relentlessly in ${languages[0].name} with ${formatNumber(totalStars)} stars earned.`;

  const scenes = [
    makeScene({
      id: 'hero',
      kind: 'hero',
      durationSec: 4.5,
      kicker: 'THE RECEIPT',
      headline: displayTarget,
      body: archetype,
      narration: `Printing the official GitHub habit receipt for ${spokenTarget}. No hiding from git history.`,
      sfx: 'boom',
      visual: {
        handle: displayTarget,
        avatarUrl,
        tags: [archetype, languages[0].name, `${formatNumber(totalStars)} stars`],
        metrics: [
          { label: 'Peak Hour', value: peakHourLabel },
          { label: 'Late Night', value: `${lateNightPct}%` },
          { label: 'Stars', value: formatNumber(totalStars) },
        ],
      },
    }),
    makeScene({
      id: 'hours',
      kind: 'receipt',
      durationSec: 5.8,
      kicker: 'CODING CLOCK',
      headline: `Peak shipping hour: ${peakHourLabel}`,
      body: `${lateNightPct}% of observed pushes landed between midnight and 5 AM UTC.`,
      narration: verdictLine,
      sfx: 'keys',
      visual: {
        handle: displayTarget,
        avatarUrl,
        hours: hourHistogram,
        peakHour,
        lateNightPct,
        languages,
        items: receiptLines.slice(0, 4),
        stamp: archetype,
      },
    }),
    makeScene({
      id: 'stack',
      kind: 'receipt',
      durationSec: 5.5,
      kicker: 'HABIT AUDIT',
      headline: `${languages[0].name} runs the whole receipt`,
      body: topCliche
        ? `Favorite lazy commit word: "${topCliche.id}" used ${plural(topCliche.count, 'time')}.`
        : `Checked ${commitMessages.length} recent commits with surprisingly tidy messages.`,
      narration: topCliche
        ? `Top language is ${languages[0].name}, and their favorite lazy commit word is ${topCliche.id}.`
        : `Top language is ${languages[0].name}, with surprisingly clean commit habits.`,
      sfx: 'pop',
      visual: {
        handle: displayTarget,
        avatarUrl,
        hours: hourHistogram,
        languages,
        cliches: cliches.slice(0, 4),
        items: receiptLines,
        stamp: topCliche ? `${topCliche.count}x ${topCliche.id.toUpperCase()}` : 'CLEAN LOG',
      },
    }),
    makeScene({
      id: 'verdict',
      kind: 'receipt',
      durationSec: 5.2,
      kicker: 'THE VERDICT',
      headline: archetype,
      body: verdictLine,
      narration: `Final diagnosis for ${spokenTarget}: ${archetype.toLowerCase()}. Save the receipt and send it.`,
      sfx: 'ding',
      visual: {
        handle: displayTarget,
        avatarUrl,
        hours: hourHistogram,
        languages,
        items: receiptLines,
        verdict: verdictLine,
        stamp: tone === 'savage' ? 'CERTIFIED SHIPPER' : 'HALL OF FAME',
      },
    }),
  ];

  const agentPrompt = [
    `Render a punchy 25s vertical (9:16) GitWrapped receipt video for ${displayTarget}.`,
    `Edition: ${tone} | Archetype: ${archetype}.`,
    `Stats: ${publicRepos} repos, ${formatNumber(totalStars)} stars, peak ${peakHourLabel}, late-night ${lateNightPct}%, top language ${languages[0].name}.`,
    `Verdict: ${verdictLine}`,
    '',
    `Follow ${String(origin || 'http://127.0.0.1:4187').replace(/\/+$/, '')}/SKILL.md for thermal receipt typography, real avatar, and crisp 9:16 MP4 export.`,
  ].join('\n');

  return {
    tool: tool.id,
    input: displayTarget,
    options,
    title: `GitWrapped: ${displayTarget}`,
    subtitle: `${archetype} · ${languages[0].name} · ${peakHourLabel}`,
    badge: archetype,
    aspect: tool.defaultAspect,
    theme: tool.theme,
    media: {
      avatarUrl,
      heroImageUrl,
      screenshotUrl: null,
      faviconUrl: null,
      brandLabel: displayTarget,
    },
    metrics: [
      { label: 'Peak Hour', value: peakHourLabel },
      { label: 'Late Night', value: `${lateNightPct}%` },
      { label: 'Top Lang', value: languages[0].name },
      { label: 'Stars', value: formatNumber(totalStars) },
    ],
    scenes,
    artifacts: buildSkillArtifacts({
      toolId: tool.id,
      input: displayTarget,
      origin,
      agentPrompt,
    }),
    liveData: {
      source: 'github',
      fetched,
      fetchedAt: new Date().toISOString(),
      note,
      raw: {
        target: displayTarget,
        isRepo,
        handle,
        avatarUrl,
        tone,
        totalCommits: commitMessages.length,
        totalStars,
        publicRepos,
        followers,
        lateNightCount,
        lateNightPct,
        peakHour,
        peakHourLabel,
        hourHistogram,
        languages,
        cliches,
        archetype,
        verdictLine,
        receiptLines,
      },
    },
  };
}

// ---------------------------------------------------------------------------
// 8. RELEASECAST — Customer-Friendly Release Update Video (Real Avatar)
// ---------------------------------------------------------------------------

function bucketChangelogItems(rawNotes, commits) {
  const added = [];
  const improved = [];
  const fixed = [];

  const lines = [];
  if (rawNotes) {
    let inFence = false;
    for (const rawLine of String(rawNotes).split(/\r?\n/)) {
      const trimmed = rawLine.trim();
      if (trimmed.startsWith('```')) {
        inFence = !inFence;
        continue;
      }
      if (inFence) continue;
      if (
        !trimmed ||
        /^#{1,4}\s*(what's changed|new contributors|full changelog|install|upgrade|thanks)/i.test(trimmed) ||
        /^(to install|to upgrade|run `|curl |powershell |irm |npm i|brew |bun upgrade|see the blog|read the blog|thanks to)\b/i.test(trimmed) ||
        /https?:\/\/\S+.*\|/.test(trimmed) ||
        /made their first contribution/i.test(trimmed)
      ) {
        continue;
      }
      const cleaned = cleanReleaseBullet(trimmed, 84);
      if (
        cleaned.length >= 14 &&
        !/^full changelog/i.test(cleaned) &&
        !/^(https?:\/\/|curl\b|npm\b|pnpm\b|brew\b|powershell\b)/i.test(cleaned)
      ) {
        lines.push({ raw: trimmed, text: cleaned });
      }
    }
  }
  for (const c of commits) {
    const rawMsg = String(c.commit?.message || '').split('\n')[0];
    const cleaned = humanizeCommitMessage(rawMsg, 82);
    if (cleaned.length >= 10) lines.push({ raw: rawMsg, text: cleaned });
  }

  const seen = new Set();
  for (const entry of lines) {
    const key = entry.text.toLowerCase().slice(0, 42);
    if (seen.has(key)) continue;
    seen.add(key);

    if (
      /^(feat|add|new|introduce|support|launch|ship)\b/i.test(entry.raw) ||
      /\b(added|new feature|introduces|support for)\b/i.test(entry.text)
    ) {
      if (added.length < 4) added.push(entry.text);
    } else if (
      /^(fix|bug|patch|hotfix|resolve|revert)\b/i.test(entry.raw) ||
      /\b(fix|fixed|crash|error|bug|memory leak|regression)\b/i.test(entry.text)
    ) {
      if (fixed.length < 4) fixed.push(entry.text);
    } else if (improved.length < 4) {
      improved.push(entry.text);
    }
  }

  if (!added.length) added.push('Fresh capabilities ready out of the box');
  if (!improved.length) improved.push('Faster runs, cleaner defaults, and smoother polish');
  if (!fixed.length) fixed.push('Squashed edge-case bugs reported by the community');

  return { added, improved, fixed };
}

async function buildReleaseCast({ input, options, origin, env }) {
  const tool = getTool('releasecast');
  const parsed = parseGitHubTarget(input || tool.placeholder);
  const owner = parsed.owner || 'oven-sh';
  const repo = parsed.repo || 'bun';
  const fullName = `${owner}/${repo}`;
  const audience = options.audience || 'customer';

  const [repoRes, releasesRes, tagsRes, commitsRes] = await Promise.all([
    ghGet(`/repos/${owner}/${repo}`, env),
    ghGet(`/repos/${owner}/${repo}/releases?per_page=5`, env),
    ghGet(`/repos/${owner}/${repo}/tags?per_page=5`, env),
    ghGet(`/repos/${owner}/${repo}/commits?per_page=20`, env),
  ]);

  const repoInfo = repoRes.ok && repoRes.data ? repoRes.data : null;
  const releases = Array.isArray(releasesRes.data) ? releasesRes.data : [];
  const tags = Array.isArray(tagsRes.data) ? tagsRes.data : [];
  const commits = Array.isArray(commitsRes.data) ? commitsRes.data : [];

  const ownerAvatarUrl = buildGithubAvatarProxy(repoInfo?.owner?.avatar_url, owner);
  const heroImageUrl = buildGithubSocialPreviewProxy(owner, repo);

  const selectedRelease = parsed.tag
    ? releases.find((r) => r.tag_name === parsed.tag) || releases[0]
    : releases[0];
  const releaseTag = parsed.tag || selectedRelease?.tag_name || tags[0]?.name || 'latest';
  const releaseName = cleanText(selectedRelease?.name || `${repo} ${releaseTag}`, 72);
  const publishedAt = (
    selectedRelease?.published_at ||
    commits[0]?.commit?.author?.date ||
    new Date().toISOString()
  ).slice(0, 10);
  const fetched = Boolean(releases.length || tags.length || commits.length);

  const { added, improved, fixed } = bucketChangelogItems(selectedRelease?.body || '', commits);

  const safeOrigin = String(origin || 'http://127.0.0.1:4188').replace(/\/+$/, '');
  const githubActionYaml = `name: ReleaseCast Update Video
on:
  release:
    types: [published]

jobs:
  releasecast:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
      - name: Generate ReleaseCast Storyboard
        run: |
          curl -sS -X POST "${safeOrigin}/api/analyze" \\
            -H "Content-Type: application/json" \\
            -d '{"tool":"releasecast","input":"${fullName}@'"\${{ github.ref_name }}"'","options":{"audience":"${audience}"}}' \\
            > releasecast-storyboard.json
      - name: Upload Storyboard Artifact
        uses: actions/upload-artifact@v4
        with:
          name: releasecast-\${{ github.ref_name }}
          path: releasecast-storyboard.json
`;

  const scenes = [
    makeScene({
      id: 'hero',
      kind: 'hero',
      durationSec: 4.8,
      kicker: 'NEW RELEASE',
      headline: releaseName,
      body: `What actually changed in ${fullName} (${publishedAt}) — minus the wall of jargon.`,
      narration: `${releaseName} just landed for ${repo}. Here is what matters in thirty seconds.`,
      sfx: 'boom',
      visual: {
        repo: fullName,
        avatarUrl: ownerAvatarUrl,
        tags: [releaseTag, publishedAt, audience],
        metrics: [
          { label: 'New', value: String(added.length) },
          { label: 'Better', value: String(improved.length) },
          { label: 'Fixed', value: String(fixed.length) },
        ],
      },
    }),
    makeScene({
      id: 'added',
      kind: 'timeline',
      durationSec: 5.5,
      kicker: 'WHAT IS NEW',
      headline: added[0],
      body: added.slice(0, 2).join(' · '),
      narration: `Headlining this release: ${shortenSpoken(added[0], 11)}.`,
      sfx: 'pop',
      visual: {
        commits: added.map((item) => ({ sha: 'NEW', message: item, author: releaseTag })),
      },
    }),
    makeScene({
      id: 'improved',
      kind: 'timeline',
      durationSec: 5.5,
      kicker: 'FASTER & CLEANER',
      headline: improved[0],
      body: improved.slice(0, 2).join(' · '),
      narration: `Things also got smoother under the hood: ${shortenSpoken(improved[0], 10)}.`,
      sfx: 'whoosh',
      visual: {
        commits: improved.map((item) => ({ sha: 'BETTER', message: item, author: releaseTag })),
      },
    }),
    makeScene({
      id: 'fixed',
      kind: 'diff',
      durationSec: 5.2,
      kicker: 'BUGS SQUASHED',
      headline: `${fixed.length} stability fix${fixed.length === 1 ? '' : 'es'} shipped`,
      body: fixed.slice(0, 2).join(' · '),
      narration: `Plus ${fixed.length} clean bug fixes, starting with ${shortenSpoken(fixed[0], 9)}.`,
      sfx: 'click',
      visual: {
        file: `${repo} ${releaseTag} — Release Notes`,
        risk: 'LIVE NOW',
        lines: [
          ...added.slice(0, 2).map((t, i) => ({ num: i + 1, type: 'add', text: `+ [New]    ${cleanText(t, 72)}` })),
          ...improved.slice(0, 2).map((t, i) => ({ num: i + 3, type: 'ctx', text: `  [Better] ${cleanText(t, 72)}` })),
          ...fixed.slice(0, 2).map((t, i) => ({ num: i + 5, type: 'add', text: `+ [Fixed]  ${cleanText(t, 72)}` })),
        ],
      },
    }),
    makeScene({
      id: 'cta',
      kind: 'cta',
      durationSec: 4.5,
      kicker: 'UPGRADE NOW',
      headline: `${fullName} ${releaseTag}`,
      body: 'Update today, or drop the generated GitHub Action into your repo to automate every release.',
      narration: `${releaseTag} is live now on GitHub. Update when you are ready.`,
      sfx: 'ding',
      visual: {
        url: `https://github.com/${fullName}/releases`,
        badge: releaseTag,
        tagline: 'New · Better · Fixed',
      },
    }),
  ];

  const agentPrompt = [
    `Render a clean ReleaseCast update video for ${fullName} (${releaseTag}).`,
    `Audience: ${audience} | Date: ${publishedAt}.`,
    `New: ${added.join('; ')}`,
    `Better: ${improved.join('; ')}`,
    `Fixed: ${fixed.join('; ')}`,
    '',
    `Follow ${safeOrigin}/skills/releasecast.md for crisp typography, real owner avatar, and 16:9 + 9:16 MP4 export.`,
  ].join('\n');

  return {
    tool: tool.id,
    input: `${fullName}${releaseTag !== 'latest' ? `@${releaseTag}` : ''}`,
    options,
    title: `ReleaseCast: ${releaseName}`,
    subtitle: `${added.length} New · ${improved.length} Better · ${fixed.length} Fixed`,
    badge: releaseTag,
    aspect: tool.defaultAspect,
    theme: tool.theme,
    media: {
      avatarUrl: ownerAvatarUrl,
      heroImageUrl,
      screenshotUrl: null,
      faviconUrl: null,
      brandLabel: fullName,
    },
    metrics: [
      { label: 'Release', value: releaseTag },
      { label: 'New', value: String(added.length) },
      { label: 'Better', value: String(improved.length) },
      { label: 'Fixed', value: String(fixed.length) },
    ],
    scenes,
    artifacts: buildSkillArtifacts({
      toolId: tool.id,
      input: fullName,
      origin,
      agentPrompt,
      extra: { githubActionYaml },
    }),
    liveData: {
      source: 'github',
      fetched,
      fetchedAt: new Date().toISOString(),
      note: fetched
        ? `Loaded live release notes and commits from ${fullName}.`
        : `GitHub API returned ${releasesRes.error || commitsRes.error || 'unavailable'} — built release template.`,
      raw: {
        repo: fullName,
        avatarUrl: ownerAvatarUrl,
        releaseTag,
        releaseName,
        publishedAt,
        audience,
        added,
        improved,
        fixed,
        workflowPath: '.github/workflows/releasecast.yml',
      },
    },
  };
}

// ---------------------------------------------------------------------------
// 9. REPOTOUR — Plain-English Codebase Map (Real Avatar)
// ---------------------------------------------------------------------------

function scoreEntrypointPath(p) {
  const lower = p.toLowerCase();
  let score = 0;
  if (/^(readme\.md|package\.json|cargo\.toml|pyproject\.toml|go\.mod)$/i.test(lower)) score += 65;
  if (/^(server|worker|index|main|app)\.(mjs|js|ts|tsx|py|rs|go)$/i.test(lower)) score += 95;
  if (/^(src|lib|app|public)\/(index|main|app|server|worker|router|cli)\.(mjs|js|ts|tsx|py|rs|go)$/i.test(lower)) score += 90;
  if (/(schema\.sql|wrangler\.jsonc?|docker-compose\.ya?ml|dockerfile)$/i.test(lower)) score += 55;
  if (lower.includes('skill.md')) score += 60;
  if (/(test|spec|fixture|mock|dist|node_modules|lock)/i.test(lower)) score -= 40;
  score -= Math.min(20, (p.split('/').length - 1) * 4);
  return score;
}

function classifyRepoLayers(paths) {
  const buckets = {
    'Boot & Routing': [],
    'Core Engine': [],
    'Screens & UI': [],
    'Config & Tests': [],
  };
  for (const p of paths) {
    const l = p.toLowerCase();
    if (/^(server|worker|main|index|app)\.|^cmd\/|^api\//.test(l)) {
      buckets['Boot & Routing'].push(p);
    } else if (
      /^(public|web|ui|frontend|client|components|pages|styles|apps)\//.test(l) ||
      /\.(css|html|tsx|jsx|vue|svelte)$/.test(l)
    ) {
      buckets['Screens & UI'].push(p);
    } else if (/^(lib|src|core|pkg|internal|skills|packages)\//.test(l)) {
      buckets['Core Engine'].push(p);
    } else {
      buckets['Config & Tests'].push(p);
    }
  }
  return Object.entries(buckets)
    .filter(([, files]) => files.length > 0)
    .map(([name, files]) => ({ name, count: files.length, sample: files.slice(0, 4) }));
}

async function buildRepoTour({ input, options, origin, env }) {
  const tool = getTool('repotour');
  const parsed = parseGitHubTarget(input || tool.placeholder);
  const owner = parsed.owner || 'NubsCarson';
  const repo = parsed.repo || 'meatproxy';
  const fullName = `${owner}/${repo}`;
  const lens = options.lens || 'onboarding';

  const [repoRes, treeRes, readmeRes, pkgRes] = await Promise.all([
    ghGet(`/repos/${owner}/${repo}`, env),
    ghGet(`/repos/${owner}/${repo}/git/trees/HEAD?recursive=1`, env),
    ghGet(`/repos/${owner}/${repo}/readme`, env),
    ghGet(`/repos/${owner}/${repo}/contents/package.json`, env),
  ]);

  const repoInfo = repoRes.ok ? repoRes.data : null;
  const ownerAvatarUrl = buildGithubAvatarProxy(repoInfo?.owner?.avatar_url, owner);
  const heroImageUrl = buildGithubSocialPreviewProxy(owner, repo);

  const treeItems = Array.isArray(treeRes.data?.tree) ? treeRes.data.tree : [];
  const filePaths = treeItems
    .filter((t) => t.type === 'blob' && t.path)
    .map((t) => t.path)
    .slice(0, 120);

  let manifestKind = 'Repository';
  let pkgJson = null;
  if (pkgRes.ok && pkgRes.data?.content) {
    try {
      pkgJson = JSON.parse(decodeBase64Utf8(pkgRes.data.content));
      manifestKind = 'JavaScript / Node';
    } catch {
      pkgJson = null;
    }
  } else if (filePaths.some((p) => p === 'Cargo.toml')) {
    manifestKind = 'Rust';
  } else if (filePaths.some((p) => p === 'pyproject.toml')) {
    manifestKind = 'Python';
  } else if (filePaths.some((p) => p === 'go.mod')) {
    manifestKind = 'Go';
  }

  const readmeText =
    readmeRes.ok && readmeRes.data?.content
      ? cleanText(decodeBase64Utf8(readmeRes.data.content).replace(/[#*`>]/g, ' '), 240)
      : '';

  const fetched = Boolean(repoInfo || filePaths.length > 0);
  const desc = cleanText(repoInfo?.description || readmeText || `Quick visual map of ${fullName}.`, 150);
  const primaryLang = repoInfo?.language || manifestKind;
  const stars = formatNumber(repoInfo?.stargazers_count || 0);

  const ranked = [...filePaths].sort((a, b) => scoreEntrypointPath(b) - scoreEntrypointPath(a));
  const readFirst = (
    ranked.length ? ranked : ['README.md', 'package.json', 'server.mjs', 'src/index.ts', 'public/app.js']
  )
    .slice(0, 5)
    .map((path, idx) => ({
      rank: idx + 1,
      path,
      role: /readme/i.test(path)
        ? 'What the project does & setup'
        : /(package\.json|cargo\.toml|pyproject\.toml|go\.mod)/i.test(path)
          ? 'Run commands & packages'
          : /(server|worker|main|index)/i.test(path)
            ? 'Where the app boots up'
            : /(schema|wrangler)/i.test(path)
              ? 'Storage & deploy settings'
              : 'Core feature logic',
    }));

  const layers = classifyRepoLayers(filePaths.length ? filePaths : readFirst.map((r) => r.path));
  const depCount = pkgJson ? Object.keys(pkgJson.dependencies || {}).length : 0;
  const scriptNames = pkgJson ? Object.keys(pkgJson.scripts || {}).slice(0, 5) : [];
  const mappedCount = filePaths.length || readFirst.length;

  const scenes = [
    makeScene({
      id: 'hero',
      kind: 'hero',
      durationSec: 4.8,
      kicker: 'THE MAP',
      headline: fullName,
      body: desc,
      narration: `Skipping the folder maze for ${repo}. Here is how ${mappedCount} files fit together.`,
      sfx: 'boom',
      visual: {
        repo: fullName,
        avatarUrl: ownerAvatarUrl,
        tags: [primaryLang, `${mappedCount} files`, `${stars} stars`],
        metrics: [
          { label: 'Language', value: primaryLang },
          { label: 'Files', value: String(mappedCount) },
          { label: 'Layers', value: String(layers.length) },
        ],
      },
    }),
    makeScene({
      id: 'tree',
      kind: 'tree',
      durationSec: 6,
      kicker: 'START HERE',
      headline: `Open ${readFirst[0].path} first`,
      body: `Read these five files in order and skip 90% of the folder digging.`,
      narration: `Skip random clicking. Open ${readFirst[0].path} first, then ${readFirst[1]?.path || 'the main entry'}.`,
      sfx: 'keys',
      visual: {
        files: (filePaths.length ? filePaths : readFirst.map((r) => r.path)).slice(0, 18),
        entrypoints: readFirst,
        activeFile: readFirst[0].path,
      },
    }),
    makeScene({
      id: 'layers',
      kind: 'diagram',
      durationSec: 5.5,
      kicker: 'BIG PICTURE',
      headline: `${layers.length} clean layers under the hood`,
      body: layers.map((l) => l.name).join(' -> '),
      narration: `Everything splits neatly into ${plural(layers.length, 'layer')}, from startup down to the screens.`,
      sfx: 'whoosh',
      visual: {
        nodes: layers.map((l, idx) => ({
          id: `layer-${idx}`,
          label: l.name,
          sub: plural(l.count, 'file'),
        })),
        edges: layers.slice(0, -1).map((_, idx) => ({
          from: `layer-${idx}`,
          to: `layer-${idx + 1}`,
          label: 'feeds',
        })),
      },
    }),
    makeScene({
      id: 'runtime',
      kind: 'tree',
      durationSec: 5.2,
      kicker: 'BOOT IT UP',
      headline: scriptNames.length
        ? `Run "${scriptNames[0]}" to start locally`
        : `Starts inside ${readFirst[0].path}`,
      body: pkgJson
        ? `${pkgJson.name || repo} uses ${depCount} runtime package${depCount === 1 ? '' : 's'} — super easy to boot.`
        : `Open ${readFirst[0].path} to trace how the app starts up.`,
      narration: scriptNames.length
        ? depCount === 0
          ? `Boot it locally with ${scriptNames[0]} — zero runtime dependencies to install.`
          : `Boot it locally with ${scriptNames[0]} — only ${depCount} runtime ${depCount === 1 ? 'dependency' : 'dependencies'} to install.`
        : `Open ${readFirst[0].path} to trace the full startup path in two minutes.`,
      sfx: 'pop',
      visual: {
        files: (filePaths.length ? filePaths : readFirst.map((r) => r.path)).slice(0, 18),
        entrypoints: readFirst,
        activeFile: readFirst[1]?.path || readFirst[0].path,
      },
    }),
    makeScene({
      id: 'cta',
      kind: 'cta',
      durationSec: 4.5,
      kicker: 'JUMP IN',
      headline: fullName,
      body: 'Clone the repo, open file one, and start shipping without getting lost.',
      narration: `Now you actually know your way around ${repo}. Clone it and start building.`,
      sfx: 'ding',
      visual: {
        url: `https://github.com/${fullName}`,
        badge: `${readFirst.length} Must-Read Files`,
        tagline: desc,
      },
    }),
  ];

  const agentPrompt = [
    `Render a sharp 3-minute RepoTour walkthrough video for ${fullName}.`,
    `Language: ${primaryLang} | Files mapped: ${mappedCount}.`,
    'Start-Here Files:',
    ...readFirst.map((f) => `${f.rank}. ${f.path} — ${f.role}`),
    'Layers:',
    ...layers.map((l) => `- ${l.name} (${l.count} files)`),
    '',
    `Follow ${String(origin || 'http://127.0.0.1:4189').replace(/\/+$/, '')}/SKILL.md for clean IDE walkthrough and narration.`,
  ].join('\n');

  return {
    tool: tool.id,
    input: fullName,
    options,
    title: `RepoTour: ${fullName}`,
    subtitle: `${primaryLang} · ${plural(mappedCount, 'file')} · ${plural(layers.length, 'layer')}`,
    badge: `${primaryLang} Map`,
    aspect: tool.defaultAspect,
    theme: tool.theme,
    media: {
      avatarUrl: ownerAvatarUrl,
      heroImageUrl,
      screenshotUrl: null,
      faviconUrl: null,
      brandLabel: fullName,
    },
    metrics: [
      { label: 'Language', value: primaryLang },
      { label: 'Files', value: String(mappedCount) },
      { label: 'Layers', value: String(layers.length) },
      { label: 'Stars', value: stars },
    ],
    scenes,
    artifacts: buildSkillArtifacts({
      toolId: tool.id,
      input: fullName,
      origin,
      agentPrompt,
    }),
    liveData: {
      source: 'github',
      fetched,
      fetchedAt: new Date().toISOString(),
      note: fetched
        ? `Mapped ${filePaths.length} real files and starting points from ${fullName}.`
        : `GitHub API returned ${repoRes.error || treeRes.error || 'unavailable'} — built baseline map.`,
      raw: {
        repo: fullName,
        avatarUrl: ownerAvatarUrl,
        description: desc,
        language: primaryLang,
        stars: repoInfo?.stargazers_count || 0,
        stack: manifestKind,
        depCount,
        scripts: scriptNames,
        treePaths: filePaths,
        entrypoints: readFirst,
        readFirst,
        layers,
      },
    },
  };
}

// ---------------------------------------------------------------------------
// 10. TLDRREEL — Quick 45s Visual Summary Reel (Real Screenshot + Favicon)
// ---------------------------------------------------------------------------

const REEL_BEAT_KICKERS = [
  'BIG IDEA',
  'HOW IT WORKS',
  'KEY DETAIL',
  'WHY IT MATTERS',
  'THE CATCH',
  'BOTTOM LINE',
];

async function buildTldrReel({ input, options, origin }) {
  const tool = getTool('tldrreel');
  const rawInput = String(input || tool.placeholder).trim();
  const aspect = options.aspect || tool.defaultAspect;
  const targetBeats = Number(options.beats) === 8 ? 8 : 6;

  let sourceType = 'synthesized';
  let sourceLabel = 'Quick Notes';
  let title = firstClause(rawInput, 72);
  let sourceUrl = '';
  let fetched = true;
  let note = 'Sliced your text into crisp spoken reel beats.';
  let rawBeats = [];
  let solanaData = null;
  let arxivData = null;
  let media = {
    avatarUrl: null,
    heroImageUrl: null,
    screenshotUrl: null,
    faviconUrl: null,
    brandLabel: 'Summary Reel',
  };

  const solTarget = classifySolanaInput(rawInput);
  const arxivId = parseArxivId(rawInput);

  if (solTarget) {
    sourceType = 'solana';
    sourceLabel = 'Solana Mainnet';
    media.brandLabel = 'Solana Mainnet';
    const res = await fetchSolanaData(solTarget);
    fetched = res.fetched;
    solanaData = res.solana;
    if (res.fetched && res.solana) {
      note = `Loaded live Solana mainnet data for ${res.solana.short}.`;
      if (res.solana.kind === 'address') {
        title = `Solana Wallet ${res.solana.short}`;
        rawBeats = [
          {
            kicker: 'BALANCE',
            headline: `${res.solana.solBalance} SOL sitting live`,
            body: `Verified directly from Solana mainnet for ${res.solana.short}.`,
            narration: `This wallet currently holds ${res.solana.solBalance} SOL live on Solana mainnet.`,
          },
          {
            kicker: 'RECENT ACTIVITY',
            headline: `${res.solana.recentTxCount} recent transactions`,
            body: `Most recent move landed at slot ${res.solana.latestSlot}.`,
            narration: `We spotted ${res.solana.recentTxCount} recent on-chain actions, latest at ${res.solana.latestTime}.`,
          },
          {
            kicker: 'TRACK RECORD',
            headline:
              res.solana.failedCount === 0
                ? 'Zero failed transactions'
                : `${res.solana.failedCount} failed out of ${res.solana.recentTxCount}`,
            body:
              res.solana.failedCount === 0
                ? 'Every recent transaction went through cleanly.'
                : 'A few recent transactions bounced with execution errors.',
            narration:
              res.solana.failedCount === 0
                ? 'Every single recent transaction confirmed cleanly with zero errors.'
                : `${res.solana.failedCount} of the last ${res.solana.recentTxCount} transactions bounced on-chain.`,
          },
          {
            kicker: 'LATEST MOVE',
            headline: res.solana.signatures[0]?.sig || 'Active wallet',
            body: `Slot ${res.solana.signatures[0]?.slot || res.solana.latestSlot} — ${res.solana.signatures[0]?.status || 'Confirmed'}.`,
            narration: `Latest confirmed transaction landed at slot ${res.solana.signatures[0]?.slot || res.solana.latestSlot}.`,
          },
        ];
      } else {
        title = `Solana Transaction ${res.solana.short}`;
        rawBeats = [
          {
            kicker: 'STATUS',
            headline: res.solana.status,
            body: `Settled at slot ${res.solana.slot} (${res.solana.blockTime}).`,
            narration: `Transaction status is ${res.solana.status.toLowerCase()}, settled at slot ${res.solana.slot}.`,
          },
          {
            kicker: 'NETWORK FEE',
            headline: `${res.solana.feeSol} SOL fee`,
            body: `Touched ${res.solana.accountCount} accounts with ${res.solana.logCount} program logs.`,
            narration: `Total network fee came to ${res.solana.feeSol} SOL across ${res.solana.accountCount} accounts.`,
          },
          {
            kicker: 'FINALITY',
            headline: `Slot ${res.solana.slot}`,
            body: 'Locked permanently on Solana mainnet.',
            narration: `Permanently finalized on Solana mainnet at ${res.solana.blockTime}.`,
          },
          {
            kicker: 'TRACE',
            headline: `${res.solana.logCount} program logs`,
            body: 'Full instruction trace ready to inspect on Solscan.',
            narration: `Recorded ${res.solana.logCount} runtime logs — ready to verify on the explorer.`,
          },
        ];
      }
      sourceUrl = `https://solscan.io/${solTarget.kind === 'tx' ? 'tx' : 'account'}/${solTarget.value}`;
    } else {
      note = `Solana RPC busy (${res.error}).`;
      title = `Solana ${solTarget.kind}: ${solTarget.value.slice(0, 10)}...`;
      rawBeats = [
        {
          kicker: 'ON-CHAIN TARGET',
          headline: `${solTarget.value.slice(0, 12)}...`,
          body: 'Public Solana RPC was busy — retry in a moment or inspect locally.',
          narration: 'Public Solana RPC was rate-limited, so we kept zero fake numbers on screen.',
        },
        {
          kicker: 'NEXT STEP',
          headline: 'Query live from your machine',
          body: 'Run the TLDRReel skill locally to pull full balances and traces.',
          narration: 'Run the local skill to pull live balances and recent transaction traces.',
        },
        {
          kicker: 'NO GUESSING',
          headline: 'Real data only',
          body: 'Every balance and slot shown here comes straight from mainnet.',
          narration: 'No invented numbers — only verified on-chain facts.',
        },
      ];
    }
  } else if (arxivId) {
    sourceType = 'arxiv';
    sourceLabel = `arXiv ${arxivId}`;
    const res = await fetchArxivPaper(arxivId);
    fetched = res.fetched;
    arxivData = res.paper;
    if (res.fetched && res.paper) {
      title = res.paper.title;
      sourceUrl = res.paper.url;
      media = {
        avatarUrl: null,
        heroImageUrl: null,
        screenshotUrl: toScreenshotUrl(res.paper.url),
        faviconUrl: toProxyMediaUrl('https://arxiv.org/favicon.ico'),
        brandLabel: `arXiv ${arxivId}`,
      };
      note = `Loaded real paper abstract for arXiv:${arxivId}.`;
      const sentences = res.paper.abstract
        .split(/(?<=[.!?])\s+/)
        .map((s) => cleanText(s, 150))
        .filter((s) => s.length >= 24);
      rawBeats = sentences.slice(0, targetBeats - 2).map((s, idx) => ({
        kicker: REEL_BEAT_KICKERS[idx % REEL_BEAT_KICKERS.length],
        headline: firstClause(s.split(',')[0], 64),
        body: s,
        narration: endSentence(shortenSpoken(s, 16)),
      }));
    } else {
      note = `arXiv lookup unavailable (${res.error}).`;
      title = `arXiv ${arxivId}`;
    }
  } else if (/^https?:\/\//i.test(rawInput) || /^[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i.test(rawInput)) {
    sourceType = 'web';
    const res = await fetchAndInspectPage(rawInput);
    fetched = res.fetched;
    sourceUrl = res.page.url;
    sourceLabel = res.page.domain;
    media = buildWebMedia(res.page);
    title = firstClause(res.page.h1[0] || res.page.title || res.page.domain, 70);
    note = fetched
      ? `Pulled live content and screenshot from ${res.page.url}.`
      : `Could not reach ${rawInput} (${res.error}) — built summary outline.`;

    const boilerplateRe = /\b(can make mistakes|screen reader|cookie|copyright|all rights reserved|privacy policy|terms of service|handcrafted\s*\()/i;
    const descSentences = String(res.page.description || '')
      .split(/(?<=[.!?])\s+/)
      .map((s) => cleanText(s, 150))
      .filter((s) => s.length >= 22 && !boilerplateRe.test(s));

    const items = [
      ...descSentences.map((s) => ({
        headline: firstClause(s.split(/[:.—-]/)[0], 64),
        body: s,
        narration: endSentence(shortenSpoken(s, 15)),
      })),
      ...res.page.h2
        .filter((h) => !boilerplateRe.test(h))
        .map((h, i) => {
          const candBody =
            res.page.paragraphs[i] || res.page.bullets[i] || `Key highlight from ${res.page.domain}.`;
          const body = firstClause(boilerplateRe.test(candBody) ? h : candBody, 150);
          return {
            headline: firstClause(h, 66),
            body,
            narration: endSentence(shortenSpoken(body, 15)),
          };
        }),
      ...res.page.bullets
        .filter((b) => !boilerplateRe.test(b))
        .map((b) => {
          const cleanB = firstClause(b, 150);
          return {
            headline: firstClause(cleanB.split(/[:.—-]/)[0], 64),
            body: cleanB,
            narration: endSentence(shortenSpoken(cleanB, 15)),
          };
        }),
      ...res.page.paragraphs
        .filter((p) => !boilerplateRe.test(p))
        .map((p) => {
          const cleanP = firstClause(p, 150);
          return {
            headline: firstClause(cleanP.split(/[.!?]/)[0], 64),
            body: cleanP,
            narration: endSentence(shortenSpoken(cleanP, 15)),
          };
        }),
    ];

    const seen = new Set();
    for (const item of items) {
      const k = item.headline.toLowerCase().slice(0, 28);
      if (item.headline.length >= 8 && !seen.has(k)) {
        seen.add(k);
        rawBeats.push({
          kicker: REEL_BEAT_KICKERS[rawBeats.length % REEL_BEAT_KICKERS.length],
          ...item,
        });
      }
      if (rawBeats.length >= targetBeats - 2) break;
    }
  } else {
    const chunks = rawInput
      .split(/\n+|(?<=[.!?])\s+/)
      .map((c) => cleanText(c, 160))
      .filter((c) => c.length >= 14);
    title = firstClause(chunks[0] || rawInput, 70);
    rawBeats = chunks.slice(0, targetBeats - 2).map((chunk, idx) => ({
      kicker: REEL_BEAT_KICKERS[idx % REEL_BEAT_KICKERS.length],
      headline: firstClause(chunk.split(/[:—]/)[0], 64),
      body: chunk,
      narration: endSentence(shortenSpoken(chunk, 15)),
    }));
  }

  while (rawBeats.length < Math.max(3, targetBeats - 2)) {
    const idx = rawBeats.length;
    rawBeats.push({
      kicker: REEL_BEAT_KICKERS[idx % REEL_BEAT_KICKERS.length],
      headline: idx === 0 ? cleanText(title, 64) : `Key takeaway from ${sourceLabel}`,
      body: `The essential point from ${sourceLabel}, stripped down to plain English.`,
      narration: `Here is the key point from ${sourceLabel} without any extra fluff.`,
    });
  }

  const midBeats = rawBeats.slice(0, targetBeats - 2);
  const scenes = [
    makeScene({
      id: 'hook',
      kind: 'hero',
      durationSec: 4.5,
      kicker: 'THE TLDR',
      headline: title,
      body: `Everything you actually need from ${sourceLabel} in under a minute.`,
      narration: `The forty-five second breakdown of ${endSentence(shortenSpoken(title, 10))}`,
      sfx: 'boom',
      visual: {
        url: sourceUrl || undefined,
        tags: [sourceLabel, aspect, `${midBeats.length + 2} beats`],
        metrics: [
          { label: 'Source', value: sourceLabel },
          { label: 'Beats', value: String(midBeats.length + 2) },
          { label: 'Format', value: aspect },
        ],
      },
    }),
    ...midBeats.map((beat, idx) =>
      makeScene({
        id: `beat-${idx + 1}`,
        kind: idx % 2 === 0 ? 'kinetic' : 'quote',
        durationSec: 4.8,
        kicker: beat.kicker,
        headline: beat.headline,
        body: beat.body,
        narration: beat.narration || `${shortenSpoken(beat.body, 15)}.`,
        sfx: idx % 2 === 0 ? 'pop' : 'whoosh',
        visual: {
          words: beat.headline.split(/\s+/).slice(0, 8),
          emphasis: beat.kicker,
          source: sourceLabel,
          bullets: [beat.body],
        },
      }),
    ),
    makeScene({
      id: 'cta',
      kind: 'cta',
      durationSec: 4.2,
      kicker: 'FULL SOURCE',
      headline: sourceLabel,
      body: sourceUrl || 'Export this summary reel right now or render 1080x1920 MP4 locally.',
      narration: `That is the whole point of ${sourceLabel} in under a minute.`,
      sfx: 'ding',
      visual: {
        url: sourceUrl || String(origin || 'http://127.0.0.1:4191').replace(/^https?:\/\//, ''),
        badge: `${midBeats.length + 2} Beats · ${aspect}`,
        tagline: cleanText(title, 64),
      },
    }),
  ];

  const agentPrompt = [
    `Render a crisp ${aspect} TLDRReel summary video from ${sourceUrl || rawInput}.`,
    `Title: "${title}" | Source: ${sourceLabel}.`,
    'Beats:',
    ...midBeats.map((b, i) => `${i + 1}. [${b.kicker}] ${b.headline} — ${b.body}`),
    '',
    `Follow ${String(origin || 'http://127.0.0.1:4191').replace(/\/+$/, '')}/SKILL.md for clean typography, real source visuals, and 1080x1920 + 1920x1080 MP4 export.`,
  ].join('\n');

  return {
    tool: tool.id,
    input: sourceUrl || rawInput,
    options,
    title: `TLDRReel: ${cleanText(title, 64)}`,
    subtitle: `${sourceLabel} · ${scenes.length} quick beats`,
    badge: sourceLabel,
    aspect,
    theme: tool.theme,
    media,
    metrics: [
      { label: 'Source', value: sourceLabel },
      { label: 'Beats', value: String(scenes.length) },
      { label: 'Aspect', value: aspect },
      { label: 'Runtime', value: `${Math.round(scenes.reduce((a, s) => a + s.durationSec, 0))}s` },
    ],
    scenes,
    artifacts: buildSkillArtifacts({
      toolId: tool.id,
      input: sourceUrl || rawInput,
      origin,
      agentPrompt,
    }),
    liveData: {
      source: sourceType,
      fetched,
      fetchedAt: new Date().toISOString(),
      note,
      raw: {
        sourceType,
        sourceLabel,
        url: sourceUrl,
        title,
        beats: midBeats,
        solana: solanaData,
        arxiv: arxivData,
      },
    },
  };
}

// ---------------------------------------------------------------------------
// Unified Analyzer Entrypoint
// ---------------------------------------------------------------------------

const BUILDERS = {
  vibedrop: buildVibeDrop,
  shiplog: buildShipLog,
  launchcut: buildLaunchCut,
  prwalk: buildPrWalk,
  chalkboard: buildChalkboard,
  roastpage: buildRoastPage,
  gitwrapped: buildGitWrapped,
  releasecast: buildReleaseCast,
  repotour: buildRepoTour,
  tldrreel: buildTldrReel,
};

/**
 * Analyze a live input for any of the 10 standalone apps and return a StoryboardPayload.
 * @param {{ tool: string, input: string, options?: Record<string, string>, origin?: string, env?: Record<string, any> }} params
 */
export async function analyzeTool({ tool, input, options = {}, origin, env = {} }) {
  const toolDef = getTool(tool);
  if (!toolDef) {
    throw new Error(`Unknown tool "${tool}". Expected one of: ${Object.keys(BUILDERS).join(', ')}`);
  }
  const cleanInput = String(input || '').trim();
  if (!cleanInput) {
    throw new Error(`Input is required for ${toolDef.name}`);
  }
  if (cleanInput.length > 4000) {
    throw new Error('Input exceeds maximum length of 4000 characters');
  }
  const normalized = normalizeOptions(toolDef.id, options);
  const builder = BUILDERS[toolDef.id];
  const fallbackOrigin = `http://127.0.0.1:${toolDef.port}`;
  const result = await builder({
    input: cleanInput,
    options: normalized,
    origin: origin || fallbackOrigin,
    env,
  });
  return {
    ...result,
    appId: toolDef.id,
    appName: toolDef.name,
  };
}
