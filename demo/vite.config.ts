// Test version of the app with made-up data. Runs entirely in the browser:
//   npx vite --config demo/vite.config.ts        (on this computer)
//   npm run build:demo                           (static files in web/dist/demo, published at /demo/)
// The real web app is unchanged; this swaps Google sign-in for a made-up account picker
// and answers backend calls in the browser from an in-memory sheet (demo/backend.ts).
import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const demoDir = dirname(fileURLToPath(import.meta.url));
const webDir = resolve(demoDir, '../web');
const realAuth = resolve(webDir, 'src/auth');
const mainEntry = resolve(webDir, 'src/main.tsx');

const demo: Plugin = {
  name: 'tribunal-demo',
  enforce: 'pre',
  resolveId(source, importer) {
    if (!importer || !source.endsWith('auth')) return null;
    const from = importer.split('?')[0];
    return resolve(dirname(from), source) === realAuth ? resolve(demoDir, 'auth.ts') : null;
  },
  transform(code, id) {
    // Install the in-browser backend before the app starts.
    if (id.split('?')[0] !== mainEntry) return null;
    return `import ${JSON.stringify(resolve(demoDir, 'browser.ts'))};\n${code}`;
  },
};

export default defineConfig({
  root: webDir,
  base: './',
  plugins: [demo, preact()],
  define: {
    'import.meta.env.VITE_SCRIPT_URL': JSON.stringify('demo-backend://local'),
    'import.meta.env.VITE_GOOGLE_CLIENT_ID': JSON.stringify('demo-client'),
  },
  build: { outDir: resolve(webDir, 'dist/demo'), emptyOutDir: true },
  server: { port: 5180, strictPort: true },
});
