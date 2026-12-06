// Shared 11-app catalog (browser + Node ESM + Cloudflare Workers)

export const APP_PORTS = Object.freeze({
  vibedrop: 4181,
  shiplog: 4182,
  launchcut: 4183,
  prwalk: 4184,
  chalkboard: 4185,
  roastpage: 4186,
  gitwrapped: 4187,
  releasecast: 4188,
  repotour: 4189,
  tldrreel: 4191,
  dayrecap: 4192,
});

export const APP_URLS = Object.freeze({
  vibedrop: 'https://vibedrop.nubs.site',
  shiplog: 'https://shiplog.nubs.site',
  launchcut: 'https://launchcut.nubs.site',
  prwalk: 'https://prwalk.nubs.site',
  chalkboard: 'https://chalkboard.nubs.site',
  roastpage: 'https://roastpage.nubs.site',
  gitwrapped: 'https://gitwrapped.nubs.site',
  releasecast: 'https://releasecast.nubs.site',
  repotour: 'https://repotour.nubs.site',
  tldrreel: 'https://tldrreel.nubs.site',
  dayrecap: 'https://dayrecap.nubs.site',
});

export const HUB_META = Object.freeze({
  siteName: 'Standalone Studio',
  title: 'Standalone Studio — Drop a link or idea. Get a sharp video or app blueprint.',
  description:
    'Standalone video and app blueprint studio powered by real live GitHub, web screenshots, and local rendering.',
  canonicalOrigin: 'http://127.0.0.1:4181',
  themeColor: '#0e0e0e',
});

/**
 * Build pre-filled web AI assistant deeplinks for any generated prompt or spec.
 * Uses verified safe unsent flags (disable_auto_send=1, #no_universal_links, stay_in_browser=true).
 * For full Tier 1 execution & skill-install launchers, use buildAgentLauncher in agent-deeplinks.js.
 * @param {string} prompt
 * @returns {Array<{ id: string, label: string, url: string }>}
 */
export function buildAiDeeplinks(prompt) {
  const safePrompt = String(prompt || '').trim().slice(0, 3200);
  const q = encodeURIComponent(safePrompt);
  return [
    { id: 'claude-code', label: 'Claude Code (Cloud)', url: `https://claude.ai/code/new?q=${q}#no_universal_links` },
    { id: 'antigravity', label: 'Antigravity (Desktop)', url: `antigravity://open?prompt=${q}` },
    { id: 'codex', label: 'Codex (Desktop)', url: `codex://new?prompt=${q}` },
    { id: 'grok-bot', label: 'Grok Bot', url: `https://cursor.com/grok-bot/link/v1/prompt?text=${encodeURIComponent(safePrompt.replace(/[\r\n\t]+/g, ' ').slice(0, 980))}` },
    { id: 'grok-build', label: 'Grok Build (Cursor)', url: `https://cursor.com/link/prompt?text=${q}` },
    { id: 'chatgpt', label: 'ChatGPT Web (Draft)', url: `https://chatgpt.com/?q=${q}&disable_auto_send=1&no_universal_links=1` },
    { id: 'claude', label: 'Claude Web (Draft)', url: `https://claude.ai/new?q=${q}#no_universal_links` },
    { id: 'grok', label: 'Grok Web (Draft)', url: `https://grok.com/?q=${q}&stay_in_browser=true` },
  ];
}

function defineTool(spec) {
  return Object.freeze({
    ...spec,
    port: APP_PORTS[spec.id] || 4180,
    origin: APP_URLS[spec.id] || `http://127.0.0.1:${APP_PORTS[spec.id] || 4180}`,
    buildAiDeeplinks: (prompt) => buildAiDeeplinks(prompt),
  });
}

