// Standalone local Node ESM server for GitWrapped (port 4187)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../../packages/core/create-server.mjs';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(appDir, '..', '..');

createAppServer({
  appId: 'gitwrapped',
  port: 4187,
  appDir,
  rootDir,
});
