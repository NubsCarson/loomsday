// Standalone local Node ESM server for RoastPage (port 4186)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../../packages/core/create-server.mjs';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(appDir, '..', '..');

createAppServer({
  appId: 'roastpage',
  port: 4186,
  appDir,
  rootDir,
});
