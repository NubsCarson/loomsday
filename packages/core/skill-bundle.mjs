// Standalone Agent Skill bundler & allowlist resolver for each app
// Combines an app's recipe (<appId>.md) with the universal hardware-adaptive execution contract (SKILL.md).

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { getTool } from './tools.js';

export const GENERAL_SKILL_ALIASES = new Set(['SKILL.md', 'general.md', 'master.md']);

export const SHARED_SKILL_EXECUTABLES = Object.freeze([
  'probe.mjs',
  'voice-auto.py',
  'sfx.mjs',
  'media-fetch.mjs',
  'stage-template.tsx',
]);

/**
 * Return the exact allowlisted filenames served under /skills/:file for one standalone app.
 * @param {string} appId
 * @returns {string[]}
 */
export function getAllowedSkillFiles(appId) {
  const cleanId = String(appId || '').trim().toLowerCase();
  const files = [
    ...SHARED_SKILL_EXECUTABLES,
    'SKILL.md',
    'general.md',
    'master.md',
    `${cleanId}.md`,
  ];
  if (cleanId === 'vibedrop') {
    files.push('launchcut.md');
  }
  if (cleanId === 'dayrecap') {
    files.push('dayrecap-scan.mjs');
  }
  return files;
}

/**
 * Resolve an allowlisted /skills/:file request to a file inside packages/skill-engine/.
 * Returns null if the requested filename is not allowlisted.
 * @param {string} skillEngineDir
 * @param {string} appId
 * @param {string} requestedFile
 * @returns {string | null}
 */
