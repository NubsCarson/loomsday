// Standalone static asset builder for PRWalk -> apps/prwalk/dist/
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildStandaloneApp } from '../../packages/core/build-app.mjs';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(appDir, '..', '..');

buildStandaloneApp({
  appId: 'prwalk',
  appDir,
  rootDir,
}).catch((err) => {
  console.error('[build:prwalk] Failed:', err.message);
  process.exit(1);
});
