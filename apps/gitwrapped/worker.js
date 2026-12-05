// Standalone Cloudflare Worker entrypoint for GitWrapped
import { createAppWorker } from '../../packages/core/create-worker.mjs';

export default createAppWorker({ appId: 'gitwrapped' });
