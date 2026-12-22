/**
 * Writes smaller copies for phones: half-size textures, and only the lighter shape of each model.
 * Run after build-assets.mjs: `node tools/assets/lite.mjs`.
 */
import { mkdirSync, readdirSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { prune, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import sharp from 'sharp';

await MeshoptDecoder.ready; await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const M = 'public/assets/models', T = 'public/assets/textures'; mkdirSync(`${M}/lite`, { recursive: true }); mkdirSync(`${T}/lite`, { recursive: true });
for (const f of readdirSync(M).filter((x) => x.endsWith('.glb'))) {
  const doc = await io.read(`${M}/${f}`), nodes = doc.getRoot().listNodes(), names = new Set(nodes.map((n) => n.getName()));
  for (const n of nodes) if (/_L0$/.test(n.getName()) && names.has(n.getName().replace(/_L0$/, '_L1'))) n.dispose();
  for (const t of doc.getRoot().listTextures()) { const [w] = t.getSize(); t.setImage(new Uint8Array(await sharp(Buffer.from(t.getImage())).resize(w / 2, w / 2).webp({ quality: 82, alphaQuality: 90, smartSubsample: true, effort: 5 }).toBuffer())); }
  await doc.transform(prune(), reorder({ encoder: MeshoptEncoder })); await io.write(`${M}/lite/${f}`, doc);
}
for (const f of readdirSync(T).filter((x) => /^(planks|concrete|plaster|fabric|walnut)_.*\.webp$/.test(x))) await sharp(`${T}/${f}`).resize(512, 512).webp({ quality: 84, smartSubsample: true }).toFile(`${T}/lite/${f}`);
