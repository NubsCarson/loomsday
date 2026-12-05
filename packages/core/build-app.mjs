// Standalone app static asset builder -> apps/<appId>/dist/
// Produces a completely self-contained dist/ directory ready for Cloudflare Workers Static Assets.

import fs from 'node:fs/promises';
import path from 'node:path';
import { getTool } from './tools.js';
import {
  buildStandaloneSkill,
  SHARED_SKILL_EXECUTABLES,
} from './skill-bundle.mjs';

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

/**
 * Build a completely self-contained dist/ bundle for one standalone app.
 * @param {{ appId: string, appDir: string, rootDir: string, silent?: boolean }} params
 */
export async function buildStandaloneApp({ appId, appDir, rootDir, silent = false }) {
  const cleanAppId = String(appId || '').trim().toLowerCase();
  const tool = getTool(cleanAppId);
  if (!tool) {
    throw new Error(`Unknown standalone appId "${appId}"`);
  }

  const distDir = path.join(appDir, 'dist');
  const appPublicDir = path.join(appDir, 'public');
  const uiDir = path.join(rootDir, 'packages', 'ui');
  const playerDir = path.join(rootDir, 'packages', 'player');
  const coreDir = path.join(rootDir, 'packages', 'core');
  const skillEngineDir = path.join(rootDir, 'packages', 'skill-engine');

  if (!(await exists(appPublicDir))) {
    throw new Error(`Missing app public directory: ${appPublicDir}`);
  }

  await fs.rm(distDir, { recursive: true, force: true });
  await fs.mkdir(distDir, { recursive: true });

  // 1. Copy app-specific public assets (index.html, favicon*, og.png, site.webmanifest, robots.txt, sitemap.xml, _headers)
  const publicCount = await copyRecursive(appPublicDir, distDir);

  // 2. Copy shared UI assets from packages/ui/
  const uiFiles = ['styles.css', 'app.js', 'icons.js'];
  for (const file of uiFiles) {
    await fs.copyFile(path.join(uiDir, file), path.join(distDir, file));
  }

  // 3. Copy shared player assets from packages/player/
  const playerFiles = ['audio.js', 'player.js', 'receipt.js'];
  for (const file of playerFiles) {
    await fs.copyFile(path.join(playerDir, file), path.join(distDir, file));
  }

  // 4. Copy shared browser catalog module into dist/lib/tools.js
  await fs.mkdir(path.join(distDir, 'lib'), { recursive: true });
  await fs.copyFile(path.join(coreDir, 'tools.js'), path.join(distDir, 'lib', 'tools.js'));

  // 5. Write standalone combined skill to dist/SKILL.md
  const standaloneSkill = await buildStandaloneSkill({ appId: cleanAppId, skillEngineDir });
  await fs.writeFile(path.join(distDir, 'SKILL.md'), standaloneSkill, 'utf8');

  // 6. Populate dist/skills/* (executables, app recipe, and general/master skill)
  const distSkillsDir = path.join(distDir, 'skills');
  await fs.mkdir(distSkillsDir, { recursive: true });

  let skillCount = 0;
  for (const file of SHARED_SKILL_EXECUTABLES) {
    const src = path.join(skillEngineDir, file);
    if (await exists(src)) {
      await fs.copyFile(src, path.join(distSkillsDir, file));
      skillCount += 1;
    }
  }

  // Copy this app's dedicated recipe (and launchcut.md for vibedrop chaining)
  await fs.copyFile(
    path.join(skillEngineDir, `${cleanAppId}.md`),
    path.join(distSkillsDir, `${cleanAppId}.md`),
  );
  skillCount += 1;

  if (cleanAppId === 'vibedrop') {
    await fs.copyFile(
      path.join(skillEngineDir, 'launchcut.md'),
      path.join(distSkillsDir, 'launchcut.md'),
    );
    skillCount += 1;
  }

  // Copy general universal skill under general.md, master.md, and SKILL.md
  const generalSkillSrc = path.join(skillEngineDir, 'SKILL.md');
  for (const alias of ['general.md', 'master.md', 'SKILL.md']) {
    await fs.copyFile(generalSkillSrc, path.join(distSkillsDir, alias));
    skillCount += 1;
  }

  const summary = {
    appId: cleanAppId,
    name: tool.name,
    distDir,
    publicCount,
    sharedCount: uiFiles.length + playerFiles.length + 1,
    skillCount,
  };

  if (!silent) {
    console.log(
      `[build:${cleanAppId}] Built apps/${cleanAppId}/dist/ (${publicCount} app assets, ${summary.sharedCount} shared modules, 1 standalone SKILL.md, ${skillCount} skills/* files).`,
    );
  }

  return summary;
}
