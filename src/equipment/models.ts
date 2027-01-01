import { fillOf } from './shade';
import { FinishPlugin } from './finishPlugin';
import { noiseTexture } from '../world/noiseTexture';
import { skins } from '../world/plates';
import { Color3, Mesh, MeshBuilder, PBRMaterial, Scene, TransformNode } from '../engine/babylon';
import { Geo, smoothOutline } from '../engine/geo';
import type { MaterialLibrary } from '../engine/materials';
import { looks, type EquipmentSpec, type Finish } from './catalog';
import { buildHeavy, buildStand, type Slot } from './heavyModels';
import { buildLaser } from './laserModels';

/** Weapon-local frame: +Z down the bore, +Y up, origin on the bore above the trigger. */
export const SCOPE = { y: 0.058, ocularZ: -0.102, ocularR: 0.0205, relief: 0.086 } as const;
export const VIEW_LAYER = 0x20000000;

export interface EquipmentModel {
  root: TransformNode; body: TransformNode; bolt: TransformNode; trigger: TransformNode; magazine: TransformNode; stand: TransformNode | null;
  lens: Mesh; objective: Mesh; muzzleZ: number; setFinish(f: Finish): void; setGlow(c: Color3): void; /** Brightness of the lit parts of energy equipment. */ setEnergy(v: number): void; all: Mesh[];
}

