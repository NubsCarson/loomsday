#!/usr/bin/env node
// Generates distinct per-app monochrome geometric assets for all 11 standalone apps:
//   apps/<slug>/public/favicon.svg
//   apps/<slug>/public/favicon-32.png
//   apps/<slug>/public/favicon-192.png
//   apps/<slug>/public/apple-touch-icon.png
//   apps/<slug>/public/og.png (1200x630)
// Zero external dependencies: uses headless Chrome/Edge if installed with pure Node PNG fallback.

import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { deflateSync } from 'node:zlib';
import { TOOL_LIST } from '../packages/core/tools.js';

const execFileAsync = promisify(execFile);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

function findBrowser() {
  const candidates = process.platform === 'win32'
    ? [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
      ]
    : process.platform === 'darwin'
      ? [
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
          '/Applications/Chromium.app/Contents/MacOS/Chromium',
        ]
      : [
          '/usr/bin/google-chrome',
          '/usr/bin/chromium',
          '/usr/bin/chromium-browser',
          '/usr/bin/microsoft-edge',
        ];
  return candidates.find((p) => existsSync(p)) || null;
}

const FAVICON_SVG_MAP = {
  vibedrop: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" fill="none">
  <rect x="2" y="2" width="60" height="60" rx="14" fill="#0d0d0d" stroke="#2c2c32" stroke-width="2"/>
  <path d="M32 13L49 20.5V33C49 43.2 41.6 50.6 32 53.5C22.4 50.6 15 43.2 15 33V20.5L32 13Z" stroke="#e4e4e7" stroke-width="2.6" stroke-linejoin="round"/>
  <path d="M24.5 32.5L29.8 37.8L40 26.5" stroke="#fafafa" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`,

  shiplog: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" fill="none">
  <rect x="2" y="2" width="60" height="60" rx="14" fill="#0d1117" stroke="#30363d" stroke-width="2"/>
  <path d="M19 20H45M19 44H39" stroke="#484f58" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M13 32H24M40 32H51" stroke="#8b949e" stroke-width="2.8" stroke-linecap="round"/>
  <circle cx="32" cy="32" r="8" stroke="#e6edf3" stroke-width="2.8"/>
  <circle cx="32" cy="32" r="3.4" fill="#3fb950"/>
</svg>`,

  launchcut: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" fill="none">
  <rect x="2" y="2" width="60" height="60" rx="14" fill="#0e0e0e" stroke="#2c2c32" stroke-width="2"/>
  <rect x="13" y="16" width="38" height="32" rx="5" stroke="#52525b" stroke-width="2.2"/>
  <path d="M20 12V52" stroke="#a1a1aa" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M27 23.5L41 32L27 40.5V23.5Z" fill="#fafafa"/>
</svg>`,

  prwalk: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" fill="none">
  <rect x="2" y="2" width="60" height="60" rx="14" fill="#0d1117" stroke="#30363d" stroke-width="2"/>
  <circle cx="21" cy="19" r="5" stroke="#e6edf3" stroke-width="2.6"/>
  <circle cx="21" cy="45" r="5" stroke="#e6edf3" stroke-width="2.6"/>
  <circle cx="43" cy="45" r="5" stroke="#3fb950" stroke-width="2.6"/>
  <path d="M21 24V40" stroke="#e6edf3" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M35 19H39C41.2 19 43 20.8 43 23V40" stroke="#3fb950" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M38 15L34 19L38 23" stroke="#3fb950" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`,

  chalkboard: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" fill="none">
  <rect x="2" y="2" width="60" height="60" rx="14" fill="#0b0e14" stroke="#232c3d" stroke-width="2"/>
  <path d="M18 42H46" stroke="#33415c" stroke-width="2" stroke-dasharray="4 4"/>
  <path d="M19 42L32 19L45 38" stroke="#60a5fa" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="19" cy="42" r="4.5" fill="#f1f5f9"/>
  <circle cx="32" cy="19" r="4.5" fill="#60a5fa"/>
  <circle cx="45" cy="38" r="4.5" fill="#f1f5f9"/>
</svg>`,

  roastpage: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" fill="none">
  <rect x="2" y="2" width="60" height="60" rx="14" fill="#1e1e1e" stroke="#3c3c3c" stroke-width="2"/>
  <circle cx="32" cy="32" r="16" stroke="#3c3c3c" stroke-width="3.2"/>
  <path d="M32 16A16 16 0 1 1 17.6 39" stroke="#f87171" stroke-width="3.4" stroke-linecap="round"/>
  <path d="M32 32L41 23" stroke="#ededed" stroke-width="3" stroke-linecap="round"/>
  <circle cx="32" cy="32" r="3" fill="#ededed"/>
</svg>`,

  gitwrapped: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" fill="none">
  <rect x="2" y="2" width="60" height="60" rx="14" fill="#0a0a0a" stroke="#2a2a2a" stroke-width="2"/>
  <path d="M19 14H45V50L40.5 46.5L36 50L32 46.5L28 50L23.5 46.5L19 50V14Z" stroke="#fafafa" stroke-width="2.4" stroke-linejoin="round"/>
  <path d="M25 23H39M25 30H39M25 37H33" stroke="#d4d4d4" stroke-width="2.4" stroke-linecap="round"/>
</svg>`,

  releasecast: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" fill="none">
  <rect x="2" y="2" width="60" height="60" rx="14" fill="#0c0c0e" stroke="#24242b" stroke-width="2"/>
  <path d="M16 32L32 16H47V31L31 47L16 32Z" stroke="#f4f4f6" stroke-width="2.6" stroke-linejoin="round"/>
  <circle cx="39" cy="24" r="3.4" fill="#a78bfa"/>
</svg>`,

  repotour: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" fill="none">
  <rect x="2" y="2" width="60" height="60" rx="14" fill="#181818" stroke="#2d2d2d" stroke-width="2"/>
  <rect x="14" y="15" width="36" height="34" rx="5" stroke="#858585" stroke-width="2.2"/>
  <path d="M26 15V49" stroke="#525252" stroke-width="2.2"/>
  <path d="M32 25H44M32 32H41M32 39H43" stroke="#38bdf8" stroke-width="2.6" stroke-linecap="round"/>
</svg>`,

  tldrreel: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" fill="none">
  <rect x="2" y="2" width="60" height="60" rx="14" fill="#09090b" stroke="#27272a" stroke-width="2"/>
  <rect x="20" y="12" width="24" height="40" rx="5" stroke="#e4e4e7" stroke-width="2.4"/>
  <path d="M29 25L38 31L29 37V25Z" fill="#fafafa"/>
  <path d="M28 46H36" stroke="#71717a" stroke-width="2.2" stroke-linecap="round"/>
</svg>`,

  dayrecap: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64" fill="none">
  <rect x="2" y="2" width="60" height="60" rx="14" fill="#0c0d10" stroke="#272a33" stroke-width="2"/>
  <path d="M21 18V46" stroke="#525866" stroke-width="2.6" stroke-linecap="round"/>
  <circle cx="21" cy="20" r="3.5" fill="#f5f6f8"/>
  <circle cx="21" cy="32" r="4" fill="#f59e0b"/>
  <circle cx="21" cy="44" r="3.5" fill="#a1a8b8"/>
  <path d="M30 20H46M30 32H49M30 44H42" stroke="#f5f6f8" stroke-width="2.8" stroke-linecap="round"/>
</svg>`,
};

function buildSkinPreviewMarkup(tool) {
  switch (tool.id) {
    case 'vibedrop':
      return `
        <div class="panel-bar"><span>VIBESTACK STUDIO</span><span>NODE 26 / QUINT / DAFNY</span></div>
        <div class="panel-body">
          <div class="code-line"><span class="k">spec/index.md</span><span class="badge">VERIFIED</span></div>
          <div class="code-line"><span class="k">models/state.qnt</span><span class="m">0 counterexamples</span></div>
          <div class="code-line"><span class="k">proofs/invariants.dfy</span><span class="m">Dafny 4.11 OK</span></div>
          <div class="code-line"><span class="k">tests/bombadil.spec</span><span class="m">UI properties pass</span></div>
        </div>`;
    case 'shiplog':
      return `
        <div class="panel-bar"><span>owner / repo</span><span class="pill-green">7d ShipLog</span></div>
        <div class="panel-body">
          <div class="bar-row"><span>feat/core</span><div class="bar"><div style="width:86%;background:#3fb950"></div></div></div>
          <div class="bar-row"><span>perf/edge</span><div class="bar"><div style="width:68%;background:#2f81f7"></div></div></div>
          <div class="bar-row"><span>fix/auth</span><div class="bar"><div style="width:52%;background:#8b949e"></div></div></div>
          <div class="bar-row"><span>tests/ci</span><div class="bar"><div style="width:74%;background:#3fb950"></div></div></div>
        </div>`;
    case 'launchcut':
      return `
        <div class="panel-bar"><span>STUDIO NLE / 30FPS</span><span>16:9 + 9:16</span></div>
        <div class="panel-body">
          <div class="bar-row"><span>VIDEO</span><div class="bar"><div style="width:90%;background:#fafafa"></div></div></div>
          <div class="bar-row"><span>VOICE</span><div class="bar"><div style="width:76%;background:#a1a1aa"></div></div></div>
          <div class="bar-row"><span>SFX</span><div class="bar"><div style="width:58%;background:#52525b"></div></div></div>
          <div class="bar-row"><span>TEXT</span><div class="bar"><div style="width:84%;background:#d4d4d8"></div></div></div>
        </div>`;
    case 'prwalk':
      return `
        <div class="panel-bar"><span class="pill-green">Open #142</span><span>+218 -44</span></div>
        <div class="panel-body">
          <div class="code-line"><span class="k">+ validateSession(req)</span><span class="pill-green">RISK CHECK</span></div>
          <div class="code-line"><span class="m">- legacyCookieParse()</span><span class="m">auth.ts</span></div>
          <div class="code-line"><span class="k">Reviewer View | Author View</span><span class="m">DUAL CUT</span></div>
        </div>`;
    case 'chalkboard':
      return `
        <div class="panel-bar"><span>SLATE BLACKBOARD</span><span>3B1B / FIRESHIP</span></div>
        <div class="panel-body center-col">
          <svg width="320" height="120" viewBox="0 0 320 120" fill="none">
            <line x1="52" y1="84" x2="160" y2="30" stroke="#60a5fa" stroke-width="2.5"/>
            <line x1="160" y1="30" x2="268" y2="84" stroke="#60a5fa" stroke-width="2.5"/>
            <line x1="52" y1="84" x2="268" y2="84" stroke="#33415c" stroke-width="2" stroke-dasharray="6 5"/>
            <circle cx="52" cy="84" r="10" fill="#f1f5f9"/>
            <circle cx="160" cy="30" r="12" fill="#60a5fa"/>
            <circle cx="268" cy="84" r="10" fill="#f1f5f9"/>
          </svg>
        </div>`;
    case 'roastpage':
      return `
        <div class="panel-bar"><span>DEVTOOLS / LIGHTHOUSE</span><span class="pill-red">UX AUDIT</span></div>
        <div class="panel-body center-row">
          <div class="ring-box"><div class="ring-num">68</div><div class="ring-lbl">UX</div></div>
          <div class="ring-box"><div class="ring-num">74</div><div class="ring-lbl">COPY</div></div>
          <div class="ring-box"><div class="ring-num">59</div><div class="ring-lbl">CTA</div></div>
        </div>`;
    case 'gitwrapped':
      return `
        <div class="panel-bar"><span>THERMAL RECEIPT</span><span>03:14 AM</span></div>
        <div class="panel-body">
          <div class="code-line"><span class="m">LATE NIGHT COMMITS</span><span class="k">38%</span></div>
          <div class="code-line"><span class="m">TOP CLICHE</span><span class="k">"fix" x19</span></div>
          <div class="code-line"><span class="m">EDITION</span><span class="k">SAVAGE / HYPE</span></div>
          <div class="stamp">CERTIFIED SHIPPER</div>
        </div>`;
    case 'releasecast':
      return `
        <div class="panel-bar"><span>LINEAR CHANGELOG</span><span class="pill-violet">v2.4.0</span></div>
        <div class="panel-body">
          <div class="code-line"><span class="pill-green">ADDED</span><span class="k">Zero-config hardware probe</span></div>
          <div class="code-line"><span class="pill-violet">IMPROVED</span><span class="k">60fps browser canvas render</span></div>
          <div class="code-line"><span class="pill-blue">FIXED</span><span class="k">Caption word boundary padding</span></div>
        </div>`;
    case 'repotour':
      return `
        <div class="panel-bar"><span>EXPLORER / tour.video</span><span>main</span></div>
        <div class="panel-body">
          <div class="code-line"><span class="k">01  server.mjs</span><span class="pill-blue">ENTRYPOINT</span></div>
          <div class="code-line"><span class="k">02  lib/core.js</span><span class="m">ENGINE</span></div>
          <div class="code-line"><span class="k">03  public/app.js</span><span class="m">CLIENT</span></div>
          <div class="code-line"><span class="k">04  worker.js</span><span class="m">EDGE</span></div>
        </div>`;
    case 'tldrreel':
      return `
        <div class="panel-bar"><span>9:16 VERTICAL STUDIO</span><span>60S REEL</span></div>
        <div class="panel-body center-row">
          <div class="phone-mini">
            <div class="phone-line" style="width:65%"></div>
            <div class="phone-line strong" style="width:88%"></div>
            <div class="phone-line" style="width:72%"></div>
            <div class="phone-play"></div>
          </div>
          <div style="display:flex;flex-direction:column;gap:8px;flex:1;">
            <div class="code-line"><span class="m">BEAT 01</span><span class="k">Hook</span></div>
            <div class="code-line"><span class="m">BEAT 02</span><span class="k">Core Insight</span></div>
            <div class="code-line"><span class="m">BEAT 03</span><span class="k">Takeaway</span></div>
          </div>
        </div>`;
    case 'dayrecap':
      return `
        <div class="panel-bar"><span>EDITORIAL TIMELINE</span><span class="pill-green">45S RECAP</span></div>
        <div class="panel-body">
          <div class="code-line"><span class="m">09:14</span><span class="k">Shipped edge voice API</span></div>
          <div class="code-line"><span class="m">14:32</span><span class="k">Merged 4 cache fixes</span></div>
          <div class="code-line"><span class="m">19:45</span><span class="k">3 AI agent sessions</span></div>
          <div class="stamp">SHIPPED TODAY</div>
        </div>`;
    default:
      return '';
  }
}

function buildIconHtml(svgMarkup, size, bg) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: ${size}px;
    height: ${size}px;
    overflow: hidden;
    background: ${bg};
    display: grid;
    place-items: center;
  }
  svg { width: ${size}px; height: ${size}px; display: block; }
</style>
</head>
<body>${svgMarkup}</body>
</html>`;
}

