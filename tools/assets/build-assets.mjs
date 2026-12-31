/**
 * Asset pipeline. Reads public-domain (CC0) Poly Haven sources from a local
 * mirror checkout, reduces them to web-sized files and writes the results to
 * public/assets together with a license registry.
 *
 *   ASSET_SOURCE=/path/to/mirror npm run assets
 *
 * The optimised output is committed, so a normal build never needs this step.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { prune, dedup, quantize, reorder, unpartition, weld } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const SRC = process.env.ASSET_SOURCE ?? '/home/user/mirror';
const OUT = path.resolve('public/assets');
fs.mkdirSync(path.join(OUT, 'models'), { recursive: true });
fs.mkdirSync(path.join(OUT, 'textures'), { recursive: true });
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);

const registry = [];
function locate(asset) {
  const hit = fs.globSync(`${SRC}/polyhaven-*/${asset}/1k`)[0];
  if (!hit) throw new Error(`Source for ${asset} not found in ${SRC}`);
  return hit;
}
function register(asset, output, use) {
  registry.push({
    asset,
    use,
    output,
    bytes: fs.statSync(path.join(OUT, output)).size,
    source: `https://polyhaven.com/a/${asset}`,
    retrievedFrom: `https://github.com/zuujis-cc0/${locate(asset).split('/').at(-3)}/tree/main/${asset}`,
    license: 'CC0-1.0',
    licenseUrl: 'https://polyhaven.com/license',
  });
}

/* ---------- mesh helpers ---------- */

/** Reads a primitive into plain arrays with node transforms ignored. */
function readPrim(prim) {
  const get = (s) => {
    const a = prim.getAttribute(s);
    const n = a.getCount(), k = a.getElementSize();
    const out = new Float32Array(n * k), el = [];
    for (let i = 0; i < n; i++) { a.getElement(i, el); out.set(el, i * k); }
    return out;
  };
  return { pos: get('POSITION'), nor: get('NORMAL'), uv: get('TEXCOORD_0'), idx: new Uint32Array(prim.getIndices().getArray()) };
}

/** Keeps a share of the disconnected pieces (leaf cards, twigs) and enlarges the kept ones. */
function thin(m, keep, scale, largestFirst) {
  const n = m.pos.length / 3, parent = new Uint32Array(n).map((_, i) => i);
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  for (let i = 0; i < m.idx.length; i += 3) {
    const a = find(m.idx[i]); parent[find(m.idx[i + 1])] = a; parent[find(m.idx[i + 2])] = a;
  }
  const groups = new Map();
  for (let i = 0; i < n; i++) { const r = find(i); let g = groups.get(r); if (!g) groups.set(r, g = []); g.push(i); }
  let list = [...groups.values()];
  if (largestFirst) {
    const size = (g) => { let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const v of g) for (let k = 0; k < 3; k++) { const x = m.pos[v * 3 + k]; lo[k] = Math.min(lo[k], x); hi[k] = Math.max(hi[k], x); } return Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]); };
    list = list.map((g) => [size(g), g]).sort((a, b) => b[0] - a[0]).map((x) => x[1]);
    list = list.slice(0, Math.max(1, Math.ceil(list.length * keep)));
  } else {
    const step = 1 / keep; const picked = [];
    for (let i = 0; i < list.length; i += step) picked.push(list[Math.floor(i)]);
    list = picked;
  }
  const kept = new Uint8Array(n);
  for (const g of list) {
    const c = [0, 0, 0];
    for (const v of g) for (let k = 0; k < 3; k++) c[k] += m.pos[v * 3 + k] / g.length;
    for (const v of g) { kept[v] = 1; for (let k = 0; k < 3; k++) m.pos[v * 3 + k] = c[k] + (m.pos[v * 3 + k] - c[k]) * scale; }
  }
  m.idx = m.idx.filter((_, i) => kept[m.idx[i - (i % 3)]]);
  return m;
}

/**
 * The JPG sources have no alpha channel: leaves sit on a black background.
 * Rebuild the mask from brightness and bleed leaf colour outwards so that
 * mip levels do not pick up dark fringes.
 */
