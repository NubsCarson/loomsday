// Standalone Cloudflare Worker entrypoint for LaunchCut
import { createAppWorker } from '../../packages/core/create-worker.mjs';

export default createAppWorker({ appId: 'launchcut' });
