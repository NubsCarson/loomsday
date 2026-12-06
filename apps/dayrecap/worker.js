// Standalone Cloudflare Worker entrypoint for DayRecap
import { createAppWorker } from '../../packages/core/create-worker.mjs';

export default createAppWorker({ appId: 'dayrecap' });