async function cutout(img, size) {
  const rgb = await img.removeAlpha().raw().toBuffer(), n = size * size;
  const mask = Buffer.alloc(n);
  for (let i = 0; i < n; i++) mask[i] = Math.min(255, Math.max(0, (Math.max(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]) - 14) * 9));
  const g = { width: size, height: size };
  const premul = Buffer.alloc(n * 3);
  for (let i = 0; i < n * 3; i++) premul[i] = (rgb[i] * mask[(i / 3) | 0]) / 255;
  const blurC = await sharp(premul, { raw: { ...g, channels: 3 } }).blur(9).raw().toBuffer();
  const blurA = await sharp(mask, { raw: { ...g, channels: 1 } }).blur(9).toColourspace('b-w').raw().toBuffer();
  const out = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    const a = mask[i] / 255, w = Math.max(blurA[i], 1) / 255;
    for (let k = 0; k < 3; k++) out[i * 4 + k] = Math.min(255, rgb[i * 3 + k] * a + Math.min(255, blurC[i * 3 + k] / w) * (1 - a));
    out[i * 4 + 3] = mask[i];
  }
  return sharp(out, { raw: { ...g, channels: 4 } });
}

function simplify(m, tris, lockBorder = false) {
  if (m.idx.length / 3 > tris) {
    let [idx] = MeshoptSimplifier.simplifyWithAttributes(m.idx, m.pos, 3, m.nor, 3, [0.25, 0.25, 0.25], null, tris * 3, 1, lockBorder ? ['LockBorder'] : []);
    m.idx = idx;
  }
  const remap = new Map(), pos = [], nor = [], uv = [], idx = new Uint32Array(m.idx.length);
  m.idx.forEach((v, i) => {
    let r = remap.get(v);
    if (r === undefined) { r = remap.size; remap.set(v, r); pos.push(...m.pos.subarray(v * 3, v * 3 + 3)); nor.push(...m.nor.subarray(v * 3, v * 3 + 3)); uv.push(m.uv[v * 2], m.uv[v * 2 + 1]); }
    idx[i] = r;
  });
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), uv: new Float32Array(uv), idx };
}

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

/**
 * parts: material-name suffix -> { tris:[lod0,lod1], thin:[keep,scale,largestFirst] }
 */
async function buildModel(asset, out, use, variants, opts) {
  const dir = locate(asset);
  const src = await io.read(fs.globSync(`${dir}/*.gltf`)[0]);
  const doc = new Document(); const buf = doc.createBuffer(); const scene = doc.createScene();
  doc.createExtension(EXTTextureWebP).setRequired(true);
  const mats = new Map();
  async function material(srcMat) {
    const name = srcMat.getName();
    if (mats.has(name)) return mats.get(name);
    const cut = srcMat.getAlphaMode() !== 'OPAQUE';
    const m = doc.createMaterial(name).setRoughnessFactor(cut ? 0.85 : 1).setMetallicFactor(0).setDoubleSided(cut);
    if (cut) m.setAlphaMode('MASK').setAlphaCutoff(0.35);
    const put = async (tex, size, q, set, key) => {
      if (!tex) return;
      let s = sharp(Buffer.from(tex.getImage())).resize(size, size);
      if (key === 'nor') s = s.removeAlpha();
      if (key === 'diff' && cut) s = await cutout(s, size);
      const img = await s.webp({ quality: q, alphaQuality: 90, smartSubsample: true, effort: 5 }).toBuffer();
      set.call(m, doc.createTexture(`${name}_${key}`).setImage(new Uint8Array(img)).setMimeType('image/webp'));
    };
    await put(srcMat.getBaseColorTexture(), opts.texture, 82, m.setBaseColorTexture, 'diff');
    await put(srcMat.getNormalTexture(), opts.normal ?? opts.texture, 86, m.setNormalTexture, 'nor');
    if (!cut) await put(srcMat.getMetallicRoughnessTexture(), 512, 75, m.setMetallicRoughnessTexture, 'arm');
    mats.set(name, m);
    return m;
  }
  let report = [];
  for (const v of variants) {
    const node = src.getRoot().listNodes().find((n) => n.getName() === v);
    for (let lod = 0; lod < 2; lod++) {
      const mesh = doc.createMesh(`${v}_L${lod}`); let total = 0;
      for (const prim of node.getMesh().listPrimitives()) {
        const mname = prim.getMaterial().getName();
        const part = Object.entries(opts.parts).filter(([k]) => mname.endsWith(k)).sort((a, b) => b[0].length - a[0].length)[0][1];
        if (part.skip?.[lod]) continue;
        let m = readPrim(prim);
        if (part.thin) m = thin(m, ...part.thin[lod]);
        m = simplify(m, part.tris[lod]);
        // Double-sided foliage reads better with normals bent upwards.
        if (part.softNormals) for (let i = 0; i < m.nor.length; i += 3) {
          const y = m.nor[i + 1] * 0.35 + 0.8, x = m.nor[i] * 0.5, z = m.nor[i + 2] * 0.5, l = Math.hypot(x, y, z);
          m.nor[i] = x / l; m.nor[i + 1] = y / l; m.nor[i + 2] = z / l;
        }
        total += m.idx.length / 3;
        const acc = (a, t) => doc.createAccessor().setType(t).setArray(a).setBuffer(buf);
        mesh.addPrimitive(doc.createPrimitive().setMaterial(await material(prim.getMaterial()))
          .setAttribute('POSITION', acc(m.pos, 'VEC3')).setAttribute('NORMAL', acc(m.nor, 'VEC3')).setAttribute('TEXCOORD_0', acc(m.uv, 'VEC2'))
          .setIndices(acc(m.pos.length / 3 > 65535 ? m.idx : new Uint16Array(m.idx), 'SCALAR')));
      }
      scene.addChild(doc.createNode(`${v}_L${lod}`).setMesh(mesh));
      report.push(Math.round(total));
    }
  }
  await doc.transform(weld(), reorder({ encoder: MeshoptEncoder }), dedup(), prune());
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const file = `models/${out}.glb`;
  await io.write(path.join(OUT, file), doc);
  register(asset, file, use);
  console.log(out, 'tris', report.join('/'), (fs.statSync(path.join(OUT, file)).size / 1e6).toFixed(2) + ' MB');
}

