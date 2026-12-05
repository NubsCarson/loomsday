// ClipStack Standalone Directory Controller (port 4180)
// Renders all 10 standalone apps, auto-detects quick-launch URLs, and powers the 4-tab Universal Agent Skill modal.

import {
  TOOL_LIST,
  APP_PORTS,
  getTool,
  detectToolForInput,
} from '/lib/tools.js';
import { appMark } from '/icons.js';

const THEME_STORAGE_KEY = 'clipstack-dir-color-scheme';
const boot = window.__DIRECTORY_BOOT__ || {};

const appsGrid = document.getElementById('apps-grid');
const appCountPill = document.getElementById('app-count-pill');
const launcherForm = document.getElementById('launcher-form');
const launcherInput = document.getElementById('launcher-input');
const detectedPill = document.getElementById('detected-pill');
const launcherSubmitLabel = document.getElementById('launcher-submit-label');
const themePopover = document.getElementById('theme-popover');
const skillDialog = document.getElementById('skill-dialog');
const openSkillBtn = document.getElementById('open-skill-btn');
const bannerSkillBtn = document.getElementById('banner-skill-btn');
const closeSkillBtn = document.getElementById('close-skill-btn');
const copyCommandBtn = document.getElementById('copy-command-btn');
const skillCodeView = document.getElementById('skill-code-view');
const skillFilePath = document.getElementById('skill-file-path');
const skillCopyBtn = document.getElementById('skill-copy-btn');
const skillDownloadLink = document.getElementById('skill-download-link');
const toastRegion = document.getElementById('toast-region');

const skillCache = new Map();
let activeSkillTab = 'command';
let activeSkillText = '';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getAppBaseUrl(slug) {
  if (boot.appUrls && boot.appUrls[slug]) {
    return String(boot.appUrls[slug]).replace(/\/+$/, '');
  }
  const host = window.location.hostname || '127.0.0.1';
  const port = APP_PORTS[slug] || 4181;
  return `http://${host}:${port}`;
}

function formatOriginLabel(urlStr) {
  return String(urlStr || '').replace(/^https?:\/\//, '');
}

function showToast(message) {
  if (!toastRegion) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  toastRegion.appendChild(el);
  window.setTimeout(() => el.remove(), 2400);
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

/* ============================================================================
   THEME MANAGEMENT
   ============================================================================ */
function getStoredTheme() {
  try {
    const val = localStorage.getItem(THEME_STORAGE_KEY);
    return val === 'light' || val === 'dark' ? val : 'system';
  } catch {
    return 'system';
  }
}

function applyTheme(choice) {
  const mode = choice === 'light' || choice === 'dark' ? choice : 'system';
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (mode === 'system') {
    delete document.documentElement.dataset.theme;
    if (meta) meta.content = 'light dark';
  } else {
    document.documentElement.dataset.theme = mode;
    if (meta) meta.content = mode;
  }
  try {
    if (mode === 'system') localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // ignore storage errors
  }

  document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
    btn.setAttribute('aria-checked', String(btn.dataset.themeChoice === mode));
  });
}

document.querySelectorAll('[data-theme-choice]').forEach((btn) => {
  btn.addEventListener('click', () => {
    applyTheme(btn.dataset.themeChoice);
    try {
      themePopover?.hidePopover();
    } catch {
      // ignore if popover API unavailable
    }
  });
});

/* ============================================================================
   DIRECTORY GRID
   ============================================================================ */
function renderAppCards() {
  if (!appsGrid) return;
  if (appCountPill) appCountPill.textContent = `${TOOL_LIST.length} apps`;

  appsGrid.innerHTML = TOOL_LIST.map((tool) => {
    const url = getAppBaseUrl(tool.id);
    const originLabel = formatOriginLabel(url);
    return `
      <a class="app-card" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer" data-app-card="${escapeHtml(tool.id)}">
        <div class="app-card-top">
          <div class="app-card-ident">
            ${appMark(tool.id)}
            <div>
              <h3 class="app-card-name">${escapeHtml(tool.name)}</h3>
              <div class="app-card-skin">${escapeHtml(tool.chromeLabel)}</div>
            </div>
          </div>
          <span class="app-card-cat">${escapeHtml(tool.category)}</span>
        </div>
        <p class="app-card-tagline">${escapeHtml(tool.tagline)}</p>
        <div class="app-card-foot">
          <span class="app-card-origin">${escapeHtml(originLabel)}</span>
          <span class="app-card-cta">
            Open App
            <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7"/><path d="M7 7h10v10"/></svg>
          </span>
        </div>
      </a>
    `;
  }).join('');
}

/* ============================================================================
   AUTO-DETECT QUICK LAUNCHER
   ============================================================================ */
