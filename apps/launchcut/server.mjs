// Standalone local Node ESM server for LaunchCut (port 4183)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../../packages/core/create-server.mjs';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(appDir, '..', '..');

createAppServer({
  appId: 'launchcut',
  port: 4183,
  appDir,
  rootDir,
});