export function buildEquipment(spec: EquipmentSpec, scene: Scene, lib: MaterialLibrary): EquipmentModel {
  const shape = looks(spec);
  const root = new TransformNode(`eq:${spec.id}`, scene), body = new TransformNode('body', scene), bolt = new TransformNode('bolt', scene), trigger = new TransformNode('trigger', scene), magazine = new TransformNode('mag', scene);
  body.parent = root; bolt.parent = body; trigger.parent = body; magazine.parent = body;
  const own = (n: string, metal: number, rough: number) => { const m = new PBRMaterial(`${spec.id}:${n}`, scene); m.metallic = metal; m.roughness = rough; return m; };
  const metal = own('metal', 0.85, 0.42), accent = own('accent', 0.55, 0.46), poly = own('polymer', 0, 0.6);
  metal.bumpTexture = accent.bumpTexture = null; poly.bumpTexture = lib.scanned('fabric', 1).bumpTexture!.clone(); (poly.bumpTexture as unknown as { uScale: number; vScale: number }).uScale = 9; (poly.bumpTexture as unknown as { vScale: number }).vScale = 9; poly.bumpTexture!.level = 0.16;
  const mats: Record<Slot, PBRMaterial> = {
    stock: poly, metal, accent, dark: lib.polymer('dark', '#0c0d0e', 0.75), rubber: lib.polymer('rubber', '#161616', 0.9), steel: lib.metal('bright', '#b9bcc0', 0.24), brass: lib.metal('brass', '#b08d4f', 0.3), glow: own('glow', 0, 0.35),
  };
  // Shared materials are dressed once; the ones owned by this model each time it is built.
  const nz = noiseTexture(scene), dress = (m: PBRMaterial, grain: number, scratch: number, wear: number, mottle: number) => { if (!m.pluginManager?.getPlugin('Finish')) new FinishPlugin(m, nz, skins(scene), { grain, scratch, wear, mottle }); };
  if (spec.id !== 'barq') { dress(metal, 0.12, 0.5, 0.75, 0.3); dress(accent, 0.16, 0.4, 0.8, 0.3); dress(poly, 1.4, 0.12, 0.22, 0.3); dress(mats.dark, 0.3, 0.2, 0.35, 0.3); dress(mats.rubber, 0.8, 0, 0, 0.35); dress(mats.steel, 0.05, 0.6, 0.2, 0.2); }
  // The trial piece: the same shape with a richer surface. Its shared materials become its own.
  const rich = spec.id === 'barq';
  if (rich) for (const k of ['dark', 'rubber', 'steel', 'brass'] as const) { const q = mats[k], m = (mats[k] = own(k, q.metallic!, q.roughness!)); m.albedoColor.copyFrom(q.albedoColor); }
  const all: Mesh[] = [], stockMeshes: Mesh[] = [];
  const emit = (g: Geo, slot: Slot, parent: TransformNode = body) => {
    const m = g.mesh(`${spec.id}:${slot}`, scene, mats[slot]); m.parent = parent; m.layerMask = VIEW_LAYER; m.receiveShadows = true; m.alwaysSelectAsActiveMesh = true; all.push(m); if (slot === 'stock') stockMeshes.push(m); return m;
  };
  const S = new Geo(6, 48), K = new Geo(6, 32), A = new Geo(6, 32), R = new Geo(6), D = new Geo(6), B = new Geo(6, 32), T = new Geo(6), G = new Geo(6, 30);
  if (spec.laser) { const c = spec.laser.tints[spec.laser.tints.length >> 1]!; mats.glow.albedoColor = Color3.Black(); mats.glow.emissiveColor = new Color3(...c).toLinearSpace(); }
  let muzzleZ = 0.7;

  if (shape === 'jabal') {
    // Bolt-operated precision frame: long receiver, fluted barrel, adjustable cheek rest.
    S.extrude(smoothOutline([[-0.05, -0.018, 1], [0.36, -0.018, 1], [0.375, -0.032], [0.36, -0.052], [0.2, -0.058], [0.125, -0.06, 1], [0.12, -0.066, 1], [0.012, -0.066, 1], [-0.004, -0.062], [-0.022, -0.078], [-0.046, -0.135], [-0.058, -0.158, 1], [-0.1, -0.15, 1], [-0.092, -0.12], [-0.084, -0.082], [-0.1, -0.064], [-0.16, -0.06], [-0.2, -0.066], [-0.255, -0.112], [-0.385, -0.128, 1], [-0.385, -0.018, 1], [-0.2, -0.016], [-0.1, -0.02]], 5), 0.046, 0.0105);
    A.at(0, -0.001, -0.262).rbox(0.04, 0.034, 0.16, 0.014, 0.012).pop();
    for (const z of [-0.31, -0.215]) K.at(0, -0.02, z, Math.PI / 2).cyl(0.0045, 0.02, 10).pop();
    R.at(0, -0.073, -0.394).rbox(0.044, 0.118, 0.018, 0.007, 0.006).pop();
    K.extrude(smoothOutline([[-0.078, -0.012, 1], [-0.078, 0.012], [-0.066, 0.0225], [-0.02, 0.0225, 1], [0.165, 0.0225, 1], [0.17, 0.018], [0.17, -0.02, 1]], 3), 0.036, 0.0075);
    // Ejection window recess and rail.
    D.at(0.0172, 0.006, 0.055).rbox(0.0026, 0.017, 0.07, 0.005, 0.0008).pop();
    for (let i = 0; i < 19; i++) K.at(0, 0.0265, -0.062 + i * 0.0124).box(0.021, 0.006, 0.0068, 0.001).pop();
    K.at(0, 0.0235, 0.05).box(0.0165, 0.005, 0.235, 0.001).pop();
    K.at(0, 0, 0.17).lathe([[0, 0], [0, 0.0165], [0.03, 0.0165], [0.05, 0.0142], [0.47, 0.0112], [0.475, 0.0], ], 28).pop();
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; D.at(Math.cos(a) * 0.0126, Math.sin(a) * 0.0126, 0.4).rbox(0.0035, 0.0035, 0.24, 0.0015, 0.0008).pop(); }
    A.at(0, 0, 0.638).lathe([[0, 0.0112], [0.002, 0.0155], [0.068, 0.0155], [0.072, 0.0135], [0.072, 0.0055], [0.05, 0.0055], [0.05, 0]], 28).pop();
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) D.at(s * 0.0149, 0, 0.655 + i * 0.0125).rbox(0.0022, 0.013, 0.006, 0.0025, 0.0006).pop();
    muzzleZ = 0.71;
    // Vents and folded support legs under the fore-end.
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) D.at(s * 0.0224, -0.036, 0.17 + i * 0.036).rbox(0.0018, 0.012, 0.024, 0.005, 0.0004).pop();
    K.at(0, -0.063, 0.325).rbox(0.034, 0.016, 0.04, 0.004, 0.003).pop();
    for (const s of [-1, 1]) { K.at(s * 0.0175, -0.07, 0.235, 0.03).cyl(0.0056, 0.18, 14, 0.001).pop(); R.at(s * 0.0175, -0.0727, 0.139).cyl(0.0078, 0.02, 14, 0.002).pop(); }
    emit(new Geo(6).at(0, -0.086, 0.066, 0.07).rbox(0.024, 0.062, 0.078, 0.005, 0.004).pop().at(0, -0.118, 0.063, 0.07).rbox(0.027, 0.008, 0.083, 0.003, 0.003).pop(), 'accent', magazine);
    emit(new Geo(6, 30).at(0, 0.006, -0.077).lathe([[-0.034, 0], [-0.034, 0.008], [-0.03, 0.0112], [0.0, 0.0112], [0.004, 0.0085], [0.1, 0.0085]], 20).pop()
      .tube([[0.009, 0.004, -0.058], [0.028, -0.004, -0.06], [0.046, -0.02, -0.066]], 0.0042, 10).at(0.0525, -0.0265, -0.0685, 0, 0, 0.9).lathe([[-0.0115, 0], [-0.0115, 0.005], [-0.006, 0.0092], [0.003, 0.0098], [0.0095, 0.006], [0.0115, 0]], 18).pop(), 'steel', bolt);
  } else if (shape === 'falaj') {
    // Air-powered sporter: sculpted stock, reservoir under a slim shrouded barrel.
    S.extrude(smoothOutline([[-0.062, -0.022, 1], [0.3, -0.026, 1], [0.322, -0.034], [0.318, -0.05], [0.24, -0.063], [0.1, -0.067], [0.028, -0.067, 1], [-0.012, -0.066], [-0.034, -0.082], [-0.052, -0.12], [-0.066, -0.142, 1], [-0.1, -0.14], [-0.112, -0.118], [-0.112, -0.09], [-0.142, -0.076], [-0.2, -0.082], [-0.3, -0.112], [-0.4, -0.136, 1], [-0.396, -0.022, 1], [-0.34, -0.002], [-0.24, 0.0], [-0.18, -0.014], [-0.13, -0.034], [-0.095, -0.03]], 6), 0.047, 0.0145, 5);
    S.at(0.012, -0.024, -0.285).rbox(0.045, 0.05, 0.15, 0.022, 0.014, 5).pop();
    R.at(0, -0.079, -0.406).rbox(0.044, 0.114, 0.016, 0.008, 0.006).pop();
    // Stippled grip panels.
    for (const s of [-1, 1]) for (let r = 0; r < 9; r++) for (let c = 0; c < 5; c++) S.at(s * 0.0233, -0.083 - r * 0.0064, -0.052 - r * 0.0028 - c * 0.0064 - (r % 2) * 0.0032).box(0.0012, 0.0042, 0.0042, 0.0005).pop();
    K.extrude(smoothOutline([[-0.072, -0.02, 1], [-0.072, 0.008], [-0.06, 0.02], [-0.03, 0.0235, 1], [0.13, 0.0235, 1], [0.142, 0.012], [0.142, -0.03, 1]], 4), 0.034, 0.009);
    K.at(0, 0.0255, 0.032).box(0.0135, 0.005, 0.165, 0.0015).pop();
    K.at(0, 0, 0.14).lathe([[0, 0], [0, 0.0105], [0.33, 0.0105], [0.334, 0.0125], [0.42, 0.0125], [0.424, 0.0105], [0.424, 0.004], [0.4, 0.004], [0.4, 0]], 28).pop();
    K.at(0, -0.0275, 0.135).lathe([[0, 0], [0, 0.0145], [0.29, 0.0145], [0.305, 0.0125], [0.312, 0.008], [0.312, 0]], 30).pop();
    A.at(0, -0.0275, 0.424).lathe([[0, 0.0148], [0.004, 0.0152], [0.012, 0.0152], [0.016, 0.0148]], 30).pop();
    A.at(0, -0.0135, 0.385).rbox(0.012, 0.03, 0.016, 0.004, 0.003).pop();
    B.at(0, 0, 0.47).lathe([[0, 0.0127], [0.002, 0.0132], [0.008, 0.0132], [0.01, 0.0127]], 28).pop();
    // Side pressure gauge.
    B.at(-0.0175, -0.012, 0.105, 0, Math.PI / 2).lathe([[-0.004, 0], [-0.004, 0.0088], [0.002, 0.0088], [0.002, 0.0074], [0.0005, 0.0074], [0.0005, 0]], 24).pop();
    muzzleZ = 0.565;
    emit(new Geo(6, 30).at(0, 0.0125, 0.052, 0, Math.PI / 2).lathe([[-0.0195, 0], [-0.0195, 0.0145], [0.0195, 0.0145], [0.0195, 0]], 30).pop(), 'accent', magazine);
    emit(new Geo(6, 30).at(0.0195, 0.008, -0.03).rbox(0.006, 0.009, 0.05, 0.003, 0.002).pop().tube([[0.02, 0.008, -0.045], [0.034, 0.006, -0.047], [0.041, 0.002, -0.049]], 0.0036, 10).at(0.0445, -0.0005, -0.05).lathe([[-0.009, 0], [-0.009, 0.0045], [-0.004, 0.0078], [0.004, 0.0078], [0.009, 0.0045], [0.009, 0]], 16).pop(), 'steel', bolt);
  } else if (shape === 'nasim') {
    // Compact CO2 carbine: skeleton shoulder rest, slab-sided frame.
    S.extrude(smoothOutline([[-0.075, -0.012, 1], [0.24, -0.016, 1], [0.252, -0.026], [0.244, -0.046], [0.14, -0.054, 1], [0.03, -0.058, 1], [-0.006, -0.056], [-0.022, -0.074], [-0.042, -0.128], [-0.052, -0.146, 1], [-0.09, -0.14, 1], [-0.084, -0.1], [-0.072, -0.066], [-0.078, -0.05]], 5), 0.041, 0.009);
    S.at(0, -0.022, -0.2).rbox(0.03, 0.024, 0.24, 0.01, 0.007).pop(); S.at(0, -0.06, -0.316).rbox(0.034, 0.112, 0.026, 0.01, 0.008).pop(); S.at(0, -0.066, -0.235, 0.36).rbox(0.022, 0.016, 0.15, 0.007, 0.005).pop();
    A.at(0, -0.002, -0.2).rbox(0.034, 0.018, 0.12, 0.008, 0.007).pop(); R.at(0, -0.06, -0.335).rbox(0.036, 0.116, 0.014, 0.007, 0.005).pop();
    K.extrude(smoothOutline([[-0.078, -0.014, 1], [-0.078, 0.012], [-0.066, 0.0225], [0.2, 0.0225, 1], [0.215, 0.012], [0.215, -0.018, 1]], 4), 0.034, 0.006);
    for (let i = 0; i < 15; i++) K.at(0, 0.0258, -0.05 + i * 0.0124).box(0.02, 0.006, 0.0068, 0.001).pop();
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) D.at(s * 0.0165, 0.004, 0.1 + i * 0.017, -0.35).rbox(0.0024, 0.021, 0.006, 0.0025, 0.0006).pop();
    K.at(0, 0, 0.21).lathe([[0, 0], [0, 0.0088], [0.18, 0.0088], [0.18, 0]], 24).pop(); A.at(0, 0, 0.355).lathe([[0, 0.0088], [0.002, 0.0145], [0.074, 0.0145], [0.078, 0.012], [0.078, 0.0042], [0.06, 0.0042], [0.06, 0]], 28).pop();
    muzzleZ = 0.434;
    emit(new Geo(6).at(0, -0.092, 0.075, -0.06).rbox(0.024, 0.086, 0.036, 0.006, 0.005).pop().at(0, -0.137, 0.078, -0.06).rbox(0.028, 0.012, 0.044, 0.004, 0.004).pop(), 'accent', magazine);
    emit(new Geo(6).at(0.0195, 0.013, -0.02).rbox(0.007, 0.008, 0.03, 0.003, 0.002).pop().at(0.028, 0.013, -0.028).rbox(0.016, 0.008, 0.01, 0.003, 0.002).pop(), 'steel', bolt);
  } else muzzleZ = (spec.laser ? buildLaser : buildHeavy)(shape, { S, K, A, R, D, B, T, G, bolt, magazine, emit });
  // Trigger guard and blade.
  const gy = { hajar: -0.074, barq: -0.055, shihab: -0.055, nasim: -0.055, khanjar: -0.03, nathr: -0.054, burkan: -0.066, sahm: -0.064, zilzal: -0.056, shuaa: -0.058, wamid: -0.056, saiqa: -0.056, tayf: -0.055 }[shape as string] ?? -0.064;
  if (!spec.mounted) A.tube([[0, gy, 0.034], [0, gy - 0.018, 0.034], [0, gy - 0.0265, 0.027], [0, gy - 0.028, 0.006], [0, gy - 0.026, -0.014], [0, gy - 0.012, -0.026]], 0.0032, 10);
  trigger.position.set(0, gy + 0.004, 0.008);
  if (!spec.mounted) emit(new Geo(6).tube([[0, 0, 0], [0, -0.008, -0.0028], [0, -0.0155, -0.0022], [0, -0.0215, 0.0022]], 0.0027, 8), 'steel', trigger);
  // Fasteners.
  if (['jabal', 'falaj', 'nasim'].includes(shape)) for (const [y, z] of [[-0.03, 0.1], [-0.035, -0.045], [-0.03, 0.2]] as const) for (const s of [-1, 1]) T.at(s * 0.0236, y, z, 0, Math.PI / 2).lathe([[-0.001, 0.0042], [0.001, 0.0038], [0.001, 0.0022], [-0.0005, 0.0022], [-0.0005, 0]], 14).pop();

  // Scope: hollow eyepiece, tube, bell, turrets, rings.
  const Y = SCOPE.y, O = new Geo(6, 30), O2 = new Geo(6, 30), I = new Geo(6);
  const long = !spec.compact;
  if (long) {
  O.at(0, Y, 0).lathe([[-0.102, 0.0208], [-0.1025, 0.0216], [-0.101, 0.0232], [-0.094, 0.0236], [-0.064, 0.0236], [-0.056, 0.0205], [-0.046, 0.0152], [0.128, 0.0152], [0.172, 0.0262], [0.236, 0.0268], [0.239, 0.0262], [0.239, 0.0245], [0.232, 0.0243]], 48).pop();
  for (let i = 0; i < 44; i++) { const a = (i / 44) * Math.PI * 2; O2.at(Math.cos(a) * 0.0237, Y + Math.sin(a) * 0.0237, -0.079, 0, 0, a).rbox(0.0016, 0.0018, 0.021, 0.0006, 0.0004).pop(); }
  I.at(0, Y, 0).lathe([[-0.088, 0.0208], [-0.102, 0.0208]], 48).pop().at(0, Y, 0).lathe([[0.239, 0.0243], [0.226, 0.0243]], 40).pop();
  const turret = (x: number, y: number, rx: number, ry: number) => {
    O.at(x, y, 0.036, rx, ry).lathe([[0.0125, 0.0128], [0.0165, 0.0128], [0.0165, 0.0112], [0.018, 0.0112], [0.0185, 0.0118], [0.0335, 0.0118], [0.0348, 0.0105], [0.0348, 0]], 32).pop();
    for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2; O2.at(x, y, 0.036, rx, ry).at(Math.cos(a) * 0.0119, Math.sin(a) * 0.0119, 0.026, 0, 0, a).rbox(0.0013, 0.0014, 0.012, 0.0005, 0.0003).pop().pop(); }
  };
  turret(0, Y, -Math.PI / 2, 0); turret(0, Y, 0, Math.PI / 2); turret(0, Y, 0, -Math.PI / 2);
  O.at(0, Y, 0.036).rbox(0.032, 0.032, 0.036, 0.009, 0.006).pop();
  for (const z of [-0.012, 0.092]) {
    A.at(0, Y, z).lathe([[-0.0095, 0.0154], [-0.0095, 0.0186], [0.0095, 0.0186], [0.0095, 0.0154]], 36).pop();
    A.at(0, 0.0355, z).rbox(0.021, 0.02, 0.019, 0.003, 0.002).pop();
    for (const s of [-1, 1]) { A.at(s * 0.0195, Y, z).rbox(0.008, 0.012, 0.019, 0.002, 0.0015).pop(); for (const dz of [-0.005, 0.005]) T.at(s * 0.0205, Y + 0.0063, z + dz, -Math.PI / 2).cyl(0.0022, 0.0014, 12).pop(); }
  }
  // Magnification lever.
  O.at(0, Y, -0.052).at(0.011, 0.0245, 0, 0, 0, -0.42).rbox(0.005, 0.013, 0.007, 0.002, 0.0015).pop().pop();
  } else {
    // Short sight: an open ring on a low bridge, so most of the equipment stays in view.
    O.at(0, Y, 0).lathe([[-0.102, 0.0208], [-0.1025, 0.0214], [-0.101, 0.0232], [-0.095, 0.0238], [-0.052, 0.0238], [-0.047, 0.0232], [-0.046, 0.0214], [-0.0465, 0.0208], [-0.102, 0.0208]], 48).pop();
    for (const s of [-1, 1]) O.at(s * 0.0252, Y - 0.004, -0.073).rbox(0.006, 0.03, 0.04, 0.007, 0.0025).pop(); O.at(0, 0.0325, -0.07).rbox(0.032, 0.013, 0.052, 0.004, 0.003).pop(); T.at(0.0285, Y - 0.004, -0.064, 0, Math.PI / 2).cyl(0.0055, 0.004, 18, 0.001).pop(); O2.at(-0.0295, Y - 0.004, -0.075, 0, Math.PI / 2).cyl(0.0075, 0.006, 20, 0.0012).pop(); I.at(0, 0.0272, -0.07).rbox(0.024, 0.004, 0.046, 0.002, 0.001).pop();
  }
  for (const [g, s] of [[S, 'stock'], [K, 'metal'], [A, 'accent'], [R, 'rubber'], [D, 'dark'], [B, 'brass'], [T, 'steel'], [G, 'glow'], [O, 'accent'], [O2, 'accent'], [I, 'dark']] as const) if (!g.empty) emit(g, s);

  const lens = MeshBuilder.CreateDisc('ocular', { radius: SCOPE.ocularR + 0.0002, tessellation: 64 }, scene);
  lens.position.set(0, Y, -0.0885); lens.parent = body; lens.layerMask = VIEW_LAYER; lens.isPickable = false; lens.alwaysSelectAsActiveMesh = true;
  const objective = MeshBuilder.CreateDisc('objective', { radius: 0.0243, tessellation: 48, sideOrientation: Mesh.DOUBLESIDE }, scene);
  objective.position.set(0, Y, 0.2285); objective.rotation.y = Math.PI; objective.parent = body; objective.layerMask = VIEW_LAYER; objective.isPickable = false;
  const glass = new PBRMaterial('coating', scene); glass.albedoColor = new Color3(0.012, 0.008, 0.02); glass.metallic = 0; glass.roughness = 0.04; glass.clearCoat.isEnabled = true; glass.clearCoat.isTintEnabled = true; glass.clearCoat.tintColor = new Color3(0.75, 0.45, 1); objective.material = glass;
  if (long) all.push(objective); else objective.setEnabled(false);
  // The front end of automatic models warms up with use.
  let barrel: PBRMaterial | null = null; if (spec.auto && !spec.laser) { barrel = own('barrel', 0.85, 0.42); const g = new Geo(6, 30); g.at(0, 0, muzzleZ - 0.055).lathe(shape === 'shihab' ? [[-0.1, 0.0197], [0.03, 0.0197]] : shape === 'raad' ? [[-0.42, 0.0299], [-0.14, 0.0282]] : [[-0.115, 0.0099], [-0.003, 0.0097]], 26).pop(); emit(g, 'metal').material = barrel; }
  let stand: TransformNode | null = null;
  if (spec.mounted && !spec.launcher) { stand = new TransformNode('stand', scene); const a = new Geo(6, 30), b = new Geo(6, 30); buildStand(a, b); emit(a, 'metal', stand); emit(b, 'dark', stand); }

  if (rich) { // Creases, corners and dust from the finished shape (see shade.ts).
    const fill = fillOf(all.filter((m) => m !== objective), scene), put = (m: PBRMaterial, grain: number, scratch: number, wear: number, mottle: number) => new FinishPlugin(m, nz, skins(scene), { grain, scratch, wear, mottle }, fill);
    put(metal, 0.3, 0.6, 1, 0.5); put(accent, 0.3, 0.5, 1, 0.5); put(poly, 1.5, 0.16, 0.4, 0.45); put(mats.dark, 0.5, 0.25, 0.5, 0.45); put(mats.rubber, 0.9, 0, 0, 0.5); put(mats.steel, 0.1, 0.8, 0.3, 0.35); if (barrel) put(barrel, 0.25, 0.6, 1, 0.5);
    metal.metallic = 0.55; metal.roughness = 0.44; accent.metallic = 0.5; accent.roughness = 0.46; mats.steel.roughness = 0.3; mats.dark.roughness = 0.58; poly.roughness = 0.52;
  }

  return {
    root, body, bolt, trigger, magazine, stand, lens, objective, muzzleZ, all,
    setGlow(c) { if (barrel) barrel.emissiveColor.copyFrom(c); },
    setEnergy(v) { mats.glow.emissiveIntensity = v; },
    setFinish(f) {
      if (barrel) barrel.albedoColor = Color3.FromHexString(f.metal).toLinearSpace();
      metal.albedoColor = Color3.FromHexString(f.metal).toLinearSpace(); if (rich) metal.albedoColor.scaleInPlace(2.5); accent.albedoColor = Color3.FromHexString(f.accent).toLinearSpace(); poly.albedoColor = Color3.FromHexString(f.stockColor).toLinearSpace();
      for (const m of stockMeshes) m.material = f.stock === 'walnut' ? lib.stockWood() : poly;
    },
  };
}
