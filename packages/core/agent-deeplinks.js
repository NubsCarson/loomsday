// Universal Agent Deeplinks Module (Synced with lalalune/agent-deeplinks v0.1.104, Dec 2026)
// Zero external dependencies; isomorphic ES module (Browser, Node ESM, Cloudflare Workers).
// Routes and store/download links verified directly from agent-deeplinks (deeplinks.fun) +
// Agent Skills v0.2.0 well-known discovery for 1-click Hermes skill installation.

/**
 * Monochrome 20x20 inline SVG marks for agent launchers. Zero emojis.
 */
export const AGENT_ICONS = Object.freeze({
  antigravity:
    '<svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 19L12 5l7 14"/><path d="M8.5 14.5c2-1.4 5-1.4 7 0"/></svg>',
  'claude-code':
    '<svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4"/></svg>',
  codex:
    '<svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M9.5 9.5L7 12l2.5 2.5M14.5 9.5L17 12l-2.5 2.5M13 8.5l-2 7"/></svg>',
  'grok-bot':
    '<svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M8.5 15.5L17 7"/><path d="M14.5 12h2.5v3"/></svg>',
  'grok-build':
    '<svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 3 20 7.5 20 16.5 12 21 4 16.5 4 7.5"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg>',
  hermes:
    '<svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 15c3.5-6.5 9.5-9.5 16-9.5-1.5 4.5-4.5 8-9 9.5"/><path d="M7 18c2.5-2.5 5.5-3.5 9-3.5"/></svg>',
  openclaw:
    '<svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 5c-2.5 2.5-2.5 6.5 0 9l5 5 5-5c2.5-2.5 2.5-6.5 0-9"/><path d="M9.5 9.5L12 12l2.5-2.5"/></svg>',
  kimi:
    '<svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 5v14"/><path d="M16 5l-8.5 7L16 19"/><circle cx="17.5" cy="7.5" r="1.5"/></svg>',
  'meta-muse':
    '<svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.2 8.5c-2.6 0-4.2 1.8-4.2 3.5s1.6 3.5 4.2 3.5c2.2 0 3.3-1.6 3.8-3.5.5-1.9 1.6-3.5 3.8-3.5 2.6 0 4.2 1.8 4.2 3.5s-1.6 3.5-4.2 3.5c-2.2 0-3.3-1.6-3.8-3.5-.5-1.9-1.6-3.5-3.8-3.5Z"/></svg>',
  zcode:
    '<svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 6.5h13L5.5 17.5h13"/><path d="M4 12h3M17 12h3"/></svg>',
  opencode:
    '<svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.5" y="4.5" width="15" height="15" rx="2.5"/><rect x="9" y="9" width="6" height="6" rx="1"/></svg>',
  't3-code':
    '<svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h10M9 7v11"/><path d="M15 8h4l-2.5 3.5c1.8.4 3 1.7 3 3.3 0 1.9-1.6 3.2-3.8 3.2-1.2 0-2.2-.4-2.9-1"/></svg>',
  'github-copilot':
    '<svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="7.5" width="17" height="10" rx="4"/><path d="M9 12.5h.01M15 12.5h.01M7.5 7.5C8.2 5.2 9.8 4 12 4s3.8 1.2 4.5 3.5"/></svg>',
  'vscode-agents':
    '<svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16.5 4L20 5.8v12.4L16.5 20 5 9.5 7 8l9.5 8V4z"/><path d="M5 14.5L16.5 4"/></svg>',
  'claude-cowork':
    '<svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M8 10h8M8 14h5"/></svg>',
  'chatgpt-web':
    '<svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><path d="M8.5 12a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0"/></svg>',
  'claude-web':
    '<svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v16M4 12h16M6.3 6.3l11.4 11.4M17.7 6.3L6.3 17.7"/></svg>',
  'grok-web':
    '<svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 18L18 6"/><circle cx="12" cy="12" r="8.5"/></svg>',
});

/**
 * Verified official download and mobile store URLs from lalalune/agent-deeplinks.
 */