function buildOgHtml(tool, svgMarkup) {
  const t = tool.theme;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1200px;
    height: 630px;
    overflow: hidden;
    background: ${t.bg};
    color: ${t.text};
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Inter, Roboto, Helvetica, Arial, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .frame {
    width: 1200px;
    height: 630px;
    padding: 56px 60px 48px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    background-image:
      radial-gradient(circle at 84% 16%, rgba(255,255,255,0.06), transparent 44%),
      linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px),
      linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px);
    background-size: 100% 100%, 40px 40px, 40px 40px;
  }
  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 16px;
  }
  .brand svg { width: 48px; height: 48px; }
  .wordmark {
    font-size: 30px;
    font-weight: 700;
    letter-spacing: -0.03em;
    color: ${t.text};
  }
  .pill {
    border: 1px solid ${t.border};
    background: ${t.surface};
    color: ${t.muted};
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 13px;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    padding: 8px 15px;
    border-radius: 999px;
  }
  .main {
    display: grid;
    grid-template-columns: 1.18fr 0.88fr;
    gap: 48px;
    align-items: center;
  }
  .kicker {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 13px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: ${t.accent};
    margin-bottom: 14px;
  }
  .headline {
    font-size: 52px;
    line-height: 1.07;
    font-weight: 720;
    letter-spacing: -0.04em;
    color: ${t.text};
  }
  .sub {
    margin-top: 18px;
    font-size: 20px;
    line-height: 1.44;
    color: ${t.muted};
  }
  .panel {
    border: 1px solid ${t.border};
    border-radius: 14px;
    background: ${t.surface};
    overflow: hidden;
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5);
  }
  .panel-bar {
    height: 40px;
    padding: 0 16px;
    border-bottom: 1px solid ${t.border};
    background: rgba(255,255,255,0.03);
    display: flex;
    align-items: center;
    justify-content: space-between;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px;
    color: ${t.muted};
  }
  .panel-body {
    padding: 20px 18px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .center-col { align-items: center; justify-content: center; }
  .center-row { flex-direction: row; align-items: center; justify-content: space-around; gap: 16px; }
  .code-line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding: 9px 12px;
    border: 1px solid ${t.border};
    border-radius: 8px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 13px;
  }
  .k { color: ${t.text}; font-weight: 600; }
  .m { color: ${t.muted}; }
  .badge {
    border: 1px solid ${t.border};
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 11px;
    color: ${t.text};
  }
  .pill-green { color: #3fb950; font-weight: 600; }
  .pill-red { color: #f87171; font-weight: 600; }
  .pill-violet { color: #a78bfa; font-weight: 600; }
  .pill-blue { color: #60a5fa; font-weight: 600; }
  .bar-row {
    display: grid;
    grid-template-columns: 78px 1fr;
    gap: 12px;
    align-items: center;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px;
    color: ${t.muted};
  }
  .bar {
    height: 12px;
    border-radius: 5px;
    background: rgba(255,255,255,0.06);
    overflow: hidden;
  }
  .bar > div { height: 100%; border-radius: 5px; }
  .ring-box {
    width: 96px;
    height: 96px;
    border-radius: 50%;
    border: 6px solid #f87171;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }
  .ring-num { font-size: 26px; font-weight: 700; color: ${t.text}; }
  .ring-lbl { font-size: 11px; color: ${t.muted}; }
  .stamp {
    align-self: center;
    margin-top: 4px;
    padding: 5px 14px;
    border: 2px solid ${t.text};
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 12px;
    font-weight: 700;
    letter-spacing: 0.12em;
  }
  .phone-mini {
    width: 92px;
    height: 146px;
    border-radius: 16px;
    border: 3px solid ${t.border};
    padding: 16px 10px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 8px;
    align-items: center;
    background: ${t.bg};
  }
  .phone-line { height: 6px; border-radius: 3px; background: ${t.border}; }
  .phone-line.strong { background: ${t.text}; height: 8px; }
  .phone-play {
    margin-top: 10px;
    width: 0;
    height: 0;
    border-left: 14px solid ${t.text};
    border-top: 9px solid transparent;
    border-bottom: 9px solid transparent;
  }
  .foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    border-top: 1px solid ${t.border};
    padding-top: 18px;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 13.5px;
    color: ${t.muted};
  }
  .foot strong { color: ${t.text}; font-weight: 600; }
</style>
</head>
<body>
  <div class="frame">
    <div class="top">
      <div class="brand">
        ${svgMarkup}
        <span class="wordmark">${tool.name}</span>
      </div>
      <div class="pill">${tool.chromeLabel || tool.category} / ${tool.defaultAspect}</div>
    </div>

    <div class="main">
      <div>
        <div class="kicker">${tool.category}</div>
        <h1 class="headline">${tool.tagline}</h1>
        <p class="sub">${tool.stealthMeta?.description || ''}</p>
      </div>
      <div class="panel">${buildSkinPreviewMarkup(tool)}</div>
    </div>

    <div class="foot">
      <span><strong>/SKILL.md</strong> · Hardware-Adaptive Local Render + 60fps Browser Preview</span>
      <span>WebM Export · High-DPI PNG Card</span>
    </div>
  </div>
</body>
</html>`;
}

// Pure Node fallback PNG encoder if no browser binary is available
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 4)] = 0;
    rgba.copy(raw, y * (1 + width * 4) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderFallbackPng(width, height, outPath) {
  const buf = Buffer.alloc(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    buf[i * 4] = 14;
    buf[i * 4 + 1] = 14;
    buf[i * 4 + 2] = 16;
    buf[i * 4 + 3] = 255;
  }
  writeFileSync(outPath, encodePng(width, height, buf));
}

async function renderWithBrowser(browserPath, html, width, height, outPath) {
  const workDir = join(tmpdir(), `app-asset-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  mkdirSync(workDir, { recursive: true });
  const htmlPath = join(workDir, 'render.html');
  const profileDir = join(workDir, 'profile');
  writeFileSync(htmlPath, html, 'utf8');

  try {
    const fileUrl = pathToFileURL(htmlPath).href;
    await execFileAsync(
      browserPath,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--hide-scrollbars',
        '--force-device-scale-factor=1',
        `--user-data-dir=${profileDir}`,
        `--window-size=${width},${height}`,
        `--screenshot=${outPath}`,
        fileUrl,
      ],
      { timeout: 30000 }
    );
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
}

async function runPool(tasks, concurrency = 4) {
  let idx = 0;
  async function worker() {
    while (idx < tasks.length) {
      const current = tasks[idx++];
      await current();
    }
  }
  const workers = Array.from({ length: Math.min(concurrency, tasks.length) }, () => worker());
  await Promise.all(workers);
}

async function main() {
  const browser = findBrowser();
  const tasks = [];

  for (const tool of TOOL_LIST) {
    const publicDir = join(ROOT, 'apps', tool.id, 'public');
    mkdirSync(publicDir, { recursive: true });

    const svgMarkup = FAVICON_SVG_MAP[tool.id];
    writeFileSync(join(publicDir, 'favicon.svg'), `${svgMarkup}\n`, 'utf8');

    const targets = [
      { name: 'favicon-32.png', width: 32, height: 32, html: buildIconHtml(svgMarkup, 32, tool.theme.bg) },
      { name: 'favicon-192.png', width: 192, height: 192, html: buildIconHtml(svgMarkup, 192, tool.theme.bg) },
      { name: 'apple-touch-icon.png', width: 180, height: 180, html: buildIconHtml(svgMarkup, 180, tool.theme.bg) },
      { name: 'og.png', width: 1200, height: 630, html: buildOgHtml(tool, svgMarkup) },
    ];

    for (const target of targets) {
      const outPath = join(publicDir, target.name);
      tasks.push(async () => {
        if (browser) {
          await renderWithBrowser(browser, target.html, target.width, target.height, outPath);
        } else {
          renderFallbackPng(target.width, target.height, outPath);
        }
      });
    }
  }

  await runPool(tasks, 4);
  console.log(
    `[gen-assets] Generated ${TOOL_LIST.length} favicon.svg + ${TOOL_LIST.length * 4} PNG assets across apps/*/public/ via ${browser ? 'headless-browser' : 'node-fallback'}.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
