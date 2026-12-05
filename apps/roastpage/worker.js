// Standalone Cloudflare Worker entrypoint for RoastPage
import { createAppWorker } from '../../packages/core/create-worker.mjs';

export default createAppWorker({ appId: 'roastpage' });
