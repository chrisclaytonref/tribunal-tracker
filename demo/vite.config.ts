// Local demo: `npx vite --config demo/vite.config.ts`. Serves the real web app with
// sign-in swapped for a made-up account picker and the backend running in-process on fake data.
import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleDemo } from './server';

const demoDir = dirname(fileURLToPath(import.meta.url));
const webDir = resolve(demoDir, '../web');
const realAuth = resolve(webDir, 'src/auth');

const demo: Plugin = {
  name: 'tribunal-demo',
  enforce: 'pre',
  resolveId(source, importer) {
    if (!importer || !source.endsWith('auth')) return null;
    const from = importer.split('?')[0];
    return resolve(dirname(from), source) === realAuth ? resolve(demoDir, 'auth.ts') : null;
  },
  configureServer(server) {
    server.middlewares.use('/demo-api', (req, res) => {
      let body = '';
      req.on('data', (c) => { body += c; });
      req.on('end', () => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(handleDemo(body)));
      });
    });
  },
};

export default defineConfig({
  root: webDir,
  plugins: [demo, preact()],
  define: {
    'import.meta.env.VITE_SCRIPT_URL': JSON.stringify('/demo-api'),
    'import.meta.env.VITE_GOOGLE_CLIENT_ID': JSON.stringify('demo-client'),
  },
  server: { port: 5180, strictPort: true },
});