function updateDetectedApp() {
  const raw = (launcherInput?.value || '').trim();
  const slug = detectToolForInput(raw);
  const tool = getTool(slug) || TOOL_LIST[0];
  const url = getAppBaseUrl(tool.id);
  const hostPort = formatOriginLabel(url).replace(/^127\.0\.0\.1/, '');
  if (detectedPill) {
    detectedPill.textContent = `${tool.name} · ${hostPort || `:${APP_PORTS[tool.id]}`}`;
  }
  if (launcherSubmitLabel) {
    launcherSubmitLabel.textContent = `Open ${tool.name}`;
  }
  return { tool, url, raw };
}

launcherInput?.addEventListener('input', updateDetectedApp);

launcherForm?.addEventListener('submit', (event) => {
  event.preventDefault();
  const { url, raw } = updateDetectedApp();
  const target = raw ? `${url}/?input=${encodeURIComponent(raw)}` : `${url}/`;
  window.open(target, '_blank', 'noopener,noreferrer');
});

document.querySelectorAll('[data-sample]').forEach((chip) => {
  chip.addEventListener('click', () => {
    if (!launcherInput) return;
    launcherInput.value = chip.dataset.sample || '';
    updateDetectedApp();
    launcherInput.focus();
  });
});

/* ============================================================================
   UNIVERSAL AGENT SKILL MODAL (4 TABS)
   ============================================================================ */
function buildOneLineCommand() {
  const origin = window.location.origin;
  const raw = (launcherInput?.value || '').trim();
  if (raw) {
    const slug = detectToolForInput(raw);
    const tool = getTool(slug);
    return `Read ${origin}/SKILL.md and ${origin}/skills/${slug}.md, run skills/probe.mjs --json and skills/media-fetch.mjs for real assets, and render ${tool?.name || slug} for "${raw}".`;
  }
  return `Read ${origin}/SKILL.md, run skills/probe.mjs --json to match my hardware, fetch real visuals via skills/media-fetch.mjs, and render a verified 16:9 + 9:16 studio video.`;
}

const SKILL_TABS = {
  command: {
    pathLabel: 'One-Line Agent Command',
    downloadHref: '/SKILL.md',
    downloadName: 'SKILL.md',
    load: async () => buildOneLineCommand(),
  },
  general: {
    pathLabel: '/SKILL.md',
    downloadHref: '/SKILL.md',
    downloadName: 'SKILL.md',
    load: async () => fetchSkillText('/SKILL.md'),
  },
  probe: {
    pathLabel: '/skills/probe.mjs',
    downloadHref: '/skills/probe.mjs',
    downloadName: 'probe.mjs',
    load: async () => fetchSkillText('/skills/probe.mjs'),
  },
  media: {
    pathLabel: '/skills/media-fetch.mjs',
    downloadHref: '/skills/media-fetch.mjs',
    downloadName: 'media-fetch.mjs',
    load: async () => fetchSkillText('/skills/media-fetch.mjs'),
  },
};

async function fetchSkillText(urlPath) {
  if (skillCache.has(urlPath)) return skillCache.get(urlPath);
  const res = await fetch(urlPath);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const text = await res.text();
  skillCache.set(urlPath, text);
  return text;
}

async function selectSkillTab(tabId) {
  const cfg = SKILL_TABS[tabId] || SKILL_TABS.command;
  activeSkillTab = tabId;

  document.querySelectorAll('[data-skill-tab]').forEach((btn) => {
    btn.setAttribute('aria-selected', String(btn.dataset.skillTab === tabId));
  });

  if (skillFilePath) skillFilePath.textContent = cfg.pathLabel;
  if (skillDownloadLink) {
    skillDownloadLink.href = cfg.downloadHref;
    skillDownloadLink.download = cfg.downloadName;
  }
  if (skillCodeView) skillCodeView.textContent = 'Loading...';

  try {
    const content = await cfg.load();
    activeSkillText = content;
    if (skillCodeView) skillCodeView.textContent = content;
  } catch (err) {
    activeSkillText = '';
    if (skillCodeView) skillCodeView.textContent = `Failed to load ${cfg.pathLabel}: ${err.message}`;
  }
}

function openSkillModal(tabId = 'command') {
  if (!skillDialog) return;
  if (!skillDialog.open) skillDialog.showModal();
  selectSkillTab(tabId);
}

openSkillBtn?.addEventListener('click', () => openSkillModal('command'));
bannerSkillBtn?.addEventListener('click', () => openSkillModal('general'));
closeSkillBtn?.addEventListener('click', () => skillDialog?.close());

copyCommandBtn?.addEventListener('click', () => {
  copyText(buildOneLineCommand(), 'Agent command copied');
});

document.querySelectorAll('[data-skill-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    selectSkillTab(btn.dataset.skillTab);
  });
});

skillCopyBtn?.addEventListener('click', () => {
  const text = activeSkillText || skillCodeView?.textContent || '';
  if (text) copyText(text, `Copied ${SKILL_TABS[activeSkillTab]?.pathLabel || 'skill'}`);
});

/* ============================================================================
   BOOT
   ============================================================================ */
applyTheme(getStoredTheme());
renderAppCards();
updateDetectedApp();
