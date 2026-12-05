// Standalone static asset builder for ClipStack Directory -> apps/clipstack/dist/
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOL_IDS } from '../../packages/core/tools.js';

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

export async function buildClipStackDirectory({ appDir = APP_DIR, rootDir = ROOT_DIR, silent = false } = {}) {
  const distDir = path.join(appDir, 'dist');
  const publicDir = path.join(appDir, 'public');
  const coreDir = path.join(rootDir, 'packages', 'core');
  const uiDir = path.join(rootDir, 'packages', 'ui');
  const skillEngineDir = path.join(rootDir, 'packages', 'skill-engine');

  await fs.rm(distDir, { recursive: true, force: true });
  await fs.mkdir(distDir, { recursive: true });

  // 1. Copy directory public assets
  const publicCount = await copyRecursive(publicDir, distDir);

  // 2. Copy shared browser catalog & geometric app icons
  await fs.mkdir(path.join(distDir, 'lib'), { recursive: true });
  await fs.copyFile(path.join(coreDir, 'tools.js'), path.join(distDir, 'lib', 'tools.js'));
  await fs.copyFile(path.join(uiDir, 'icons.js'), path.join(distDir, 'icons.js'));

  // 3. Copy universal SKILL.md to dist/SKILL.md and full skill suite to dist/skills/*
  const generalSkillSrc = path.join(skillEngineDir, 'SKILL.md');
  await fs.copyFile(generalSkillSrc, path.join(distDir, 'SKILL.md'));

  const distSkillsDir = path.join(distDir, 'skills');
  await fs.mkdir(distSkillsDir, { recursive: true });

  let skillCount = 0;
  for (const alias of ['SKILL.md', 'general.md', 'master.md']) {
    await fs.copyFile(generalSkillSrc, path.join(distSkillsDir, alias));
    skillCount += 1;
  }

  const executables = ['probe.mjs', 'voice-auto.py', 'sfx.mjs', 'media-fetch.mjs', 'stage-template.tsx'];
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
    appId: 'clipstack',
    name: 'ClipStack',
    distDir,
    publicCount,
    sharedCount: 2,
    skillCount,
  };

  if (!silent) {
    console.log(
      `[build:clipstack] Built apps/clipstack/dist/ (${publicCount} directory assets, 2 shared modules, 1 universal SKILL.md, ${skillCount} skills/* files).`,
    );
  }
  return summary;
}

const isEntrypoint =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  buildClipStackDirectory().catch((err) => {
    console.error('[build:clipstack] Failed:', err.message);
    process.exit(1);
  });
}
