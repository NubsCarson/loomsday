// Standalone static asset builder for Loomsday Directory -> apps/loomsday/dist/
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOL_IDS } from '../../packages/core/tools.js';
import { buildWellKnownSkillsIndex } from '../../packages/core/skill-bundle.mjs';

const APP_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(APP_DIR, '..', '..');

async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function copyRecursive(srcDir, dstDir) {
  let count = 0;
  await fs.mkdir(dstDir, { recursive: true });
  const entries = await fs.readdir(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);
    if (entry.isDirectory()) {
      count += await copyRecursive(srcPath, dstPath);
    } else if (entry.isFile()) {
      await fs.copyFile(srcPath, dstPath);
      count += 1;
    }
  }
  return count;
}

export async function buildLoomsdayDirectory({ appDir = APP_DIR, rootDir = ROOT_DIR, silent = false } = {}) {
  const distDir = path.join(appDir, 'dist');
  const publicDir = path.join(appDir, 'public');
  const coreDir = path.join(rootDir, 'packages', 'core');
  const uiDir = path.join(rootDir, 'packages', 'ui');
  const skillEngineDir = path.join(rootDir, 'packages', 'skill-engine');

  await fs.rm(distDir, { recursive: true, force: true });
  await fs.mkdir(distDir, { recursive: true });

  // 1. Copy directory public assets
  const publicCount = await copyRecursive(publicDir, distDir);

  // 2. Copy shared browser catalog, universal agent deeplinks & geometric app icons
  await fs.mkdir(path.join(distDir, 'lib'), { recursive: true });
  await fs.copyFile(path.join(coreDir, 'tools.js'), path.join(distDir, 'lib', 'tools.js'));
  await fs.copyFile(
    path.join(coreDir, 'agent-deeplinks.js'),
    path.join(distDir, 'lib', 'agent-deeplinks.js'),
  );
  await fs.copyFile(path.join(uiDir, 'icons.js'), path.join(distDir, 'icons.js'));

  // 3. Copy universal SKILL.md to dist/SKILL.md, emit well-known discovery manifests, and populate dist/skills/*
  const generalSkillSrc = path.join(skillEngineDir, 'SKILL.md');
  const generalSkillText = await fs.readFile(generalSkillSrc, 'utf8');
  await fs.copyFile(generalSkillSrc, path.join(distDir, 'SKILL.md'));

  const wellKnownIndex = buildWellKnownSkillsIndex({
    name: 'loomsday',
    description:
      'Universal hardware-adaptive AI video and VibeStack studio engine for 11 standalone apps.',
    skillMarkdown: generalSkillText,
    files: [
      'skills/SKILL.md',
      'skills/probe.mjs',
      'skills/voice-auto.py',
      'skills/sfx.mjs',
      'skills/media-fetch.mjs',
      'skills/stage-template.tsx',
      'skills/dayrecap-scan.mjs',
      ...TOOL_IDS.map((id) => `skills/${id}.md`),
    ],
  });
  const wellKnownJson = JSON.stringify(wellKnownIndex, null, 2);
  for (const relDir of ['.well-known/agent-skills', '.well-known/skills']) {
    const targetDir = path.join(distDir, ...relDir.split('/'));
    await fs.mkdir(targetDir, { recursive: true });
    await fs.writeFile(path.join(targetDir, 'index.json'), wellKnownJson, 'utf8');
  }

  const distSkillsDir = path.join(distDir, 'skills');
  await fs.mkdir(distSkillsDir, { recursive: true });

  let skillCount = 0;
  for (const alias of ['SKILL.md', 'general.md', 'master.md']) {
    await fs.copyFile(generalSkillSrc, path.join(distSkillsDir, alias));
    skillCount += 1;
  }

  const executables = ['probe.mjs', 'voice-auto.py', 'sfx.mjs', 'media-fetch.mjs', 'stage-template.tsx', 'dayrecap-scan.mjs'];
  for (const file of executables) {
    const src = path.join(skillEngineDir, file);
    if (await exists(src)) {
      await fs.copyFile(src, path.join(distSkillsDir, file));
      skillCount += 1;
    }
  }

  for (const id of TOOL_IDS) {
    const src = path.join(skillEngineDir, `${id}.md`);
    if (await exists(src)) {
      await fs.copyFile(src, path.join(distSkillsDir, `${id}.md`));
      skillCount += 1;
    }
  }

  const summary = {
    appId: 'loomsday',
    name: 'Loomsday',
    distDir,
    publicCount,
    sharedCount: 3,
    skillCount,
  };

  if (!silent) {
    console.log(
      `[build:loomsday] Built apps/loomsday/dist/ (${publicCount} directory assets, 2 shared modules, 1 universal SKILL.md, ${skillCount} skills/* files).`,
    );
  }
  return summary;
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  buildLoomsdayDirectory().catch((err) => {
    console.error('[build:loomsday] Failed:', err.message);
    process.exit(1);
  });
}
