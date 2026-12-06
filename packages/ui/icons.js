// Pure monochrome Lucide-style stroke SVG icons + 11 distinct standalone app marks.
// Zero emojis, zero external icon fonts.

export const APP_MARK_INNER = {
  vibedrop: `
    <rect x="3" y="3" width="58" height="58" rx="14" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.28" stroke-width="2.5"/>
    <path d="M32 13L49 20.5V33C49 43.2 41.6 50.6 32 53.5C22.4 50.6 15 43.2 15 33V20.5L32 13Z" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round"/>
    <path d="M24.5 32.5L29.8 37.8L40 26.5" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  shiplog: `
    <rect x="3" y="3" width="58" height="58" rx="14" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.28" stroke-width="2.5"/>
    <path d="M14 32H24M40 32H50" stroke="currentColor" stroke-opacity="0.55" stroke-width="3" stroke-linecap="round"/>
    <circle cx="32" cy="32" r="8" stroke="currentColor" stroke-width="3"/>
    <circle cx="32" cy="32" r="3" fill="#3fb950"/>
    <path d="M20 20H44M20 44H38" stroke="currentColor" stroke-opacity="0.35" stroke-width="2.5" stroke-linecap="round"/>`,
  launchcut: `
    <rect x="3" y="3" width="58" height="58" rx="14" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.28" stroke-width="2.5"/>
    <rect x="13" y="16" width="38" height="32" rx="5" stroke="currentColor" stroke-opacity="0.48" stroke-width="2.4"/>
    <path d="M27 23.5L40 32L27 40.5V23.5Z" fill="currentColor"/>
    <path d="M20 12V52" stroke="currentColor" stroke-opacity="0.72" stroke-width="2.4" stroke-linecap="round"/>`,
  prwalk: `
    <rect x="3" y="3" width="58" height="58" rx="14" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.28" stroke-width="2.5"/>
    <circle cx="21" cy="19" r="5" stroke="currentColor" stroke-width="2.8"/>
    <circle cx="21" cy="45" r="5" stroke="currentColor" stroke-width="2.8"/>
    <circle cx="43" cy="45" r="5" stroke="#3fb950" stroke-width="2.8"/>
    <path d="M21 24V40" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>
    <path d="M35 19H39C41.2 19 43 20.8 43 23V40" stroke="#3fb950" stroke-width="2.8" stroke-linecap="round"/>
    <path d="M38 15L34 19L38 23" stroke="#3fb950" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`,
  chalkboard: `
    <rect x="3" y="3" width="58" height="58" rx="14" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.28" stroke-width="2.5"/>
    <path d="M20 42L32 20L45 38" stroke="#60a5fa" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M20 42H45" stroke="currentColor" stroke-opacity="0.4" stroke-width="2.2" stroke-dasharray="4 4"/>
    <circle cx="20" cy="42" r="4.5" fill="currentColor"/>
    <circle cx="32" cy="20" r="4.5" fill="#60a5fa"/>
    <circle cx="45" cy="38" r="4.5" fill="currentColor"/>`,
  roastpage: `
    <rect x="3" y="3" width="58" height="58" rx="14" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.28" stroke-width="2.5"/>
    <circle cx="32" cy="32" r="16" stroke="currentColor" stroke-opacity="0.28" stroke-width="3.2"/>
    <path d="M32 16A16 16 0 1 1 17.6 39" stroke="#f87171" stroke-width="3.4" stroke-linecap="round"/>
    <path d="M32 32L41 23" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
    <circle cx="32" cy="32" r="3" fill="currentColor"/>`,
  gitwrapped: `
    <rect x="3" y="3" width="58" height="58" rx="14" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.28" stroke-width="2.5"/>
    <path d="M19 14H45V50L40.5 46.5L36 50L32 46.5L28 50L23.5 46.5L19 50V14Z" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/>
    <path d="M25 23H39M25 30H39M25 37H33" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>`,
  releasecast: `
    <rect x="3" y="3" width="58" height="58" rx="14" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.28" stroke-width="2.5"/>
    <path d="M16 32L32 16H47V31L31 47L16 32Z" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round"/>
    <circle cx="39" cy="24" r="3.2" fill="#a78bfa"/>`,
  repotour: `
    <rect x="3" y="3" width="58" height="58" rx="14" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.28" stroke-width="2.5"/>
    <rect x="14" y="15" width="36" height="34" rx="5" stroke="currentColor" stroke-opacity="0.55" stroke-width="2.4"/>
    <path d="M26 15V49" stroke="currentColor" stroke-opacity="0.45" stroke-width="2.4"/>
    <path d="M32 25H44M32 32H41M32 39H43" stroke="#38bdf8" stroke-width="2.6" stroke-linecap="round"/>`,
  tldrreel: `
    <rect x="3" y="3" width="58" height="58" rx="14" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.28" stroke-width="2.5"/>
    <rect x="20" y="12" width="24" height="40" rx="5" stroke="currentColor" stroke-width="2.6"/>
    <path d="M29 25L38 31L29 37V25Z" fill="currentColor"/>
    <path d="M28 46H36" stroke="currentColor" stroke-opacity="0.6" stroke-width="2.4" stroke-linecap="round"/>`,
  dayrecap: `
    <rect x="3" y="3" width="58" height="58" rx="14" fill="currentColor" fill-opacity="0.06" stroke="currentColor" stroke-opacity="0.28" stroke-width="2.5"/>
    <path d="M21 18V46" stroke="currentColor" stroke-opacity="0.4" stroke-width="2.6" stroke-linecap="round"/>
    <circle cx="21" cy="20" r="3.5" fill="currentColor"/>
    <circle cx="21" cy="32" r="4" fill="#f59e0b"/>
    <circle cx="21" cy="44" r="3.5" fill="currentColor" fill-opacity="0.72"/>
    <path d="M30 20H46M30 32H49M30 44H42" stroke="currentColor" stroke-width="2.8" stroke-linecap="round"/>`,
};

export function appMark(slug, cls = '') {
  const inner = APP_MARK_INNER[slug] || APP_MARK_INNER.launchcut;
  const classAttr = cls ? ` class="brand-mark-svg ${cls}"` : ' class="brand-mark-svg"';
  return `<svg${classAttr} viewBox="0 0 64 64" fill="none" aria-hidden="true">${inner}</svg>`;
}

const PATHS = {
  // Navigation & Actions
  arrowLeft: '<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  arrowUpRight: '<path d="M7 17 17 7"/><path d="M7 7h10v10"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  menu: '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>',
  panelLeft: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M9 3v18"/>',
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  command: '<path d="M15 6v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3V6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
  share2: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" x2="15.42" y1="13.51" y2="17.49"/><line x1="15.41" x2="8.59" y1="6.51" y2="10.49"/>',
  externalLink: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  link2: '<path d="M9 17H7A5 5 0 0 1 7 7h2"/><path d="M15 7h2a5 5 0 1 1 0 10h-2"/><line x1="8" x2="16" y1="12" y2="12"/>',
  code2: '<path d="m18 16 4-4-4-4"/><path d="m6 8-4 4 4 4"/><path d="m14.5 4-5 16"/>',
  terminal: '<polyline points="4 17 10 11 4 5"/><line x1="12" x2="20" y1="19" y2="19"/>',
  fileText: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
  fileCode: '<path d="M10 12.5 8 15l2 2.5"/><path d="m14 12.5 2 2.5-2 2.5"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/>',
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  folderOpen: '<path d="m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"/>',
  sliders: '<line x1="21" x2="14" y1="4" y2="4"/><line x1="10" x2="3" y1="4" y2="4"/><line x1="21" x2="12" y1="12" y2="12"/><line x1="8" x2="3" y1="12" y2="12"/><line x1="21" x2="16" y1="20" y2="20"/><line x1="12" x2="3" y1="20" y2="20"/><line x1="14" x2="14" y1="2" y2="6"/><line x1="8" x2="8" y1="10" y2="14"/><line x1="16" x2="16" y1="18" y2="22"/>',
  layers: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
  refreshCw: '<path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"/><path d="M8 16H3v5"/>',
  eye: '<path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/>',
  image: '<rect width="18" height="18" x="3" y="3" rx="2" ry="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
  film: '<rect width="18" height="18" x="3" y="3" rx="2"/><path d="M7 3v18"/><path d="M3 7.5h4"/><path d="M3 12h18"/><path d="M3 16.5h4"/><path d="M17 3v18"/><path d="M17 7.5h4"/><path d="M17 16.5h4"/>',
  video: '<path d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/>',
  cpu: '<rect width="16" height="16" x="4" y="4" rx="2"/><rect width="6" height="6" x="9" y="9" rx="1"/><path d="M15 2v2"/><path d="M15 20v2"/><path d="M2 15h2"/><path d="M2 9h2"/><path d="M20 15h2"/><path d="M20 9h2"/><path d="M9 2v2"/><path d="M9 20v2"/>',
  zap: '<path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/>',
  box: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',

  // Media Player Controls
  play: '<polygon points="6 3 20 12 6 21 6 3" fill="currentColor" stroke="none"/>',
  pause: '<rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/><rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none"/>',
  volume2: '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>',
  volumeX: '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><line x1="22" x2="16" y1="9" y2="15"/><line x1="16" x2="22" y1="9" y2="15"/>',
  monitor: '<rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/>',
  smartphone: '<rect width="14" height="20" x="5" y="2" rx="2" ry="2"/><path d="M12 18h.01"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',

  // Theme icons
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>',
  moon: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>',
  contrast: '<circle cx="12" cy="12" r="10"/><path d="M12 18a6 6 0 0 0 0-12v12z"/>',

  // Skin-specific icons
  gitBranch: '<line x1="6" x2="6" y1="3" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',
  gitCommit: '<circle cx="12" cy="12" r="3"/><line x1="3" x2="9" y1="12" y2="12"/><line x1="15" x2="21" y1="12" y2="12"/>',
  gitPullRequest: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M13 6h3a2 2 0 0 1 2 2v7"/><line x1="6" x2="6" y1="9" y2="21"/>',
  gitMerge: '<circle cx="18" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><path d="M6 21V9a9 9 0 0 0 9 9"/>',
  bookMarked: '<path d="M10 2v8l3-3 3 3V2"/><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  shieldCheck: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  gauge: '<path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/>',
  receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>',
  penTool: '<path d="M15.707 21.293a1 1 0 0 1-1.414 0l-1.586-1.586a1 1 0 0 1 0-1.414l5.586-5.586a1 1 0 0 1 1.414 0l1.586 1.586a1 1 0 0 1 0 1.414z"/><path d="m18 13-1.375-6.874a1 1 0 0 0-.746-.776L3.235 2.028a1 1 0 0 0-1.207 1.207L5.35 15.879a1 1 0 0 0 .776.746L13 18"/><path d="m2.3 2.3 7.286 7.286"/><circle cx="11" cy="11" r="2"/>',
  alertTriangle: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  checkCircle: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  listTree: '<path d="M21 12h-8"/><path d="M21 6H8"/><path d="M21 18h-8"/><path d="M3 6v4c0 1.1.9 2 2 2h3"/><path d="M3 10v6c0 1.1.9 2 2 2h3"/>',
  tag: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".5" fill="currentColor"/>',
  bug: '<path d="m8 2 1.88 1.88"/><path d="M14.12 3.88 16 2"/><path d="M9 7.13v-1a3.003 3.003 0 1 1 6 0v1"/><path d="M12 20c-3.3 0-6-2.7-6-6v-3a4 4 0 0 1 4-4h4a4 4 0 0 1 4 4v3c0 3.3-2.7 6-6 6"/><path d="M12 20v-9"/><path d="M6.53 9C4.6 8.8 3 7.1 3 5"/><path d="M6 13H2"/><path d="M3 21c0-2.1 1.7-3.9 3.8-4"/><path d="M20.97 5c0 2.1-1.6 3.8-3.5 4"/><path d="M22 13h-4"/><path d="M17.2 17c2.1.1 3.8 1.9 3.8 4"/>',
};

export const TOOL_ICON_MAP = {
  vibedrop: 'shieldCheck',
  shiplog: 'gitCommit',
  launchcut: 'film',
  prwalk: 'gitPullRequest',
  chalkboard: 'penTool',
  roastpage: 'gauge',
  gitwrapped: 'receipt',
  releasecast: 'tag',
  repotour: 'listTree',
  tldrreel: 'smartphone',
  dayrecap: 'clock',
};

export function icon(name, cls = '') {
  const inner = PATHS[name] || PATHS.box;
  const classAttr = cls ? ` class="icon ${cls}"` : ' class="icon"';
  return `<svg${classAttr} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

export function toolIcon(slug, cls = '') {
  return icon(TOOL_ICON_MAP[slug] || 'box', cls);
}
