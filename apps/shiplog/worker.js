// Standalone Cloudflare Worker entrypoint for ShipLog
import { createAppWorker } from '../../packages/core/create-worker.mjs';

export default createAppWorker({ appId: 'shiplog' });
