#!/usr/bin/env node
// Zero-dependency local daily developer activity scanner for DayRecap.
// Inspects today's local git commits across recent repositories, optional public GitHub
// activity, and local AI agent session counts/titles (Antigravity, Claude Code, Codex,
// Cursor / Grok Build) with strict secret, token, credential, and PII redaction.
//
// Usage:
//   node skills/dayrecap-scan.mjs --json
//   node skills/dayrecap-scan.mjs --json --hours 24 --github <username>
//   node skills/dayrecap-scan.mjs --hours 48 --roots ./projA,./projB

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';
const HOME_DIR = os.homedir();

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  '.cache',
  '.wrangler',
  '.next',
  '.nuxt',
  '.turbo',
  '.venv',
  'venv',
  '__pycache__',
  'dist',
  'build',
  'out',
  'target',
  'vendor',
  'coverage',
  'AppData',
  'Library',
  'Applications',
]);

// ---------------------------------------------------------------------------
// Strict Secret, Token, Credential & PII Redaction
// ---------------------------------------------------------------------------

const REDACTION_RULES = [
  // URL embedded credentials: https://user:pass@host -> https://[REDACTED]@host
  [/\b(https?:\/\/)([^/\s:@]+):([^/\s@]+)@/gi, '$1[REDACTED]@'],
  // Provider tokens & API keys
  [/\b(?:sk|pk|rk)-(?:proj-|live-|test-)?[A-Za-z0-9_-]{16,}\b/g, '[REDACTED_KEY]'],
  [/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g, '[REDACTED_GH_TOKEN]'],
  [/\bgithub_pat_[A-Za-z0-9_]{20,}\b/g, '[REDACTED_GH_TOKEN]'],
  [/\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g, '[REDACTED_SLACK_TOKEN]'],
  [/\bAIza[0-9A-Za-z_-]{28,}\b/g, '[REDACTED_GOOGLE_KEY]'],
  [/\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g, '[REDACTED_AWS_KEY]'],
  [/\b(?:Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]{12,}/gi, '$1 [REDACTED]'],
  // JWTs
  [/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, '[REDACTED_JWT]'],
  // Inline env/secret assignments: API_KEY=..., password: ...
  [
    /\b([A-Z0-9_]*(?:API_KEY|SECRET|TOKEN|PASSWORD|PASSWD|PRIVATE_KEY|ACCESS_KEY|AUTH|COOKIE|DSN|CONNECTION_STRING)[A-Z0-9_]*)\s*([=:])\s*([^\s,'";]+)/gi,
    '$1$2[REDACTED]',
  ],
  // Long raw hex secrets (32+ hex chars, excluding 7-8 char short commit SHAs)
  [/\b[0-9a-f]{32,}\b/gi, '[REDACTED_HEX]'],
  // Email addresses
  [/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, '[REDACTED_EMAIL]'],
  // Private/public IPv4 addresses
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[REDACTED_IP]'],
  // Local home directory paths (Windows / macOS / Linux)
  [/[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s"'`]+/gi, '~'],
  [/\/(?:Users|home)\/[^/\s"'`]+/g, '~'],
];

export function redactSensitive(raw, maxLen = 140) {
  let text = String(raw || '').replace(/[\r\n\t]+/g, ' ').trim();
  if (!text) return '';

  if (HOME_DIR && HOME_DIR.length > 2) {
    const escapedHome = HOME_DIR.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp(escapedHome, IS_WIN ? 'gi' : 'g'), '~');
    const fwdHome = HOME_DIR.replace(/\\/g, '/');
    if (fwdHome !== HOME_DIR) {
      const escapedFwd = fwdHome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      text = text.replace(new RegExp(escapedFwd, IS_WIN ? 'gi' : 'g'), '~');
    }
  }

  for (const [pattern, replacement] of REDACTION_RULES) {
    text = text.replace(pattern, replacement);
  }

  // Strip emojis / pictographs to stay crisp and clean
  text = text.replace(/\p{Extended_Pictographic}/gu, '').replace(/\s+/g, ' ').trim();
  if (text.length > maxLen) {
    return `${text.slice(0, Math.max(0, maxLen - 3)).trimEnd()}...`;
  }
  return text;
}

function sanitizeDisplayPath(absPath) {
  if (!absPath) return '';
  const resolved = path.resolve(absPath);
  const relToHome = path.relative(HOME_DIR, resolved);
  if (relToHome && !relToHome.startsWith('..') && !path.isAbsolute(relToHome)) {
    return `~/${relToHome.replace(/\\/g, '/')}`;
  }
  return redactSensitive(resolved.replace(/\\/g, '/'), 120);
}

// ---------------------------------------------------------------------------
// Local Git Repository Discovery & Today Commit Inspection
// ---------------------------------------------------------------------------

function runGit(repoDir, args, timeoutMs = 3000) {
  try {
    const res = spawnSync('git', ['-C', repoDir, ...args], {
      encoding: 'utf8',
      timeout: timeoutMs,
      windowsHide: true,
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (res.error || res.status !== 0) return '';
    return String(res.stdout || '').trim();
  } catch {
    return '';
  }
}

function isGitRepoDir(dir) {
  try {
    return fs.existsSync(path.join(dir, '.git'));
  } catch {
    return false;
  }
}

function discoverGitRepos(roots, maxRepos = 25) {
  const found = new Set();

  function walk(dir, depth) {
    if (found.size >= maxRepos) return;
    let stat;
    try {
      stat = fs.statSync(dir);
    } catch {
      return;
    }
    if (!stat.isDirectory()) return;

    if (isGitRepoDir(dir)) {
      found.add(path.resolve(dir));
      return;
    }
    if (depth >= 2) return;

    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const ent of entries) {
      if (found.size >= maxRepos) break;
      if (!ent.isDirectory()) continue;
      if (ent.name.startsWith('.') || SKIP_DIRS.has(ent.name)) continue;
      walk(path.join(dir, ent.name), depth + 1);
    }
  }

  for (const root of roots) {
    if (found.size >= maxRepos) break;
    if (root && fs.existsSync(root)) {
      walk(root, 0);
    }
  }

  return Array.from(found);
}

function parseRemoteSlug(remoteUrl) {
  const clean = redactSensitive(remoteUrl, 200);
  if (!clean) return null;
  const ghMatch = clean.match(/github\.com[:/]([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?$/i);
  if (ghMatch) return `${ghMatch[1]}/${ghMatch[2]}`;
  return null;
}

function inspectGitRepo(repoDir, sinceIso) {
  const logOut = runGit(repoDir, [
    'log',
    `--since=${sinceIso}`,
    '--no-merges',
    '--max-count=30',
    '--format=%H%x1f%aI%x1f%an%x1f%s',
  ]);
  if (!logOut) return null;

  const branch = runGit(repoDir, ['rev-parse', '--abbrev-ref', 'HEAD']) || 'main';
  const remoteUrl = runGit(repoDir, ['config', '--get', 'remote.origin.url']);
  const remoteSlug = parseRemoteSlug(remoteUrl);
  const folderName = path.basename(repoDir);

  const commits = [];
  for (const line of logOut.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [sha, isoDate, author, subject] = line.split('\x1f');
    if (!sha) continue;
    commits.push({
      sha: sha.slice(0, 7),
      date: isoDate || '',
      hourUtc: isoDate ? new Date(isoDate).getUTCHours() : null,
      author: redactSensitive(author || 'dev', 40),
      message: redactSensitive(subject || 'Update', 96),
    });
  }

  if (commits.length === 0) return null;

  let filesChanged = 0;
  let insertions = 0;
  let deletions = 0;
  const statOut = runGit(repoDir, [
    'log',
    `--since=${sinceIso}`,
    '--no-merges',
    '--max-count=30',
    '--shortstat',
    '--format=',
  ]);
  for (const line of statOut.split(/\r?\n/)) {
    const f = line.match(/(\d+)\s+files?\s+changed/);
    const ins = line.match(/(\d+)\s+insertions?\(\+\)/);
    const del = line.match(/(\d+)\s+deletions?\(-\)/);
    if (f) filesChanged += Number(f[1]);
    if (ins) insertions += Number(ins[1]);
    if (del) deletions += Number(del[1]);
  }

  return {
    name: remoteSlug || redactSensitive(folderName, 48),
    folder: redactSensitive(folderName, 48),
    path: sanitizeDisplayPath(repoDir),
    remoteSlug,
    branch: redactSensitive(branch, 40),
    commitCount: commits.length,
    filesChanged,
    insertions,
    deletions,
    latestAt: commits[0]?.date || null,
    commits: commits.slice(0, 12),
  };
}

function getDefaultSearchRoots(cwd) {
  const candidates = [
    cwd,
    path.join(HOME_DIR, '.gemini', 'antigravity', 'scratch'),
    path.join(HOME_DIR, 'Projects'),
    path.join(HOME_DIR, 'projects'),
    path.join(HOME_DIR, 'Code'),
    path.join(HOME_DIR, 'code'),
    path.join(HOME_DIR, 'dev'),
    path.join(HOME_DIR, 'src'),
    path.join(HOME_DIR, 'repos'),
    path.join(HOME_DIR, 'Documents', 'GitHub'),
  ];
  const seen = new Set();
  const out = [];
  for (const c of candidates) {
    const abs = path.resolve(c);
    if (!seen.has(abs) && fs.existsSync(abs)) {
      seen.add(abs);
      out.push(abs);
    }
  }
  return out;
}

// ---------------------------------------------------------------------------
// Local AI Agent Session Metadata Scanner (Counts + Safe Titles Only!)
// ---------------------------------------------------------------------------

function extractSafeHeading(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    const buf = Buffer.alloc(1024);
    const bytes = fs.readSync(fd, buf, 0, buf.length, 0);
    fs.closeSync(fd);
    const head = buf.subarray(0, bytes).toString('utf8');
    const m = head.match(/^#\s+(.+)$/m);
    if (m && m[1]) {
      return redactSensitive(m[1], 72);
    }
  } catch {
    // ignore read errors
  }
  return '';
}

function scanAntigravitySessions(cutoffMs) {
  const brainDir = path.join(HOME_DIR, '.gemini', 'antigravity', 'brain');
  const sessions = [];
  if (!fs.existsSync(brainDir)) {
    return { tool: 'Antigravity', count: 0, titles: [] };
  }

  let entries = [];
  try {
    entries = fs.readdirSync(brainDir, { withFileTypes: true });
  } catch {
    return { tool: 'Antigravity', count: 0, titles: [] };
  }

  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const dirPath = path.join(brainDir, ent.name);
    let newestMtime = 0;
    let title = '';
    try {
      const dirStat = fs.statSync(dirPath);
      newestMtime = dirStat.mtimeMs;
      const children = fs.readdirSync(dirPath, { withFileTypes: true });
      for (const ch of children) {
        if (!ch.isFile()) continue;
        const chPath = path.join(dirPath, ch.name);
        const st = fs.statSync(chPath);
        if (st.mtimeMs > newestMtime) newestMtime = st.mtimeMs;
        if (!title && ch.name.endsWith('.md')) {
          title = extractSafeHeading(chPath);
        }
      }
    } catch {
      continue;
    }

    if (newestMtime >= cutoffMs) {
      sessions.push({
        updatedAt: new Date(newestMtime).toISOString(),
        title: title || 'Workspace coding session',
      });
    }
  }

  sessions.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  return {
    tool: 'Antigravity',
    count: sessions.length,
    titles: Array.from(new Set(sessions.map((s) => s.title))).slice(0, 5),
  };
}

function scanClaudeCodeSessions(cutoffMs) {
  const projectsDir = path.join(HOME_DIR, '.claude', 'projects');
  if (!fs.existsSync(projectsDir)) {
    return { tool: 'Claude Code', count: 0, titles: [] };
  }

  const hits = [];
  let projDirs = [];
  try {
    projDirs = fs.readdirSync(projectsDir, { withFileTypes: true });
  } catch {
    return { tool: 'Claude Code', count: 0, titles: [] };
  }

  for (const proj of projDirs) {
    if (!proj.isDirectory()) continue;
    const pDir = path.join(projectsDir, proj.name);
    const cleanProj = redactSensitive(
      proj.name.split(/[-_]+/).filter(Boolean).slice(-2).join('/') || 'project',
      40,
    );
    try {
      const files = fs.readdirSync(pDir, { withFileTypes: true });
      for (const f of files) {
        if (!f.isFile() || !f.name.endsWith('.jsonl')) continue;
        const st = fs.statSync(path.join(pDir, f.name));
        if (st.mtimeMs >= cutoffMs) {
          hits.push({
            updatedAt: st.mtimeMs,
            title: `Session in ${cleanProj}`,
          });
        }
      }
    } catch {
      continue;
    }
  }

  hits.sort((a, b) => b.updatedAt - a.updatedAt);
  return {
    tool: 'Claude Code',
    count: hits.length,
    titles: Array.from(new Set(hits.map((h) => h.title))).slice(0, 5),
  };
}

function scanCodexSessions(cutoffMs) {
  const codexRoot = path.join(HOME_DIR, '.codex', 'sessions');
  if (!fs.existsSync(codexRoot)) {
    return { tool: 'Codex', count: 0, titles: [] };
  }

  let count = 0;
  function walk(dir, depth) {
    if (depth > 4) return;
    let items = [];
    try {
      items = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const ent of items) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full, depth + 1);
      } else if (ent.isFile() && /\.(jsonl|json)$/i.test(ent.name)) {
        try {
          const st = fs.statSync(full);
          if (st.mtimeMs >= cutoffMs) count += 1;
        } catch {
          // ignore
        }
      }
    }
  }

  walk(codexRoot, 0);
  return {
    tool: 'Codex',
    count,
    titles: count > 0 ? [`${count} local Codex run${count === 1 ? '' : 's'}`] : [],
  };
}

function scanCursorSessions(cutoffMs) {
  const storageRoot = IS_WIN
    ? path.join(process.env.APPDATA || path.join(HOME_DIR, 'AppData', 'Roaming'), 'Cursor', 'User', 'workspaceStorage')
    : IS_MAC
      ? path.join(HOME_DIR, 'Library', 'Application Support', 'Cursor', 'User', 'workspaceStorage')
      : path.join(HOME_DIR, '.config', 'Cursor', 'User', 'workspaceStorage');

  if (!fs.existsSync(storageRoot)) {
    return { tool: 'Cursor / Grok Build', count: 0, titles: [] };
  }

  const hits = [];
  let entries = [];
  try {
    entries = fs.readdirSync(storageRoot, { withFileTypes: true });
  } catch {
    return { tool: 'Cursor / Grok Build', count: 0, titles: [] };
  }

  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const wsDir = path.join(storageRoot, ent.name);
    const dbPath = path.join(wsDir, 'state.vscdb');
    const wsJsonPath = path.join(wsDir, 'workspace.json');
    try {
      const statTarget = fs.existsSync(dbPath) ? dbPath : wsDir;
      const st = fs.statSync(statTarget);
      if (st.mtimeMs < cutoffMs) continue;

      let label = 'Cursor workspace';
      if (fs.existsSync(wsJsonPath)) {
        try {
          const parsed = JSON.parse(fs.readFileSync(wsJsonPath, 'utf8'));
          const folderUri = String(parsed.folder || '');
          if (folderUri) {
            const decoded = decodeURIComponent(folderUri.replace(/^file:\/+/i, ''));
            const base = path.basename(decoded);
            if (base) label = redactSensitive(base, 48);
          }
        } catch {
          // keep generic label
        }
      }
      hits.push({ updatedAt: st.mtimeMs, title: label });
    } catch {
      continue;
    }
  }

  hits.sort((a, b) => b.updatedAt - a.updatedAt);
  return {
    tool: 'Cursor / Grok Build',
    count: hits.length,
    titles: Array.from(new Set(hits.map((h) => h.title))).slice(0, 5),
  };
}

// ---------------------------------------------------------------------------
// Optional Public GitHub Activity Fetch
// ---------------------------------------------------------------------------

async function fetchPublicGithubActivity(username, cutoffMs) {
  const handle = String(username || '').replace(/^@/, '').trim();
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(handle)) {
    return null;
  }

  const headers = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'DayRecapScanner/1.0',
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }

  async function safeJson(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(url, { headers, signal: controller.signal });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  const [eventsData, reposData] = await Promise.all([
    safeJson(`https://api.github.com/users/${encodeURIComponent(handle)}/events/public?per_page=30`),
    safeJson(`https://api.github.com/users/${encodeURIComponent(handle)}/repos?sort=pushed&per_page=10`),
  ]);

  const events = Array.isArray(eventsData) ? eventsData : [];
  const repos = Array.isArray(reposData) ? reposData : [];

  const inWindowEvents = events.filter((ev) => Date.parse(ev.created_at || '') >= cutoffMs);
  const activeEvents = inWindowEvents.length > 0 ? inWindowEvents : events.slice(0, 12);

  const pushRepos = new Set();
  const commits = [];
  for (const ev of activeEvents) {
    if (ev.repo?.name) pushRepos.add(ev.repo.name);
    if (ev.type === 'PushEvent' && Array.isArray(ev.payload?.commits)) {
      for (const c of ev.payload.commits) {
        commits.push({
          sha: String(c.sha || '').slice(0, 7),
          repo: ev.repo?.name || handle,
          message: redactSensitive(String(c.message || '').split('\n')[0], 96),
          date: ev.created_at || '',
        });
      }
    }
  }

  return {
    handle,
    windowMatched: inWindowEvents.length > 0,
    eventCount: activeEvents.length,
    pushedRepos: Array.from(pushRepos).slice(0, 8),
    recentRepos: repos.slice(0, 6).map((r) => ({
      fullName: r.full_name,
      language: r.language || 'Code',
      pushedAt: r.pushed_at || '',
      stars: r.stargazers_count || 0,
    })),
    commits: commits.slice(0, 12),
  };
}

// ---------------------------------------------------------------------------
// Main Scanner Entrypoint
// ---------------------------------------------------------------------------

export async function scanDailyActivity(options = {}) {
  const hours = Math.max(1, Math.min(24 * 14, Number(options.hours) || 24));
  const nowMs = Date.now();
  const cutoffMs = options.since ? Date.parse(options.since) || nowMs - hours * 3600 * 1000 : nowMs - hours * 3600 * 1000;
  const sinceIso = new Date(cutoffMs).toISOString();
  const cwd = options.cwd || process.cwd();
  const roots =
    Array.isArray(options.roots) && options.roots.length > 0
      ? options.roots.map((r) => path.resolve(cwd, r))
      : getDefaultSearchRoots(cwd);

  const repoDirs = discoverGitRepos(roots, Number(options.maxRepos) || 25);
  const gitRepos = [];
  for (const dir of repoDirs) {
    const info = inspectGitRepo(dir, sinceIso);
    if (info) gitRepos.push(info);
  }
  gitRepos.sort((a, b) => b.commitCount - a.commitCount || String(b.latestAt || '').localeCompare(String(a.latestAt || '')));

  const agentSources = [
    scanAntigravitySessions(cutoffMs),
    scanClaudeCodeSessions(cutoffMs),
    scanCodexSessions(cutoffMs),
    scanCursorSessions(cutoffMs),
  ];
  const totalAgentSessions = agentSources.reduce((sum, s) => sum + s.count, 0);

  const github = options.github ? await fetchPublicGithubActivity(options.github, cutoffMs) : null;

  const totalCommits = gitRepos.reduce((sum, r) => sum + r.commitCount, 0);
  const totalInsertions = gitRepos.reduce((sum, r) => sum + r.insertions, 0);
  const totalDeletions = gitRepos.reduce((sum, r) => sum + r.deletions, 0);

  const highlights = [];
  for (const r of gitRepos.slice(0, 4)) {
    const topMsg = r.commits[0]?.message;
    if (topMsg) {
      highlights.push(`${r.name}: ${topMsg}`);
    }
  }

  return {
    schemaVersion: '1.0',
    scannedAt: new Date(nowMs).toISOString(),
    windowHours: hours,
    since: sinceIso,
    privacy: {
      redactionApplied: true,
      rawPromptsIncluded: false,
      envFilesRead: false,
    },
    summary: {
      localReposActive: gitRepos.length,
      localCommits: totalCommits,
      insertions: totalInsertions,
      deletions: totalDeletions,
      aiSessions: totalAgentSessions,
      githubEvents: github ? github.eventCount : 0,
      highlights,
    },
    git: {
      scannedRepos: repoDirs.length,
      activeRepos: gitRepos,
    },
    agents: {
      totalSessions: totalAgentSessions,
      byTool: agentSources,
    },
    github,
  };
}

function formatHuman(report) {
  const lines = [];
  lines.push('DayRecap Local Activity Scan');
  lines.push('============================');
  lines.push(`Window         : Last ${report.windowHours}h (since ${report.since})`);
  lines.push(`Privacy        : Redaction enabled (zero tokens, env vars, or raw prompts)`);
  lines.push(`Local Git      : ${report.summary.localCommits} commits across ${report.summary.localReposActive} active repos (+${report.summary.insertions} / -${report.summary.deletions})`);
  lines.push(`AI Agents      : ${report.summary.aiSessions} sessions detected`);
  if (report.github) {
    lines.push(`GitHub Public  : @${report.github.handle} (${report.github.eventCount} events, ${report.github.pushedRepos.length} repos)`);
  }

  if (report.git.activeRepos.length > 0) {
    lines.push('');
    lines.push('Active Local Repositories');
    lines.push('-------------------------');
    for (const r of report.git.activeRepos) {
      lines.push(`- ${r.name} [${r.branch}] (${r.commitCount} commits, +${r.insertions}/-${r.deletions})`);
      for (const c of r.commits.slice(0, 4)) {
        lines.push(`    ${c.sha} ${c.message}`);
      }
    }
  }

  const activeTools = report.agents.byTool.filter((t) => t.count > 0);
  if (activeTools.length > 0) {
    lines.push('');
    lines.push('AI Agent Sessions (Metadata Only)');
    lines.push('---------------------------------');
    for (const t of activeTools) {
      const titles = t.titles.length ? ` — ${t.titles.slice(0, 3).join('; ')}` : '';
      lines.push(`- ${t.tool}: ${t.count}${titles}`);
    }
  }

  return lines.join('\n');
}

function parseCliArgs(argv) {
  const opts = { json: false, hours: 24, roots: [], github: '', maxRepos: 25 };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--json') {
      opts.json = true;
    } else if (arg === '--hours' && argv[i + 1]) {
      opts.hours = Number(argv[++i]) || 24;
    } else if (arg === '--since' && argv[i + 1]) {
      opts.since = argv[++i];
    } else if (arg === '--github' && argv[i + 1]) {
      opts.github = argv[++i];
    } else if (arg === '--max-repos' && argv[i + 1]) {
      opts.maxRepos = Number(argv[++i]) || 25;
    } else if (arg === '--roots' && argv[i + 1]) {
      opts.roots = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
    }
  }
  return opts;
}

const isMain =
  Boolean(process.argv[1]) &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const opts = parseCliArgs(process.argv.slice(2));
  scanDailyActivity(opts)
    .then((report) => {
      if (opts.json) {
        process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
      } else {
        process.stdout.write(`${formatHuman(report)}\n`);
      }
    })
    .catch((err) => {
      process.stderr.write(`[dayrecap-scan] Error: ${redactSensitive(err?.message || err)}\n`);
      process.exit(1);
    });
}
