// Standalone static asset builder for ShipLog -> apps/shiplog/dist/
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildStandaloneApp } from '../../packages/core/build-app.mjs';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(appDir, '..', '..');

buildStandaloneApp({
  appId: 'shiplog',
  appDir,
  rootDir,
}).catch((err) => {
  console.error('[build:shiplog] Failed:', err.message);
  process.exit(1);
});
