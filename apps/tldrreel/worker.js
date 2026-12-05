// Standalone Cloudflare Worker entrypoint for TLDRReel
import { createAppWorker } from '../../packages/core/create-worker.mjs';

export default createAppWorker({ appId: 'tldrreel' });
