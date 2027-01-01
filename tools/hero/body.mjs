/** Writes the bare body of one look, with its skeleton and weights, for build.py. Usage: node tools/hero/body.mjs <out.json> [look, 4 to 7] */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sculptPerson } from '../creatures/people.mjs';
const src = path.join(path.dirname(fileURLToPath(import.meta.url)), '../creatures/.source'), b = await sculptPerson(+(process.argv[3] ?? 4), src, 0);
const vt = [], faces = []; let g = ''; for (const l of fs.readFileSync(path.join(src, 'base.obj'), 'utf8').split('\n')) { if (l.startsWith('vt ')) vt.push(l.split(/\s+/).slice(1, 3).map(Number)); else if (l.startsWith('g ')) g = l.split(' ')[1].trim(); else if (l.startsWith('f ') && ['body', 'helper-l-eye', 'helper-r-eye'].includes(g)) faces.push([g, l.trim().split(/\s+/).slice(1).map((t) => t.split('/').slice(0, 2).map((x) => +x - 1))]); }
fs.writeFileSync(process.argv[2], JSON.stringify({ P: b.P, vt, faces, by: b.by.map((m) => [...m]), joint: b.joint, ends: b.ends, height: b.height, palms: b.hands, tips: b.tips.map((x) => +x.toFixed(3)) }));
console.log(b.P.length, faces.length, b.joint.map((j) => j.map((x) => +x.toFixed(3)).join()).join(' | '));
