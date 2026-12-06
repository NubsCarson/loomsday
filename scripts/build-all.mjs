#!/usr/bin/env node
// Build self-contained dist/ bundles for Loomsday Directory + all 11 standalone apps (12 total).

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TOOL_LIST } from '../packages/core/tools.js';
import { buildStandaloneApp } from '../packages/core/build-app.mjs';
import { buildLoomsdayDirectory } from '../apps/loomsday/build.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

async function main() {
  const results = [];
  results.push(
    await buildLoomsdayDirectory({
      appDir: path.join(ROOT, 'apps', 'loomsday'),
      rootDir: ROOT,
    }),
  );
  for (const tool of TOOL_LIST) {
    const appDir = path.join(ROOT, 'apps', tool.id);
    const summary = await buildStandaloneApp({
      appId: tool.id,
      appDir,
      rootDir: ROOT,
    });
    results.push(summary);
  }
  console.log(`[build:all] Built all ${results.length} apps cleanly (1 directory + ${TOOL_LIST.length} standalone).`);
}

main().catch((err) => {
  console.error('[build:all] Failed:', err.message);
  process.exit(1);
});
