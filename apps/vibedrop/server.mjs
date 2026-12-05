// Standalone local Node ESM server for VibeDrop (port 4181)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../../packages/core/create-server.mjs';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(appDir, '..', '..');

createAppServer({
  appId: 'vibedrop',
  port: 4181,
  appDir,
  rootDir,
});
