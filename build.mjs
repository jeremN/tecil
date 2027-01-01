import { rm } from 'node:fs/promises';
import { build } from 'esbuild';

await rm('dist', { recursive: true, force: true });
await build({
  entryPoints: ['src/openwriter/server.ts'], outfile: 'dist/index.js', bundle: true, platform: 'node', format: 'esm', target: 'node20', loader: { '.png': 'base64' },
  // pngjs est en CommonJS : il lui faut un `require`, absent d'un module ES.
  banner: { js: "import { createRequire as tecilRequire } from 'node:module'; const require = tecilRequire(import.meta.url);" },
});
// Le plugin embarque son propre React : il ne dépend pas de la version d'OpenWriter.
await build({
  entryPoints: ['src/openwriter/client.tsx'], outfile: 'dist/client/remarques.js', bundle: true, format: 'esm',
  target: 'es2022', minify: true, jsx: 'automatic', loader: { '.css': 'text', '.woff2': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"production"' },
});
