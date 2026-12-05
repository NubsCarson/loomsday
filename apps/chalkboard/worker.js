// Standalone Cloudflare Worker entrypoint for Chalkboard
import { createAppWorker } from '../../packages/core/create-worker.mjs';

export default createAppWorker({ appId: 'chalkboard' });
