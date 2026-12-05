// Standalone local Node ESM server for RepoTour (port 4189)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../../packages/core/create-server.mjs';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(appDir, '..', '..');

createAppServer({
  appId: 'repotour',
  port: 4189,
  appDir,
  rootDir,
});
