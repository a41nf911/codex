import { cpSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const core = 'node_modules/@babylonjs/core/assets';
/** Self-hosts the shader compilers and mesh decoder, so nothing loads from a third-party CDN. */
function vendor(): Plugin {
  return { name: 'prx-vendor', buildStart() {
    mkdirSync('public/vendor', { recursive: true });
    for (const d of ['glslang', 'twgsl']) cpSync(`${core}/${d}`, `public/vendor/${d}`, { recursive: true });
    cpSync(`${core}/meshopt/meshopt_decoder.js`, 'public/vendor/meshopt_decoder.js');
  } };
}
/** Fills the service worker with the exact file list and a content-based version. */
function serviceWorker(): Plugin {
  return { name: 'prx-sw', apply: 'build', closeBundle() {
    const root = 'dist', files: string[] = [];
    const walk = (d: string) => { for (const f of readdirSync(d)) { const p = path.join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push(path.relative(root, p).split(path.sep).join('/')); } };
    walk(root); const list = files.filter((f) => f !== 'sw.js' && !f.endsWith('.map')).sort(); const h = createHash('sha256'); for (const f of list) h.update(f).update(readFileSync(path.join(root, f)));
    const shell = list.filter((f) => !f.startsWith('assets/models/') && !f.startsWith('assets/textures/') && !f.startsWith('vendor/')), heavy = list.filter((f) => !shell.includes(f) && !/registry\.json$/.test(f));
    const sw = readFileSync('src/pwa/sw.js', 'utf8').replace('__VERSION__', h.digest('hex').slice(0, 12)).replace("['__SHELL__']", JSON.stringify(shell)).replace("['__ASSETS__']", JSON.stringify(heavy)); writeFileSync(path.join(root, 'sw.js'), sw);
  } };
}
/** Strict content policy for released builds. Styles stay inline-capable because React sets style attributes. */
function contentPolicy(): Plugin {
  const csp = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' data: blob:; worker-src 'self' blob:; manifest-src 'self'; base-uri 'none'; form-action 'none'";
  return { name: 'prx-csp', apply: 'build', transformIndexHtml: (html) => (process.env.PRX_PREVIEW === '1' ? html : html.replace('<meta charset="utf-8" />', `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`)) };
}
export default defineConfig({
  base: './',
  plugins: [react(), contentPolicy(), vendor(), serviceWorker()],
  define: { __PREVIEW__: JSON.stringify(process.env.PRX_PREVIEW === '1'), __BUILD__: JSON.stringify(process.env.GITHUB_SHA?.slice(0, 7) ?? 'dev') },
  build: { target: 'es2022', assetsDir: 'app', chunkSizeWarningLimit: 6000,
    // The engine ships each shader as its own module; two bundles load far faster than two hundred files.
    rolldownOptions: { output: { codeSplitting: { groups: [
      // Browsers without WebGPU should not download its shaders, so only the preview build, which limits file count, packs them.
      ...(process.env.PRX_PREVIEW === '1' ? [{ name: 'shaders-webgpu', test: /[\\/]ShadersWGSL[\\/]/ }] : []),
      { name: 'shaders-webgl', test: /[\\/]Shaders[\\/]/ }, { name: 'engine', test: (id: string) => /@babylonjs[\\/](core|loaders)/.test(id) && !/webgpu|ShadersWGSL/i.test(id) },
    ] } } } },
  server: { host: true },
  test: { include: ['tests/unit/**/*.test.ts'] },
} as Parameters<typeof defineConfig>[0]);