/* ---------- texture sets ---------- */

async function buildTerrainSet(asset, out, use) {
  const dir = locate(asset), f = (k) => `${dir}/${asset}_${k}_1k.jpg`;
  const height = await sharp(f('disp')).resize(1024, 1024).greyscale().normalise().raw().toBuffer();
  await sharp(f('diff')).resize(1024, 1024).removeAlpha().joinChannel(height, { raw: { width: 1024, height: 1024, channels: 1 } })
    .webp({ quality: 82, alphaQuality: 70, effort: 5 }).toFile(path.join(OUT, `textures/${out}_ah.webp`));
  register(asset, `textures/${out}_ah.webp`, `${use}, colour and height`);
  const nor = await sharp(f('nor_gl')).resize(1024, 1024).removeAlpha().raw().toBuffer();
  const rough = await sharp(f('rough')).resize(1024, 1024).greyscale().raw().toBuffer();
  for (let i = 0; i < rough.length; i++) nor[i * 3 + 2] = rough[i];
  await sharp(nor, { raw: { width: 1024, height: 1024, channels: 3 } }).jpeg({ quality: 86, chromaSubsampling: '4:4:4', mozjpeg: true })
    .toFile(path.join(OUT, `textures/${out}_nr.jpg`));
  register(asset, `textures/${out}_nr.jpg`, `${use}, normal and roughness`);
}
async function buildPbrSet(asset, out, use, size = 1024) {
  const dir = locate(asset);
  for (const [k, ext, q] of [['diff', 'c', 82], ['nor_gl', 'n', 86], ['arm', 'orm', 76]]) {
    const file = `textures/${out}_${ext}.webp`;
    await sharp(`${dir}/${asset}_${k}_1k.jpg`).resize(size, size).webp({ quality: q, smartSubsample: true }).toFile(path.join(OUT, file));
    register(asset, file, `${use} (${k})`);
  }
}

const rock = (a, b) => ({ texture: 1024, parts: { '': { tris: [a, b] } } });
const cards = (a, b) => ({ texture: 512, parts: { '': { tris: [a, b], softNormals: true } } });

