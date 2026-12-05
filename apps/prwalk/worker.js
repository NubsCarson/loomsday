// Standalone Cloudflare Worker entrypoint for PRWalk
import { createAppWorker } from '../../packages/core/create-worker.mjs';

export default createAppWorker({ appId: 'prwalk' });
