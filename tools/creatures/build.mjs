/**
 * Builds public/assets/models/beasts.json, people.json and fighters.json. Name one (beasts, people, fighters) to build only that.
 * People need the CC0 MakeHuman source files listed below in tools/creatures/.source (not kept in the repository).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { joints, KINDS, sculptBeast, toes } from './beasts.mjs';
import { sculptPerson } from './people.mjs';
import { pack, pick } from './sculpt.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), src = path.join(here, '.source'), out = path.join(here, '../../public/assets/models'), only = process.argv[2];
const HOST = 'https://raw.githubusercontent.com/makehumancommunity/makehuman/master/makehuman/data/', FILES = ['3dobjs/base.obj', 'rigs/default.mhskel', 'rigs/default_weights.mhw', ...['caucasian-male-young', 'african-male-young', 'asian-male-young', 'universal-male-young-maxmuscle-averageweight', 'universal-male-young-averagemuscle-averageweight'].map((n) => `targets/macrodetails/${n}.target`)];
const round = (l) => l.map((p) => p.map((x) => +x.toFixed(4))), save = (n, o) => { const t = JSON.stringify(o); fs.writeFileSync(path.join(out, n), t); console.log(n, `${(t.length / 1024).toFixed(0)} KB`); };
if (!only || only === 'beasts') { const all = {}; for (const k of KINDS) { all[k] = pack(await sculptBeast(k, 8000), { joints: round(joints(k)), toes: toes(k) }); console.log(k, all[k].n); } save('beasts.json', all); }
if (only !== 'beasts') { fs.mkdirSync(src, { recursive: true }); for (const f of FILES) { const p = path.join(src, path.basename(f)); if (!fs.existsSync(p)) { const r = await fetch(HOST + f); if (!r.ok) throw new Error(`${f}: ${r.status}`); fs.writeFileSync(p, Buffer.from(await r.arrayBuffer())); } } const crowd = async (file, looks, tris) => { const all = []; for (const i of looks) { const p = await sculptPerson(i, src, tris); all.push(pack(p.mesh, { joints: round(p.joints), ends: round(p.ends), height: +p.height.toFixed(3), ...(p.hands ? { palms: round(p.hands) } : {}) })); console.log(file, i, all.at(-1).n); } save(file, all); }; if (only !== 'fighters') await crowd('people.json', [0, 1, 2, 3], 6400); if (only !== 'people') {
  await crowd('fighters.json', [4, 5, 6, 7], 5200);
  // The player's own arms, seen from a hand's breadth away, are finer.
  const p = await sculptPerson(6, src, 30000), M = p.mesh, arm = M.skin.map((l) => l.reduce((a, [b, w]) => a + (b >= 5 && b <= 10 ? w : 0), 0) > 0.55); const m = pick(M, M.tri.filter((_, i, a) => { const t = i - (i % 3); return arm[a[t]] && arm[a[t + 1]] && arm[a[t + 2]]; }), true);
  save('arms.json', [pack(m, { joints: round(p.joints), ends: round(p.ends), height: +p.height.toFixed(3), palms: round(p.hands) })]); console.log('arms', m.pos.length);
} }
