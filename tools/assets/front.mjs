/**
 * Texture sets for Tunnel Front: public-domain (CC0) Poly Haven scans, reduced to a colour map with its shading baked in and a normal map.
 *
 *   ASSET_SOURCE=/path/to/mirror node tools/assets/front.mjs
 *
 * Run after build-assets.mjs and lite.mjs. Rewrites the license list in docs/ASSETS.md.
 */
import fs from 'node:fs';
import sharp from 'sharp';

const SRC = process.env.ASSET_SOURCE ?? '/home/user/mirror', OUT = 'public/assets/textures';
/** Asset, output name, use, saturation and brightness. */
const SETS = [
  ['blue_plaster_weathered', 'render', 'Tunnel Front: weathered plaster walls', 0.12, 1.12],
  ['concrete_wall_004', 'cinder', 'Tunnel Front: bare block walls', 0.35, 1.25],
  ['concrete_wall_007', 'cast', 'Tunnel Front: floors, columns and tunnel lining', 0.45, 1.05],
  ['concrete_debris', 'rubble', 'Tunnel Front: rubble', 0.8, 1],
  ['cracked_concrete', 'road', 'Tunnel Front: broken road', 0.25, 0.75],
  ['excavated_soil_wall', 'soil', 'Tunnel Front: dug earth', 0.62, 1],
  ['brown_mud_dry', 'mud', 'Tunnel Front: courtyards and tunnel floor', 0.75, 1],
  ['rusty_metal_sheet', 'rust', 'Tunnel Front: sheet metal', 0.85, 0.9],
  ['green_metal_rust', 'armour', 'Tunnel Front: vehicles and barriers', 0.12, 1.15],
];
const registry = JSON.parse(fs.readFileSync('public/assets/registry.json', 'utf8')).filter((r) => !r.use.startsWith('Tunnel Front'));
for (const [asset, name, use, sat, bright] of SETS) {
  const dir = fs.globSync(`${SRC}/polyhaven-*/${asset}/1k`)[0]; if (!dir) throw new Error(`${asset} not found in ${SRC}`);
  const at = (k) => `${dir}/${asset}_${k}_1k.jpg`, ao = await sharp(at('arm')).extractChannel(0).linear(0.75, 64).toColourspace('srgb').toBuffer();
  const colour = await sharp(await sharp(at('diff')).modulate({ saturation: sat, brightness: bright }).toBuffer()).composite([{ input: await sharp(ao).joinChannel([ao, ao]).png().toBuffer(), blend: 'multiply' }]).png().toBuffer();
  for (const [kind, img, q] of [['c', colour, 82], ['n', await sharp(at('nor_gl')).png().toBuffer(), 86]]) for (const [folder, size] of [['', 1024], ['lite/', 512]]) {
    const file = `${folder}${name}_${kind}.webp`; await sharp(img).resize(size, size).webp({ quality: q, smartSubsample: true, effort: 5 }).toFile(`${OUT}/${file}`);
    if (!folder) registry.push({ asset, use, output: `textures/${file}`, bytes: fs.statSync(`${OUT}/${file}`).size, source: `https://polyhaven.com/a/${asset}`, retrievedFrom: `https://github.com/zuujis-cc0/${dir.split('/').at(-3)}/tree/main/${asset}`, license: 'CC0-1.0', licenseUrl: 'https://polyhaven.com/license' });
  }
}
registry.sort((a, b) => a.output.localeCompare(b.output)); fs.writeFileSync('public/assets/registry.json', JSON.stringify(registry, null, 1) + '\n');
const doc = fs.readFileSync('docs/ASSETS.md', 'utf8'), head = doc.slice(0, doc.indexOf('| --- |')), rule = '| --- | --- | --- | --- | --- |\n';
fs.writeFileSync('docs/ASSETS.md', `${head}${rule}${registry.map((r) => `| \`${r.output}\` | ${r.use} | [${r.asset}](${r.source}) | [CC0 1.0](${r.licenseUrl}) | ${(r.bytes / 1024).toFixed(0)} KB |`).join('\n')}\n`);
