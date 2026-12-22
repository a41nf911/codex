/**
 * Builds the private preview served as a claude.ai artifact: `npm run build:preview` writes dist-preview/.
 * That host has no service workers and does not serve .glb, so models travel as base64 in JSON there.
 */
import { execSync } from 'node:child_process';
import { cpSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
execSync('npx vite build', { stdio: 'inherit', env: { ...process.env, PRX_PREVIEW: '1' } });
const out = 'dist-preview', models = `${out}/assets/models`;
rmSync(out, { recursive: true, force: true }); cpSync('dist', out, { recursive: true }); rmSync('dist', { recursive: true });
for (const dir of [models, `${models}/lite`]) for (const f of readdirSync(dir)) if (f.endsWith('.glb')) { writeFileSync(`${dir}/${f}.json`, JSON.stringify({ name: f, glb: readFileSync(`${dir}/${f}`).toString('base64') })); rmSync(`${dir}/${f}`); }
rmSync(`${out}/sw.js`, { force: true }); for (const f of readdirSync(`${out}/app`)) if (f.endsWith('.woff')) rmSync(`${out}/app/${f}`);
