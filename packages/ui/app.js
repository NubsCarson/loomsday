// Standalone Studio Frontend Controller
// Boots directly into one dedicated 1:1 product interface at `/` or `/share/:id`.
// Drives live 60fps Canvas playback, Web Audio SFX, WebM export, High-DPI PNG cards,
// shareable previews, and the 4-tab standalone + general hardware-adaptive Agent Skill modal.

import {
  TOOLS,
  getTool,
  normalizeOptions,
  buildAiDeeplinks,
} from '/lib/tools.js';
import {
  buildAgentLauncher,
  buildCompactSkillCommand,
} from '/lib/agent-deeplinks.js';
import { createAudioEngine } from '/audio.js';
import { createStoryboardPlayer } from '/player.js';
import { renderShareCard } from '/receipt.js';
import { appMark, icon, toolIcon } from '/icons.js';

const THEME_STORAGE_KEY = 'app-color-scheme';
const PREFERRED_AGENT_KEY = 'studio-preferred-agent';
const appEl = document.getElementById('app');
const toastRegion = document.getElementById('toast-region');
const themePopover = document.getElementById('theme-popover');
const aiPopover = document.getElementById('ai-popover');
const aiPopoverList = document.getElementById('ai-popover-list');
const cardDialog = document.getElementById('card-dialog');
const cardCanvas = document.getElementById('card-canvas');
const cardCopyBtn = document.getElementById('card-copy-btn');
const cardDownloadBtn = document.getElementById('card-download-btn');
const skillDialog = document.getElementById('skill-dialog');
const skillDialogTitle = document.getElementById('skill-dialog-title');
const skillCodeView = document.getElementById('skill-code-view');
const skillFilePath = document.getElementById('skill-file-path');
const skillCopyBtn = document.getElementById('skill-copy-btn');
const skillDownloadLink = document.getElementById('skill-download-link');
const shareDialog = document.getElementById('share-dialog');
const shareUrlInput = document.getElementById('share-url-input');
const shareCopyBtn = document.getElementById('share-copy-btn');
const shareStatusNote = document.getElementById('share-status-note');
const sharePreviewLink = document.getElementById('share-preview-link');
const mobileSheet = document.getElementById('mobile-sheet');
const mobileSheetTitle = document.getElementById('mobile-sheet-title');
const mobileSheetBody = document.getElementById('mobile-sheet-body');
let agentDialog = document.getElementById('agent-dialog');

const colorSchemeQuery = window.matchMedia('(prefers-color-scheme: dark)');

const DEFAULT_TOOL_VOICE = {
  dayrecap: 'andrew',
  shiplog: 'andrew',
  prwalk: 'andrew',
  releasecast: 'emma',
  repotour: 'ryan',
  launchcut: 'brian',
  vibedrop: 'brian',
  tldrreel: 'ava',
  roastpage: 'ryan',
  gitwrapped: 'ava',
  chalkboard: 'emma',
};

const VOICE_OPTIONS = [
  { id: 'andrew', label: 'Andrew (Warm Studio)' },
  { id: 'brian', label: 'Brian (Deep Narrator)' },
  { id: 'emma', label: 'Emma (Crisp Editorial)' },
  { id: 'ava', label: 'Ava (Natural Expressive)' },
  { id: 'ryan', label: 'Ryan (British Studio)' },
];

const state = {
  appId: 'launchcut',
  route: { view: 'app', shareId: null },
  input: '',
  options: {},
  activeTab: 'player',
  storyboard: null,
  isSamplePreview: false,
  loading: false,
  exporting: false,
  error: null,
  activeSceneIndex: 0,
  currentTime: 0,
  aspect: '16:9',
  muted: false,
  playing: false,
  voice: 'andrew',
  voiceStatus: { state: 'idle', engine: null, voice: 'andrew', loaded: 0, total: 0 },
  shareRecord: null,
  skillTab: 'command',
  skillCache: new Map(),
};

const audio = createAudioEngine();
let player = null;
let isScrubbing = false;
let toastCounter = 0;

/* ============================================================================
   UTILITIES
   ============================================================================ */
function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatTime(sec) {
  const safe = Math.max(0, Number(sec) || 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function cleanKicker(text, fallback = '') {
  const cleaned = String(text || '')
    .replace(/^\d+\s*\/\s*/, '')
    .replace(/^\/\/\s*/, '')
    .trim();
  return cleaned || fallback;
}

function formatVoiceStatus(status) {
  const s = status || {};
  if (s.state === 'loading') {
    if (s.total > 0 && s.loaded > 0 && s.loaded < s.total) {
      return `Voicing ${s.loaded}/${s.total}...`;
    }
    return 'Voicing...';
  }
  if (s.state === 'ready') {
    if (s.engine === 'qwen3') return 'Voice: Studio GPU';
    if (s.engine === 'cloudflare-aura-2') return 'Voice: Studio AI';
    if (s.engine === 'kokoro' || s.engine === 'edge-tts') return 'Voice: Studio Neural';
    if (s.engine === 'sapi') return 'Voice: Local';
    if (s.engine === 'browser-speech') return 'Voice: Browser';
    return 'Voice: Studio Neural';
  }
  if (s.state === 'fallback') {
    return 'Voice: Browser';
  }
  return 'Voice Ready';
}

function showToast(message) {
  if (!toastRegion) return;
  const id = ++toastCounter;
  const el = document.createElement('div');
  el.className = 'toast';
  el.dataset.toastId = String(id);
  el.innerHTML = `${icon('check', 'icon-sm')}<span>${escapeHtml(message)}</span>`;
  toastRegion.appendChild(el);
  window.setTimeout(() => {
    el.remove();
  }, 2600);
}

async function copyText(text, successMsg = 'Copied to clipboard') {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
      showToast(successMsg);
      return true;
    } catch {
      showToast('Copy failed — select and copy manually');
      return false;
    }
  }
}

function isImeEnter(event) {
  return (
    event.key === 'Enter' &&
    !event.shiftKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey &&
    !event.isComposing &&
    event.keyCode !== 229
  );
}

function readJsonScript(id) {
  const el = document.getElementById(id);
  if (!el) return null;
  const text = (el.textContent || '').trim();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function resolveAppId() {
  const boot = window.__APP_BOOT__ || readJsonScript('initial-boot') || {};
  const candidate = boot.tool || boot.appId || appEl?.dataset?.app;
  return getTool(candidate)?.id || 'launchcut';
}

function currentTool() {
  return getTool(state.appId) || TOOLS.launchcut;
}

/* ============================================================================
   THEME MANAGEMENT (modern-web-guidance: color-scheme + <meta> + storage sync)
   ============================================================================ */
function getStoredTheme() {
  try {
    const v = localStorage.getItem(THEME_STORAGE_KEY);
    return v === 'light' || v === 'dark' ? v : 'system';
  } catch {
    return 'system';
  }
}

function applyThemeChoice(choice, persist = true) {
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (choice === 'light' || choice === 'dark') {
    if (meta) meta.content = choice;
    if (persist) {
      try {
        localStorage.setItem(THEME_STORAGE_KEY, choice);
      } catch {
        // Ignore storage errors
      }
    }
  } else {
    if (meta) meta.content = 'light dark';
    if (persist) {
      try {
        localStorage.removeItem(THEME_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
    }
  }
  syncThemeMenuUi();
}

function syncThemeMenuUi() {
  const stored = getStoredTheme();
  const sysResolved = colorSchemeQuery.matches ? 'dark' : 'light';
  const sub = document.getElementById('theme-system-sub');
  if (sub) sub.textContent = `Currently ${sysResolved}`;

  themePopover?.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    const val = btn.dataset.themeChoice;
    const active = val === stored;
    btn.setAttribute('aria-checked', String(active));
    const check = btn.querySelector('.popover-check');
    if (check) check.innerHTML = active ? icon('check', 'icon-sm') : '';
  });

  document.querySelectorAll('[data-theme-trigger]').forEach((btn) => {
    const label = stored === 'system' ? 'Theme' : stored === 'dark' ? 'Dark' : 'Light';
    const iconName = stored === 'dark' ? 'moon' : stored === 'light' ? 'sun' : 'contrast';
    btn.innerHTML = `${icon(iconName, 'icon-sm')}<span class="topbar-hide-sm">${label}</span>`;
  });
}

colorSchemeQuery.addEventListener('change', () => {
  syncThemeMenuUi();
});

window.addEventListener('storage', (e) => {
  if (e.key === THEME_STORAGE_KEY) {
    applyThemeChoice(getStoredTheme(), false);
  }
});

/* ============================================================================
   DIALOG light-dismiss FALLBACK & POPOVER POSITIONING
   ============================================================================ */
function bindDialogLightDismiss(dlg) {
  if (!dlg || dlg.dataset.lightDismissBound === '1') return;
  dlg.dataset.lightDismissBound = '1';
  dlg.setAttribute('closedby', 'any');
  if ('closedBy' in dlg) {
    try {
      dlg.closedBy = 'any';
    } catch {
      // Fallback below handles light-dismiss cleanly
    }
  }
  const nativeSupported =
    typeof HTMLDialogElement !== 'undefined' &&
    'closedBy' in HTMLDialogElement.prototype &&
    dlg.closedBy === 'any';
  if (nativeSupported) return;

  const isOutside = (e) => {
    if (e.target !== dlg) return false;
    if (e.clientX === 0 && e.clientY === 0) return false;
    const r = dlg.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return false;
    return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
  };

  let pressedOutside = false;
  dlg.addEventListener('pointerdown', (e) => {
    pressedOutside = isOutside(e);
  });
  dlg.addEventListener('pointerup', (e) => {
    if (pressedOutside && isOutside(e) && dlg.open) {
      pressedOutside = false;
      dlg.close();
    } else {
      pressedOutside = false;
    }
  });
  dlg.addEventListener('click', (e) => {
    if (isOutside(e) && dlg.open) {
      dlg.close();
    }
  });
}

function setupDialogFallbacks() {
  ensureAgentDialog();
  const dialogs = [cardDialog, skillDialog, shareDialog, mobileSheet, agentDialog].filter(Boolean);
  for (const dlg of dialogs) {
    bindDialogLightDismiss(dlg);
  }

  document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
    if (btn.dataset.closeBound === '1') return;
    btn.dataset.closeBound = '1';
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.closeDialog);
      target?.close();
    });
  });
}