export const TOOLS = Object.freeze({
  vibedrop: defineTool({
    id: 'vibedrop',
    name: 'VibeDrop',
    shortName: 'VibeDrop',
    skin: 'vibestack',
    category: 'App Blueprint',
    chromeLabel: 'VibeStack Studio',
    tagline: 'Describe any app idea in plain English. Get a bulletproof plan ready to build.',
    placeholder: 'Split dinner bills by snapping a receipt photo',
    inputLabel: 'App idea',
    ctaLabel: 'Build App Blueprint',
    defaultAspect: '16:9',
    options: [
      {
        id: 'scope',
        label: 'Target',
        defaultValue: 'full-stack',
        choices: [
          { value: 'full-stack', label: 'Full-Stack App' },
          { value: 'local-first', label: 'Local-First Web' },
          { value: 'api-service', label: 'Verified API' },
        ],
      },
      {
        id: 'chainVideo',
        label: 'Launch Reel',
        defaultValue: 'yes',
        choices: [
          { value: 'yes', label: 'Include Launch Cut' },
          { value: 'no', label: 'Blueprint Only' },
        ],
      },
    ],
    examples: [
      {
        label: 'Receipt Bill Splitter',
        value: 'Split dinner bills by snapping a receipt photo',
      },
      {
        label: 'Focus Roast Timer',
        value: 'Focus timer that roasts you when you open X',
      },
      {
        label: 'Group Trip Tracker',
        value: 'Group trip planner that actually tracks who owes who',
      },
    ],
    theme: {
      bg: '#0d0d0d',
      surface: '#151517',
      border: '#26262a',
      accent: '#f4f4f5',
      text: '#fafafa',
      muted: '#a1a1aa',
    },
    stealthMeta: {
      siteName: 'VibeStack Studio',
      title: 'VibeDrop — Turn Any Idea Into a Proven App Plan',
      description:
        'Describe an app idea in one sentence and get clear safety rules, core flows, and a verified VibeStack build plan.',
    },
  }),

  shiplog: defineTool({
    id: 'shiplog',
    name: 'ShipLog',
    shortName: 'ShipLog',
    skin: 'github',
    category: 'Team Recap',
    chromeLabel: 'GitHub Dark',
    tagline: 'Paste any GitHub repo. Get a crisp recap video of what actually shipped.',
    placeholder: 'NubsCarson/meatproxy',
    inputLabel: 'GitHub repository',
    ctaLabel: 'Make ShipLog Video',
    defaultAspect: '16:9',
    options: [
      {
        id: 'timeframe',
        label: 'Window',
        defaultValue: '30d',
        choices: [
          { value: '24h', label: '24h' },
          { value: '7d', label: '7d' },
          { value: '14d', label: '14d' },
          { value: '30d', label: '30d' },
        ],
      },
      {
        id: 'tone',
        label: 'Tone',
        defaultValue: 'team-sync',
        choices: [
          { value: 'team-sync', label: 'Team Standup' },
          { value: 'stakeholder', label: 'Executive Brief' },
          { value: 'public', label: 'Build-in-Public' },
        ],
      },
    ],
    examples: [
      { label: 'NubsCarson/meatproxy', value: 'NubsCarson/meatproxy' },
      { label: 'honojs/hono', value: 'honojs/hono' },
      { label: 'oven-sh/bun', value: 'oven-sh/bun' },
    ],
    theme: {
      bg: '#0d1117',
      surface: '#161b22',
      border: '#30363d',
      accent: '#2f81f7',
      text: '#e6edf3',
      muted: '#8b949e',
    },
    stealthMeta: {
      siteName: 'GitHub ShipLog',
      title: 'ShipLog — Plain-English Engineering Recap Video',
      description:
        'Turns live GitHub commits and merged pull requests into a crisp team recap anyone can follow.',
    },
  }),

  launchcut: defineTool({
    id: 'launchcut',
    name: 'LaunchCut',
    shortName: 'LaunchCut',
    skin: 'nle',
    category: 'Product Demo',
    chromeLabel: 'Studio NLE',
    tagline: 'Paste any website link. Get a tight 35-second launch video with live screenshots.',
    placeholder: 'https://meatproxy.help',
    inputLabel: 'Live website URL',
    ctaLabel: 'Cut Launch Video',
    defaultAspect: '16:9',
    options: [
      {
        id: 'pacing',
        label: 'Cut',
        defaultValue: 'crisp',
        choices: [
          { value: 'crisp', label: 'Crisp 35s' },
          { value: 'studio', label: 'Studio 45s' },
          { value: 'social', label: 'Social 25s' },
        ],
      },
      {
        id: 'aspect',
        label: 'Aspect',
        defaultValue: '16:9',
        choices: [
          { value: '16:9', label: '16:9 Landscape' },
          { value: '9:16', label: '9:16 Vertical' },
        ],
      },
    ],
    examples: [
      { label: 'meatproxy.help', value: 'https://meatproxy.help' },
      { label: 'vibestack.fun', value: 'https://vibestack.fun' },
      { label: 'linear.app', value: 'https://linear.app' },
    ],
    theme: {
      bg: '#0e0e0e',
      surface: '#161618',
      border: '#27272a',
      accent: '#e4e4e7',
      text: '#f4f4f5',
      muted: '#a1a1aa',
    },
    stealthMeta: {
      siteName: 'LaunchCut Studio',
      title: 'LaunchCut — 35s Product Launch Video Cut',
      description:
        'Builds a sharp product launch storyboard grounded in real live screenshots, headlines, and calls to action.',
    },
  }),

  prwalk: defineTool({
    id: 'prwalk',
    name: 'PRWalk',
    shortName: 'PRWalk',
    skin: 'github-pr',
    category: 'Code Review',
    chromeLabel: 'GitHub PR',
    tagline: 'Paste a GitHub pull request. See what changed and where to look first.',
    placeholder: 'https://github.com/honojs/hono/pull/5693',
    inputLabel: 'GitHub pull request URL',
    ctaLabel: 'Walk Through PR',
    defaultAspect: '16:9',
    options: [
      {
        id: 'perspective',
        label: 'Perspective',
        defaultValue: 'reviewer',
        choices: [
          { value: 'reviewer', label: 'Reviewer View' },
          { value: 'author', label: 'Author View' },
        ],
      },
      {
        id: 'focus',
        label: 'Focus',
        defaultValue: 'risk',
        choices: [
          { value: 'risk', label: 'Risk Hotspots' },
          { value: 'walkthrough', label: 'Full Diff Tour' },
        ],
      },
    ],
    examples: [
      {
        label: 'honojs/hono #5693',
        value: 'https://github.com/honojs/hono/pull/5693',
      },
      {
        label: 'oven-sh/bun #50061',
        value: 'https://github.com/oven-sh/bun/pull/50061',
      },
      {
        label: 'shadcn-ui/ui #12970',
        value: 'https://github.com/shadcn-ui/ui/pull/12970',
      },
    ],
    theme: {
      bg: '#0d1117',
      surface: '#161b22',
      border: '#30363d',
      accent: '#3fb950',
      text: '#e6edf3',
      muted: '#8b949e',
    },
    stealthMeta: {
      siteName: 'GitHub PR Walkthrough',
      title: 'PRWalk — Plain-English Pull Request Walkthrough',
      description:
        'Explains real GitHub pull requests, biggest changed files, and risk hotspots for both reviewers and authors.',
    },
  }),

  chalkboard: defineTool({
    id: 'chalkboard',
    name: 'Chalkboard',
    shortName: 'Chalkboard',
    skin: 'blackboard',
    category: 'Explainer',
    chromeLabel: 'Visual Blackboard',
    tagline: 'Type any question, concept, or link. Get a crystal-clear visual explanation.',
    placeholder: 'Why airplanes actually stay in the air',
    inputLabel: 'Question, topic, or article URL',
    ctaLabel: 'Explain Visually',
    defaultAspect: '16:9',
    options: [
      {
        id: 'pace',
        label: 'Style',
        defaultValue: '3b1b',
        choices: [
          { value: 'fireship', label: 'Fast 100s' },
          { value: '3b1b', label: 'Visual Intuition' },
          { value: 'eli5', label: 'Plain English' },
          { value: 'deepdive', label: 'Deep Dive' },
        ],
      },
    ],
    examples: [
      {
        label: 'Why Airplanes Fly',
        value: 'Why airplanes actually stay in the air',
      },
      {
        label: 'How GPS Finds You',
        value: 'How GPS finds you within 3 meters',
      },
      {
        label: 'Bitcoin Double-Spend',
        value: 'How Bitcoin stops someone spending the same coin twice',
      },
    ],
    theme: {
      bg: '#0c1017',
      surface: '#131922',
      border: '#253042',
      accent: '#e0b462',
      text: '#f2f4f8',
      muted: '#94a0b2',
    },
    stealthMeta: {
      siteName: 'Chalkboard Explainer',
      title: 'Chalkboard — Visual Explainer for Any Concept',
      description:
        'Turns complex questions, papers, and links into clean step-by-step visual lessons anyone can follow.',
    },
  }),

  roastpage: defineTool({
    id: 'roastpage',
    name: 'RoastPage',
    shortName: 'RoastPage',
    skin: 'devtools',
    category: 'Site Teardown',
    chromeLabel: 'Site Teardown',
    tagline: 'Paste any website link. Get an honest teardown of what works and what loses visitors.',
    placeholder: 'https://meatproxy.help',
    inputLabel: 'Website URL',
    ctaLabel: 'Roast This Page',
    defaultAspect: '16:9',
    options: [
      {
        id: 'spice',
        label: 'Tone',
        defaultValue: 'yc',
        choices: [
          { value: 'constructive', label: 'Constructive' },
          { value: 'yc', label: 'Direct Founder' },
          { value: 'brutal', label: 'Brutal' },
        ],
      },
    ],
    examples: [
      { label: 'meatproxy.help', value: 'https://meatproxy.help' },
      { label: 'craigslist.org', value: 'https://craigslist.org' },
      { label: 'stripe.com', value: 'https://stripe.com' },
    ],
    theme: {
      bg: '#161618',
      surface: '#1e1f22',
      border: '#33353a',
      accent: '#ef6461',
      text: '#f0f0f2',
      muted: '#9a9da6',
    },
    stealthMeta: {
      siteName: 'RoastPage Audit',
      title: 'RoastPage — Honest Website & Copy Teardown',
      description:
        'Captures a live screenshot and audits headline clarity, fluff words, button friction, and page weight.',
    },
  }),

  gitwrapped: defineTool({
    id: 'gitwrapped',
    name: 'GitWrapped',
    shortName: 'GitWrapped',
    skin: 'receipt',
    category: 'Commit Receipt',
    chromeLabel: 'Thermal Receipt',
    tagline: 'Type any GitHub username or repo. Print a savage receipt of their coding habits.',
    placeholder: 'NubsCarson',
    inputLabel: 'GitHub username or owner/repo',
    ctaLabel: 'Print Receipt',
    defaultAspect: '9:16',
    options: [
      {
        id: 'tone',
        label: 'Edition',
        defaultValue: 'savage',
        choices: [
          { value: 'savage', label: 'Savage' },
          { value: 'hype', label: 'Hype' },
        ],
      },
    ],
    examples: [
      { label: 'NubsCarson', value: 'NubsCarson' },
      { label: 'torvalds', value: 'torvalds' },
      { label: 'antirez', value: 'antirez' },
    ],
    theme: {
      bg: '#0a0a0a',
      surface: '#141414',
      border: '#2a2a2a',
      accent: '#f5f5f5',
      text: '#fafafa',
      muted: '#a3a3a3',
    },
    stealthMeta: {
      siteName: 'GitWrapped Receipt',
      title: 'GitWrapped — Printable GitHub Habit Receipt',
      description:
        'Live GitHub coding clock, late-night push audit, favorite languages, and shareable thermal receipt.',
    },
  }),

  releasecast: defineTool({
    id: 'releasecast',
    name: 'ReleaseCast',
    shortName: 'ReleaseCast',
    skin: 'linear',
    category: 'Release Video',
    chromeLabel: 'Release Broadcast',
    tagline: 'Paste a repo or release tag. Turn messy changelogs into a clean update video.',
    placeholder: 'oven-sh/bun',
    inputLabel: 'GitHub repo or release tag URL',
    ctaLabel: 'Build Release Video',
    defaultAspect: '16:9',
    options: [
      {
        id: 'audience',
        label: 'Audience',
        defaultValue: 'customer',
        choices: [
          { value: 'customer', label: 'Customers' },
          { value: 'developer', label: 'Developers' },
          { value: 'executive', label: 'Leadership' },
        ],
      },
    ],
    examples: [
      { label: 'oven-sh/bun', value: 'oven-sh/bun' },
      { label: 'honojs/hono', value: 'honojs/hono' },
      { label: 'NubsCarson/meatproxy', value: 'NubsCarson/meatproxy' },
    ],
    theme: {
      bg: '#0c0d0f',
      surface: '#14161a',
      border: '#252930',
      accent: '#45b880',
      text: '#f3f5f7',
      muted: '#939aa6',
    },
    stealthMeta: {
      siteName: 'ReleaseCast Changelog',
      title: 'ReleaseCast — Turn GitHub Releases Into Update Videos',
      description:
        'Translates raw GitHub releases, tags, and commits into clear What is New, Faster, and Fixed scenes.',
    },
  }),

  repotour: defineTool({
    id: 'repotour',
    name: 'RepoTour',
    shortName: 'RepoTour',
    skin: 'vscode',
    category: 'Codebase Tour',
    chromeLabel: 'Codebase Map',
    tagline: 'Paste any GitHub repo. See the 5 files that actually matter first.',
    placeholder: 'NubsCarson/meatproxy',
    inputLabel: 'GitHub repository',
    ctaLabel: 'Map This Repo',
    defaultAspect: '16:9',
    options: [
      {
        id: 'lens',
        label: 'Tour Lens',
        defaultValue: 'onboarding',
        choices: [
          { value: 'onboarding', label: 'Read These 5 First' },
          { value: 'architecture', label: 'Big Picture Map' },
          { value: 'contributor', label: 'First Contribution' },
        ],
      },
    ],
    examples: [
      { label: 'NubsCarson/meatproxy', value: 'NubsCarson/meatproxy' },
      { label: 'honojs/hono', value: 'honojs/hono' },
      { label: 'shadcn-ui/ui', value: 'shadcn-ui/ui' },
    ],
    theme: {
      bg: '#181818',
      surface: '#1f1f1f',
      border: '#2d2d2d',
      accent: '#3794ff',
      text: '#d4d4d4',
      muted: '#8c8c8c',
    },
    stealthMeta: {
      siteName: 'RepoTour Map',
      title: 'RepoTour — 3-Minute Codebase Walkthrough',
      description:
        'Maps any real GitHub repo into its 5 starting files, big-picture layers, and how to boot it locally.',
    },
  }),

  tldrreel: defineTool({
    id: 'tldrreel',
    name: 'TLDRReel',
    shortName: 'TLDRReel',
    skin: 'reel',
    category: 'Quick Summary',
    chromeLabel: '9:16 Summary Reel',
    tagline: 'Drop any link, paper, or wall of text. Get the whole point in a crisp 45-second reel.',
    placeholder: 'https://meatproxy.help',
    inputLabel: 'Link, arXiv paper, or pasted text',
    ctaLabel: 'Cut Summary Reel',
    defaultAspect: '9:16',
    options: [
      {
        id: 'aspect',
        label: 'Frame',
        defaultValue: '9:16',
        choices: [
          { value: '9:16', label: '9:16 Vertical' },
          { value: '16:9', label: '16:9 Landscape' },
        ],
      },
      {
        id: 'beats',
        label: 'Length',
        defaultValue: '6',
        choices: [
          { value: '6', label: '6 Beats (45s)' },
          { value: '8', label: '8 Beats (60s)' },
        ],
      },
    ],
    examples: [
      { label: 'meatproxy.help', value: 'https://meatproxy.help' },
      { label: 'vibestack.fun/SKILL.md', value: 'https://vibestack.fun/SKILL.md' },
      { label: 'Attention Is All You Need', value: 'https://arxiv.org/abs/1706.03762' },
    ],
    theme: {
      bg: '#09090b',
      surface: '#131316',
      border: '#27272a',
      accent: '#e4e4e7',
      text: '#fafafa',
      muted: '#a1a1aa',
    },
    stealthMeta: {
      siteName: 'TLDRReel Studio',
      title: 'TLDRReel — 45-Second Visual Summary Reel',
      description:
        'Distills websites, docs, research papers, and threads into tight spoken beats with real site visuals.',
    },
  }),

  dayrecap: defineTool({
    id: 'dayrecap',
    name: 'DayRecap',
    shortName: 'DayRecap',
    skin: 'dayrecap',
    category: 'Daily Recap',
    chromeLabel: 'Editorial Timeline',
    tagline:
      "What I did today — turn today's commits, GitHub pushes, and AI agent sessions into a 45s daily recap reel.",
    placeholder: 'NubsCarson',
    inputLabel: 'GitHub handle or daily notes',
    ctaLabel: 'Cut DayRecap Reel',
    defaultAspect: '16:9',
    options: [
      {
        id: 'window',
        label: 'Window',
        defaultValue: '24h',
        choices: [
          { value: '24h', label: 'Today (24h)' },
          { value: '48h', label: 'Last 48h' },
          { value: '7d', label: 'This Week' },
        ],
      },
      {
        id: 'aspect',
        label: 'Frame',
        defaultValue: '16:9',
        choices: [
          { value: '16:9', label: '16:9 Landscape' },
          { value: '9:16', label: '9:16 Vertical' },
        ],
      },
      {
        id: 'tone',
        label: 'Tone',
        defaultValue: 'standup',
        choices: [
          { value: 'standup', label: 'Standup Brief' },
          { value: 'public', label: 'Build-in-Public' },
          { value: 'founder', label: 'Founder Log' },
        ],
      },
    ],
    examples: [
      { label: 'NubsCarson', value: 'NubsCarson' },
      { label: 'torvalds', value: 'torvalds' },
      {
        label: 'Daily Work Notes',
        value:
          'Shipped Workers AI Aura-2 voice endpoint, fixed 4 screenshot cache bugs, ran 3 Antigravity agent sessions, and deployed 2 repos before 6pm.',
      },
    ],
    theme: {
      bg: '#0c0d10',
      surface: '#14161b',
      border: '#272a33',
      accent: '#f59e0b',
      text: '#f5f6f8',
      muted: '#949aa8',
    },
    stealthMeta: {
      siteName: 'DayRecap Studio',
      title: 'DayRecap — 45s Daily Developer Recap Reel',
      description:
        "Turn today's commits, GitHub pushes, and local AI agent sessions into a sharp 45-second daily recap reel.",
    },
  }),
});

