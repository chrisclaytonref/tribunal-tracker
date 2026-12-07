import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { fileURLToPath } from 'node:url';

const webDir = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  root: webDir,
  base: './',
  // VITE_SCRIPT_URL and VITE_GOOGLE_CLIENT_ID come from the environment (or a .env in the repo root) at build time.
  envDir: fileURLToPath(new URL('..', import.meta.url)),
  plugins: [preact()],
  build: { outDir: 'dist', emptyOutDir: true },
});
