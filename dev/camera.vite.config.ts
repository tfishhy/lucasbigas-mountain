// Own cache dir, so this server can run beside the other agents' servers: npx vite --config dev/camera.vite.config.ts --port 5184 --strictPort --bypass-lock
import { defineConfig, mergeConfig } from 'vite';
import base from '../vite.config';
export default mergeConfig(base, defineConfig({ cacheDir: 'node_modules/.vite-camera' }));