export const TOOL_IDS = Object.freeze(Object.keys(TOOLS));
export const TOOL_LIST = Object.freeze(TOOL_IDS.map((id) => TOOLS[id]));

/**
 * Resolve a tool definition by slug.
 * @param {string} id
 */
export function getTool(id) {
  const key = String(id || '').trim().toLowerCase();
  return TOOLS[key] || null;
}

/**
 * Return default option values for a tool merged with caller overrides.
 * @param {string} toolId
 * @param {Record<string, string>} [overrides]
 */
export function normalizeOptions(toolId, overrides = {}) {
  const tool = getTool(toolId);
  if (!tool) return {};
  const result = {};
  for (const opt of tool.options || []) {
    const allowed = new Set(opt.choices.map((c) => c.value));
    const candidate = overrides && typeof overrides[opt.id] === 'string'
      ? overrides[opt.id]
      : opt.defaultValue;
    result[opt.id] = allowed.has(candidate) ? candidate : opt.defaultValue;
  }
  return result;
}

/**
 * Return the default local dev port for an app slug.
 * @param {string} id
 */
export function getAppPort(id) {
  const key = String(id || '').trim().toLowerCase();
  return APP_PORTS[key] || 4180;
}

/**
 * Return standalone OG/head metadata for a single app slug.
 * @param {string} id
 */