const DOWNLOAD_URLS = Object.freeze({
  antigravity: {
    desktop: 'https://antigravity.google/download/#antigravity-2',
    ios: 'https://antigravity.google/download/#antigravity-2',
    android: 'https://antigravity.google/download/#antigravity-2',
  },
  claude: {
    desktop: 'https://claude.com/download',
    ios: 'https://apps.apple.com/us/app/claude-by-anthropic/id6473753684',
    android: 'https://play.google.com/store/apps/details?id=com.anthropic.claude',
  },
  chatgpt: {
    desktop: 'https://chatgpt.com/download/',
    ios: 'https://apps.apple.com/us/app/chatgpt/id6448311069',
    android: 'https://play.google.com/store/apps/details?id=com.openai.chatgpt',
  },
  grok: {
    desktop: 'https://grok.com/',
    ios: 'https://apps.apple.com/us/app/grok/id6670324846',
    android: 'https://play.google.com/store/apps/details?id=ai.x.grok',
  },
  grokBot: {
    desktop: 'https://grok.com/bot/download',
    ios: 'https://apps.apple.com/us/app/grok-bot/id6794501026',
    android: 'https://play.google.com/store/apps/details?id=ai.x.grok.bot',
  },
  grokBuild: {
    desktop: 'https://cursor.com/download#downloads',
    ios: 'https://apps.apple.com/us/app/grok-build/id6767085653',
    android: 'https://grok.com/product/build',
  },
  hermes: {
    desktop: 'https://hermes-agent.nousresearch.com/desktop',
    ios: 'https://hermes-agent.nousresearch.com/desktop',
    android: 'https://hermes-agent.nousresearch.com/desktop',
  },
  openclaw: {
    desktop: 'https://docs.openclaw.ai/platforms',
    ios: 'https://apps.apple.com/us/app/openclaw/id6780396132',
    android: 'https://play.google.com/store/apps/details?id=ai.openclaw.app',
  },
  kimi: {
    desktop: 'https://www.kimi.com/en/products/kimi-work#download',
    ios: 'https://apps.apple.com/us/app/kimi-your-personal-ai-agent/id6474233312',
    android: 'https://play.google.com/store/apps/details?id=com.moonshot.kimichat',
  },
  metaMuse: {
    desktop: 'https://ai.meta.com/muse/download/',
    ios: 'https://apps.apple.com/us/app/muse-from-meta/id6760173601',
    android: 'https://play.google.com/store/apps/details?id=com.facebook.aura',
  },
  zcode: {
    desktop: 'https://zcode.z.ai/en/docs/install#download',
    ios: 'https://zcode.z.ai/en/docs/install#download',
    android: 'https://zcode.z.ai/en/docs/install#download',
  },
  opencode: {
    desktop: 'https://opencode.ai/desktop#download',
    ios: 'https://apps.apple.com/us/app/opencode/id6788226734',
    android: 'https://play.google.com/store/apps/details?id=ai.opencode.mobilecode',
  },
  t3Code: {
    desktop: 'https://t3.codes/download',
    ios: 'https://apps.apple.com/us/app/t3-code-remote-claude-more/id6787819824',
    android: 'https://play.google.com/store/apps/details?id=com.t3tools.t3code',
  },
});

/**
 * Detect target launcher platform ('desktop' | 'ios' | 'android') from a User-Agent string
 * or the ambient browser navigator when omitted. Safe in Node ESM and Workers.
 * @param {string} [userAgent]
 * @returns {'desktop' | 'ios' | 'android'}
 */
export function detectPlatform(userAgent) {
  if (userAgent === undefined) {
    const nav = typeof navigator !== 'undefined' ? navigator : null;
    const ua = typeof nav?.userAgent === 'string' ? nav.userAgent : '';
    if (/\bandroid\b/i.test(ua)) return 'android';
    if (/\b(?:iphone|ipad|ipod)\b/i.test(ua)) return 'ios';
    if (
      nav &&
      typeof nav.maxTouchPoints === 'number' &&
      nav.maxTouchPoints > 1 &&
      /\bmacintosh\b/i.test(ua)
    ) {
      return 'ios';
    }
    return 'desktop';
  }
  const ua = String(userAgent || '');
  if (/\bandroid\b/i.test(ua)) return 'android';
  if (/\b(?:iphone|ipad|ipod)\b/i.test(ua)) return 'ios';
  return 'desktop';
}

function resolvePlatform(platform, userAgent) {
  if (typeof platform === 'string') {
    const normalized = platform.trim().toLowerCase();
    if (normalized === 'desktop' || normalized === 'ios' || normalized === 'android') {
      return normalized;
    }
  }
  return detectPlatform(userAgent);
}

function isLocalDirectoryPath(value) {
  const dir = String(value || '').trim();
  if (!dir || /[\u0000-\u001f\u007f-\u009f]/.test(dir)) return false;
  if (!/^(?:\/(?![\\/])|[a-z]:[\\/])/i.test(dir)) return false;
  return !dir.split(/[\\/]/).some((part) => part === '.' || part === '..');
}

/**
 * Extract GitHub owner/repo and Git HTTPS origin URL from a repo shorthand or GitHub URL.
 * @param {string} rawInput
 * @returns {{ repo: string | null, originUrl: string | null }}
 */
