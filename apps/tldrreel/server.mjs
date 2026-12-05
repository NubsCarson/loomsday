// Standalone local Node ESM server for TLDRReel (port 4191; skips WHATWG-blocked 4190)
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../../packages/core/create-server.mjs';

const appDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(appDir, '..', '..');

createAppServer({
  appId: 'tldrreel',
  port: 4191,
  appDir,
  rootDir,
});
