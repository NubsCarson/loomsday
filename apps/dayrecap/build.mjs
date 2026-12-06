// Standalone static asset builder for DayRecap -> apps/dayrecap/dist/
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildStandaloneApp } from '../../packages/core/build-app.mjs';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(appDir, '..', '..');

buildStandaloneApp({
  appId: 'dayrecap',
  appDir,
  rootDir,
}).catch((err) => {
  console.error('[build:dayrecap] Failed:', err.message);
  process.exit(1);
});
