// Standalone local Node ESM server for Chalkboard (port 4185)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../../packages/core/create-server.mjs';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(appDir, '..', '..');

createAppServer({
  appId: 'chalkboard',
  port: 4185,
  appDir,
  rootDir,
});