function getPreferredAgent() {
  try {
    const raw = localStorage.getItem(PREFERRED_AGENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.id === 'string') {
      return { id: parsed.id, mode: typeof parsed.mode === 'string' ? parsed.mode : null };
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function setPreferredAgent(id, mode = null) {
  try {
    localStorage.setItem(PREFERRED_AGENT_KEY, JSON.stringify({ id, mode }));
  } catch {
    // Ignore storage errors
  }
}

function ensureAgentDialog() {
  if (agentDialog) return agentDialog;
  const dlg = document.createElement('dialog');
  dlg.id = 'agent-dialog';
  dlg.className = 'cs-dialog cs-dialog-agent';
  dlg.setAttribute('closedby', 'any');
  dlg.setAttribute('aria-labelledby', 'agent-dialog-title');
  dlg.innerHTML = `
    <div class="dialog-header">
      <div>
        <h2 id="agent-dialog-title" class="dialog-title">How do you want to make this video?</h2>
        <p id="agent-dialog-sub" class="dialog-sub">Pick one — we handle the rest automatically.</p>
      </div>
      <button type="button" class="icon-btn" data-close-dialog="agent-dialog" aria-label="Close video launcher">
        ${icon('x', 'icon-sm')}
      </button>
    </div>
    <div class="dialog-body agent-dialog-body" id="agent-dialog-body"></div>
  `;
  document.body.appendChild(dlg);
  agentDialog = dlg;
  bindDialogLightDismiss(dlg);
  dlg.querySelector('[data-close-dialog]')?.addEventListener('click', () => dlg.close());
  return dlg;
}

function toggleAnchoredPopover(popoverEl, triggerEl) {
  if (!popoverEl || !triggerEl) return;
  const supportsPopover = typeof popoverEl.showPopover === 'function';
  const isOpen = supportsPopover
    ? popoverEl.matches(':popover-open')
    : popoverEl.classList.contains(':popover-open');

  if (isOpen) {
    if (supportsPopover) popoverEl.hidePopover();
    else popoverEl.classList.remove(':popover-open');
    return;
  }

  if (supportsPopover) {
    popoverEl.showPopover();
  } else {
    popoverEl.classList.add(':popover-open');
  }

  const rect = triggerEl.getBoundingClientRect();
  const popRect = popoverEl.getBoundingClientRect();
  const margin = 8;
  let left = rect.right - popRect.width;
  if (left < margin) left = margin;
  if (left + popRect.width > window.innerWidth - margin) {
    left = Math.max(margin, window.innerWidth - popRect.width - margin);
  }
  let top = rect.bottom + 6;
  if (top + popRect.height > window.innerHeight - margin) {
    top = Math.max(margin, rect.top - popRect.height - 6);
  }

  popoverEl.style.position = 'fixed';
  popoverEl.style.left = `${Math.round(left)}px`;
  popoverEl.style.top = `${Math.round(top)}px`;
}

function closePopover(popoverEl) {
  if (!popoverEl) return;
  if (typeof popoverEl.hidePopover === 'function') {
    try {
      if (popoverEl.matches(':popover-open')) popoverEl.hidePopover();
    } catch {
      // Ignore
    }
  } else {
    popoverEl.classList.remove(':popover-open');
  }
}

/* ============================================================================
   STANDALONE SKILL COMMANDS & SAMPLE STORYBOARD INITIALIZER
   ============================================================================ */
function buildOneLineSkillCommand(tool, input) {
  return buildCompactSkillCommand({
    origin: window.location.origin,
    input: String(input || tool.placeholder || '').trim(),
  });
}

function buildFallbackPrompt(tool, storyboard) {
  if (storyboard?.artifacts?.agentPrompt) return storyboard.artifacts.agentPrompt;
  const input = storyboard?.input || state.input || tool.placeholder || '';
  return [
    `Use ${tool.name} (${window.location.origin}/SKILL.md).`,
    `Target input: ${input}`,
    storyboard?.title ? `Title: ${storyboard.title}` : '',
    storyboard?.scenes?.length
      ? `Scenes:\n${storyboard.scenes.map((s, i) => `${i + 1}. [${s.kind}] ${s.headline} — ${s.narration || s.body}`).join('\n')}`
      : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

function buildSampleStoryboard(tool, rawInput, options) {
  const input = (rawInput || tool.placeholder || '').trim();
  const origin = window.location.origin;
  const aspect = options?.aspect || tool.defaultAspect || '16:9';
  const baseCommand = buildOneLineSkillCommand(tool, input);

  const sceneTemplates = {
    vibedrop: [
      {
        id: 'hook',
        kind: 'hero',
        durationSec: 4.5,
        kicker: 'VIBESTACK SPEC ENGINE',
        headline: 'Idea to Formally Verified App',
        body: input,
        narration: 'Describe the system once. VibeStack compiles it into executable specifications, proofs, and UI code.',
        sfx: 'boom',
      },
      {
        id: 'spec',
        kind: 'diagram',
        durationSec: 5.5,
        kicker: 'FORMAL PIPELINE',
        headline: 'Spec -> Quint -> Dafny -> Effect',
        body: 'Safety invariants are verified before runtime code ever ships.',
        narration: 'Every user story compiles down to Quint state transitions and Dafny verification invariants.',
        sfx: 'whoosh',
        visual: {
          nodes: [
            { id: 'n1', label: 'spec/index.md' },
            { id: 'n2', label: 'Quint Model' },
            { id: 'n3', label: 'Dafny 4.11' },
            { id: 'n4', label: 'Bombadil UI' },
          ],
          edges: [
            ['n1', 'n2'],
            ['n2', 'n3'],
            ['n3', 'n4'],
          ],
        },
      },
      {
        id: 'proof',
        kind: 'diff',
        durationSec: 5.0,
        kicker: 'SAFETY INVARIANT',
        headline: 'Zero Negative Balance Transitions',
        body: 'module AppState { val invariant = balances.values().forall(v => v >= 0) }',
        narration: 'Click Generate VibeStack Spec to synthesize the full spec/index.md, Quint model, and CLI.',
        sfx: 'keys',
      },
      {
        id: 'cta',
        kind: 'cta',
        durationSec: 4.0,
        kicker: 'CREATE-VIBESTACK',
        headline: 'Generate Live Blueprint',
        body: 'pnpm dlx create-vibestack',
        narration: 'Run Generate VibeStack Spec above to synthesize your complete blueprint and LaunchCut prompt.',
        sfx: 'ding',
      },
    ],
    shiplog: [
      {
        id: 'hook',
        kind: 'hero',
        durationSec: 4.5,
        kicker: `SHIPLOG / ${(options?.timeframe || '7d').toUpperCase()}`,
        headline: input,
        body: 'Live GitHub commits, merged PRs, and engineering velocity cut into a team recap.',
        narration: 'Click Build ShipLog Video to pull live commits and pull requests directly from GitHub.',
        sfx: 'boom',
      },
      {
        id: 'velocity',
        kind: 'timeline',
        durationSec: 5.5,
        kicker: 'COMMIT STREAM',
        headline: 'Grouped by Area and Contributor',
        body: 'Real commit diffs, file deltas, and merged PR summaries — zero manual slide decks.',
        narration: 'Every merged pull request and commit cluster glides across a calm timeline.',
        sfx: 'whoosh',
      },
      {
        id: 'cta',
        kind: 'cta',
        durationSec: 4.0,
        kicker: 'AUTOMATED STANDUP',
        headline: 'Build Live ShipLog Video',
        body: `${origin}/SKILL.md`,
        narration: 'Export WebM in your browser or copy the Agent Skill to render 1080p MP4 locally.',
        sfx: 'ding',
      },
    ],
    launchcut: [
      {
        id: 'hook',
        kind: 'hero',
        durationSec: 4.5,
        kicker: 'LAUNCHCUT 35S',
        headline: input,
        body: 'Live product copy extraction and calm 6-scene studio launch reel.',
        narration: 'Click Cut Launch Video to fetch live headlines, product flows, and proof points from this URL.',
        sfx: 'boom',
      },
      {
        id: 'flow',
        kind: 'kinetic',
        durationSec: 5.0,
        kicker: 'HERO FLOW',
        headline: 'Real Capture. Calm Camera. Zero Slop.',
        body: 'Log-size bezier framing, procedural SFX ducked under voice, word-synced captions.',
        narration: 'LaunchCut plans every camera hold and narration beat before rendering a single frame.',
        sfx: 'whoosh',
      },
      {
        id: 'cta',
        kind: 'cta',
        durationSec: 4.0,
        kicker: 'STUDIO NLE',
        headline: 'Ready to Inspect Live URL',
        body: input,
        narration: 'Hit Cut Launch Video to pull live metadata and animate the full 6-scene timeline.',
        sfx: 'ding',
      },
    ],
    prwalk: [
      {
        id: 'hook',
        kind: 'hero',
        durationSec: 4.5,
        kicker: `PRWALK / ${(options?.perspective || 'reviewer').toUpperCase()} VIEW`,
        headline: 'Pull Request Diff Walkthrough',
        body: input,
        narration: 'Click Explain Pull Request to fetch the real GitHub PR diff, blast radius, and hotspots.',
        sfx: 'boom',
      },
      {
        id: 'diff',
        kind: 'diff',
        durationSec: 5.5,
        kicker: 'RISK HOTSPOTS',
        headline: 'Auth, Schema, and Config Surface Check',
        body: 'Classifies high-risk hunks for reviewers and generates a crisp PR summary comment.',
        narration: 'Toggle Reviewer View and Author View to tailor the explanation in one click.',
        sfx: 'keys',
      },
      {
        id: 'cta',
        kind: 'cta',
        durationSec: 4.0,
        kicker: 'DUAL PERSPECTIVE',
        headline: 'Review Faster With Context',
        body: input,
        narration: 'Generate the live walkthrough to inspect changed files and copy the Markdown PR comment.',
        sfx: 'ding',
      },
    ],
    chalkboard: [
      {
        id: 'hook',
        kind: 'hero',
        durationSec: 4.5,
        kicker: `CHALKBOARD / ${(options?.pace || '3b1b').toUpperCase()}`,
        headline: input,
        body: 'Visual intuition, step-by-step vector diagrams, and crisp narration beats.',
        narration: 'Click Build Visual Lesson to decompose this topic into animated vector scenes.',
        sfx: 'boom',
      },
      {
        id: 'diagram',
        kind: 'diagram',
        durationSec: 5.5,
        kicker: 'MENTAL MODEL',
        headline: 'From First Principles to Mechanism',
        body: 'Nodes, state edges, and failure cases drawn cleanly on slate.',
        narration: 'Each beat animates one concept at a time with calm pacing and readable formulas.',
        sfx: 'whoosh',
        visual: {
          nodes: [
            { id: 'a', label: 'Follower' },
            { id: 'b', label: 'Candidate' },
            { id: 'c', label: 'Leader' },
          ],
          edges: [
            ['a', 'b'],
            ['b', 'c'],
          ],
        },
      },
      {
        id: 'cta',
        kind: 'cta',
        durationSec: 4.0,
        kicker: 'SLATE EXPLAINER',
        headline: 'Build Full Visual Lesson',
        body: `${origin}/SKILL.md`,
        narration: 'Switch pace between Fireship 100s, 3B1B Intuition, ELI5, and Deep Dive.',
        sfx: 'ding',
      },
    ],
    roastpage: [
      {
        id: 'hook',
        kind: 'roast',
        durationSec: 5.0,
        kicker: `ROASTPAGE / ${(options?.spice || 'yc').toUpperCase()}`,
        headline: input,
        body: 'Live DOM audit scoring headline clarity, buzzword density, CTA friction, and bloat.',
        narration: 'Click Inspect and Roast to fetch the live page HTML and audit every UX flaw.',
        sfx: 'boom',
        visual: { url: input, score: 74 },
      },
      {
        id: 'issues',
        kind: 'kinetic',
        durationSec: 4.5,
        kicker: 'COPY TEARDOWN',
        headline: 'Concrete Fixes, Not Generic Advice',
        body: 'Rewrites vague headlines and flags missing Open Graph metadata and heavy scripts.',
        narration: 'Switch spice levels between Constructive, YC Partner, and Brutal.',
        sfx: 'tapestop',
      },
      {
        id: 'cta',
        kind: 'cta',
        durationSec: 4.0,
        kicker: 'DEVTOOLS AUDIT',
        headline: 'Run Live UX Inspection',
        body: input,
        narration: 'Hit Inspect and Roast to compute real Lighthouse-style rings and copy rewrites.',
        sfx: 'ding',
      },
    ],
    gitwrapped: [
      {
        id: 'hook',
        kind: 'receipt',
        durationSec: 5.5,
        kicker: `GITWRAPPED / ${(options?.tone || 'savage').toUpperCase()}`,
        headline: input,
        body: 'Late-night commit hours, language mix, star velocity, and commit message cliches.',
        narration: 'Click Print Commit Receipt to pull live public GitHub activity and build your thermal receipt.',
        sfx: 'keys',
      },
      {
        id: 'cta',
        kind: 'cta',
        durationSec: 4.0,
        kicker: 'THERMAL RECEIPT',
        headline: 'Print Your Live Receipt',
        body: 'Download 1080x1350 PNG or Export WebM',
        narration: 'Toggle Savage or Hype edition and export a crisp monochrome receipt card.',
        sfx: 'ding',
      },
    ],
    releasecast: [
      {
        id: 'hook',
        kind: 'hero',
        durationSec: 4.5,
        kicker: 'RELEASECAST CHANGELOG',
        headline: input,
        body: 'Turns raw GitHub tags and commit logs into Added, Improved, and Fixed customer broadcasts.',
        narration: 'Click Build ReleaseCast to fetch the latest GitHub release and generate a changelog video.',
        sfx: 'boom',
      },
      {
        id: 'notes',
        kind: 'timeline',
        durationSec: 5.0,
        kicker: 'ADDED / IMPROVED / FIXED',
        headline: 'Ready for Customers and Changelog Feeds',
        body: 'Includes a drop-in GitHub Action workflow to automate every future tag.',
        narration: 'Inspect Release Notes and copy the GitHub Action YAML in one click.',
        sfx: 'whoosh',
      },
      {
        id: 'cta',
        kind: 'cta',
        durationSec: 4.0,
        kicker: 'SHIP NOTES',
        headline: 'Build Live ReleaseCast',
        body: input,
        narration: 'Generate now to pull real release tags and changelog highlights.',
        sfx: 'ding',
      },
    ],
    repotour: [
      {
        id: 'hook',
        kind: 'tree',
        durationSec: 5.5,
        kicker: 'REPOTOUR IDE',
        headline: input,
        body: 'Live file-tree inspection spotlighting the exact 5 files new engineers should read first.',
        narration: 'Click Generate Repo Tour to inspect the real repository tree and architecture layers.',
        sfx: 'keys',
      },
      {
        id: 'cta',
        kind: 'cta',
        durationSec: 4.0,
        kicker: 'ONBOARDING TOUR',
        headline: 'Map This Codebase Live',
        body: input,
        narration: 'Generate the live architecture tour to browse the fetched explorer tree.',
        sfx: 'ding',
      },
    ],
    tldrreel: [
      {
        id: 'hook',
        kind: 'kinetic',
        durationSec: 5.0,
        kicker: 'TLDRREEL / 9:16 KINETIC',
        headline: 'Paste Docs, Paper, or Tx. Cut a 60s Reel.',
        body: input,
        narration: 'Click Cut Kinetic Reel to distill live docs, arXiv abstracts, or Solana accounts into crisp beats.',
        sfx: 'boom',
      },
      {
        id: 'cta',
        kind: 'cta',
        durationSec: 4.0,
        kicker: 'KINETIC REEL STUDIO',
        headline: 'Cut Your Live Reel Now',
        body: input,
        narration: 'Switch between 9:16 phone vertical and 16:9 widescreen anytime.',
        sfx: 'ding',
      },
    ],
    dayrecap: [
      {
        id: 'hook',
        kind: 'hero',
        durationSec: 4.5,
        kicker: 'DAYRECAP / DAILY STANDUP',
        headline: `What ${input} Shipped Today`,
        body: 'Live GitHub pushes, commits, and AI agent sessions cut into a crisp 45-second daily recap.',
        narration: 'Click Build Daily Recap to pull today’s live GitHub pushes, commits, and milestones.',
        sfx: 'boom',
      },
      {
        id: 'log',
        kind: 'timeline',
        durationSec: 5.5,
        kicker: 'ACTIVITY TIMELINE',
        headline: 'Timestamped Commits and Agent Sessions',
        body: 'Tracks real GitHub activity and local git commits with strict secret redaction.',
        narration: 'Every push, merged change, and agent run lands on a clean editorial timeline.',
        sfx: 'whoosh',
        visual: {
          items: [
            { tag: 'COMMIT', title: 'Pull live public GitHub activity and pushed repos', author: input, when: '09:14' },
            { tag: 'AGENT', title: 'Scan local AI agent sessions with secret redaction', author: 'dayrecap-scan', when: '14:32' },
            { tag: 'SHIP', title: 'Cut a 45-second standup reel ready for Slack or X', author: 'DayRecap', when: '19:45' },
          ],
        },
      },
      {
        id: 'cta',
        kind: 'cta',
        durationSec: 4.0,
        kicker: 'SHIPPED TODAY',
        headline: 'Cut Your Daily Standup',
        body: `${origin}/SKILL.md`,
        narration: 'Export WebM in this tab or run the local DayRecap scanner with your coding agent.',
        sfx: 'ding',
      },
    ],
  };

  const scenes = sceneTemplates[tool.id] || sceneTemplates.launchcut;
  return {
    tool: tool.id,
    appId: tool.id,
    appName: tool.name,
    input,
    options: normalizeOptions(tool.id, options),
    title: `${tool.name} — ${input.slice(0, 60)}`,
    subtitle: tool.tagline,
    badge: 'READY',
    aspect,
    theme: tool.theme,
    metrics: [
      { label: 'App', value: tool.name },
      { label: 'Mode', value: tool.chromeLabel || tool.skin },
      { label: 'Aspect', value: aspect },
      { label: 'Status', value: 'Ready' },
    ],
    scenes,
    artifacts: {
      vibestackSpec: tool.id === 'vibedrop'
        ? `# VibeStack Spec Preview\n\nIdea: ${input}\n\nClick "Generate VibeStack Spec" to synthesize full spec/index.md stories, Quint state machines, Dafny proof obligations, Bombadil UI checks, and exact create-vibestack CLI commands.`
        : '',
      prCommentMd: tool.id === 'prwalk'
        ? `## PRWalk Walkthrough Preview\n\nClick **Explain Pull Request** to pull live files, diff stats, and risk hotspots for \`${input}\`.`
        : '',
      githubActionYaml: tool.id === 'releasecast'
        ? `name: ReleaseCast\non:\n  release:\n    types: [published]\njobs:\n  changelog:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: echo "Run Generate to customize ReleaseCast workflow for ${input}"`
        : '',
      agentPrompt: `Execute ${tool.name} for "${input}". Follow ${origin}/SKILL.md.`,
      oneLineCommand: baseCommand,
      skillUrl: `${origin}/SKILL.md`,
    },
    liveData: {
      source: 'sample-preview',
      fetched: false,
      fetchedAt: new Date().toISOString(),
      note: 'Starter preview loaded. Click Generate to analyze live data.',
      raw: {},
    },
  };
}

/* ============================================================================
   STANDALONE ROUTING (/ and /share/:id ONLY)
   ============================================================================ */
function parseRoute(pathname) {
  const clean = (pathname || '/').replace(/\/+$/, '') || '/';
  const shareMatch = clean.match(/^\/share\/([A-Za-z0-9_-]+)$/);
  if (shareMatch) {
    return { view: 'share', shareId: shareMatch[1] };
  }
  return { view: 'app', shareId: null };
}

function navigate(path, { autoAnalyze = false, prefillInput = null, replace = false } = {}) {
  if (replace) {
    window.history.replaceState({}, '', path);
  } else {
    window.history.pushState({}, '', path);
  }
  handleRoute({ autoAnalyze, prefillInput });
}

function destroyPlayer() {
  if (player) {
    try {
      player.destroy();
    } catch {
      // Ignore
    }
    player = null;
  }
  state.playing = false;
  state.activeSceneIndex = 0;
  state.currentTime = 0;
}

async function handleRoute({ autoAnalyze = false, prefillInput = null, initialPayload = null } = {}) {
  destroyPlayer();
  closePopover(themePopover);
  closePopover(aiPopover);

  const tool = currentTool();
  const route = parseRoute(window.location.pathname);
  state.route = route;
  state.error = null;
  state.loading = false;
  state.activeTab = 'player';

  if (route.view === 'share') {
    await loadShareView(route.shareId, initialPayload);
    return;
  }

  const urlParams = new URLSearchParams(window.location.search);
  const queryInput = prefillInput ?? urlParams.get('input') ?? '';
  state.shareRecord = null;
  state.input = queryInput || '';
  state.options = normalizeOptions(tool.id, {});
  state.aspect = state.options.aspect || tool.defaultAspect || '16:9';
  state.storyboard = buildSampleStoryboard(tool, state.input || tool.placeholder, state.options);
  state.isSamplePreview = true;
  document.title = tool.stealthMeta?.title || `${tool.name} — ${tool.tagline}`;

  renderWorkspace();
  mountPlayer();

  if (autoAnalyze && state.input.trim()) {
    await runAnalyze();
  }
}

async function loadShareView(shareId, initialPayload) {
  const tool = currentTool();
  let record = initialPayload;
  if (!record || (record.id && record.id !== shareId)) {
    try {
      const res = await fetch(`/api/links/${encodeURIComponent(shareId)}`);
      if (!res.ok) throw new Error(`Share link not found (${res.status})`);
      record = await res.json();
    } catch (err) {
      appEl.dataset.skin = tool.skin;
      appEl.innerHTML = `
        <header class="ws-topbar">
          <div class="ws-topbar-inner">
            <div class="ws-topbar-left">
              <a class="app-brand-link" href="/" data-nav-link>${appMark(tool.id)}<span>${escapeHtml(tool.name)}</span></a>
            </div>
            <div class="ws-topbar-meta">
              <button type="button" class="btn btn-sm btn-secondary" data-theme-trigger></button>
            </div>
          </div>
        </header>
        <main class="ws-body">
          <div class="panel-card" style="max-width:560px;margin:40px auto;width:100%;">
            <div class="panel-card-head">
              <span class="panel-card-title">${icon('alertTriangle')}Share Link Unavailable</span>
            </div>
            <div class="panel-card-body" style="display:flex;flex-direction:column;gap:14px;">
              <p style="margin:0;color:var(--muted);">${escapeHtml(err.message || 'This shared preview could not be found.')}</p>
              <div><a class="btn btn-primary" href="/" data-nav-link>Open ${escapeHtml(tool.name)}</a></div>
            </div>
          </div>
        </main>`;
      bindGlobalTriggers();
      syncThemeMenuUi();
      return;
    }
  }

  const storyboard = record.storyboard || record;
  state.route = { view: 'share', shareId };
  state.shareRecord = record;
  state.input = record.input || storyboard.input || '';
  state.options = normalizeOptions(tool.id, record.options || storyboard.options || {});
  state.storyboard = { appId: tool.id, appName: tool.name, ...storyboard };
  state.isSamplePreview = false;
  state.aspect = storyboard.aspect || state.options.aspect || tool.defaultAspect || '16:9';
  document.title = storyboard.title ? `${storyboard.title} — ${tool.name}` : tool.stealthMeta?.title || tool.name;

  renderWorkspace();
  mountPlayer();
}

/* ============================================================================
   10 NATIVE STANDALONE 1:1 WORKSPACES
   ============================================================================ */
function getToolTabs(tool, sb) {
  const raw = sb?.liveData?.raw || {};
  switch (tool.id) {
    case 'vibedrop':
      return [
        { id: 'player', label: 'Blueprint Video', icon: 'film' },
        { id: 'spec', label: 'spec/index.md', icon: 'fileText' },
        { id: 'quint', label: 'Quint Model', icon: 'fileCode' },
        { id: 'cli', label: 'Bootstrap CLI', icon: 'terminal' },
        { id: 'launchcut', label: 'LaunchCut Chain', icon: 'video' },
      ];
    case 'shiplog':
      return [
        { id: 'player', label: 'ShipLog Video', icon: 'film' },
        { id: 'commits', label: 'Commits', icon: 'gitCommit', count: raw.commits?.length || 0 },
        { id: 'skill', label: 'SKILL.md', icon: 'terminal' },
      ];
    case 'prwalk':
      return [
        { id: 'player', label: 'Walkthrough Video', icon: 'film' },
        { id: 'diff', label: 'Risk Diff', icon: 'gitPullRequest', count: raw.files?.length || 0 },
        { id: 'comment', label: 'PR Comment', icon: 'fileText' },
      ];
    case 'roastpage':
      return [
        { id: 'player', label: 'Audit Video', icon: 'film' },
        { id: 'issues', label: 'Issues', icon: 'bug', count: (raw.callouts || raw.issues)?.length || 0 },
        { id: 'rewrites', label: 'Rewrites', icon: 'penTool' },
        { id: 'elements', label: 'Elements', icon: 'code2' },
      ];
    case 'releasecast':
      return [
        { id: 'player', label: 'Changelog Video', icon: 'film' },
        { id: 'notes', label: 'Release Notes', icon: 'tag' },
        { id: 'action', label: 'GitHub Action', icon: 'code2' },
      ];
    case 'repotour':
      return [
        { id: 'player', label: 'tour.video', icon: 'film' },
        { id: 'architecture', label: 'architecture.map', icon: 'layers' },
        { id: 'skill', label: 'SKILL.md', icon: 'fileText' },
      ];
    case 'dayrecap':
      return [
        { id: 'player', label: 'Recap Video', icon: 'film' },
        {
          id: 'activity',
          label: 'Daily Log',
          icon: 'clock',
          count: (raw.events || raw.commits || raw.activities || raw.items || []).length || 0,
        },
        { id: 'scanner', label: 'Local Scanner', icon: 'terminal' },
      ];
    default:
      return [];
  }
}

function renderTopbarChrome(tool, sb, isShare) {
  const raw = sb?.liveData?.raw || {};
  const hasSidebar = ['vibedrop', 'launchcut', 'gitwrapped', 'repotour', 'tldrreel'].includes(tool.id);

  let leftChrome = `
    <a class="app-brand-link" href="/" data-nav-link aria-label="${escapeHtml(tool.name)} home">
      ${appMark(tool.id)}
      <span class="app-brand-name">${escapeHtml(tool.name)}</span>
    </a>`;
  let metaPills = `<span class="mono-tag topbar-hide-sm">${escapeHtml(tool.chromeLabel || tool.skin)}</span>`;

  if (tool.id === 'vibedrop') {
    leftChrome = `
      <a class="app-brand-link" href="/" data-nav-link>
        ${appMark('vibedrop')}
        <span class="app-brand-name">VibeDrop</span>
      </a>
      <span class="ws-breadcrumb-sep">/</span>
      <span class="mono" style="font-size:12px;color:var(--muted);">VibeStack Studio</span>`;
    metaPills = `<span class="mono-tag topbar-hide-sm">Node 26 · Quint · Dafny 4.11 · Bombadil</span>`;
  } else if (tool.id === 'shiplog') {
    const repoLabel = raw.repo || raw.fullName || state.input || tool.placeholder;
    const stars = raw.stars ?? raw.stargazers_count;
    leftChrome = `
      <a class="app-brand-link" href="/" data-nav-link aria-label="ShipLog home">
        ${appMark('shiplog')}
      </a>
      <div class="ws-breadcrumb">
        ${icon('bookMarked', 'icon-sm')}
        <span class="mono">${escapeHtml(repoLabel)}</span>
        <span class="mono-tag">Public</span>
      </div>`;
    metaPills = stars !== undefined
      ? `<span class="mono-tag topbar-hide-sm">${icon('star', 'icon-sm')} ${escapeHtml(String(stars))}</span>`
      : `<span class="mono-tag topbar-hide-sm">ShipLog</span>`;
  } else if (tool.id === 'launchcut') {
    leftChrome = `
      <a class="app-brand-link" href="/" data-nav-link>
        ${appMark('launchcut')}
        <span class="app-brand-name">LaunchCut</span>
      </a>
      <span class="ws-breadcrumb-sep">/</span>
      <span class="mono" style="font-size:12px;color:var(--muted);">30fps · ${escapeHtml(state.aspect)} · Studio NLE</span>`;
    metaPills = `<span class="mono-tag topbar-hide-sm">WebM + Remotion</span>`;
  } else if (tool.id === 'prwalk') {
    const prState = String(raw.state || (raw.merged ? 'merged' : 'open')).toLowerCase();
    const isMerged = prState === 'merged' || Boolean(raw.merged);
    const prNum = raw.number ? `#${raw.number}` : 'PR';
    leftChrome = `
      <a class="app-brand-link" href="/" data-nav-link aria-label="PRWalk home">
        ${appMark('prwalk')}
      </a>
      <div class="ws-breadcrumb">
        <span class="pr-pill ${isMerged ? 'pr-pill-merged' : 'pr-pill-open'}">${icon(isMerged ? 'gitMerge' : 'gitPullRequest', 'icon-sm')} ${isMerged ? 'Merged' : 'Open'}</span>
        <span>${escapeHtml(raw.title || sb?.title || 'Pull Request Walkthrough')}</span>
        <span class="mono" style="color:var(--muted);font-weight:400;">${escapeHtml(prNum)}</span>
      </div>`;
    metaPills =
      raw.additions !== undefined || raw.deletions !== undefined
        ? `<span class="diff-stat topbar-hide-sm"><span class="diff-add">+${Number(raw.additions || 0)}</span><span class="diff-del">-${Number(raw.deletions || 0)}</span></span>`
        : `<span class="mono-tag topbar-hide-sm">PRWalk</span>`;
  } else if (tool.id === 'chalkboard') {
    leftChrome = `
      <a class="app-brand-link" href="/" data-nav-link>
        ${appMark('chalkboard')}
        <span class="app-brand-name">Chalkboard</span>
      </a>
      <span class="ws-breadcrumb-sep">/</span>
      <span class="mono" style="font-size:12px;color:var(--muted);">Visual Explainer</span>`;
    metaPills = `<span class="mono-tag topbar-hide-sm">${escapeHtml((state.options.pace || '3b1b').toUpperCase())}</span>`;
  } else if (tool.id === 'roastpage') {
    leftChrome = `
      <a class="app-brand-link" href="/" data-nav-link>
        ${appMark('roastpage')}
        <span class="app-brand-name">RoastPage</span>
      </a>
      <span class="ws-breadcrumb-sep">/</span>
      <span class="mono" style="font-size:12px;color:var(--muted);">DevTools Audit</span>`;
    metaPills = `<span class="mono-tag topbar-hide-sm">${escapeHtml((state.options.spice || 'yc').toUpperCase())} Spice</span>`;
  } else if (tool.id === 'gitwrapped') {
    leftChrome = `
      <a class="app-brand-link" href="/" data-nav-link>
        ${appMark('gitwrapped')}
        <span class="app-brand-name">GitWrapped</span>
      </a>
      <span class="ws-breadcrumb-sep">/</span>
      <span class="mono" style="font-size:12px;color:var(--muted);">Commit Receipt</span>`;
    metaPills = `<span class="mono-tag topbar-hide-sm">${escapeHtml((state.options.tone || 'savage').toUpperCase())}</span>`;
  } else if (tool.id === 'releasecast') {
    leftChrome = `
      <a class="app-brand-link" href="/" data-nav-link>
        ${appMark('releasecast')}
        <span class="app-brand-name">ReleaseCast</span>
      </a>
      <span class="ws-breadcrumb-sep">/</span>
      <span class="mono" style="font-size:12px;color:var(--muted);">Changelog</span>`;
    metaPills = raw.releaseTag
      ? `<span class="mono-tag topbar-hide-sm">${escapeHtml(raw.releaseTag)}</span>`
      : `<span class="mono-tag topbar-hide-sm">Linear Notes</span>`;
  } else if (tool.id === 'repotour') {
    const repoLabel = raw.repo || raw.fullName || state.input || tool.placeholder;
    leftChrome = `
      <a class="app-brand-link" href="/" data-nav-link>
        ${appMark('repotour')}
      </a>
      <div class="ws-breadcrumb">
        <span class="mono" style="font-size:12.5px;">${escapeHtml(repoLabel)}</span>
        <span class="ws-breadcrumb-sep">—</span>
        <span style="color:var(--muted);font-weight:500;">RepoTour</span>
      </div>`;
    metaPills = `<span class="mono-tag topbar-hide-sm">Explorer IDE</span>`;
  } else if (tool.id === 'tldrreel') {
    leftChrome = `
      <a class="app-brand-link" href="/" data-nav-link>
        ${appMark('tldrreel')}
        <span class="app-brand-name">TLDRReel</span>
      </a>
      <span class="ws-breadcrumb-sep">/</span>
      <span class="mono" style="font-size:12px;color:var(--muted);">${escapeHtml(state.aspect)} Kinetic Studio</span>`;
    metaPills = `<span class="mono-tag topbar-hide-sm">60s Cut</span>`;
  } else if (tool.id === 'dayrecap') {
    const todayIso = new Date().toISOString().slice(0, 10);
    const subjectLabel = raw.username || raw.user || raw.handle || state.input || tool.placeholder;
    leftChrome = `
      <a class="app-brand-link" href="/" data-nav-link>
        ${appMark('dayrecap')}
        <span class="app-brand-name">DayRecap</span>
      </a>
      <span class="ws-breadcrumb-sep">/</span>
      <span class="mono" style="font-size:12px;color:var(--muted);">Editorial Timeline · ${escapeHtml(String(subjectLabel).slice(0, 32))}</span>`;
    metaPills = `<span class="mono-tag topbar-hide-sm">${icon('clock', 'icon-sm')} ${escapeHtml(raw.date || todayIso)}</span>`;
  }

  return `
    <header class="ws-topbar">
      <div class="ws-topbar-inner">
        <div class="ws-topbar-left">${leftChrome}</div>
        <div class="ws-topbar-meta">
          ${metaPills}
          ${
            hasSidebar
              ? `<button type="button" class="btn btn-sm btn-secondary mobile-panel-trigger" id="mobile-panel-btn">${icon('panelLeft', 'icon-sm')}<span>Panel</span></button>`
              : ''
          }
          ${
            isShare
              ? `<a class="btn btn-sm btn-primary" href="/" data-nav-link>Make Your Own</a>`
              : `<button type="button" class="btn btn-sm btn-secondary topbar-hide-sm" id="ws-top-skill-btn">${icon('terminal', 'icon-sm')}<span>SKILL.md</span></button>`
          }
          <button type="button" class="btn btn-sm btn-secondary" data-theme-trigger aria-haspopup="menu" aria-controls="theme-popover"></button>
        </div>
      </div>
    </header>
  `;
}

function renderSkinSubbar(tool, sb, isShare) {
  const tabs = getToolTabs(tool, sb);
  const showPrPerspective = tool.id === 'prwalk' && !isShare;
  const showTimeframeQuick = tool.id === 'shiplog' && !isShare;
  if (!tabs.length && !showPrPerspective && !showTimeframeQuick) return '';

  const tabsHtml = tabs
    .map(
      (t) => `
      <button type="button" class="skin-tab" role="tab" aria-selected="${state.activeTab === t.id}" data-ws-tab="${t.id}">
        ${icon(t.icon, 'icon-sm')}
        <span>${escapeHtml(t.label)}</span>
        ${t.count ? `<span class="tab-count">${escapeHtml(String(t.count))}</span>` : ''}
      </button>`
    )
    .join('');

  let rightControl = '';
  if (showPrPerspective) {
    const persp = state.options.perspective || 'reviewer';
    rightControl = `
      <div class="pill-group" role="group" aria-label="PR perspective">
        <button type="button" class="pill-choice ${persp === 'reviewer' ? 'is-active' : ''}" aria-pressed="${persp === 'reviewer'}" data-quick-opt="perspective" data-quick-val="reviewer">Reviewer View</button>
        <button type="button" class="pill-choice ${persp === 'author' ? 'is-active' : ''}" aria-pressed="${persp === 'author'}" data-quick-opt="perspective" data-quick-val="author">Author View</button>
      </div>`;
  } else if (showTimeframeQuick) {
    const tf = state.options.timeframe || '7d';
    rightControl = `
      <div class="pill-group" role="group" aria-label="ShipLog timeframe">
        ${['24h', '7d', '14d', '30d']
          .map(
            (v) =>
              `<button type="button" class="pill-choice ${tf === v ? 'is-active' : ''}" aria-pressed="${tf === v}" data-quick-opt="timeframe" data-quick-val="${v}">${v}</button>`
          )
          .join('')}
      </div>`;
  }

  return `
    <div class="skin-subbar">
      <div class="skin-subbar-inner">
        <div class="skin-tabs" role="tablist">${tabsHtml}</div>
        ${rightControl}
      </div>
    </div>`;
}

function renderComposer(tool) {
  const optionsHtml = (tool.options || [])
    .map((opt) => {
      const currentVal = state.options[opt.id] ?? opt.defaultValue;
      if (opt.choices.length <= 4) {
        return `
          <div class="option-group">
            <span class="option-label">${escapeHtml(opt.label)}</span>
            <div class="pill-group" role="group" aria-label="${escapeHtml(opt.label)}">
              ${opt.choices
                .map(
                  (c) => `
                  <button
                    type="button"
                    class="pill-choice ${currentVal === c.value ? 'is-active' : ''}"
                    aria-pressed="${currentVal === c.value}"
                    data-opt-id="${escapeHtml(opt.id)}"
                    data-opt-val="${escapeHtml(c.value)}"
                  >${escapeHtml(c.label)}</button>`
                )
                .join('')}
            </div>
          </div>`;
      }
      return `
        <label class="option-group">
          <span class="option-label">${escapeHtml(opt.label)}</span>
          <select class="select-input" data-opt-select="${escapeHtml(opt.id)}">
            ${opt.choices
              .map(
                (c) =>
                  `<option value="${escapeHtml(c.value)}" ${currentVal === c.value ? 'selected' : ''}>${escapeHtml(c.label)}</option>`
              )
              .join('')}
          </select>
        </label>`;
    })
    .join('');

  const examplesHtml = (tool.examples || [])
    .map(
      (ex) =>
        `<button type="button" class="sample-chip" data-tool-example="${escapeHtml(ex.value)}">${escapeHtml(ex.label)}</button>`
    )
    .join('');

  return `
    <form id="ws-composer-form" class="composer-card" autocomplete="off">
      <div class="composer-head">
        <div>
          <h1 class="composer-title">${escapeHtml(tool.name)}</h1>
          <p class="composer-tagline">${escapeHtml(tool.tagline)}</p>
        </div>
        ${
          state.storyboard?.liveData?.fetched
            ? `<span class="mono-tag">${icon('checkCircle', 'icon-sm')} Live: ${escapeHtml(state.storyboard.liveData.source || 'verified')}</span>`
            : ''
        }
      </div>

      <div class="composer-row">
        <div class="composer-input-wrap">
          <label class="sr-only" for="ws-input">${escapeHtml(tool.inputLabel || 'Input')}</label>
          <textarea
            id="ws-input"
            class="text-area"
            rows="1"
            placeholder="${escapeHtml(tool.placeholder)}"
          >${escapeHtml(state.input)}</textarea>
        </div>
        <button type="submit" class="btn btn-primary" id="ws-generate-btn" ${state.loading ? 'disabled' : ''}>
          ${state.loading ? `<span class="spinner" style="width:14px;height:14px;border-width:2px;"></span><span>Analyzing...</span>` : `${icon('zap', 'icon-sm')}<span>${escapeHtml(tool.ctaLabel || 'Generate')}</span>`}
        </button>
      </div>

      <div class="composer-controls">
        <div class="composer-options">${optionsHtml}</div>
        <div class="composer-examples">
          <span class="example-label">Try:</span>
          ${examplesHtml}
        </div>
      </div>
    </form>`;
}

function renderShareBanner(tool, sb) {
  return `
    <div class="share-banner">
      <div class="share-banner-copy">
        <div class="share-banner-title">${escapeHtml(sb?.title || `${tool.name} Shared Preview`)}</div>
        <div class="share-banner-sub">${escapeHtml(sb?.subtitle || tool.tagline)}</div>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
        <button type="button" class="btn btn-primary" id="share-copy-skill-cta">
          ${icon('terminal', 'icon-sm')}
          <span>Copy Skill to Render 1080p MP4</span>
        </button>
        <a class="btn btn-secondary" href="/" data-nav-link>Make Your Own</a>
      </div>
    </div>`;
}

function renderPlayerStage(tool, sb) {
  const scenes = sb?.scenes || [];
  const totalSec = scenes.reduce((acc, s) => acc + (Number(s.durationSec) || 4), 0) || 1;
  const activeScene = scenes[state.activeSceneIndex] || scenes[0] || {};
  const isVertical = state.aspect === '9:16';

  let running = 0;
  const scenePillsHtml = scenes
    .map((scene, idx) => {
      const start = running;
      running += Number(scene.durationSec) || 4;
      const num = String(idx + 1).padStart(2, '0');
      const shortLabel = cleanKicker(scene.kicker || scene.headline || scene.kind, `Scene ${num}`);
      return `
        <button
          type="button"
          class="scene-pill ${idx === state.activeSceneIndex ? 'is-active' : ''}"
          data-scene-jump="${idx}"
          data-scene-start="${start.toFixed(2)}"
        >
          <span>${num}</span>
          <span>${escapeHtml(shortLabel.slice(0, 24))}</span>
        </button>`;
    })
    .join('');

  const voiceSelectHtml = VOICE_OPTIONS.map(
    (v) => `<option value="${v.id}" ${state.voice === v.id ? 'selected' : ''}>${v.label}</option>`
  ).join('');
  const voiceStatusLabel = formatVoiceStatus(state.voiceStatus);
  const voiceStateAttr = state.voiceStatus?.state || 'idle';

  return `
    <section class="stage-card" aria-label="Live storyboard video player">
      <div class="stage-topbar">
        <div class="stage-title-group">
          <span class="stage-live-badge">${escapeHtml(sb?.badge || (state.isSamplePreview ? 'READY' : 'LIVE'))}</span>
          <span class="stage-title">${escapeHtml(sb?.title || tool.name)}</span>
        </div>
        <div class="stage-controls">
          <span id="player-voice-status" class="voice-status-pill" data-state="${escapeHtml(voiceStateAttr)}">${escapeHtml(voiceStatusLabel)}</span>
          <select id="player-voice-select" class="voice-select" aria-label="Narrator voice">${voiceSelectHtml}</select>
          <button type="button" class="btn btn-sm btn-secondary" id="player-aspect-btn" aria-label="Toggle video aspect ratio">
            ${icon(isVertical ? 'smartphone' : 'monitor', 'icon-sm')}
            <span>${escapeHtml(state.aspect)}</span>
          </button>
          <button type="button" class="btn btn-sm btn-secondary" id="player-mute-btn" aria-label="Toggle Voice and SFX audio">
            ${icon(state.muted ? 'volumeX' : 'volume2', 'icon-sm')}
            <span>${state.muted ? 'Muted' : 'Voice + SFX On'}</span>
          </button>
        </div>
      </div>

      <div class="player-stage">
        <div class="player-frame ${isVertical ? 'is-vertical' : ''}" id="player-frame">
          <canvas id="stage-canvas" class="player-canvas" width="${isVertical ? 720 : 1280}" height="${isVertical ? 1280 : 720}"></canvas>
          <button
            type="button"
            id="player-overlay-play"
            class="player-overlay-play ${!state.playing && !state.loading && state.currentTime < 0.05 ? 'is-visible' : ''}"
            aria-label="Play storyboard preview"
          >
            <span class="player-overlay-pill">
              ${icon('play', 'icon-sm')}
              <span>Play Preview</span>
            </span>
          </button>
          ${
            state.loading
              ? `<div class="player-loading-overlay"><div class="spinner"></div><span>Fetching live data &amp; building scenes...</span></div>`
              : ''
          }
        </div>
      </div>

      <div class="player-transport">
        <div class="transport-row">
          <button type="button" class="btn btn-sm btn-primary" id="player-play-btn" aria-label="Play or pause">
            ${icon(state.playing ? 'pause' : 'play', 'icon-sm')}
            <span id="player-play-label">${state.playing ? 'Pause' : 'Play'}</span>
          </button>
          <input
            type="range"
            id="player-scrubber"
            class="scrubber"
            min="0"
            max="${totalSec.toFixed(2)}"
            step="0.05"
            value="0"
            aria-label="Seek timeline"
          >
          <span id="player-timecode" class="timecode">00:00 / ${formatTime(totalSec)}</span>
        </div>
        <div class="scene-pills" id="scene-pills">${scenePillsHtml}</div>
      </div>

      <div class="narration-bar">
        <span class="narration-tag" id="narration-scene-tag">${escapeHtml(cleanKicker(activeScene.kicker, `Scene ${state.activeSceneIndex + 1}`))}</span>
        <p class="narration-text" id="narration-text">${escapeHtml(activeScene.narration || activeScene.body || '')}</p>
      </div>
    </section>`;
}

function getPreferredAgentLabel(pref, catalog = null) {
  if (!pref?.id) return null;
  const names = {
    antigravity: 'Antigravity',
    'claude-code': pref.mode === 'desktop' ? 'Claude Desktop' : pref.mode === 'cli' ? 'Claude CLI' : 'Claude Code',
    codex: pref.mode === 'work' ? 'ChatGPT Work' : 'Codex',
    'grok-bot': 'Grok Bot',
    'grok-build': 'Grok Build',
    hermes: 'Hermes',
    openclaw: 'OpenClaw',
    't3-code': 'T3 Code',
    'github-copilot': 'Copilot',
    'vscode-agents': 'VS Code',
    'claude-cowork': 'Claude Cowork',
    kimi: 'Kimi',
    zcode: 'ZCode',
    'meta-muse': 'Meta Muse',
    muse: 'Meta Muse',
    opencode: 'OpenCode',
    'chatgpt-web': 'ChatGPT Web',
    'claude-web': 'Claude Web',
    'grok-web': 'Grok Web',
  };
  if (names[pref.id]) return names[pref.id];
  const fromCat = catalog?.all?.find?.((a) => a.id === pref.id);
  if (fromCat?.name) return fromCat.name;
  return pref.id;
}

function renderActionBar(isShare) {
  const pref = getPreferredAgent();
  const prefLabel = getPreferredAgentLabel(pref);
  return `
    <div class="action-bar" role="toolbar" aria-label="Export and agent actions">
      ${
        prefLabel
          ? `<div class="split-btn-group">
              <button type="button" class="btn btn-primary split-btn-main" id="act-run-preferred">
                ${icon('arrowUpRight', 'icon-sm')}
                <span>Run in ${escapeHtml(prefLabel)}</span>
              </button>
              <button type="button" class="btn btn-primary split-btn-caret" id="act-open-ai" aria-label="Choose a different AI agent" title="Switch agent">
                ${icon('chevronDown', 'icon-sm')}
              </button>
            </div>`
          : `<button type="button" class="btn btn-primary" id="act-open-ai">
              ${icon('arrowUpRight', 'icon-sm')}
              <span>Make Studio Video</span>
            </button>`
      }
      <button type="button" class="btn btn-secondary" id="act-copy-skill">
        ${icon('copy', 'icon-sm')}
        <span>Copy Command</span>
      </button>
      <button type="button" class="btn btn-secondary" id="act-export-webm" ${state.exporting ? 'disabled' : ''}>
        ${icon('video', 'icon-sm')}
        <span id="act-export-webm-label">${state.exporting ? 'Exporting WebM...' : 'Export WebM'}</span>
      </button>
      <button type="button" class="btn btn-secondary" id="act-save-card">
        ${icon('image', 'icon-sm')}
        <span>Save Card PNG</span>
      </button>
      ${
        !isShare
          ? `<button type="button" class="btn btn-secondary" id="act-share-link">
              ${icon('share2', 'icon-sm')}
              <span>Share Link</span>
            </button>`
          : ''
      }
      <div class="action-bar-spacer"></div>
      <button type="button" class="btn btn-ghost" id="act-inspect-skill">
        ${icon('fileCode', 'icon-sm')}
        <span>Inspect SKILL.md</span>
      </button>
    </div>`;
}

function renderMetricsRow(sb) {
  const metrics = sb?.metrics || [];
  if (!metrics.length) return '';
  return `
    <div class="metrics-row">
      ${metrics
        .slice(0, 6)
        .map(
          (m) => `
          <div class="metric-tile">
            <span class="metric-label">${escapeHtml(m.label)}</span>
            <span class="metric-value">${escapeHtml(String(m.value))}</span>
          </div>`
        )
        .join('')}
    </div>`;
}

/* Skin-specific extra widgets */
function renderNleTimeline(sb) {
  const scenes = sb?.scenes || [];
  if (!scenes.length) return '';
  const totalSec = scenes.reduce((a, s) => a + (Number(s.durationSec) || 4), 0) || 1;
  let offset = 0;
  const blocks = scenes.map((s, idx) => {
    const start = offset;
    const dur = Number(s.durationSec) || 4;
    offset += dur;
    const pct = (dur / totalSec) * 100;
    return { idx, start, dur, pct, s };
  });

  const makeLane = (label, fn) => `
    <div class="nle-track-row">
      <span class="nle-track-label">${label}</span>
      <div class="nle-track-lane">
        ${blocks
          .map(
            (b) => `
            <button
              type="button"
              class="nle-clip ${b.idx === state.activeSceneIndex ? 'is-active' : ''} ${label !== 'VIDEO' ? 'nle-clip-muted' : ''}"
              style="flex: ${b.pct.toFixed(2)} 0 0;"
              data-scene-jump="${b.idx}"
              data-scene-start="${b.start.toFixed(2)}"
              title="${escapeHtml(b.s.headline || '')}"
            >${escapeHtml(fn(b))}</button>`
          )
          .join('')}
      </div>
    </div>`;

  return `
    <section class="nle-timeline" aria-label="Multi-track NLE timeline">
      <div class="nle-timeline-head">
        <span>TIMELINE · 4 TRACKS</span>
        <span>${scenes.length} SCENES · ${formatTime(totalSec)}</span>
      </div>
      <div class="nle-tracks">
        <div class="nle-playhead" id="nle-playhead" style="left:86px;"></div>
        ${makeLane('VIDEO', (b) => `${String(b.idx + 1).padStart(2, '0')} ${String(b.s.kicker || b.s.kind || '').replace(/^\d+\s*\/\s*/, '').trim()}`)}
        ${makeLane('VOICE', (b) => b.s.narration || 'Narration')}
        ${makeLane('SFX', (b) => b.s.sfx || 'whoosh')}
        ${makeLane('CAPTIONS', (b) => b.s.headline || 'Caption')}
      </div>
    </section>`;
}

function renderLighthouseRings(sb) {
  const raw = sb?.liveData?.raw || {};
  const subs = raw.subscores || {};
  const baseScore = Number(raw.score ?? raw.overallScore ?? 72);
  const clamp = (n) => Math.max(8, Math.min(100, Math.round(n)));
  const rings = [
    { label: 'Overall UX', score: clamp(baseScore) },
    { label: 'Copy Clarity', score: clamp(subs.clarity ?? raw.clarityScore ?? baseScore + 4) },
    { label: 'CTA Focus', score: clamp(subs.cta ?? raw.ctaScore ?? baseScore - 6) },
    { label: 'Page Weight', score: clamp(subs.weight ?? raw.weightScore ?? baseScore + 10) },
  ];
  const r = 24;
  const circ = 2 * Math.PI * r;

  return `
    <div class="lighthouse-strip" aria-label="Lighthouse UX audit scores">
      ${rings
        .map((item) => {
          const offset = circ * (1 - item.score / 100);
          const tier = item.score >= 80 ? 'good' : item.score >= 55 ? 'warn' : 'bad';
          return `
            <div class="lh-card">
              <div class="lh-ring">
                <svg viewBox="0 0 60 60" aria-hidden="true">
                  <circle class="lh-ring-bg" cx="30" cy="30" r="${r}"/>
                  <circle class="lh-ring-fg ${tier}" cx="30" cy="30" r="${r}" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"/>
                </svg>
                <span class="lh-score-num">${item.score}</span>
              </div>
              <span class="lh-label">${escapeHtml(item.label)}</span>
            </div>`;
        })
        .join('')}
    </div>`;
}

function renderChalkboardChapters(sb) {
  const scenes = sb?.scenes || [];
  if (!scenes.length) return '';
  let offset = 0;
  return `
    <section class="panel-card">
      <div class="panel-card-head">
        <span class="panel-card-title">${icon('penTool', 'icon-sm')}Chapter Scrubber</span>
        <span class="mono-tag">${scenes.length} visual beats</span>
      </div>
      <div class="panel-card-body">
        <div class="beat-card-list">
          ${scenes
            .map((s, idx) => {
              const start = offset;
              offset += Number(s.durationSec) || 4;
              return `
                <button
                  type="button"
                  class="beat-card ${idx === state.activeSceneIndex ? 'is-active' : ''}"
                  data-scene-jump="${idx}"
                  data-scene-start="${start.toFixed(2)}"
                >
                  <div class="beat-card-top">
                    <span>CH ${String(idx + 1).padStart(2, '0')} · ${escapeHtml(s.kind || 'scene')}</span>
                    <span>${formatTime(start)}</span>
                  </div>
                  <div class="beat-card-title">${escapeHtml(s.headline || s.kicker)}</div>
                  <div class="beat-card-body">${escapeHtml(s.narration || s.body || '')}</div>
                </button>`;
            })
            .join('')}
        </div>
      </div>
    </section>`;
}

function renderSecondaryTabContent(tool, sb) {
  const raw = sb?.liveData?.raw || {};
  const art = sb?.artifacts || {};

  if (tool.id === 'vibedrop') {
    const fullSpec = raw.specMarkdown || art.vibestackSpec || '# Run Generate VibeStack Spec to synthesize full specification.';
    if (state.activeTab === 'spec') {
      return renderCodePanel('spec/index.md', fullSpec, 'Copy spec/index.md');
    }
    if (state.activeTab === 'quint') {
      const quintMatch = fullSpec.match(/```(?:quint|qnt)[\r\n]+([\s\S]*?)```/i);
      const quintCode =
        raw.quintCode ||
        raw.quintModel ||
        (quintMatch ? quintMatch[1].trim() : null) ||
        `module AppState {\n  // Generated Quint formal state machine for: ${sb?.input || state.input}\n  type State = { balance: int, status: str }\n  var state: State\n  action init = { state' = { balance: 0, status: "ready" } }\n  val safetyInvariant = state.balance >= 0\n}`;
      return renderCodePanel('models/state.qnt', quintCode, 'Copy Quint Model');
    }
    if (state.activeTab === 'cli') {
      const slug = raw.slug || (sb?.input || state.input || 'my-app')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 28) || 'vibestack-app';
      const bootCmd = raw.bootstrapCmd || raw.bootstrapCommand || `pnpm dlx --package=https://github.com/lalalune/vibestack/releases/latest/download/create-vibestack.tgz create-vibestack ${slug}`;
      const adoptLine = raw.adoptCmd ? `\n\n# Or adopt into an existing repo:\n${raw.adoptCmd}` : '';
      const cliBlock = `# 1. Scaffold with official VibeStack release\n${bootCmd}${adoptLine}\n\n# 2. Verify toolchain (Node 26, Quint, Dafny 4.11, Bombadil)\ncd ${slug}\npnpm exec vibestack doctor --install\npnpm check\n\n# 3. Hand this one-line skill command to your coding agent:\n${art.oneLineCommand || buildOneLineSkillCommand(tool, sb?.input)}`;
      return renderCodePanel('VibeStack Bootstrap CLI', cliBlock, 'Copy CLI Commands');
    }
    if (state.activeTab === 'launchcut') {
      const chainText =
        raw.launchcutPrompt ||
        `After pnpm check passes, read ${window.location.origin}/skills/launchcut.md and follow it for ${sb?.input || state.input}`;
      return renderCodePanel('Chained LaunchCut Promo Spec', chainText, 'Copy LaunchCut Prompt');
    }
  }

  if (tool.id === 'shiplog' && state.activeTab === 'commits') {
    const commits = raw.commits || [];
    if (!commits.length) {
      return renderEmptyDataPanel('Recent Commits', 'Run Build ShipLog Video to pull live commits from GitHub.');
    }
    return `
      <section class="panel-card">
        <div class="panel-card-head">
          <span class="panel-card-title">${icon('gitCommit', 'icon-sm')}Recent Commits (${commits.length})</span>
          <span class="mono-tag">${escapeHtml(raw.repo || raw.fullName || sb?.input || '')}</span>
        </div>
        <div class="data-list">
          ${commits
            .slice(0, 20)
            .map(
              (c) => `
              <div class="data-row">
                <div class="data-row-main">
                  <div class="data-row-title">${escapeHtml(c.message || c.title || 'Commit')}</div>
                  <div class="data-row-sub">${escapeHtml(c.author || 'contributor')} · ${escapeHtml(c.date || c.when || '')}</div>
                </div>
                <span class="mono-tag">${escapeHtml(String(c.sha || '').slice(0, 7) || 'HEAD')}</span>
              </div>`
            )
            .join('')}
        </div>
      </section>`;
  }

  if (tool.id === 'prwalk') {
    if (state.activeTab === 'diff') {
      const files = raw.files || [];
      if (!files.length) {
        return renderEmptyDataPanel('Changed Files & Risk Hotspots', 'Run Explain Pull Request to fetch live PR files and blast radius.');
      }
      return `
        <section class="panel-card">
          <div class="panel-card-head">
            <span class="panel-card-title">${icon('gitPullRequest', 'icon-sm')}Risk Diff Analysis (${files.length} files)</span>
            <span class="mono-tag">${escapeHtml(state.options.perspective || 'reviewer')} view</span>
          </div>
          <div class="data-list">
            ${files
              .slice(0, 30)
              .map(
                (f) => `
                <div class="data-row">
                  <div class="data-row-main">
                    <div class="data-row-title mono" style="font-size:12.5px;">${escapeHtml(f.filename || f.path || '')}</div>
                    <div class="data-row-sub">${escapeHtml(f.risk || f.status || 'modified')}</div>
                  </div>
                  <span class="diff-stat">
                    <span class="diff-add">+${Number(f.additions || 0)}</span>
                    <span class="diff-del">-${Number(f.deletions || 0)}</span>
                  </span>
                </div>`
              )
              .join('')}
          </div>
        </section>`;
    }
    if (state.activeTab === 'comment') {
      return renderCodePanel('Copyable GitHub PR Comment (Markdown)', art.prCommentMd || 'Run Explain Pull Request to build the Markdown review summary.', 'Copy PR Comment');
    }
  }

  if (tool.id === 'roastpage') {
    if (state.activeTab === 'issues') {
      const issues = raw.callouts || raw.issues || (sb?.scenes || []).filter((s) => s.kind === 'roast' || s.kind === 'kinetic').map((s) => ({ label: s.headline, detail: s.body, severity: 'high' }));
      return `
        <section class="panel-card">
          <div class="panel-card-head">
            <span class="panel-card-title">${icon('bug', 'icon-sm')}UX &amp; Copy Audit Issues</span>
            <span class="mono-tag">${escapeHtml(state.options.spice || 'yc')} mode</span>
          </div>
          <div class="data-list">
            ${issues
              .map(
                (it) => `
                <div class="data-row">
                  <div class="data-row-main">
                    <div class="data-row-title">${escapeHtml(it.label || it.title || String(it))}${it.selector ? ` <span class="mono" style="font-size:11px;color:var(--muted);">(${escapeHtml(it.selector)})</span>` : ''}</div>
                    <div class="data-row-sub">${escapeHtml(it.detail || it.description || '')}${it.fix ? ` — Fix: ${escapeHtml(it.fix)}` : ''}</div>
                  </div>
                  <span class="mono-tag">${escapeHtml(it.severity || 'audit')}</span>
                </div>`
              )
              .join('')}
          </div>
        </section>`;
    }
    if (state.activeTab === 'rewrites') {
      const rewriteText = raw.rewrites
        ? (Array.isArray(raw.rewrites) ? raw.rewrites.map((r) => `${r.label || 'Rewrite'}:\nBefore: ${r.before || 'Current'}\nAfter:  ${r.after || r.text || ''}`).join('\n\n') : JSON.stringify(raw.rewrites, null, 2))
        : `Headline Rewrite:\nBefore: ${raw.originalH1 || raw.h1 || sb?.title || 'Generic headline'}\nAfter:  ${raw.rewrittenH1 || raw.rewrittenHeadline || 'State the concrete developer outcome in 7 words with zero buzzwords.'}\n\nPrimary CTA Rewrite:\nBefore: ${raw.originalCta || 'Get Started'}\nAfter:  ${raw.rewrittenCta || 'Paste a repo and preview in 10 seconds'}`;
      return renderCodePanel('Suggested Copy Rewrites', rewriteText, 'Copy Rewrites');
    }
    if (state.activeTab === 'elements') {
      const domMeta = JSON.stringify(
        {
          url: raw.url || sb?.input,
          domain: raw.domain || null,
          score: raw.score ?? null,
          subscores: raw.subscores || null,
          originalH1: raw.originalH1 || raw.h1 || null,
          htmlKb: raw.htmlKb ?? null,
          scriptCount: raw.scriptCount ?? null,
          stylesheetCount: raw.stylesheetCount ?? null,
          buzzwords: raw.buzzwords || [],
        },
        null,
        2
      );
      return renderCodePanel('Inspected DOM Summary', domMeta, 'Copy JSON');
    }
  }

  if (tool.id === 'releasecast') {
    if (state.activeTab === 'notes') {
      const addedList = raw.added || raw.groups?.added || (sb?.scenes || []).filter((_, i) => i === 1).map((s) => s.headline);
      const improvedList = raw.improved || raw.groups?.improved || (sb?.scenes || []).filter((_, i) => i === 2).map((s) => s.headline);
      const fixedList = raw.fixed || raw.groups?.fixed || (sb?.scenes || []).filter((_, i) => i >= 3).map((s) => s.headline);
      const items = [
        ...(addedList || []).map((t) => ({ kind: 'added', text: t })),
        ...(improvedList || []).map((t) => ({ kind: 'improved', text: t })),
        ...(fixedList || []).map((t) => ({ kind: 'fixed', text: t })),
      ];
      return `
        <section class="panel-card">
          <div class="panel-card-head">
            <span class="panel-card-title">${icon('tag', 'icon-sm')}Structured Release Notes</span>
            <span class="mono-tag">${escapeHtml(raw.releaseTag || raw.tag || 'Latest')}</span>
          </div>
          <div class="data-list">
            ${items
              .map(
                (it) => `
                <div class="data-row">
                  <div class="data-row-main">
                    <div class="data-row-title">${escapeHtml(typeof it.text === 'string' ? it.text : it.text?.title || '')}</div>
                  </div>
                  <span class="linear-pill linear-pill-${it.kind}">${it.kind}</span>
                </div>`
              )
              .join('')}
          </div>
        </section>`;
    }
    if (state.activeTab === 'action') {
      return renderCodePanel('.github/workflows/releasecast.yml', art.githubActionYaml || '# Generate ReleaseCast to render GitHub Action YAML.', 'Copy YAML');
    }
  }

  if (tool.id === 'repotour' && state.activeTab === 'architecture') {
    const entrypoints = raw.readFirst || raw.entrypoints || raw.topFiles || raw.treePaths?.slice(0, 8) || [];
    const layerLines = Array.isArray(raw.layers) && raw.layers.length
      ? `\n\nArchitecture Layers:\n${raw.layers.map((l) => `- ${typeof l === 'string' ? l : `${l.name || l.layer}: ${l.detail || l.summary || (l.files || []).join(', ')}`}`).join('\n')}`
      : '';
    const text = entrypoints.length
      ? `${entrypoints.map((f, i) => `${i + 1}. ${typeof f === 'string' ? f : f.path ? `${f.path}${f.why ? ` — ${f.why}` : ''}` : f.name}`).join('\n')}${layerLines}`
      : 'Run Generate Repo Tour to inspect live architecture layers and top 5 onboarding files.';
    return renderCodePanel('architecture.map — Read These First', text, 'Copy Reading Order');
  }

  if (tool.id === 'dayrecap') {
    if (state.activeTab === 'activity') {
      const entries = raw.events || raw.commits || raw.activities || raw.items || [];
      if (!entries.length) {
        return renderEmptyDataPanel(
          'Daily Activity Log',
          'Run DayRecap above to pull today’s public GitHub pushes, commits, and active repos.'
        );
      }
      return `
        <section class="panel-card">
          <div class="panel-card-head">
            <span class="panel-card-title">${icon('clock', 'icon-sm')}Daily Activity Log (${entries.length})</span>
            <span class="mono-tag">${escapeHtml(raw.username || raw.user || sb?.input || 'Today')}</span>
          </div>
          <div class="data-list">
            ${entries
              .slice(0, 24)
              .map((ev) => {
                const title = typeof ev === 'string' ? ev : ev.message || ev.title || ev.summary || ev.repo || 'Shipped update';
                const sub =
                  typeof ev === 'string'
                    ? ''
                    : [ev.repo || ev.author || '', ev.time || ev.when || ev.age || ev.createdAt || ''].filter(Boolean).join(' · ');
                const tag = typeof ev === 'string' ? 'LOG' : ev.tag || ev.type || ev.category || 'SHIP';
                return `
                  <div class="data-row">
                    <div class="data-row-main">
                      <div class="data-row-title">${escapeHtml(String(title))}</div>
                      ${sub ? `<div class="data-row-sub mono">${escapeHtml(String(sub))}</div>` : ''}
                    </div>
                    <span class="mono-tag">${escapeHtml(String(tag).slice(0, 14))}</span>
                  </div>`;
              })
              .join('')}
          </div>
        </section>`;
    }
    if (state.activeTab === 'scanner') {
      const scannerBlock = [
        '# 1. Scan today\'s local git commits & AI agent sessions (secrets auto-redacted)',
        `curl -sSL ${window.location.origin}/skills/dayrecap-scan.mjs -o dayrecap-scan.mjs`,
        'node dayrecap-scan.mjs --json',
        '',
        '# 2. Or hand this 1-line command directly to your coding agent:',
        art.oneLineCommand || buildOneLineSkillCommand(tool, sb?.input),
      ].join('\n');
      return renderCodePanel('Local Daily Standup Scanner (Zero-Dep, Redacted)', scannerBlock, 'Copy Scanner CLI');
    }
  }

  if (state.activeTab === 'skill') {
    return renderCodePanel(
      `${tool.name} One-Line Agent Command (/SKILL.md)`,
      art.oneLineCommand || buildOneLineSkillCommand(tool, sb?.input),
      'Copy Command'
    );
  }

  return '';
}

function renderCodePanel(title, content, copyLabel = 'Copy') {
  return `
    <section class="panel-card">
      <div class="panel-card-head">
        <span class="panel-card-title">${icon('fileCode', 'icon-sm')}${escapeHtml(title)}</span>
        <button type="button" class="btn btn-sm btn-secondary" data-copy-panel>${icon('copy', 'icon-sm')}<span>${escapeHtml(copyLabel)}</span></button>
      </div>
      <div class="panel-card-body">
        <pre class="code-viewer" id="active-panel-code"><code>${escapeHtml(content)}</code></pre>
      </div>
    </section>`;
}

function renderEmptyDataPanel(title, note) {
  return `
    <section class="panel-card">
      <div class="panel-card-head"><span class="panel-card-title">${escapeHtml(title)}</span></div>
      <div class="panel-card-body"><p style="margin:0;color:var(--muted);">${escapeHtml(note)}</p></div>
    </section>`;
}

/* Skin-specific sidebars */
function renderSidebarContent(tool, sb) {
  const scenes = sb?.scenes || [];
  const activeScene = scenes[state.activeSceneIndex] || scenes[0] || {};
  const raw = sb?.liveData?.raw || {};

  if (tool.id === 'vibedrop') {
    const files = [
      { id: 'player', label: 'blueprint.video', ic: 'film' },
      { id: 'spec', label: 'spec/index.md', ic: 'fileText' },
      { id: 'quint', label: 'models/state.qnt', ic: 'fileCode' },
      { id: 'cli', label: 'create-vibestack.sh', ic: 'terminal' },
      { id: 'launchcut', label: 'launchcut.prompt', ic: 'video' },
    ];
    return `
      <h2 class="ws-sidebar-title">VibeStack Workspace</h2>
      <div class="sidebar-list">
        ${files
          .map(
            (f) => `
            <button type="button" class="sidebar-item ${state.activeTab === f.id ? 'is-active' : ''}" data-ws-tab="${f.id}">
              ${icon(f.ic, 'icon-sm')}
              <span class="sidebar-item-mono">${f.label}</span>
            </button>`
          )
          .join('')}
      </div>
      <h2 class="ws-sidebar-title" style="margin-top:8px;">Formal Stack</h2>
      <div class="thermal-receipt" style="padding:10px 11px;gap:6px;">
        <div class="receipt-row"><span class="receipt-row-key">Runtime</span><span class="receipt-row-val">Node 26</span></div>
        <div class="receipt-row"><span class="receipt-row-key">Model</span><span class="receipt-row-val">Quint</span></div>
        <div class="receipt-row"><span class="receipt-row-key">Proofs</span><span class="receipt-row-val">Dafny 4.11</span></div>
        <div class="receipt-row"><span class="receipt-row-key">UI Fuzz</span><span class="receipt-row-val">Bombadil</span></div>
      </div>`;
  }

  if (tool.id === 'launchcut') {
    return `
      <h2 class="ws-sidebar-title">Beat Inspector</h2>
      <div id="nle-beat-inspector" style="display:flex;flex-direction:column;gap:10px;">
        <div class="thermal-receipt" style="padding:12px;">
          <div class="receipt-row"><span class="receipt-row-key">Scene</span><span class="receipt-row-val" id="insp-idx">#${state.activeSceneIndex + 1} / ${scenes.length}</span></div>
          <div class="receipt-row"><span class="receipt-row-key">Kind</span><span class="receipt-row-val" id="insp-kind">${escapeHtml(activeScene.kind || 'hero')}</span></div>
          <div class="receipt-row"><span class="receipt-row-key">Duration</span><span class="receipt-row-val" id="insp-dur">${Number(activeScene.durationSec || 4).toFixed(1)}s</span></div>
          <div class="receipt-row"><span class="receipt-row-key">SFX Cue</span><span class="receipt-row-val" id="insp-sfx">${escapeHtml(activeScene.sfx || 'whoosh')}</span></div>
        </div>
        <div class="panel-card">
          <div class="panel-card-head"><span class="panel-card-title">Narration Beat</span></div>
          <div class="panel-card-body">
            <div style="font-weight:620;margin-bottom:6px;" id="insp-headline">${escapeHtml(activeScene.headline || '')}</div>
            <p style="margin:0;font-size:12.5px;color:var(--muted);" id="insp-narration">${escapeHtml(activeScene.narration || activeScene.body || '')}</p>
          </div>
        </div>
      </div>`;
  }

  if (tool.id === 'gitwrapped') {
    const metrics = sb?.metrics || [];
    const stamp = raw.archetype || ((state.options.tone || 'savage') === 'savage' ? 'CERTIFIED SHIPPER' : 'TOP BUILDER');
    return `
      <h2 class="ws-sidebar-title">Thermal Receipt</h2>
      <div class="thermal-receipt">
        <div style="text-align:center;">
          <div style="font-weight:700;letter-spacing:0.08em;">GITWRAPPED RECEIPT</div>
          <div style="color:var(--muted);font-size:11px;">${escapeHtml(raw.target || sb?.input || state.input || 'GITHUB AUDIT')}</div>
        </div>
        <hr class="receipt-rule">
        ${metrics
          .map(
            (m) => `
            <div class="receipt-row">
              <span class="receipt-row-key">${escapeHtml(m.label)}</span>
              <span class="receipt-row-val">${escapeHtml(String(m.value))}</span>
            </div>`
          )
          .join('')}
        <hr class="receipt-rule">
        <div style="font-size:11.5px;color:var(--muted);line-height:1.45;">
          ${escapeHtml(activeScene.narration || sb?.subtitle || 'Real public GitHub telemetry compiled into a monochrome receipt.')}
        </div>
        <div class="receipt-stamp">${escapeHtml(stamp)}</div>
      </div>
      <button type="button" class="btn btn-primary" data-trigger-card>
        ${icon('download', 'icon-sm')}
        <span>Download Receipt PNG</span>
      </button>`;
  }

  if (tool.id === 'repotour') {
    const rawFiles = raw.treePaths || raw.readFirst || raw.entrypoints || raw.topFiles || raw.files || [];
    const filePaths = rawFiles.length
      ? rawFiles.slice(0, 22).map((f) => (typeof f === 'string' ? f : f.path || f.name || ''))
      : ['README.md', 'package.json', 'src/index.ts', 'lib/core.js', 'server.mjs'];
    return `
      <h2 class="ws-sidebar-title">Explorer</h2>
      <div class="sidebar-list">
        ${filePaths
          .map(
            (fp, i) => `
            <button type="button" class="sidebar-item ${i === 0 ? 'is-active' : ''}" data-scene-jump="${Math.min(i, Math.max(0, scenes.length - 1))}">
              ${icon(fp.includes('/') ? 'fileCode' : 'fileText', 'icon-sm')}
              <span class="sidebar-item-mono">${escapeHtml(fp)}</span>
            </button>`
          )
          .join('')}
      </div>`;
  }

  if (tool.id === 'tldrreel') {
    let offset = 0;
    return `
      <h2 class="ws-sidebar-title">Beat-by-Beat Script</h2>
      <div class="beat-card-list" id="reel-beat-list">
        ${scenes
          .map((s, idx) => {
            const start = offset;
            offset += Number(s.durationSec) || 4;
            return `
              <button
                type="button"
                class="beat-card ${idx === state.activeSceneIndex ? 'is-active' : ''}"
                data-scene-jump="${idx}"
                data-scene-start="${start.toFixed(2)}"
              >
                <div class="beat-card-top">
                  <span>BEAT ${String(idx + 1).padStart(2, '0')}</span>
                  <span>${formatTime(start)}</span>
                </div>
                <div class="beat-card-title">${escapeHtml(s.headline || s.kicker)}</div>
                <div class="beat-card-body">${escapeHtml(s.narration || s.body || '')}</div>
              </button>`;
          })
          .join('')}
      </div>`;
  }

  return '';
}

function renderWorkspace() {
  const tool = currentTool();
  const sb = state.storyboard;
  const isShare = state.route.view === 'share';

  appEl.dataset.standalone = 'true';
  appEl.dataset.app = tool.id;
  appEl.dataset.skin = tool.skin;

  const mainInner = `
    ${isShare ? renderShareBanner(tool, sb) : renderComposer(tool)}
    ${
      state.error
        ? `<div class="notice-banner is-error"><span>${escapeHtml(state.error)}</span></div>`
        : ''
    }
    ${tool.id === 'roastpage' && state.activeTab === 'player' ? renderLighthouseRings(sb) : ''}
    ${state.activeTab === 'player' ? renderPlayerStage(tool, sb) : renderSecondaryTabContent(tool, sb)}
    ${tool.id === 'launchcut' && state.activeTab === 'player' ? renderNleTimeline(sb) : ''}
    ${renderActionBar(isShare)}
    ${renderMetricsRow(sb)}
    ${tool.id === 'chalkboard' && state.activeTab === 'player' ? renderChalkboardChapters(sb) : ''}
  `;

  if (tool.id === 'repotour') {
    appEl.innerHTML = `
      ${renderTopbarChrome(tool, sb, isShare)}
      <div class="ws-body has-ide-chrome">
        <aside class="ide-activity-rail" aria-label="IDE activity bar">
          <button type="button" class="ide-rail-btn ${state.activeTab === 'player' ? 'is-active' : ''}" data-ws-tab="player" title="Video Tour">${icon('film')}</button>
          <button type="button" class="ide-rail-btn ${state.activeTab === 'architecture' ? 'is-active' : ''}" data-ws-tab="architecture" title="Architecture Map">${icon('layers')}</button>
          <button type="button" class="ide-rail-btn ${state.activeTab === 'skill' ? 'is-active' : ''}" data-ws-tab="skill" title="SKILL.md">${icon('terminal')}</button>
        </aside>
        <aside class="ide-explorer" aria-label="Repository file explorer">
          ${renderSidebarContent(tool, sb)}
        </aside>
        <div class="ide-editor-col">
          ${renderSkinSubbar(tool, sb, isShare)}
          <main class="ide-editor-inner">${mainInner}</main>
        </div>
      </div>
      <footer class="ide-statusbar">
        <div class="ide-statusbar-group">
          <span>${icon('gitBranch', 'icon-sm')} main</span>
          <span>UTF-8</span>
        </div>
        <div class="ide-statusbar-group">
          <span>RepoTour</span>
          <span>${escapeHtml(state.aspect)}</span>
        </div>
      </footer>`;
  } else {
    const leftSide = tool.id === 'vibedrop';
    const rightSide = ['launchcut', 'gitwrapped', 'tldrreel'].includes(tool.id);
    const bodyClass = leftSide
      ? 'ws-body has-left-sidebar'
      : rightSide
        ? 'ws-body has-right-sidebar'
        : 'ws-body';

    appEl.innerHTML = `
      ${renderTopbarChrome(tool, sb, isShare)}
      ${renderSkinSubbar(tool, sb, isShare)}
      <main class="${bodyClass}">
        ${leftSide ? `<aside class="ws-sidebar" aria-label="VibeStack workspace files">${renderSidebarContent(tool, sb)}</aside>` : ''}
        <div class="ws-main-col">${mainInner}</div>
        ${rightSide ? `<aside class="ws-sidebar" aria-label="Inspector panel">${renderSidebarContent(tool, sb)}</aside>` : ''}
      </main>`;
  }

  bindWorkspaceEvents(tool, isShare);
  bindGlobalTriggers();
  syncThemeMenuUi();
}

/* ============================================================================
   PLAYER LIFECYCLE & TARGETED LIVE DOM UPDATES (60FPS SAFE)
   ============================================================================ */
function mountPlayer() {
  const canvas = document.getElementById('stage-canvas');
  if (!canvas || !state.storyboard) return;

  destroyPlayer();
  audio.setMuted(state.muted);
  if (typeof audio.setVoiceEnabled === 'function') {
    audio.setVoiceEnabled(true);
  }

  player = createStoryboardPlayer(canvas, {
    audio,
    onTimeUpdate(currentTime, duration) {
      updateTimeUi(currentTime, duration);
    },
    onSceneChange(sceneIndex) {
      state.activeSceneIndex = sceneIndex;
      updateActiveSceneUi(sceneIndex);
    },
    onVoiceStatus(status) {
      state.voiceStatus = status || { state: 'idle', engine: null, voice: state.voice, loaded: 0, total: 0 };
      syncVoiceStatusUi();
    },
    onEnded() {
      state.playing = false;
      syncPlayButtonUi();
    },
  });

  player.load(state.storyboard, { aspect: state.aspect, voice: state.voice });
  const st = player.getState();
  if (st?.voice) state.voice = st.voice;
  if (st?.voiceStatus) state.voiceStatus = st.voiceStatus;
  syncVoiceStatusUi();
  syncPlayButtonUi();
}

function syncVoiceStatusUi() {
  const pill = document.getElementById('player-voice-status');
  if (!pill) return;
  pill.dataset.state = state.voiceStatus?.state || 'idle';
  pill.textContent = formatVoiceStatus(state.voiceStatus);
}

function updateTimeUi(currentTime, duration) {
  state.currentTime = Number(currentTime) || 0;
  const scrubber = document.getElementById('player-scrubber');
  const tc = document.getElementById('player-timecode');
  const playhead = document.getElementById('nle-playhead');

  if (scrubber && !isScrubbing) {
    scrubber.max = String(Math.max(0.1, duration || 1));
    scrubber.value = String(Math.min(duration || 1, currentTime || 0));
  }
  if (tc) {
    tc.textContent = `${formatTime(currentTime)} / ${formatTime(duration)}`;
  }
  if (playhead && duration > 0) {
    const pct = Math.max(0, Math.min(1, currentTime / duration));
    playhead.style.left = `calc(86px + (100% - 98px) * ${pct.toFixed(4)})`;
  }
  const overlay = document.getElementById('player-overlay-play');
  if (overlay) {
    overlay.classList.toggle('is-visible', !state.playing && !state.loading && state.currentTime < 0.05);
  }
}

function updateActiveSceneUi(sceneIndex) {
  const scenes = state.storyboard?.scenes || [];
  const scene = scenes[sceneIndex] || scenes[0];

  document.querySelectorAll('[data-scene-jump]').forEach((el) => {
    const idx = Number(el.dataset.sceneJump);
    el.classList.toggle('is-active', idx === sceneIndex);
  });

  const tag = document.getElementById('narration-scene-tag');
  const text = document.getElementById('narration-text');
  if (tag && scene) tag.textContent = cleanKicker(scene.kicker, `Scene ${sceneIndex + 1}`);
  if (text && scene) text.textContent = scene.narration || scene.body || '';

  const inspIdx = document.getElementById('insp-idx');
  if (inspIdx && scene) {
    inspIdx.textContent = `#${sceneIndex + 1} / ${scenes.length}`;
    const k = document.getElementById('insp-kind');
    const d = document.getElementById('insp-dur');
    const s = document.getElementById('insp-sfx');
    const h = document.getElementById('insp-headline');
    const n = document.getElementById('insp-narration');
    if (k) k.textContent = scene.kind || 'hero';
    if (d) d.textContent = `${Number(scene.durationSec || 4).toFixed(1)}s`;
    if (s) s.textContent = scene.sfx || 'whoosh';
    if (h) h.textContent = scene.headline || '';
    if (n) n.textContent = scene.narration || scene.body || '';
  }
}

function syncPlayButtonUi() {
  const playBtn = document.getElementById('player-play-btn');
  const overlay = document.getElementById('player-overlay-play');
  if (playBtn) {
    playBtn.innerHTML = `${icon(state.playing ? 'pause' : 'play', 'icon-sm')}<span id="player-play-label">${state.playing ? 'Pause' : 'Play'}</span>`;
  }
  if (overlay) {
    overlay.classList.toggle('is-visible', !state.playing && !state.loading && state.currentTime < 0.05);
  }
}

function togglePlayback() {
  if (!player) return;
  audio.unlock();
  player.togglePlay();
  const st = player.getState();
  state.playing = Boolean(st?.playing);
  syncPlayButtonUi();
}

/* ============================================================================
   API ACTIONS: ANALYZE, EXPORT WEBM, CARD PNG, SHARE LINK, 4-TAB SKILL MODAL
   ============================================================================ */
async function runAnalyze() {
  const tool = currentTool();
  if (!tool || state.loading) return;

  const effectiveInput = (state.input || '').trim() || tool.placeholder;
  state.input = effectiveInput;
  state.loading = true;
  state.error = null;
  state.activeTab = 'player';
  renderWorkspace();
  mountPlayer();

  try {
    const res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tool: tool.id,
        input: effectiveInput,
        options: state.options,
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data || !Array.isArray(data.scenes)) {
      throw new Error(data?.error || `Analysis failed (${res.status})`);
    }

    state.storyboard = { appId: tool.id, appName: tool.name, ...data };
    state.isSamplePreview = false;
    state.aspect = state.options.aspect || data.aspect || tool.defaultAspect || '16:9';
    state.loading = false;
    state.activeSceneIndex = 0;

    renderWorkspace();
    mountPlayer();
    audio.unlock();
    audio.playSfx('pop');
  } catch (err) {
    state.loading = false;
    state.error = err.message || 'Could not analyze target input.';
    renderWorkspace();
    mountPlayer();
  }
}

async function handleExportWebM() {
  if (!player || state.exporting) return;
  const tool = currentTool();
  state.exporting = true;
  const btn = document.getElementById('act-export-webm');
  const lbl = document.getElementById('act-export-webm-label');
  if (btn) btn.disabled = true;
  if (lbl) lbl.textContent = 'Exporting 0%...';

  try {
    await audio.unlock();
    const blob = await player.exportWebM({
      onProgress(p) {
        const pct = Math.min(100, Math.round((Number(p) || 0) * 100));
        if (lbl) lbl.textContent = `Exporting ${pct}%...`;
      },
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${tool.id}-preview.webm`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
    showToast('Exported WebM video');
  } catch (err) {
    showToast(err?.message || 'WebM export unavailable in this browser');
  } finally {
    state.exporting = false;
    if (btn) btn.disabled = false;
    if (lbl) lbl.textContent = 'Export WebM';
    syncPlayButtonUi();
  }
}

function handleOpenCardDialog() {
  const tool = currentTool();
  if (!state.storyboard || !cardDialog || !cardCanvas) return;
  const titleEl = document.getElementById('card-dialog-title');
  if (titleEl) {
    titleEl.textContent = tool.id === 'gitwrapped' ? 'Export Thermal Receipt PNG' : `Export ${tool.name} Card PNG`;
  }
  const meta = renderShareCard(cardCanvas, state.storyboard);
  cardCanvas.dataset.downloadName = meta?.filename || `${tool.id}-card.png`;
  cardDialog.showModal();
}

async function handleCreateShareLink() {
  if (!state.storyboard) return;
  const tool = currentTool();
  const btn = document.getElementById('act-share-link');
  if (btn) btn.disabled = true;

  try {
    const res = await fetch('/api/links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tool: tool.id,
        input: state.input || state.storyboard.input || tool.placeholder,
        options: state.options,
        storyboard: state.storyboard,
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.sharePath) {
      throw new Error(data?.error || `Failed to save share link (${res.status})`);
    }

    const fullUrl = `${window.location.origin}${data.sharePath}`;
    if (shareUrlInput) shareUrlInput.value = fullUrl;
    if (sharePreviewLink) sharePreviewLink.href = data.sharePath;
    const copied = await copyText(fullUrl, 'Share link copied');
    if (shareStatusNote) {
      shareStatusNote.textContent = copied
        ? 'Share URL copied to clipboard.'
        : 'Copy the URL above to share this preview.';
    }
    shareDialog?.showModal();
  } catch (err) {
    showToast(err.message || 'Could not create share link');
  } finally {
    if (btn) btn.disabled = false;
  }
}

function getCurrentLauncherCatalog() {
  const tool = currentTool();
  const activeInput = state.storyboard?.input || state.input || tool.placeholder || '';
  const cmd =
    state.storyboard?.artifacts?.oneLineCommand || buildOneLineSkillCommand(tool, activeInput);
  return buildAgentLauncher({
    prompt: cmd,
    input: activeInput,
    origin: window.location.origin,
    skillSlug: tool.id,
    appName: tool.name,
    draftPrompt: buildFallbackPrompt(tool, state.storyboard),
  });
}

async function launchAgentEntry(entry, modeId = null, catalog = null) {
  const resolvedCatalog = catalog || getCurrentLauncherCatalog();
  const modeObj =
    Array.isArray(entry.modes) && entry.modes.length
      ? entry.modes.find((m) => m.id === modeId) || entry.modes[0]
      : null;
  const targetUrl = modeObj ? modeObj.url : entry.url;
  const isNative = modeObj ? modeObj.native : entry.native;
  const displayName = modeObj ? `${entry.name} (${modeObj.label})` : entry.name;

  setPreferredAgent(entry.id, modeObj ? modeObj.id : null);
  syncPreferredActionButton(resolvedCatalog);

  const textToCopy = entry.id === 'hermes' && entry.cliFallback ? entry.cliFallback : resolvedCatalog.prompt;
  await copyText(textToCopy, `Command copied · opening ${displayName}`);

  if (isNative) {
    window.location.href = targetUrl;
  } else {
    window.open(targetUrl, '_blank', 'noopener,noreferrer');
  }

  renderAgentRecoveryBar(entry, modeObj, resolvedCatalog);
}

function syncPreferredActionButton(catalog = null) {
  const pref = getPreferredAgent();
  const label = getPreferredAgentLabel(pref, catalog);
  const btn = document.getElementById('act-run-preferred');
  if (btn && label) {
    btn.innerHTML = `${icon('arrowUpRight', 'icon-sm')}<span>Run in ${escapeHtml(label)}</span>`;
  }
}

function renderAgentRecoveryBar(entry, modeObj, catalog) {
  const bar = document.getElementById('agent-recovery-bar');
  if (!bar) return;
  const isNative = modeObj ? modeObj.native : entry.native;
  const displayName = modeObj ? `${entry.name} (${modeObj.label})` : entry.name;
  const cloudAgent = catalog.primary.find((a) => a.id === 'claude-code');
  const cloudUrl = cloudAgent?.url || 'https://claude.ai/code/new';

  bar.hidden = false;
  bar.innerHTML = `
    <div class="agent-recovery-main">
      <strong>Command copied + opening ${escapeHtml(displayName)}</strong>
      <span>Didn't open? Paste (Ctrl+V / Cmd+V) directly inside ${escapeHtml(entry.name)}, or pick a backup below.</span>
    </div>
    <div class="agent-recovery-actions">
      ${
        entry.downloadUrl
          ? `<a class="btn btn-sm btn-secondary" href="${escapeHtml(entry.downloadUrl)}" target="_blank" rel="noopener noreferrer">Get ${escapeHtml(entry.name)}</a>`
          : ''
      }
      ${
        isNative
          ? `<a class="btn btn-sm btn-secondary" href="${escapeHtml(cloudUrl)}" target="_blank" rel="noopener noreferrer">Run in Browser Cloud</a>`
          : ''
      }
      <button type="button" class="btn btn-sm btn-ghost" id="agent-recovery-webm">Export WebM Here</button>
    </div>
  `;
  bar.querySelector('#agent-recovery-webm')?.addEventListener('click', () => {
    agentDialog?.close();
    handleExportWebM();
  });
}

function openAgentDialog() {
  const dlg = ensureAgentDialog();
  const body = document.getElementById('agent-dialog-body');
  if (!body) return;

  const catalog = getCurrentLauncherCatalog();
  const initialPref = getPreferredAgent();
  const desktopAgents = [...catalog.primary, ...catalog.more];
  const modeState = new Map();
  for (const agent of desktopAgents) {
    if (agent.modes) {
      const initial =
        initialPref?.id === agent.id && initialPref.mode
          ? initialPref.mode
          : agent.defaultMode || agent.modes[0].id;
      modeState.set(agent.id, initial);
    }
  }

  let wizStep = 1;
  let pickedId =
    initialPref && desktopAgents.some((a) => a.id === initialPref.id)
      ? initialPref.id
      : desktopAgents[0].id;
  let lastLaunched = null;

  const renderCompactRow = (agent) => `
    <div class="agent-row">
      <button type="button" class="agent-row-btn" data-launch-agent="${escapeHtml(agent.id)}">
        <span class="agent-row-icon">${agent.icon}</span>
        <span class="agent-row-copy">
          <span class="agent-row-name">${escapeHtml(agent.name)} <span class="agent-row-badge">${escapeHtml(agent.badge)}</span></span>
          <span class="agent-row-sub">${escapeHtml(agent.subtitle)}</span>
        </span>
        ${icon('arrowUpRight', 'icon-sm')}
      </button>
    </div>`;

  const renderWizard = ({ focusSelector = null } = {}) => {
    const currentPref = getPreferredAgent();
    const picked = desktopAgents.find((a) => a.id === pickedId) || desktopAgents[0];
    const activeModeId = modeState.get(picked.id) || (picked.modes ? picked.defaultMode || picked.modes[0].id : null);
    const activeModeObj = picked.modes ? picked.modes.find((m) => m.id === activeModeId) || picked.modes[0] : null;
    const launchCta =
      picked.id === 'hermes'
        ? `Copy Command & Install in ${picked.name}`
        : `Copy Command & Open ${activeModeObj ? `${picked.name} (${activeModeObj.label})` : picked.name}`;

    if (wizStep === 1) {
      const cloudSub = catalog.repo
        ? `Opens Claude Code Cloud directly with your command & ${catalog.repo} preloaded`
        : 'Opens Claude Code Cloud directly with your command preloaded';
      const isMobilePlatform = catalog.platform === 'ios' || catalog.platform === 'android';
      const appOptionTitle = isMobilePlatform
        ? 'I have an AI app on my device'
        : 'I have an AI app on my computer';
      const appOptionSub = isMobilePlatform
        ? 'Claude, Codex / ChatGPT, Grok Bot, Grok Build, OpenClaw, Kimi, Meta Muse'
        : 'Antigravity, Codex / ChatGPT, Grok Bot, Grok Build, Claude, Hermes, OpenClaw';

      body.innerHTML = `
        <div class="agent-section-label">
          <span>Step 1 of 2</span>
          ${catalog.repo ? `<span class="mono-tag">repo: ${escapeHtml(catalog.repo)}</span>` : ''}
        </div>

        <div class="wiz-choices">
          <button type="button" class="wiz-choice" id="wiz-go-desktop">
            <span class="wiz-choice-icon">${icon('terminal', 'icon-md')}</span>
            <span class="wiz-choice-copy">
              <span class="wiz-choice-top">
                <strong>${escapeHtml(appOptionTitle)}</strong>
                <span class="agent-card-badge">1080p MP4</span>
              </span>
              <span class="wiz-choice-sub">${escapeHtml(appOptionSub)}</span>
            </span>
            <span class="wiz-choice-arrow" aria-hidden="true">${icon('arrowRight', 'icon-sm')}</span>
          </button>

          <button type="button" class="wiz-choice" id="wiz-go-cloud">
            <span class="wiz-choice-icon">${icon('monitor', 'icon-md')}</span>
            <span class="wiz-choice-copy">
              <span class="wiz-choice-top">
                <strong>Run in my browser (nothing to install)</strong>
                <span class="agent-card-badge">Zero install</span>
              </span>
              <span class="wiz-choice-sub">${escapeHtml(cloudSub)}</span>
            </span>
            <span class="wiz-choice-arrow" aria-hidden="true">${icon('arrowRight', 'icon-sm')}</span>
          </button>

          <button type="button" class="wiz-choice wiz-choice-dash" id="wiz-go-webm">
            <span class="wiz-choice-icon">${icon('video', 'icon-md')}</span>
            <span class="wiz-choice-copy">
              <span class="wiz-choice-top">
                <strong>Skip AI — just save the video right here</strong>
                <span class="agent-card-badge">Instant</span>
              </span>
              <span class="wiz-choice-sub">Download a browser WebM video + PNG card directly from this tab</span>
            </span>
            <span class="wiz-choice-arrow" aria-hidden="true">${icon('arrowRight', 'icon-sm')}</span>
          </button>
        </div>

        <div class="agent-recovery-bar" id="agent-recovery-bar" hidden></div>

        <details class="agent-drawer">
          <summary class="agent-drawer-summary">Copy 1-line command or draft script in web chat</summary>
          <div class="agent-drawer-list">
            <div class="agent-cmd-strip">
              <code class="agent-cmd-code" id="agent-cmd-preview">${escapeHtml(catalog.prompt)}</code>
              <button type="button" class="btn btn-sm btn-secondary" id="agent-cmd-copy">
                ${icon('copy', 'icon-sm')}
                <span>Copy</span>
              </button>
            </div>
            ${catalog.draftOnly.map(renderCompactRow).join('')}
          </div>
        </details>
      `;

      body.querySelector('#wiz-go-desktop')?.addEventListener('click', () => {
        wizStep = 2;
        renderWizard({ focusSelector: `[data-wiz-pick="${CSS.escape ? CSS.escape(pickedId) : pickedId}"]` });
      });

      body.querySelector('#wiz-go-cloud')?.addEventListener('click', async () => {
        const cc = catalog.primary.find((a) => a.id === 'claude-code');
        if (!cc) return;
        lastLaunched = { entry: cc, modeObj: cc.modes?.find((m) => m.id === 'cloud') || null };
        await launchAgentEntry(cc, 'cloud', catalog);
      });

      body.querySelector('#wiz-go-webm')?.addEventListener('click', () => {
        dlg.close();
        handleExportWebM();
      });

      body.querySelector('#agent-cmd-copy')?.addEventListener('click', () => {
        copyText(catalog.prompt, '1-line agent command copied');
      });

      body.querySelectorAll('[data-launch-agent]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const entry = catalog.all.find((a) => a.id === btn.dataset.launchAgent);
          if (!entry) return;
          lastLaunched = { entry, modeObj: null };
          await launchAgentEntry(entry, null, catalog);
        });
      });
    } else {
      const modePills = picked.modes
        ? `<div class="agent-mode-pills wiz-mode-pills" role="group" aria-label="${escapeHtml(picked.name)} mode">
            ${picked.modes
              .map(
                (m) => `
              <button type="button" class="agent-mode-pill ${m.id === activeModeId ? 'is-active' : ''}" aria-pressed="${String(m.id === activeModeId)}" data-wiz-mode="${escapeHtml(m.id)}">
                ${escapeHtml(m.label)}
              </button>`,
              )
              .join('')}
          </div>`
        : '';

      body.innerHTML = `
        <div class="wiz-step-bar">
          <span class="agent-section-label">Step 2 of 2 · Pick your app</span>
          <button type="button" class="btn btn-sm btn-secondary" id="wiz-back">
            ${icon('arrowLeft', 'icon-sm')}
            <span>Back</span>
          </button>
        </div>

        <div class="wiz-chips" role="radiogroup" aria-label="Choose your AI app">
          ${desktopAgents
            .map((a) => {
              const isSelected = a.id === picked.id;
              const isLastUsed = Boolean(currentPref && currentPref.id === a.id);
              return `
            <button
              type="button"
              class="wiz-chip ${isSelected ? 'is-active' : ''} ${isLastUsed ? 'is-preferred' : ''}"
              data-wiz-pick="${escapeHtml(a.id)}"
              role="radio"
              aria-checked="${String(isSelected)}"
              tabindex="${isSelected ? '0' : '-1'}"
            >
              <span class="wiz-chip-icon">${a.icon}</span>
              <span class="wiz-chip-name">${escapeHtml(a.name)}</span>
              ${isLastUsed ? '<span class="wiz-chip-tag">Last used</span>' : ''}
            </button>`;
            })
            .join('')}
        </div>

        <div class="wiz-detail-card">
          <div class="wiz-detail-top">
            <div class="wiz-detail-ident">
              <span class="agent-card-icon">${picked.icon}</span>
              <div class="wiz-detail-text">
                <div class="agent-card-name">${escapeHtml(picked.name)}</div>
                <div class="agent-card-sub">${escapeHtml(picked.subtitle)}</div>
              </div>
            </div>
            <span class="agent-card-badge">${escapeHtml(picked.badge)}</span>
          </div>
          ${modePills}
          <div class="wiz-detail-actions">
            <button type="button" class="btn btn-primary wiz-launch-btn" id="wiz-launch">
              ${icon('arrowUpRight', 'icon-sm')}
              <span>${escapeHtml(launchCta)}</span>
            </button>
            ${
              picked.cliFallback
                ? `<button type="button" class="btn btn-secondary" id="wiz-copy-cli" title="Copy CLI install command">Copy CLI</button>`
                : ''
            }
          </div>
          <div class="wiz-hint">${escapeHtml(picked.fallbackHint)}</div>
        </div>

        <div class="agent-recovery-bar" id="agent-recovery-bar" hidden></div>

        <div class="agent-cmd-strip">
          <code class="agent-cmd-code" id="agent-cmd-preview">${escapeHtml(catalog.prompt)}</code>
          <button type="button" class="btn btn-sm btn-secondary" id="agent-cmd-copy">
            ${icon('copy', 'icon-sm')}
            <span>Copy</span>
          </button>
        </div>
      `;

      body.querySelector('#wiz-back')?.addEventListener('click', () => {
        wizStep = 1;
        renderWizard({ focusSelector: '#wiz-go-desktop' });
      });

      const chipEls = Array.from(body.querySelectorAll('[data-wiz-pick]'));
      chipEls.forEach((chip, idx) => {
        chip.addEventListener('click', () => {
          pickedId = chip.dataset.wizPick;
          lastLaunched = null;
          renderWizard({ focusSelector: `[data-wiz-pick="${CSS.escape ? CSS.escape(pickedId) : pickedId}"]` });
        });
        chip.addEventListener('keydown', (e) => {
          let nextIdx = -1;
          if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
            nextIdx = (idx + 1) % chipEls.length;
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
            nextIdx = (idx - 1 + chipEls.length) % chipEls.length;
          } else if (e.key === 'Home') {
            nextIdx = 0;
          } else if (e.key === 'End') {
            nextIdx = chipEls.length - 1;
          }
          if (nextIdx >= 0) {
            e.preventDefault();
            const nextId = chipEls[nextIdx].dataset.wizPick;
            pickedId = nextId;
            lastLaunched = null;
            renderWizard({ focusSelector: `[data-wiz-pick="${CSS.escape ? CSS.escape(nextId) : nextId}"]` });
          }
        });
      });

      body.querySelectorAll('[data-wiz-mode]').forEach((pill) => {
        pill.addEventListener('click', () => {
          modeState.set(picked.id, pill.dataset.wizMode);
          renderWizard();
        });
      });

      body.querySelector('#wiz-launch')?.addEventListener('click', async () => {
        lastLaunched = { entry: picked, modeObj: activeModeObj };
        await launchAgentEntry(picked, activeModeId, catalog);
        // Refresh "Last used" chip indicator cleanly while keeping recovery bar visible
        renderWizard();
      });

      body.querySelector('#wiz-copy-cli')?.addEventListener('click', () => {
        copyText(picked.cliFallback || '', 'CLI install command copied');
      });

      body.querySelector('#agent-cmd-copy')?.addEventListener('click', () => {
        copyText(catalog.prompt, '1-line agent command copied');
      });
    }

    if (lastLaunched) {
      renderAgentRecoveryBar(lastLaunched.entry, lastLaunched.modeObj, catalog);
    }

    if (focusSelector) {
      const target = body.querySelector(focusSelector);
      if (target && typeof target.focus === 'function') {
        target.focus();
      }
    }
  };

  renderWizard();
  dlg.showModal();
}

async function openSkillDialog(tab = 'command') {
  const tool = currentTool();
  if (skillDialogTitle) skillDialogTitle.textContent = `${tool.name} Agent Skill`;
  state.skillTab = tab;
  skillDialog?.showModal();
  await renderSkillDialogTab(tab);
}

async function renderSkillDialogTab(tab) {
  const tool = currentTool();
  state.skillTab = tab;

  skillDialog?.querySelectorAll('[data-skill-tab]').forEach((btn) => {
    btn.setAttribute('aria-selected', String(btn.dataset.skillTab === tab));
  });

  if (tab === 'command') {
    const cmd =
      state.storyboard?.artifacts?.oneLineCommand ||
      buildOneLineSkillCommand(tool, state.input || tool.placeholder);
    if (skillFilePath) skillFilePath.textContent = `${tool.name} One-Line Agent Command`;
    if (skillDownloadLink) {
      skillDownloadLink.href = '/SKILL.md';
      skillDownloadLink.download = `${tool.id}-SKILL.md`;
    }
    if (skillCodeView) skillCodeView.textContent = cmd;
    return;
  }

  const endpointMap = {
    app: { url: '/SKILL.md', name: `${tool.id}-SKILL.md`, label: `/SKILL.md (${tool.name} standalone)` },
    general: { url: '/skills/general.md', name: 'SKILL.md', label: '/skills/general.md (universal hardware-adaptive)' },
    probe: { url: '/skills/probe.mjs', name: 'probe.mjs', label: '/skills/probe.mjs (GPU/CPU hardware probe)' },
  };
  const target = endpointMap[tab] || endpointMap.app;
  if (skillFilePath) skillFilePath.textContent = target.label;
  if (skillDownloadLink) {
    skillDownloadLink.href = target.url;
    skillDownloadLink.download = target.name;
  }

  if (state.skillCache.has(target.url)) {
    if (skillCodeView) skillCodeView.textContent = state.skillCache.get(target.url);
    return;
  }

  if (skillCodeView) skillCodeView.textContent = `Loading ${target.url}...`;
  try {
    const res = await fetch(target.url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    state.skillCache.set(target.url, text);
    if (state.skillTab === tab && skillCodeView) {
      skillCodeView.textContent = text;
    }
  } catch (err) {
    if (skillCodeView) {
      skillCodeView.textContent = `Could not load ${target.url}: ${err.message}`;
    }
  }
}

/* ============================================================================
   EVENT BINDING
   ============================================================================ */
function bindWorkspaceEvents(tool, isShare) {
  appEl.querySelectorAll('[data-ws-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.wsTab;
      if (!next || next === state.activeTab) return;
      state.activeTab = next;
      if (next !== 'player') destroyPlayer();
      renderWorkspace();
      if (next === 'player') mountPlayer();
    });
  });

  const form = document.getElementById('ws-composer-form');
  const inputEl = document.getElementById('ws-input');
  inputEl?.addEventListener('input', () => {
    state.input = inputEl.value;
  });
  inputEl?.addEventListener('keydown', (e) => {
    if (isImeEnter(e)) {
      e.preventDefault();
      form?.requestSubmit();
    }
  });
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    runAnalyze();
  });

  appEl.querySelectorAll('[data-opt-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const optId = btn.dataset.optId;
      const val = btn.dataset.optVal;
      state.options[optId] = val;
      if (optId === 'aspect') {
        state.aspect = val;
        if (player) player.setAspect(val);
      }
      if (state.isSamplePreview) {
        state.storyboard = buildSampleStoryboard(tool, state.input || tool.placeholder, state.options);
      }
      renderWorkspace();
      if (state.activeTab === 'player') mountPlayer();
    });
  });

  appEl.querySelectorAll('[data-opt-select]').forEach((sel) => {
    sel.addEventListener('change', () => {
      state.options[sel.dataset.optSelect] = sel.value;
    });
  });

  appEl.querySelectorAll('[data-quick-opt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const optKey = btn.dataset.quickOpt;
      const optVal = btn.dataset.quickVal;
      state.options[optKey] = optVal;
      const raw = state.storyboard?.liveData?.raw || {};
      if (tool.id === 'prwalk' && optKey === 'perspective' && !state.isSamplePreview) {
        const swappedScenes = optVal === 'author' ? raw.authorScenes : raw.reviewerScenes;
        if (Array.isArray(swappedScenes) && swappedScenes.length) {
          state.storyboard = { ...state.storyboard, options: { ...state.options }, scenes: swappedScenes };
          state.activeSceneIndex = 0;
          renderWorkspace();
          if (state.activeTab === 'player') mountPlayer();
          return;
        }
      }
      if (!state.isSamplePreview) {
        runAnalyze();
      } else {
        state.storyboard = buildSampleStoryboard(tool, state.input || tool.placeholder, state.options);
        renderWorkspace();
        if (state.activeTab === 'player') mountPlayer();
      }
    });
  });

  appEl.querySelectorAll('[data-tool-example]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.input = btn.dataset.toolExample || '';
      runAnalyze();
    });
  });

  document.getElementById('player-play-btn')?.addEventListener('click', togglePlayback);
  document.getElementById('player-overlay-play')?.addEventListener('click', togglePlayback);
  document.getElementById('stage-canvas')?.addEventListener('click', togglePlayback);

  const scrubber = document.getElementById('player-scrubber');
  scrubber?.addEventListener('pointerdown', () => {
    isScrubbing = true;
  });
  scrubber?.addEventListener('pointerup', () => {
    isScrubbing = false;
  });
  scrubber?.addEventListener('input', () => {
    if (player) player.seek(Number(scrubber.value) || 0);
  });

  document.getElementById('player-aspect-btn')?.addEventListener('click', () => {
    state.aspect = state.aspect === '16:9' ? '9:16' : '16:9';
    if (state.options.aspect) state.options.aspect = state.aspect;
    const frame = document.getElementById('player-frame');
    frame?.classList.toggle('is-vertical', state.aspect === '9:16');
    const btn = document.getElementById('player-aspect-btn');
    if (btn) {
      btn.innerHTML = `${icon(state.aspect === '9:16' ? 'smartphone' : 'monitor', 'icon-sm')}<span>${state.aspect}</span>`;
    }
    if (player) player.setAspect(state.aspect);
  });

  document.getElementById('player-voice-select')?.addEventListener('change', (e) => {
    const nextVoice = e.target.value;
    audio.unlock();
    state.voice = nextVoice;
    if (!player || typeof player.setVoice !== 'function') return;
    const wasPlaying = state.playing;
    player.setVoice(nextVoice).then(() => {
      if (!player) return;
      if (!wasPlaying) {
        player.play();
        state.playing = Boolean(player.getState()?.playing);
        syncPlayButtonUi();
      }
    });
  });

  document.getElementById('player-mute-btn')?.addEventListener('click', () => {
    state.muted = !state.muted;
    audio.setMuted(state.muted);
    if (state.muted && typeof audio.stopVoice === 'function') {
      audio.stopVoice();
    }
    const btn = document.getElementById('player-mute-btn');
    if (btn) {
      btn.innerHTML = `${icon(state.muted ? 'volumeX' : 'volume2', 'icon-sm')}<span>${state.muted ? 'Muted' : 'Voice + SFX On'}</span>`;
    }
  });

  const seekToSceneIndex = (idx) => {
    if (state.activeTab !== 'player') {
      state.activeTab = 'player';
      renderWorkspace();
      mountPlayer();
    }
    if (!player) return;
    if (typeof player.seekScene === 'function') {
      player.seekScene(idx);
    } else {
      const st = player.getState();
      const starts = st?.sceneStarts;
      if (Array.isArray(starts) && starts[idx] !== undefined) {
        player.seek(starts[idx]);
      } else {
        const scenes = state.storyboard?.scenes || [];
        const fallbackStart = scenes.slice(0, idx).reduce((a, s) => a + (Number(s.durationSec) || 4), 0);
        player.seek(fallbackStart);
      }
    }
    const nextState = player.getState();
    const realIdx = nextState?.sceneIndex ?? idx;
    state.activeSceneIndex = realIdx;
    state.currentTime = nextState?.currentTime ?? 0;
    updateActiveSceneUi(realIdx);
    syncPlayButtonUi();
  };

  appEl.querySelectorAll('[data-scene-jump]').forEach((btn) => {
    btn.addEventListener('click', () => {
      seekToSceneIndex(Number(btn.dataset.sceneJump) || 0);
    });
  });

  const copySkillHandler = () => {
    const cmd =
      state.storyboard?.artifacts?.oneLineCommand ||
      buildOneLineSkillCommand(tool, state.input || tool.placeholder);
    copyText(cmd, `${tool.name} Skill command copied`);
  };

  document.getElementById('act-copy-skill')?.addEventListener('click', copySkillHandler);
  document.getElementById('share-copy-skill-cta')?.addEventListener('click', copySkillHandler);

  document.getElementById('act-run-preferred')?.addEventListener('click', () => {
    const pref = getPreferredAgent();
    const catalog = getCurrentLauncherCatalog();
    const entry = pref ? catalog.all.find((a) => a.id === pref.id) : null;
    if (entry) {
      launchAgentEntry(entry, pref.mode, catalog);
    } else {
      openAgentDialog();
    }
  });

  document.getElementById('act-open-ai')?.addEventListener('click', () => {
    openAgentDialog();
  });
  void buildAiDeeplinks;
  void aiPopover;
  void aiPopoverList;
  void toggleAnchoredPopover;

  document.getElementById('act-export-webm')?.addEventListener('click', handleExportWebM);
  document.getElementById('act-save-card')?.addEventListener('click', handleOpenCardDialog);
  appEl.querySelectorAll('[data-trigger-card]').forEach((btn) => {
    btn.addEventListener('click', handleOpenCardDialog);
  });
  document.getElementById('act-share-link')?.addEventListener('click', handleCreateShareLink);
  document.getElementById('act-inspect-skill')?.addEventListener('click', () => openSkillDialog('app'));
  document.getElementById('ws-top-skill-btn')?.addEventListener('click', () => openSkillDialog('app'));

  appEl.querySelector('[data-copy-panel]')?.addEventListener('click', () => {
    const code = document.getElementById('active-panel-code')?.textContent || '';
    copyText(code, 'Copied to clipboard');
  });

  document.getElementById('mobile-panel-btn')?.addEventListener('click', () => {
    if (!mobileSheet || !mobileSheetBody) return;
    if (mobileSheetTitle) mobileSheetTitle.textContent = `${tool.name} Panel`;
    mobileSheetBody.innerHTML = renderSidebarContent(tool, state.storyboard);
    mobileSheetBody.querySelectorAll('[data-ws-tab]').forEach((b) => {
      b.addEventListener('click', () => {
        state.activeTab = b.dataset.wsTab;
        mobileSheet.close();
        renderWorkspace();
        if (state.activeTab === 'player') mountPlayer();
      });
    });
    mobileSheetBody.querySelectorAll('[data-trigger-card]').forEach((b) => {
      b.addEventListener('click', () => {
        mobileSheet.close();
        handleOpenCardDialog();
      });
    });
    mobileSheetBody.querySelectorAll('[data-scene-jump]').forEach((b) => {
      b.addEventListener('click', () => {
        const idx = Number(b.dataset.sceneJump) || 0;
        mobileSheet.close();
        seekToSceneIndex(idx);
      });
    });
    mobileSheet.showModal();
  });

  void isShare;
  void toolIcon;
}

function bindGlobalTriggers() {
  appEl.querySelectorAll('[data-nav-link]').forEach((link) => {
    link.addEventListener('click', (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
      navigate(link.getAttribute('href') || '/');
    });
  });

  appEl.querySelectorAll('[data-theme-trigger]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      toggleAnchoredPopover(themePopover, e.currentTarget);
    });
  });
}

/* ============================================================================
   STATIC OVERLAY LISTENERS & BOOTSTRAP
   ============================================================================ */
function bindStaticOverlays() {
  setupDialogFallbacks();

  themePopover?.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyThemeChoice(btn.dataset.themeChoice, true);
      closePopover(themePopover);
    });
  });

  cardDownloadBtn?.addEventListener('click', () => {
    if (!cardCanvas) return;
    const tool = currentTool();
    cardCanvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = cardCanvas.dataset.downloadName || `${tool.id}-card.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast('Downloaded PNG card');
    }, 'image/png');
  });

  cardCopyBtn?.addEventListener('click', async () => {
    if (!cardCanvas) return;
    try {
      const blob = await new Promise((resolve) => cardCanvas.toBlob(resolve, 'image/png'));
      if (blob && navigator.clipboard && typeof window.ClipboardItem === 'function') {
        await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]);
        showToast('Card image copied to clipboard');
      } else {
        showToast('Use Download PNG in this browser');
      }
    } catch {
      showToast('Clipboard image blocked — use Download PNG');
    }
  });

  skillDialog?.querySelectorAll('[data-skill-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      renderSkillDialogTab(btn.dataset.skillTab);
    });
  });

  skillCopyBtn?.addEventListener('click', () => {
    const content = skillCodeView?.textContent || '';
    copyText(content, 'Skill content copied');
  });

  shareCopyBtn?.addEventListener('click', () => {
    if (shareUrlInput?.value) {
      copyText(shareUrlInput.value, 'Share URL copied');
    }
  });

  sharePreviewLink?.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    const href = sharePreviewLink.getAttribute('href');
    shareDialog?.close();
    if (href && href !== '#') navigate(href);
  });
}

function boot() {
  state.appId = resolveAppId();
  state.voice = DEFAULT_TOOL_VOICE[state.appId] || 'andrew';
  bindStaticOverlays();
  syncThemeMenuUi();

  window.addEventListener('popstate', () => {
    handleRoute();
  });

  const initialPayload = readJsonScript('initial-payload');
  if (initialPayload && (initialPayload.storyboard || initialPayload.scenes)) {
    handleRoute({ initialPayload });
  } else {
    handleRoute();
  }
}

boot();
