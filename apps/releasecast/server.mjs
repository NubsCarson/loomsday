// Standalone local Node ESM server for ReleaseCast (port 4188)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../../packages/core/create-server.mjs';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(appDir, '..', '..');

createAppServer({
  appId: 'releasecast',
  port: 4188,
  appDir,
  rootDir,
});
