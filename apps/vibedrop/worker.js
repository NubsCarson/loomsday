// Standalone Cloudflare Worker entrypoint for VibeDrop
import { createAppWorker } from '../../packages/core/create-worker.mjs';

export default createAppWorker({ appId: 'vibedrop' });
