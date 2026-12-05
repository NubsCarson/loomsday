// Standalone local Node ESM server for PRWalk (port 4184)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../../packages/core/create-server.mjs';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(appDir, '..', '..');

createAppServer({
  appId: 'prwalk',
  port: 4184,
  appDir,
  rootDir,
});