const jobs = [
  () => buildModel('namaqualand_boulder_03', 'boulder_a', 'Hillside boulder', ['boulder_03_LOD0'], rock(6000, 700)),
  () => buildModel('namaqualand_boulder_05', 'boulder_b', 'Hillside boulder', ['namaqualand_boulder_05'], rock(5000, 600)),
  () => buildModel('namaqualand_boulder_06', 'boulder_c', 'Hillside boulder', ['namaqualand_boulder_06'], rock(5000, 600)),
  () => buildModel('namaqualand_cliff_02', 'cliff_a', 'Rock outcrop', ['drone_rock_02_LOD0'], rock(16000, 3000)),
  () => buildModel('namaqualand_cliff_01', 'cliff_b', 'Rock outcrop', ['drone_rock_01'], rock(12000, 2500)),
  () => buildModel('namaqualand_stones_01', 'stones', 'Loose stones', ['a', 'b', 'c', 'd', 'e'].map((x) => `namaqualand_stones_01_${x}`), { texture: 512, parts: { '': { tris: [320, 60] } } }),
  () => buildModel('wild_rooibos_bush', 'bush_low', 'Low bush', ['a', 'b', 'c'].map((x) => `wild_rooibos_bush_${x}`), { texture: 512, parts: { '': { tris: [900, 120] }, _twigs: { tris: [900, 120], softNormals: true, thin: [[1, 1], [0.4, 1.4]] }, _leaves: { tris: [3000, 420], softNormals: true, thin: [[1, 1], [0.2, 2.1]] } } }),
  () => buildModel('grass_medium_02', 'grass_dry', 'Dry grass', ['b', 'c', 'd', 'e'].map((x) => `grass_medium_02_${x}`), cards(900, 260)),
  () => buildModel('searsia_lucida', 'shrub_green', 'Evergreen shrub', ['a', 'c', 'e'].map((x) => `searsia_lucida_${x}_LOD0`), { texture: 512, parts: { '': { tris: [2500, 160], thin: [[0.12, 1, true], [0.02, 1, true]] }, _twigs: { tris: [1800, 120], thin: [[0.35, 1.5], [0.05, 2.6]], softNormals: true }, _leaves: { tris: [5000, 640], thin: [[0.25, 1.9], [0.035, 4.6]], softNormals: true } } }),
  () => buildModel('island_tree_02', 'tree', 'Wild olive tree', ['island_tree_02_LOD0'], { texture: 1024, normal: 512, parts: { '': { tris: [5000, 900] }, _branches: { tris: [9000, 1500], thin: [[0.12, 1, true], [0.03, 1.2, true]] }, _leaves: { tris: [30000, 7000], thin: [[0.07, 2.9], [0.016, 5.4]], softNormals: true } } }),
  () => buildTerrainSet('rocky_trail', 'ground', 'Range floor'),
  () => buildTerrainSet('gravel_floor_04', 'gravel', 'Raked gravel'),
  () => buildTerrainSet('rock_face_03', 'cliff', 'Mountain rock'),
  () => buildPbrSet('american_walnut_veneer', 'walnut', 'Equipment stock'),
  () => buildPbrSet('old_planks_02', 'planks', 'Bench and target frames'),
  () => buildPbrSet('concrete_floor_worn_001', 'concrete', 'Firing line slab'),
  () => buildPbrSet('clay_plaster', 'plaster', 'Watchtower and walls'),
  () => buildPbrSet('denim_fabric_05', 'fabric', 'Mat, canopy and flags', 512),
];
const only = process.argv[2];
for (const j of jobs) if (!only || j.toString().includes(only)) await j();
if (!only) {
  registry.sort((a, b) => a.output.localeCompare(b.output));
  fs.writeFileSync(path.join(OUT, 'registry.json'), JSON.stringify(registry, null, 1) + '\n');
  const rows = registry.map((r) => `| \`${r.output}\` | ${r.use} | [${r.asset}](${r.source}) | [CC0 1.0](${r.licenseUrl}) | ${(r.bytes / 1024).toFixed(0)} KB |`);
  fs.writeFileSync('docs/ASSETS.md', `# Asset inventory and licenses\n\nGenerated by \`npm run assets\`. Every scanned asset is from Poly Haven, dedicated to the public domain under CC0 1.0, and was retrieved through the public mirror listed in \`public/assets/registry.json\`.\n\nEverything not listed here is made by code in this repository: terrain shape, sky, equipment, instruments, targets, buildings, reticles, icons and all sound. The interface typeface is IBM Plex Sans Arabic (SIL Open Font License 1.1), installed from npm.\n\nCreatures: \`models/beasts.json\` is sculpted by code in \`tools/creatures\`. \`models/people.json\` starts from the MakeHuman base mesh and targets, which the MakeHuman project releases under CC0 1.0 (https://github.com/makehumancommunity/makehuman), and is posed, dressed and painted by the same tools.\n\nEffects and close-up relief: \`textures/fx_*.webp\` and \`textures/skins.webp\` are our own scenes, simulated and path traced with Bloodshot (https://github.com/anomalyco/bloodshot, MIT, Copyright (c) 2026 Anomaly). The scenes and the packing script are in \`tools/bloodshot\`; none of the tool itself ships with the game.\n\n| File | Used for | Source | License | Size |\n| --- | --- | --- | --- | --- |\n${rows.join('\n')}\n`);
}
