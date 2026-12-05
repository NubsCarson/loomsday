// Standalone static asset builder for GitWrapped -> apps/gitwrapped/dist/
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildStandaloneApp } from '../../packages/core/build-app.mjs';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(appDir, '..', '..');

buildStandaloneApp({
  appId: 'gitwrapped',
  appDir,
  rootDir,
}).catch((err) => {
  console.error('[build:gitwrapped] Failed:', err.message);
  process.exit(1);
});
