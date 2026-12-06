// Standalone local Node ESM server for DayRecap (port 4192)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../../packages/core/create-server.mjs';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(appDir, '..', '..');

createAppServer({
  appId: 'dayrecap',
  port: 4192,
  appDir,
  rootDir,
});
