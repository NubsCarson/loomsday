// Loomsday Standalone Directory Controller (port 4180)
// Renders all 11 standalone apps, auto-detects quick-launch URLs, and powers the 4-tab Universal Agent Skill modal.

import {
  TOOL_LIST,
  APP_PORTS,
  getTool,
  detectToolForInput,
} from '/lib/tools.js';
import {
  buildAgentLauncher,
  buildCompactSkillCommand,
} from '/lib/agent-deeplinks.js';
import { appMark } from '/icons.js';

const THEME_STORAGE_KEY = 'loomsday-dir-color-scheme';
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
const runAgentBtn = document.getElementById('run-agent-btn');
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
    const appUrl = getAppBaseUrl(slug);
    return buildCompactSkillCommand({ origin: appUrl, input: raw });
  }
  return buildCompactSkillCommand({ origin });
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

let dirAgentDialog = null;
const DIR_PREF_KEY = 'loomsday-preferred-agent';

function getDirPreferredAgent() {
  try {
    const parsed = JSON.parse(localStorage.getItem(DIR_PREF_KEY) || 'null');
    return parsed && typeof parsed.id === 'string' ? parsed : null;
  } catch {
    return null;
  }
}

function setDirPreferredAgent(id, mode = null) {
  try {
    localStorage.setItem(DIR_PREF_KEY, JSON.stringify({ id, mode }));
  } catch {
    // ignore storage errors
  }
}

function ensureDirAgentDialog() {
  if (dirAgentDialog) return dirAgentDialog;
  const dlg = document.createElement('dialog');
  dlg.id = 'dir-agent-dialog';
  dlg.className = 'dir-dialog dir-dialog-agent';
  dlg.setAttribute('closedby', 'any');
  dlg.setAttribute('aria-labelledby', 'dir-agent-title');
  dlg.innerHTML = `
    <div class="dialog-header">
      <div>
        <h2 id="dir-agent-title" class="dialog-title">How do you want to make this video?</h2>
        <p class="dialog-sub">Pick one — we handle the rest automatically.</p>
      </div>
      <button type="button" class="icon-btn" id="close-dir-agent-btn" aria-label="Close video launcher">
        <svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
      </button>
    </div>
    <div class="dialog-body dir-agent-body" id="dir-agent-body"></div>
  `;
  document.body.appendChild(dlg);
  dlg.querySelector('#close-dir-agent-btn')?.addEventListener('click', () => dlg.close());
  dirAgentDialog = dlg;
  return dlg;
}

