// Standalone static asset builder for VibeDrop -> apps/vibedrop/dist/
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildStandaloneApp } from '../../packages/core/build-app.mjs';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(appDir, '..', '..');

buildStandaloneApp({
  appId: 'vibedrop',
  appDir,
  rootDir,
}).catch((err) => {
  console.error('[build:vibedrop] Failed:', err.message);
  process.exit(1);
});
