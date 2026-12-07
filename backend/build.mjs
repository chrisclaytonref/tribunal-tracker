import { build } from 'esbuild';
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dist = join(here, 'dist');
mkdirSync(dist, { recursive: true });

await build({
  entryPoints: [join(here, 'src/main.ts')],
  outfile: join(dist, 'Code.js'),
  bundle: true,
  format: 'iife',
  target: 'es2019',
  // Apps Script needs a top-level function it can see.
  footer: { js: 'function doPost(e){return globalThis.doPost(e)}' },
});
copyFileSync(join(here, 'appsscript.json'), join(dist, 'appsscript.json'));