export function getAppMeta(id) {
  const tool = getTool(id);
  if (!tool) return null;
  return {
    id: tool.id,
    name: tool.name,
    shortName: tool.shortName,
    siteName: tool.stealthMeta?.siteName || tool.name,
    title: tool.stealthMeta?.title || `${tool.name} — ${tool.tagline}`,
    description: tool.stealthMeta?.description || tool.tagline,
    tagline: tool.tagline,
    themeColor: tool.theme?.bg || '#0e0e0e',
    port: tool.port,
    skin: tool.skin,
  };
}

/**
 * Auto-detect the best app for a pasted URL, repo, handle, or idea.
 * @param {string} rawInput
 * @returns {string}
 */
export function detectToolForInput(rawInput) {
  const s = String(rawInput || '').trim();
  if (!s) return 'vibedrop';

  // Explicit DayRecap triggers ("today", "dayrecap", "daily", daily work recaps)
  if (
    /^(today|dayrecap|daily|recap|standup)\b/i.test(s) ||
    /\b(what i did today|daily recap|today'?s commits|day recap|agent sessions?)\b/i.test(s)
  ) {
    return 'dayrecap';
  }
  // GitHub PR URL
  if (/^https?:\/\/(www\.)?github\.com\/[^/\s]+\/[^/\s]+\/pull\/\d+/i.test(s)) {
    return 'prwalk';
  }
  // GitHub release / tag URL
  if (/^https?:\/\/(www\.)?github\.com\/[^/\s]+\/[^/\s]+\/releases/i.test(s)) {
    return 'releasecast';
  }
  // GitHub repo URL or owner/repo shorthand
  if (
    /^https?:\/\/(www\.)?github\.com\/[^/\s]+\/[^/\s]+/i.test(s) ||
    /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(s)
  ) {
    return 'shiplog';
  }
  // arXiv URL or bare ID
  if (/arxiv\.org\/(abs|pdf)\//i.test(s) || /^(arxiv:)?\d{4}\.\d{4,5}(v\d+)?$/i.test(s)) {
    return 'tldrreel';
  }
  // Solana base58 pubkey (32-44 chars) or tx signature (80-90 chars)
  if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s) || /^[1-9A-HJ-NP-Za-km-z]{80,90}$/.test(s)) {
    return 'tldrreel';
  }
  // Markdown, docs, or article URL
  if (/^https?:\/\//i.test(s)) {
    if (/\.md($|\?)|\/(docs|blog|posts|articles|papers|wiki)\b/i.test(s)) {
      return 'tldrreel';
    }
    return 'launchcut';
  }
  // Explicit @username mention -> DayRecap daily push recap
  if (/^@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(s)) {
    return 'dayrecap';
  }
  // Bare GitHub handle (e.g., NubsCarson) -> GitWrapped receipt
  if (/^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/.test(s)) {
    return 'gitwrapped';
  }
  // Standalone daily notes (multiline, bullets, or past-tense shipped notes)
  if (
    s.includes('\n') ||
    /^\s*[-*]\s+/m.test(s) ||
    /^(shipped|pushed|merged|fixed|finished|wrapped|deployed|completed)\b/i.test(s) ||
    /\b(commits?|pushes|merged prs?|pull requests?)\b/i.test(s)
  ) {
    return 'dayrecap';
  }
  // Concept / explainer question
  if (/^(how|why|what|explain|compare|walk through)\b|\bvs\.?\b/i.test(s)) {
    return 'chalkboard';
  }
  return 'vibedrop';
}
