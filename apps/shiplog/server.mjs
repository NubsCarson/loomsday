// Standalone local Node ESM server for ShipLog (port 4182)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../../packages/core/create-server.mjs';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(appDir, '..', '..');

createAppServer({
  appId: 'shiplog',
  port: 4182,
  appDir,
  rootDir,
});