function openDirAgentModal() {
  const dlg = ensureDirAgentDialog();
  const body = document.getElementById('dir-agent-body');
  if (!body) return;

  const raw = (launcherInput?.value || '').trim();
  const slug = raw ? detectToolForInput(raw) : 'loomsday';
  const origin = raw ? getAppBaseUrl(slug) : window.location.origin;
  const tool = raw ? getTool(slug) : null;
  const cmd = buildOneLineCommand();

  const catalog = buildAgentLauncher({
    prompt: cmd,
    input: raw,
    origin,
    skillSlug: slug,
    appName: tool ? tool.name : 'Loomsday',
  });

  const pref = getDirPreferredAgent();
  const desktopAgents = [...catalog.primary, ...catalog.more];
  const modeState = new Map();
  for (const agent of desktopAgents) {
    if (agent.modes) {
      const initial = pref?.id === agent.id && pref.mode ? pref.mode : agent.defaultMode || agent.modes[0].id;
      modeState.set(agent.id, initial);
    }
  }

  let wizStep = 1;
  let pickedId =
    pref && desktopAgents.some((a) => a.id === pref.id) ? pref.id : desktopAgents[0].id;
  let lastLaunched = null;

  const renderRow = (agent) => `
    <div class="dir-agent-row">
      <button type="button" class="dir-agent-row-btn" data-dir-launch="${escapeHtml(agent.id)}">
        <span class="dir-agent-icon">${agent.icon}</span>
        <span class="dir-agent-row-copy">
          <span class="dir-agent-name">${escapeHtml(agent.name)} <span class="dir-agent-badge">${escapeHtml(agent.badge)}</span></span>
          <span class="dir-agent-sub">${escapeHtml(agent.subtitle)}</span>
        </span>
      </button>
    </div>`;

  const showRecovery = (entry, modeObj) => {
    const rec = document.getElementById('dir-recovery-bar');
    if (!rec) return;
    const label = modeObj ? `${entry.name} (${modeObj.label})` : entry.name;
    const isNative = modeObj ? modeObj.native : entry.native;
    const cloudAgent = catalog.primary.find((a) => a.id === 'claude-code');
    const cloudUrl = cloudAgent?.url || 'https://claude.ai/code/new';
    rec.hidden = false;
    rec.innerHTML = `
      <strong>Command copied + opening ${escapeHtml(label)}</strong>
      <span>Didn't open? Paste (Ctrl+V / Cmd+V) directly inside ${escapeHtml(entry.name)}, or pick a backup:</span>
      <div class="dir-recovery-actions">
        ${entry.downloadUrl ? `<a class="btn btn-sm btn-secondary" href="${escapeHtml(entry.downloadUrl)}" target="_blank" rel="noopener noreferrer">Get ${escapeHtml(entry.name)}</a>` : ''}
        ${isNative ? `<a class="btn btn-sm btn-secondary" href="${escapeHtml(cloudUrl)}" target="_blank" rel="noopener noreferrer">Run in Browser Cloud</a>` : ''}
        <button type="button" class="btn btn-sm btn-secondary" id="dir-rec-studio">Open Studio in Browser</button>
      </div>
    `;
    rec.querySelector('#dir-rec-studio')?.addEventListener('click', () => {
      dlg.close();
      const target = raw ? `${origin}/?input=${encodeURIComponent(raw)}` : `${getAppBaseUrl(tool ? tool.id : 'shiplog')}/`;
      window.open(target, '_blank', 'noopener,noreferrer');
    });
  };

  const launchEntry = async (entry, modeId = null) => {
    const modeObj = entry.modes ? entry.modes.find((m) => m.id === modeId) || entry.modes[0] : null;
    const targetUrl = modeObj ? modeObj.url : entry.url;
    const isNative = modeObj ? modeObj.native : entry.native;
    const label = modeObj ? `${entry.name} (${modeObj.label})` : entry.name;

    setDirPreferredAgent(entry.id, modeObj ? modeObj.id : null);
    await copyText(entry.id === 'hermes' && entry.cliFallback ? entry.cliFallback : catalog.prompt, `Command copied · opening ${label}`);
    if (isNative) window.location.href = targetUrl;
    else window.open(targetUrl, '_blank', 'noopener,noreferrer');

    lastLaunched = { entry, modeObj };
    showRecovery(entry, modeObj);
  };

  const renderWizard = () => {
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

      body.innerHTML = `
        <div class="dir-wiz-step-bar">
          <span class="dir-wiz-label">Step 1 of 2</span>
          ${catalog.repo ? `<span class="dir-agent-badge">repo: ${escapeHtml(catalog.repo)}</span>` : ''}
        </div>

        <div class="dir-wiz-choices">
          <button type="button" class="dir-wiz-choice" id="dir-wiz-desktop">
            <span class="dir-wiz-choice-icon"><svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg></span>
            <span class="dir-wiz-choice-copy">
              <span class="dir-wiz-choice-top">
                <strong>I have an AI app on my computer</strong>
                <span class="dir-agent-badge">1080p MP4</span>
              </span>
              <span class="dir-agent-sub">Antigravity, Codex / ChatGPT, Grok Bot, Grok Build, Claude, Hermes, OpenClaw</span>
            </span>
            <span class="dir-wiz-arrow" aria-hidden="true">-&gt;</span>
          </button>

          <button type="button" class="dir-wiz-choice" id="dir-wiz-cloud">
            <span class="dir-wiz-choice-icon"><svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18"/><path d="M12 3a14 14 0 0 0 0 18"/></svg></span>
            <span class="dir-wiz-choice-copy">
              <span class="dir-wiz-choice-top">
                <strong>Run in my browser (nothing to install)</strong>
                <span class="dir-agent-badge">Zero install</span>
              </span>
              <span class="dir-agent-sub">${escapeHtml(cloudSub)}</span>
            </span>
            <span class="dir-wiz-arrow" aria-hidden="true">-&gt;</span>
          </button>

          <button type="button" class="dir-wiz-choice dir-wiz-choice-dash" id="dir-wiz-browser">
            <span class="dir-wiz-choice-icon"><svg class="agent-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="6" width="14" height="12" rx="2"/><path d="m16 13 5 3V8l-5 3"/></svg></span>
            <span class="dir-wiz-choice-copy">
              <span class="dir-wiz-choice-top">
                <strong>Skip AI — open ${escapeHtml(tool ? tool.name : 'a studio')} in my browser</strong>
                <span class="dir-agent-badge">Instant</span>
              </span>
              <span class="dir-agent-sub">Preview and export WebM + PNG card right in your browser tab</span>
            </span>
            <span class="dir-wiz-arrow" aria-hidden="true">-&gt;</span>
          </button>
        </div>

        <div class="dir-recovery" id="dir-recovery-bar" hidden></div>

        <details class="dir-drawer">
          <summary class="dir-drawer-summary">Copy 1-line command or draft script in web chat</summary>
          <div class="dir-drawer-list">
            <div class="dir-cmd-strip">
              <code class="dir-cmd-code">${escapeHtml(catalog.prompt)}</code>
              <button type="button" class="btn btn-sm btn-secondary" id="dir-cmd-copy">Copy</button>
            </div>
            ${catalog.draftOnly.map(renderRow).join('')}
          </div>
        </details>
      `;

      body.querySelector('#dir-wiz-desktop')?.addEventListener('click', () => {
        wizStep = 2;
        renderWizard();
      });

      body.querySelector('#dir-wiz-cloud')?.addEventListener('click', () => {
        const cc = catalog.primary.find((a) => a.id === 'claude-code');
        if (cc) launchEntry(cc, 'cloud');
      });

      body.querySelector('#dir-wiz-browser')?.addEventListener('click', () => {
        dlg.close();
        if (raw) {
          window.open(`${origin}/?input=${encodeURIComponent(raw)}`, '_blank', 'noopener,noreferrer');
        } else {
          appsGrid?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });

      body.querySelector('#dir-cmd-copy')?.addEventListener('click', () => {
        copyText(catalog.prompt, '1-line agent command copied');
      });

      body.querySelectorAll('[data-dir-launch]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const entry = catalog.all.find((a) => a.id === btn.dataset.dirLaunch);
          if (entry) launchEntry(entry, null);
        });
      });
    } else {
      const pills = picked.modes
        ? `<div class="dir-mode-pills dir-wiz-mode-pills">${picked.modes
            .map(
              (m) =>
                `<button type="button" class="dir-mode-pill ${m.id === activeModeId ? 'is-active' : ''}" data-dir-mode="${escapeHtml(m.id)}">${escapeHtml(m.label)}</button>`,
            )
            .join('')}</div>`
        : '';

      body.innerHTML = `
        <div class="dir-wiz-step-bar">
          <span class="dir-wiz-label">Step 2 of 2 · Pick your app</span>
          <button type="button" class="btn btn-sm btn-secondary" id="dir-wiz-back">&lt;- Back</button>
        </div>

        <div class="dir-wiz-chips" role="radiogroup" aria-label="Choose your AI app">
          ${desktopAgents
            .map(
              (a) =>
                `<button type="button" class="dir-wiz-chip ${a.id === picked.id ? 'is-active' : ''}" data-dir-pick="${escapeHtml(a.id)}" role="radio" aria-checked="${String(a.id === picked.id)}"><span class="dir-wiz-chip-icon">${a.icon}</span><span>${escapeHtml(a.name)}</span></button>`,
            )
            .join('')}
        </div>

        <div class="dir-wiz-detail">
          <div class="dir-wiz-detail-top">
            <div class="dir-wiz-detail-ident">
              <span class="dir-agent-icon">${picked.icon}</span>
              <div>
                <div class="dir-agent-name">${escapeHtml(picked.name)}</div>
                <div class="dir-agent-sub">${escapeHtml(picked.subtitle)}</div>
              </div>
            </div>
            <span class="dir-agent-badge">${escapeHtml(picked.badge)}</span>
          </div>
          ${pills}
          <div class="dir-wiz-actions">
            <button type="button" class="btn btn-primary dir-wiz-launch" id="dir-wiz-launch">${escapeHtml(launchCta)}</button>
            ${picked.cliFallback ? `<button type="button" class="btn btn-secondary" id="dir-wiz-cli">Copy CLI</button>` : ''}
          </div>
          <div class="dir-agent-sub">${escapeHtml(picked.fallbackHint)}</div>
        </div>

        <div class="dir-recovery" id="dir-recovery-bar" hidden></div>

        <div class="dir-cmd-strip">
          <code class="dir-cmd-code">${escapeHtml(catalog.prompt)}</code>
          <button type="button" class="btn btn-sm btn-secondary" id="dir-cmd-copy">Copy</button>
        </div>
      `;

      body.querySelector('#dir-wiz-back')?.addEventListener('click', () => {
        wizStep = 1;
        renderWizard();
      });

      body.querySelectorAll('[data-dir-pick]').forEach((chip) => {
        chip.addEventListener('click', () => {
          pickedId = chip.dataset.dirPick;
          lastLaunched = null;
          renderWizard();
        });
      });

      body.querySelectorAll('[data-dir-mode]').forEach((pill) => {
        pill.addEventListener('click', () => {
          modeState.set(picked.id, pill.dataset.dirMode);
          renderWizard();
        });
      });

      body.querySelector('#dir-wiz-launch')?.addEventListener('click', () => {
        launchEntry(picked, activeModeId);
      });

      body.querySelector('#dir-wiz-cli')?.addEventListener('click', () => {
        copyText(picked.cliFallback || '', 'CLI install command copied');
      });

      body.querySelector('#dir-cmd-copy')?.addEventListener('click', () => {
        copyText(catalog.prompt, '1-line agent command copied');
      });
    }

    if (lastLaunched) {
      showRecovery(lastLaunched.entry, lastLaunched.modeObj);
    }
  };

  renderWizard();
  dlg.showModal();
}

