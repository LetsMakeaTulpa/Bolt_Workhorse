import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import os from 'node:os';

// Temporary dev-server config for the cloud preview hostname (untracked, not part of the app).
export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    // the sandbox may hand the panel a port other than 3000, so it comes from the env
    port: Number(process.env.PREVIEW_PORT ?? 3000),
    strictPort: true,
    // the cloud preview hostname changes between sandbox restores, so it comes from the env;
    // fall back to deriving it from the VM hostname so a bare `vite` run still works
    allowedHosts: [process.env.PREVIEW_HOST ?? `${os.hostname()}-${process.env.PREVIEW_PORT ?? 3000}.agent37.app`],
  },
});