export function resolveSkillSourceFile(skillEngineDir, appId, requestedFile) {
  const allowed = new Set(getAllowedSkillFiles(appId));
  if (!allowed.has(requestedFile)) {
    return null;
  }
  const sourceName = GENERAL_SKILL_ALIASES.has(requestedFile) ? 'SKILL.md' : requestedFile;
  const baseDir = path.resolve(skillEngineDir);
  const resolved = path.resolve(baseDir, sourceName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

function parseFrontmatter(markdown) {
  const match = String(markdown || '').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) {
    return { meta: {}, body: String(markdown || '').trim() };
  }
  const meta = {};
  for (const line of match[1].split(/\r?\n/)) {
    const idx = line.indexOf(':');
    if (idx > 0) {
      const key = line.slice(0, idx).trim();
      const val = line.slice(idx + 1).trim();
      meta[key] = val;
    }
  }
  return { meta, body: markdown.slice(match[0].length).trim() };
}

function extractUniversalContract(masterBody) {
  const text = String(masterBody || '').trim();
  // Remove top-level title/intro and the multi-tool Step 2 selector table so the standalone
  // app skill stays focused on this single app while keeping the complete hardware contract.
  const withoutHeader = text.replace(/^#[^\n]*\n+[\s\S]*?(?=^## Step 1:)/m, '');
  const withoutStep2 = withoutHeader.replace(
    /^## Step 2: Select and Read the Recipe Spec[\s\S]*?(?=^## Step 3:)/m,
    '',
  );
  return withoutStep2.trim();
}

/**
 * Build a complete self-contained SKILL.md for one standalone app (`GET /SKILL.md` and `dist/SKILL.md`).
 * Contains:
 *   1. Clean standalone YAML frontmatter for `appId`
 *   2. The complete app-specific production recipe (`packages/skill-engine/<appId>.md`)
 *   3. The full hardware-adaptive execution contract (`packages/skill-engine/SKILL.md`:
 *      GPU/RAM/OS probe tiers, real capture discipline, anti-slop cinema rules, 6-keyframe QA gate)
 * @param {{ appId: string, skillEngineDir: string }} params
 * @returns {Promise<string>}
 */
export async function buildStandaloneSkill({ appId, skillEngineDir }) {
  const tool = getTool(appId);
  if (!tool) {
    throw new Error(`Unknown standalone appId "${appId}"`);
  }

  const recipePath = path.join(skillEngineDir, `${tool.id}.md`);
  const masterPath = path.join(skillEngineDir, 'SKILL.md');

  const [recipeRaw, masterRaw] = await Promise.all([
    fs.readFile(recipePath, 'utf8'),
    fs.readFile(masterPath, 'utf8'),
  ]);

  const recipe = parseFrontmatter(recipeRaw);
  const master = parseFrontmatter(masterRaw);
  const contract = extractUniversalContract(master.body);

  const description = recipe.meta.description || tool.stealthMeta?.description || tool.tagline;
  const defaultAspect = recipe.meta.default_aspect || tool.defaultAspect || '16:9';
  const targetDuration = recipe.meta.target_duration || '45-60s';

  const bundledLines = [
    '- `/skills/probe.mjs` -- Zero-dependency OS/GPU/VRAM/toolchain/agent-host detector (`node skills/probe.mjs --json`).',
    '- `/skills/voice-auto.py` -- Hardware-adaptive narration generator (CUDA Qwen3-TTS, Apple Silicon MLX, CPU Kokoro/Edge-TTS, optional Cloud API) with multi-take Whisper WER selection, `-16 LUFS` @ 48kHz normalization, and `lines.json` / `words.json` output.',
    '- `/skills/sfx.mjs` -- Deterministic zero-dependency procedural 48kHz stereo WAV SFX + ambient music bed synthesizer.',
    '- `/skills/media-fetch.mjs` -- Zero-dependency real favicon, `og:image`, GitHub avatar, and DPR=2 headless Chromium screenshot fetcher.',
    '- `/skills/stage-template.tsx` -- Reusable Remotion calm camera (`Stage`, `rectAt`, `CAMERA_EASE`), `RecFrame`, `FocusedCard`, `WordSyncedCaptions`, and `createDuckedBedVolume`.',
    `- \`/skills/${tool.id}.md\` -- Dedicated ${tool.name} recipe specification.`,
    '- `/skills/general.md` -- General universal hardware-detecting cinema and VibeStack skill.',
  ];
  if (tool.id === 'vibedrop') {
    bundledLines.push('- `/skills/launchcut.md` -- Optional chained LaunchCut 35s product promo recipe.');
  }
  if (tool.id === 'dayrecap') {
    bundledLines.push(
      '- `/skills/dayrecap-scan.mjs` -- Zero-dependency local daily activity scanner (`node skills/dayrecap-scan.mjs --json`) inspecting today\'s git commits, optional GitHub public events, and strictly redacted local AI agent session counts and titles.',
    );
  }

  const frontmatter = [
    '---',
    `name: ${tool.id}`,
    `app: ${tool.name}`,
    `description: ${description}`,
    'version: 1.0.0',
    'compatibility: Antigravity, Claude Code, Codex, Grok Bot, Grok Build, Hermes Agent, OpenClaw, T3 Code, GitHub Copilot',
    `default_aspect: ${defaultAspect}`,
    `target_duration: ${targetDuration}`,
    '---',
  ].join('\n');

  return [
    frontmatter,
    '',
    recipe.body,
    '',
    '---',
    '',
    '## Bundled Executable Assets',
    '',
    'Download or reference these bundled scripts alongside this standalone skill:',
    ...bundledLines,
    '',
    '---',
    '',
    '## Universal Hardware-Adaptive Execution Contract',
    '',
    contract,
    '',
  ].join('\n');
}

/**
 * Build Agent Skills v0.2.0 well-known discovery manifest (compatible with both
 * /.well-known/agent-skills/index.json and legacy /.well-known/skills/index.json for Hermes).
 * @param {{ name: string, description: string, skillMarkdown: string, files?: string[] }} params
 */
export function buildWellKnownSkillsIndex({ name, description, skillMarkdown, files = [] }) {
  const cleanName = String(name || 'skill')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  const digest = `sha256:${crypto.createHash('sha256').update(String(skillMarkdown || ''), 'utf8').digest('hex')}`;
  const cleanFiles = ['SKILL.md', ...files.filter((f) => f && f !== 'SKILL.md')];

  return {
    $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
    skills: [
      {
        name: cleanName,
        type: 'skill-md',
        description: String(description || '').slice(0, 1024),
        url: '/SKILL.md',
        digest,
        files: cleanFiles,
      },
    ],
  };
}
