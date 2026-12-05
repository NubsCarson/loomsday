// Standalone Cloudflare Worker entrypoint for RepoTour
import { createAppWorker } from '../../packages/core/create-worker.mjs';

export default createAppWorker({ appId: 'repotour' });