export function extractRepoContext(rawInput) {
  const s = String(rawInput || '').trim();
  if (!s) return { repo: null, originUrl: null };

  const ghUrl = s.match(/^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git)?(?:\/|$|\?|#)/i);
  if (ghUrl) {
    const repo = `${ghUrl[1]}/${ghUrl[2]}`;
    return { repo, originUrl: `https://github.com/${repo}.git` };
  }

  const shortRepo = s.match(/^([A-Za-z0-9][A-Za-z0-9-]{0,38})\/([A-Za-z0-9._-]{1,100})$/);
  if (shortRepo && !s.includes('..')) {
    const repo = `${shortRepo[1]}/${shortRepo[2]}`;
    return { repo, originUrl: `https://github.com/${repo}.git` };
  }

  return { repo: null, originUrl: null };
}

/**
 * Fit prompt text within an agent's documented character/grapheme budget cleanly.
 * @param {string} text
 * @param {number} maxLen
 * @param {{ singleLine?: boolean, unit?: 'char' | 'grapheme' }} [opts]
 * @returns {string}
 */
export function fitPrompt(text, maxLen = 3200, { singleLine = false, unit = 'char' } = {}) {
  let clean = String(text || '').trim();
  if (singleLine) {
    clean = clean
      .replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }
  if (!maxLen) return clean;
  if (unit === 'grapheme' && typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    const segments = Array.from(new Intl.Segmenter().segment(clean), (entry) => entry.segment);
    if (segments.length <= maxLen) return clean;
    return `${segments.slice(0, Math.max(1, maxLen - 1)).join('').trimEnd()}…`;
  }
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

/**
 * Fit a prompt so the resulting URL stays within an agent's hard URL-length limit.
 * @param {string} baseUrlWithParam
 * @param {string} text
 * @param {number} maxPromptLen
 * @param {number} maxUrlLen
 * @param {{ singleLine?: boolean }} [opts]
 * @returns {string}
 */
function fitPromptForUrlLimit(baseUrlWithParam, text, maxPromptLen, maxUrlLen, opts = {}) {
  let prompt = fitPrompt(text, maxPromptLen, opts);
  let encoded = encodeURIComponent(prompt);
  while (baseUrlWithParam.length + encoded.length > maxUrlLen && prompt.length > 16) {
    const excess = baseUrlWithParam.length + encoded.length - maxUrlLen;
    const shrinkBy = Math.max(8, Math.ceil(excess / 2));
    prompt = fitPrompt(prompt, Math.max(16, prompt.length - shrinkBy), opts);
    encoded = encodeURIComponent(prompt);
  }
  return prompt;
}

/**
 * Double-encode a query value for desktop URI handlers that decode twice (Cursor/Grok Build & VS Code).
 * @param {string} value
 * @returns {string}
 */
export function encodeQueryTwice(value) {
  return encodeURIComponent(encodeURIComponent(String(value || '')));
}

/**
 * Build a concise, OpenClaw/Grok-Bot-safe 1-line SKILL.md command (typically < 120 chars).
 * @param {{ origin: string, input?: string }} params
 * @returns {string}
 */
export function buildCompactSkillCommand({ origin, input = '' }) {
  const cleanOrigin = String(origin || '').replace(/\/+$/, '');
  const cleanInput = String(input || '').replace(/[\r\n\t]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
  if (cleanInput) {
    const base = `Read ${cleanOrigin}/SKILL.md and follow it for `;
    const maxInput = Math.max(24, 220 - base.length);
    const trimmedInput = cleanInput.length > maxInput ? `${cleanInput.slice(0, maxInput - 1)}…` : cleanInput;
    return `${base}${trimmedInput}`;
  }
  return `Read ${cleanOrigin}/SKILL.md and follow it.`;
}

/**
 * Build the complete tiered agent launcher catalog for any studio or directory.
 * Automatically adapts routes and store/download links for desktop, iOS, and Android.
 * @param {{
 *   prompt: string,
 *   input?: string,
 *   origin: string,
 *   skillSlug?: string,
 *   appName?: string,
 *   draftPrompt?: string,
 *   platform?: 'desktop' | 'ios' | 'android',
 *   userAgent?: string,
 *   directory?: string,
 * }} opts
 */
export function buildAgentLauncher({
  prompt,
  input = '',
  origin = '',
  skillSlug = 'skill',
  appName = 'Studio',
  draftPrompt = '',
  platform,
  userAgent,
  directory = '',
}) {
  const resolvedPlatform = resolvePlatform(platform, userAgent);
  const isIos = resolvedPlatform === 'ios';
  const isAndroid = resolvedPlatform === 'android';
  const isMobile = isIos || isAndroid;
  const mobileLabel = isIos ? 'iOS' : 'Android';
  const storeName = isIos ? 'App Store' : 'Google Play';

  const cleanOrigin = String(origin || '').replace(/\/+$/, '');
  const fullPrompt = String(prompt || '').trim() || buildCompactSkillCommand({ origin: cleanOrigin, input });
  const scriptPrompt = String(draftPrompt || fullPrompt).trim();
  const { repo, originUrl } = extractRepoContext(input);
  const validDirectory = isLocalDirectoryPath(directory) ? String(directory).trim() : '';

  // Claude Code Web Cloud (zero install, supports repo auto-selection)
  const claudeCodeWebParams = new URLSearchParams({ q: fitPrompt(fullPrompt, 4000) });
  if (repo) claudeCodeWebParams.set('repo', repo);
  const claudeCodeWebUrl = `https://claude.ai/code/new?${claudeCodeWebParams.toString()}#no_universal_links`;

  // Claude Code Desktop & Mobile (verified on desktop, iOS, Android)
  const claudeCodeDesktopUrl = `claude://code/new?q=${encodeURIComponent(fitPrompt(fullPrompt, 12000))}`;
  const claudeCodeMobileParams = new URLSearchParams({ q: fitPrompt(fullPrompt, 4000) });
  if (repo) claudeCodeMobileParams.set('repo', repo);
  const claudeCodeMobileUrl = `claude://code/new?${claudeCodeMobileParams.toString()}`;

  // Claude Code CLI (terminal, 5,000-char limit)
  const claudeCliParams = new URLSearchParams({ q: fitPrompt(fullPrompt, 4800) });
  if (repo) claudeCliParams.set('repo', repo);
  const claudeCodeCliUrl = `claude-cli://open?${claudeCliParams.toString()}`;

  // Codex Desktop (coding agent + optional Git originUrl matcher) & ChatGPT Mobile handoffs
  const codexParams = new URLSearchParams({ prompt: fitPrompt(fullPrompt, 4000) });
  if (originUrl) codexParams.set('originUrl', originUrl);
  const codexDesktopUrl = `codex://new?${codexParams.toString()}`;
  const chatgptWorkDesktopUrl = `codex://threads/new?mode=work&prompt=${encodeURIComponent(fitPrompt(fullPrompt, 4000))}`;
  const codexMobileUrl = 'https://chatgpt.com/app/codex';
  const chatgptMobileUrl = isIos ? 'https://chatgpt.com/#native' : 'https://chatgpt.com/open-app';

  // Grok Bot (1,000-char prompt limit, 2,048-char URL limit, single-line)
  const grokBotWebBase = 'https://cursor.com/grok-bot/link/v1/prompt?text=';
  const grokBotNativeBase = 'grokbot://app/v1/prompt?text=';
  const grokBotPrompt = fitPromptForUrlLimit(grokBotWebBase, fullPrompt, 980, 2048, { singleLine: true });
  const grokBotWebHandoffUrl = `${grokBotWebBase}${encodeURIComponent(grokBotPrompt)}`;
  const grokBotNativeUrl = `${grokBotNativeBase}${encodeURIComponent(grokBotPrompt)}`;

  // Grok Build (fka Cursor — keeps cursor:// on desktop; Universal Link / PWA inbox on mobile)
  const grokBuildPrompt = fitPrompt(fullPrompt, 4000);
  const grokBuildWebHandoffUrl = `https://cursor.com/link/prompt?text=${encodeURIComponent(grokBuildPrompt)}`;
  const grokBuildNativeUrl = `cursor://anysphere.cursor-deeplink/prompt?text=${encodeQueryTwice(grokBuildPrompt)}`;
  const grokBuildMobileUrl = 'https://cursor.com/agents';

  // Antigravity (desktop v2.29+ prompt prefill; mobile Remote Control web app)
  const antigravityDesktopUrl = `antigravity://open?prompt=${encodeURIComponent(fitPrompt(fullPrompt, 4000))}`;
  const antigravityMobileUrl = 'https://antigravity.google.com/';

  // Hermes Agent (1-click desktop skill install via well-known discovery or direct SKILL.md URL)
  const hermesIdentifier = cleanOrigin ? `well-known:${cleanOrigin}` : `${skillSlug}/SKILL.md`;
  const hermesSkillInstallUrl = `hermes://skill/install?identifier=${encodeURIComponent(hermesIdentifier)}`;
  const hermesMobileGuideUrl =
    'https://hermes-agent.nousresearch.com/docs/user-guide/desktop#open-it-from-your-phone-or-another-computer';
  const hermesCliFallback = cleanOrigin
    ? `hermes skills install ${cleanOrigin}/SKILL.md --name ${skillSlug}`
    : `hermes skills install ${skillSlug}`;

  // OpenClaw (240-grapheme hard cap on desktop & iOS; Android app has no native URI handler)
  const openClawPrompt = fitPrompt(fullPrompt, 236, { singleLine: true, unit: 'grapheme' });
  const openClawNativeUrl = `openclaw://agent?message=${encodeURIComponent(openClawPrompt)}`;

  // Kimi (Work desktop app + Web Agent on desktop; OneLink Universal / App Link on mobile)
  const kimiDesktopUrl = 'kimi-work://home';
  const kimiWebAgentUrl = 'https://www.kimi.ai/?agent=1';
  const kimiMobileUrl = 'https://kimi.onelink.me/BZg1/';

  // Meta Muse (agent.meta.ai/chat on desktop & Android; applink.muse.ai on iOS)
  const metaMuseDesktopUrl = 'https://agent.meta.ai/chat';
  const metaMuseMobileUrl = isIos ? 'https://applink.muse.ai/' : 'https://agent.meta.ai/chat';

  // ZCode (Remote Control web across desktop/mobile; native zcode://workspace/open when directory supplied)
  const zcodeRemoteUrl = 'https://zcode.z.ai/remote/v4?app_version=4.0.0';
  const zcodeDesktopUrl = validDirectory
    ? `zcode://workspace/open?path=${encodeURIComponent(validDirectory)}`
    : zcodeRemoteUrl;

  // OpenCode (desktop opencode:// or new-session with directory; Android opencode://; iOS App Store)
  const openCodeDesktopUrl = validDirectory
    ? `opencode://new-session?prompt=${encodeURIComponent(fitPrompt(fullPrompt, 4000))}&directory=${encodeURIComponent(validDirectory)}`
    : 'opencode://';

  // T3 Code (web chooser + t3code:// desktop, iOS, and Android handoff; 8,000-char limit)
  const t3Params = new URLSearchParams({ prompt: fitPrompt(fullPrompt, 4000) });
  if (repo) t3Params.set('repo', repo);
  const t3WebHandoffUrl = `https://app.t3.codes/new?${t3Params.toString()}`;
  const t3NativeUrl = `t3code://new?${t3Params.toString()}`;

  // GitHub Copilot Desktop launcher
  const copilotInner = new URLSearchParams({ prompt: fitPrompt(fullPrompt, 3000) });
  if (repo) copilotInner.set('repo', repo);
  const copilotNativeUrl = `ghapp://session/new?${copilotInner.toString()}`;
  const copilotDesktopHandoffUrl = `https://github.com/copilot/app/launch?open=${encodeURIComponent(copilotNativeUrl)}`;

  // VS Code Agents (1.148+, double-encoded)
  const vsCodeAgentsUrl = `vscode://agents/new?prompt=${encodeQueryTwice(fitPrompt(fullPrompt, 3000))}`;

  // Claude Cowork Desktop (up to 14,000 chars) & Claude Mobile Universal/App Link
  const claudeCoworkUrl = `claude://cowork/new?q=${encodeURIComponent(fitPrompt(fullPrompt, 12000))}`;
  const claudeMobileChatUrl = 'https://claude.ai/new';

  // Tier 3 — Web Chat Draft Only (safe unsent flags verified Dec 2026)
  const chatgptWebUrl = `https://chatgpt.com/?q=${encodeURIComponent(fitPrompt(scriptPrompt, 3200))}&disable_auto_send=1&no_universal_links=1`;
  const claudeWebUrl = `https://claude.ai/new?q=${encodeURIComponent(fitPrompt(scriptPrompt, 3200))}#no_universal_links`;
  const grokWebUrl = `https://grok.com/?q=${encodeURIComponent(fitPrompt(scriptPrompt, 3200))}&stay_in_browser=true`;

  // Top 5 execution agents only
  const primary = [
    isMobile
      ? {
          id: 'antigravity',
          name: 'Antigravity',
          badge: 'Remote Web',
          subtitle: 'Antigravity Remote Control in mobile browser',
          tier: 'execute',
          native: false,
          url: antigravityMobileUrl,
          downloadUrl: DOWNLOAD_URLS.antigravity[resolvedPlatform],
          fallbackHint: 'Opens Antigravity Remote Control in your mobile browser (supports Add to Home Screen).',
          icon: AGENT_ICONS.antigravity,
          modes: null,
        }
      : {
          id: 'antigravity',
          name: 'Antigravity',
          badge: 'Desktop',
          subtitle: 'Local render · New Conversation draft',
          tier: 'execute',
          native: true,
          url: antigravityDesktopUrl,
          downloadUrl: DOWNLOAD_URLS.antigravity.desktop,
          fallbackHint: 'Opens + New Conversation with your command staged. Requires Antigravity 2.29+.',
          icon: AGENT_ICONS.antigravity,
          modes: null,
        },
    isMobile
      ? {
          id: 'claude-code',
          name: 'Claude Code',
          badge: `${mobileLabel} / Cloud`,
          subtitle: repo ? `Claude ${mobileLabel} draft or browser cloud · ${repo}` : `Claude ${mobileLabel} app draft or browser cloud`,
          tier: 'execute',
          native: true,
          url: claudeCodeMobileUrl,
          downloadUrl: DOWNLOAD_URLS.claude[resolvedPlatform],
          fallbackHint: `Opens a prefilled Claude Code draft in the Claude ${mobileLabel} app, or switch to Cloud in browser.`,
          icon: AGENT_ICONS['claude-code'],
          defaultMode: 'app',
          modes: [
            { id: 'app', label: `${mobileLabel} App`, url: claudeCodeMobileUrl, native: true },
            { id: 'cloud', label: 'Cloud', url: claudeCodeWebUrl, native: false },
          ],
        }
      : {
          id: 'claude-code',
          name: 'Claude Code',
          badge: 'Cloud / App',
          subtitle: repo ? `Zero-install cloud · ${repo}` : 'Runs in browser cloud, Desktop, or CLI',
          tier: 'execute',
          native: false,
          url: claudeCodeWebUrl,
          downloadUrl: DOWNLOAD_URLS.claude.desktop,
          fallbackHint: 'Cloud runs directly in your browser with no install. Switch pills for Desktop or CLI.',
          icon: AGENT_ICONS['claude-code'],
          defaultMode: 'cloud',
          modes: [
            { id: 'cloud', label: 'Cloud', url: claudeCodeWebUrl, native: false },
            { id: 'desktop', label: 'Desktop', url: claudeCodeDesktopUrl, native: true },
            { id: 'cli', label: 'CLI', url: claudeCodeCliUrl, native: true },
          ],
        },
    isMobile
      ? {
          id: 'codex',
          name: 'Codex / ChatGPT',
          badge: `${mobileLabel} App`,
          subtitle: `Opens native Codex or ChatGPT on ${mobileLabel}`,
          tier: 'execute',
          native: false,
          url: codexMobileUrl,
          downloadUrl: DOWNLOAD_URLS.chatgpt[resolvedPlatform],
          fallbackHint: `Opens the ChatGPT ${mobileLabel} app directly in Codex mode (falls back to ${storeName}). Paste copied command.`,
          icon: AGENT_ICONS.codex,
          defaultMode: 'codex',
          modes: [
            { id: 'codex', label: 'Codex', url: codexMobileUrl, native: false },
            { id: 'chatgpt', label: 'ChatGPT', url: chatgptMobileUrl, native: false },
          ],
        }
      : {
          id: 'codex',
          name: 'Codex / ChatGPT',
          badge: 'Desktop',
          subtitle: originUrl ? 'Matches local repo · Codex or Work' : 'ChatGPT desktop · Codex or Work mode',
          tier: 'execute',
          native: true,
          url: codexDesktopUrl,
          downloadUrl: DOWNLOAD_URLS.chatgpt.desktop,
          fallbackHint: 'Opens the ChatGPT Desktop app via codex:// in Codex or Work mode.',
          icon: AGENT_ICONS.codex,
          defaultMode: 'codex',
          modes: [
            { id: 'codex', label: 'Codex', url: codexDesktopUrl, native: true },
            { id: 'work', label: 'Work', url: chatgptWorkDesktopUrl, native: true },
          ],
        },
    isMobile
      ? {
          id: 'grok-bot',
          name: 'Grok Bot',
          badge: `${mobileLabel} App`,
          subtitle: 'Native Grok Bot handoff (<=1,000 chars)',
          tier: 'execute',
          native: true,
          url: grokBotNativeUrl,
          directUri: grokBotNativeUrl,
          webHandoffUrl: grokBotWebHandoffUrl,
          downloadUrl: DOWNLOAD_URLS.grokBot[resolvedPlatform],
          fallbackHint: `Opens Grok Bot on ${mobileLabel} with your prompt prefilled, or install from ${storeName}.`,
          icon: AGENT_ICONS['grok-bot'],
          modes: null,
        }
      : {
          id: 'grok-bot',
          name: 'Grok Bot',
          badge: 'Cloud VM',
          subtitle: 'Runs in Bot VM · App handoff',
          tier: 'execute',
          native: false,
          url: grokBotWebHandoffUrl,
          directUri: grokBotNativeUrl,
          downloadUrl: DOWNLOAD_URLS.grokBot.desktop,
          fallbackHint: 'Prefills your primary Bot when its composer is empty (1,000 char max).',
          icon: AGENT_ICONS['grok-bot'],
          modes: null,
        },
    isMobile
      ? {
          id: 'grok-build',
          name: 'Grok Build',
          badge: isIos ? 'iOS App' : 'Android PWA',
          subtitle: isIos ? 'Cloud Agents inbox · Grok Build Universal Link' : 'Cloud Agents inbox · Installable web app',
          tier: 'execute',
          native: false,
          url: grokBuildMobileUrl,
          downloadUrl: DOWNLOAD_URLS.grokBuild[resolvedPlatform],
          fallbackHint: isIos
            ? 'Opens Grok Build on iOS via Universal Link (paste copied command), or install from the App Store.'
            : 'Opens Grok Build Cloud Agents inbox in Android browser / PWA (paste copied command).',
          icon: AGENT_ICONS['grok-build'],
          modes: null,
        }
      : {
          id: 'grok-build',
          name: 'Grok Build',
          badge: 'fka Cursor',
          subtitle: 'Desktop editor · Uses cursor:// scheme',
          tier: 'execute',
          native: false,
          url: grokBuildWebHandoffUrl,
          directUri: grokBuildNativeUrl,
          downloadUrl: DOWNLOAD_URLS.grokBuild.desktop,
          fallbackHint: 'Grok Build keeps cursor:// under the hood. Shows prompt preview before launching.',
          icon: AGENT_ICONS['grok-build'],
          modes: null,
        },
  ];

  const more = [
    isMobile
      ? {
          id: 'hermes',
          name: 'Hermes Agent',
          badge: 'Web Access',
          subtitle: `Connect phone browser to Hermes Desktop (${appName})`,
          tier: 'install',
          native: false,
          url: hermesMobileGuideUrl,
          cliFallback: hermesCliFallback,
          downloadUrl: DOWNLOAD_URLS.hermes[resolvedPlatform],
          fallbackHint: `Hermes mobile uses Web Access in your phone browser. Desktop CLI: ${hermesCliFallback}`,
          icon: AGENT_ICONS.hermes,
        }
      : {
          id: 'hermes',
          name: 'Hermes Agent',
          badge: 'Install Skill',
          subtitle: `1-click install ${appName} skill into Hermes Desktop`,
          tier: 'install',
          native: true,
          url: hermesSkillInstallUrl,
          cliFallback: hermesCliFallback,
          downloadUrl: DOWNLOAD_URLS.hermes.desktop,
          fallbackHint: `Opens Hermes skill review dialog. CLI alternative: ${hermesCliFallback}`,
          icon: AGENT_ICONS.hermes,
        },
    isAndroid
      ? {
          id: 'openclaw',
          name: 'OpenClaw',
          badge: 'Android / Web',
          subtitle: 'Get OpenClaw on Google Play · Use Gateway web for drafts',
          tier: 'execute',
          native: false,
          url: DOWNLOAD_URLS.openclaw.android,
          downloadUrl: DOWNLOAD_URLS.openclaw.android,
          fallbackHint: 'OpenClaw Android does not expose a native URI handler; open your Gateway web URL with ?draft= or install from Google Play.',
          icon: AGENT_ICONS.openclaw,
        }
      : {
          id: 'openclaw',
          name: 'OpenClaw',
          badge: isIos ? 'iOS App' : 'macOS / iOS',
          subtitle: 'Native run prompt confirmation (<=240 graphemes)',
          tier: 'execute',
          native: true,
          url: openClawNativeUrl,
          downloadUrl: DOWNLOAD_URLS.openclaw[resolvedPlatform],
          fallbackHint: isIos
            ? 'Opens OpenClaw Run confirmation on iOS with a paired Gateway, or install from the App Store.'
            : 'Opens OpenClaw Run confirmation on macOS/iOS with a connected Gateway.',
          icon: AGENT_ICONS.openclaw,
        },
    isMobile
      ? {
          id: 'kimi',
          name: 'Kimi',
          badge: `${mobileLabel} App`,
          subtitle: `Verified ${isIos ? 'Universal' : 'App'} Link · ${storeName} fallback`,
          tier: 'execute',
          native: false,
          url: kimiMobileUrl,
          downloadUrl: DOWNLOAD_URLS.kimi[resolvedPlatform],
          fallbackHint: `Opens Kimi on ${mobileLabel} or redirects to ${storeName}. Paste copied command.`,
          icon: AGENT_ICONS.kimi,
          modes: null,
        }
      : {
          id: 'kimi',
          name: 'Kimi',
          badge: 'Desktop / Web',
          subtitle: 'Kimi Work desktop app or Web Agent (paste command)',
          tier: 'execute',
          native: true,
          url: kimiDesktopUrl,
          downloadUrl: DOWNLOAD_URLS.kimi.desktop,
          fallbackHint: 'Opens Kimi Work desktop via kimi-work://home or Kimi General Agent in your browser.',
          icon: AGENT_ICONS.kimi,
          defaultMode: 'work',
          modes: [
            { id: 'work', label: 'Desktop', url: kimiDesktopUrl, native: true },
            { id: 'web', label: 'Web Agent', url: kimiWebAgentUrl, native: false },
          ],
        },
    {
      id: 'meta-muse',
      name: 'Meta Muse',
      badge: isMobile ? `${mobileLabel} App` : 'App / Web',
      subtitle: isMobile
        ? `Opens Meta Muse on ${mobileLabel} · ${storeName} fallback`
        : 'Opens Meta Muse desktop app or web chat (paste command)',
      tier: 'execute',
      native: false,
      url: isMobile ? metaMuseMobileUrl : metaMuseDesktopUrl,
      downloadUrl: DOWNLOAD_URLS.metaMuse[resolvedPlatform],
      fallbackHint: isMobile
        ? `Hands off to Meta Muse on ${mobileLabel} (paste copied command), or install from ${storeName}.`
        : 'Hands off to signed Meta Muse on macOS or opens Muse web chat (paste copied command).',
      icon: AGENT_ICONS['meta-muse'],
    },
    {
      id: 'zcode',
      name: 'ZCode',
      badge: isMobile ? 'Remote Web' : validDirectory ? 'Desktop' : 'Desktop / Remote',
      subtitle: isMobile
        ? 'Opens ZCode Remote Control in mobile browser'
        : validDirectory
          ? 'Opens local workspace directly in ZCode Desktop'
          : 'ZCode Remote Control or desktop app (paste command)',
      tier: 'execute',
      native: !isMobile && Boolean(validDirectory),
      url: isMobile ? zcodeRemoteUrl : zcodeDesktopUrl,
      downloadUrl: DOWNLOAD_URLS.zcode[resolvedPlatform],
      fallbackHint: isMobile
        ? 'Opens ZCode 4.0 Remote Control in your phone browser (connect to your online desktop).'
        : 'Opens ZCode Remote Control or local workspace; paste your copied command.',
      icon: AGENT_ICONS.zcode,
    },
    isIos
      ? {
          id: 'opencode',
          name: 'OpenCode',
          badge: 'iOS App',
          subtitle: 'OpenCode Mobile on App Store · Pair with your server',
          tier: 'execute',
          native: false,
          url: DOWNLOAD_URLS.opencode.ios,
          downloadUrl: DOWNLOAD_URLS.opencode.ios,
          fallbackHint: 'Install OpenCode Mobile from the App Store and pair with your OpenCode server.',
          icon: AGENT_ICONS.opencode,
        }
      : {
          id: 'opencode',
          name: 'OpenCode',
          badge: isAndroid ? 'Android App' : 'Open Source',
          subtitle: isAndroid
            ? 'Opens paired OpenCode Android app'
            : validDirectory
              ? 'Opens folder + prompt review in OpenCode Desktop'
              : 'Opens OpenCode Desktop (paste copied command)',
          tier: 'execute',
          native: true,
          url: isAndroid ? 'opencode://' : openCodeDesktopUrl,
          downloadUrl: DOWNLOAD_URLS.opencode[resolvedPlatform],
          fallbackHint: isAndroid
            ? 'Opens the paired OpenCode Android app, or install from Google Play.'
            : 'Opens OpenCode Desktop via opencode:// (paste your copied command).',
          icon: AGENT_ICONS.opencode,
        },
    isMobile
      ? {
          id: 't3-code',
          name: 'T3 Code',
          badge: `${mobileLabel} App`,
          subtitle: `Direct t3code:// draft on ${mobileLabel}`,
          tier: 'execute',
          native: true,
          url: t3NativeUrl,
          webHandoffUrl: t3WebHandoffUrl,
          downloadUrl: DOWNLOAD_URLS.t3Code[resolvedPlatform],
          fallbackHint: `Opens a prefilled draft in T3 Code on ${mobileLabel}, or install from ${storeName}.`,
          icon: AGENT_ICONS['t3-code'],
        }
      : {
          id: 't3-code',
          name: 'T3 Code',
          badge: 'Open Source',
          subtitle: 'Clean web-to-desktop chooser card',
          tier: 'execute',
          native: false,
          url: t3WebHandoffUrl,
          directUri: t3NativeUrl,
          downloadUrl: DOWNLOAD_URLS.t3Code.desktop,
          fallbackHint: 'Shows a draft preview card with Open in Desktop App and Get T3 Code.',
          icon: AGENT_ICONS['t3-code'],
        },
    isMobile
      ? {
          id: 'github-copilot',
          name: 'GitHub Copilot',
          badge: 'Mobile Web',
          subtitle: 'Opens GitHub Copilot in mobile browser',
          tier: 'execute',
          native: false,
          url: 'https://github.com/copilot',
          downloadUrl: 'https://github.com/copilot',
          fallbackHint: 'Opens GitHub Copilot on github.com (paste copied command).',
          icon: AGENT_ICONS['github-copilot'],
        }
      : {
          id: 'github-copilot',
          name: 'GitHub Copilot',
          badge: 'Desktop',
          subtitle: 'GitHub launcher -> ghapp:// session',
          tier: 'execute',
          native: false,
          url: copilotDesktopHandoffUrl,
          directUri: copilotNativeUrl,
          downloadUrl: 'https://github.com/copilot',
          fallbackHint: 'Opens GitHub Copilot launcher with prefilled session draft.',
          icon: AGENT_ICONS['github-copilot'],
        },
    isMobile
      ? {
          id: 'vscode-agents',
          name: 'VS Code Agents',
          badge: 'Web IDE',
          subtitle: 'Opens vscode.dev in mobile browser',
          tier: 'execute',
          native: false,
          url: 'https://vscode.dev/',
          downloadUrl: 'https://code.visualstudio.com/',
          fallbackHint: 'VS Code desktop URI requires desktop OS; opens vscode.dev on mobile.',
          icon: AGENT_ICONS['vscode-agents'],
        }
      : {
          id: 'vscode-agents',
          name: 'VS Code Agents',
          badge: 'IDE',
          subtitle: 'Direct vscode://agents/new draft',
          tier: 'execute',
          native: true,
          url: vsCodeAgentsUrl,
          downloadUrl: 'https://code.visualstudio.com/',
          fallbackHint: 'Opens a new unsent Agent draft in VS Code 1.148+.',
          icon: AGENT_ICONS['vscode-agents'],
        },
    isMobile
      ? {
          id: 'claude-cowork',
          name: 'Claude App',
          badge: `${mobileLabel} App`,
          subtitle: `Opens Claude ${mobileLabel} app via ${isIos ? 'Universal' : 'App'} Link`,
          tier: 'execute',
          native: false,
          url: claudeMobileChatUrl,
          downloadUrl: DOWNLOAD_URLS.claude[resolvedPlatform],
          fallbackHint: `Opens a new chat in the Claude ${mobileLabel} app (paste copied command), or install from ${storeName}.`,
          icon: AGENT_ICONS['claude-cowork'],
        }
      : {
          id: 'claude-cowork',
          name: 'Claude Cowork',
          badge: 'Desktop',
          subtitle: 'Prefills Cowork draft in Claude Desktop',
          tier: 'execute',
          native: true,
          url: claudeCoworkUrl,
          downloadUrl: DOWNLOAD_URLS.claude.desktop,
          fallbackHint: 'Opens Claude Desktop Cowork with the command prefilled.',
          icon: AGENT_ICONS['claude-cowork'],
        },
  ];

  const draftOnly = [
    {
      id: 'chatgpt-web',
      name: 'ChatGPT Web',
      badge: 'Script Only',
      subtitle: 'Prefills unsent chat (no local MP4 render)',
      tier: 'draft',
      native: false,
      url: chatgptWebUrl,
      downloadUrl: DOWNLOAD_URLS.chatgpt[resolvedPlatform],
      fallbackHint: 'Web chat drafts scripts and plans; use Codex or Claude Code Cloud to execute.',
      icon: AGENT_ICONS['chatgpt-web'],
    },
    {
      id: 'claude-web',
      name: 'Claude Web',
      badge: 'Script Only',
      subtitle: 'Prefills claude.ai chat (stays in browser)',
      tier: 'draft',
      native: false,
      url: claudeWebUrl,
      downloadUrl: DOWNLOAD_URLS.claude[resolvedPlatform],
      fallbackHint: 'Web chat drafts scripts and plans; switch to Claude Code to execute.',
      icon: AGENT_ICONS['claude-web'],
    },
    {
      id: 'grok-web',
      name: 'Grok Web',
      badge: 'Script Only',
      subtitle: 'Prefills grok.com with review dialog',
      tier: 'draft',
      native: false,
      url: grokWebUrl,
      downloadUrl: DOWNLOAD_URLS.grok[resolvedPlatform],
      fallbackHint: 'Web chat drafts scripts; use Grok Bot or Grok Build to execute.',
      icon: AGENT_ICONS['grok-web'],
    },
  ];

  return {
    prompt: fullPrompt,
    repo,
    origin: cleanOrigin,
    originUrl,
    platform: resolvedPlatform,
    primary,
    more,
    draftOnly,
    all: [...primary, ...more, ...draftOnly],
  };
}