openSkillBtn?.addEventListener('click', () => openSkillModal('command'));
bannerSkillBtn?.addEventListener('click', () => openSkillModal('general'));
closeSkillBtn?.addEventListener('click', () => skillDialog?.close());
runAgentBtn?.addEventListener('click', () => openDirAgentModal());
document.getElementById('hero-agent-btn')?.addEventListener('click', () => openDirAgentModal());
document.getElementById('nav-agents-btn')?.addEventListener('click', () => openDirAgentModal());

// ObsidianUI hero cursor spotlight (RAF-throttled) + keyboard shortcut
const heroStage = document.getElementById('obs-hero-stage');
if (heroStage && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  let rafId = null;
  let lastPt = { x: 0, y: 0 };
  heroStage.addEventListener('pointermove', (ev) => {
    lastPt = { x: ev.clientX, y: ev.clientY };
    if (rafId !== null) return;
    rafId = requestAnimationFrame(() => {
      rafId = null;
      const r = heroStage.getBoundingClientRect();
      heroStage.style.setProperty('--mouse-x', `${(lastPt.x - r.left).toFixed(1)}px`);
      heroStage.style.setProperty('--mouse-y', `${(lastPt.y - r.top).toFixed(1)}px`);
    });
  });
}

window.addEventListener('keydown', (ev) => {
  if ((ev.metaKey || ev.ctrlKey) && ev.key === '/') {
    ev.preventDefault();
    launcherInput?.focus();
  }
});

// Render ObsidianUI StatusBars operational ticks
const statusBarsEl = document.getElementById('obs-status-bars');
if (statusBarsEl) {
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 48; i += 1) {
    const tick = document.createElement('span');
    tick.className = 'obs-status-tick' + (i === 19 ? ' is-deg' : '');
    frag.appendChild(tick);
  }
  statusBarsEl.appendChild(frag);
}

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
