// Standalone Cloudflare Worker entrypoint for ReleaseCast
import { createAppWorker } from '../../packages/core/create-worker.mjs';

export default createAppWorker({ appId: 'releasecast' });
