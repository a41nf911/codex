import { Color3, DynamicTexture, MeshBuilder, PBRMaterial, Scene, SpotLight, Vector3, Vector4, VertexBuffer, type AbstractMesh } from '../engine/babylon';
import type { Mesh } from '../engine/babylon';
import { Geo } from '../engine/geo';
import type { MaterialLibrary } from '../engine/materials';
import { terrainHeight } from '../sim/terrain';
import type { WeatherSim } from '../sim/weather';

export const BENCH = { x: 1.75, z: 0.95, top: 0.93 } as const;
export const SLAB_TOP = 0.07;
const arabic = (n: number) => String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[+d]!);

interface Flag { mesh: Mesh; base: Float32Array; pos: Float32Array; z: number; phase: number }

/** Firing line shelter, bench, watchtower, distance boards, wind flags and lamps. */
export class FacilityManager {
  readonly casters: AbstractMesh[] = [];
  private flags: Flag[] = [];
  private lamp: PBRMaterial;
  private flood: SpotLight;
  private t = 0;

  constructor(private scene: Scene, private mats: MaterialLibrary) {
    const planks = mats.scanned('planks', 0.5), steel = mats.metal('frame', '#3a3d40', 0.45, 0.9), concrete = mats.scanned('concrete', 0.33);
    const plaster = mats.scanned('plaster', 0.3, '#c9c8c6'), fabric = mats.scanned('fabric', 1.2, '#5a5648');
    const add = (g: Geo, name: string, m: PBRMaterial, cast = true) => { const x = g.mesh(name, scene, m); x.receiveShadows = true; x.freezeWorldMatrix(); if (cast) this.casters.push(x); return x; };

    add(new Geo().at(0, SLAB_TOP - 0.15, -0.9).box(10.4, 0.3, 5.6, 0.02).pop(), 'slab', concrete, false);

    // Shelter: steel posts, timber purlins, slatted shade roof.
    const st = new Geo(), wood = new Geo();
    for (const x of [-4.7, 4.7]) for (const z of [-3.3, 1.35]) {
      st.at(x, 1.55, z).box(0.11, 3.0, 0.11, 0.008).pop(); st.at(x, SLAB_TOP + 0.01, z).box(0.26, 0.02, 0.26, 0.004).pop();
      for (const [dx, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) st.at(x + dx * 0.095, SLAB_TOP + 0.03, z + dz * 0.095, Math.PI / 2).cyl(0.011, 0.03, 6).pop();
    }
    for (const z of [-3.3, 1.35]) st.at(0, 3.07 + (z < 0 ? 0 : 0.14), z).box(9.8, 0.16, 0.09, 0.006).pop();
    for (let i = 0; i <= 8; i++) wood.at(-4.6 + i * 1.15, 3.22, -0.98, -0.03).box(0.075, 0.14, 5.7, 0.006).pop();
    for (let i = 0; i < 30; i++) wood.at(0, 3.24 + 0.0302 * i * 0.2 + 0.066, -3.75 + i * 0.193, -0.03 + ((i * 7) % 5) * 0.002).box(10, 0.024, 0.13, 0.003).pop();
    add(st, 'shelterSteel', steel); add(wood, 'shelterWood', planks);

    // Bench with worn top, and two stools.
    const b = new Geo(), bl = new Geo();
    for (let i = 0; i < 5; i++) b.at(BENCH.x, BENCH.top - 0.02, BENCH.z - 0.3 + i * 0.15).box(1.9, 0.04, 0.143, 0.004).pop();
    b.at(BENCH.x, 0.3, BENCH.z).box(1.6, 0.03, 0.34, 0.004).pop();
    for (const x of [-0.82, 0.82]) { bl.at(BENCH.x + x, 0.48, BENCH.z - 0.27).box(0.05, 0.84, 0.05, 0.004).pop(); bl.at(BENCH.x + x, 0.48, BENCH.z + 0.27).box(0.05, 0.84, 0.05, 0.004).pop(); bl.at(BENCH.x + x, 0.86, BENCH.z).box(0.05, 0.05, 0.56, 0.004).pop(); bl.at(BENCH.x + x, 0.27, BENCH.z).box(0.04, 0.04, 0.5, 0.004).pop(); }
    for (const [x, z] of [[2.9, -0.75], [-2.7, -1.2]] as const) { b.at(x, 0.53, z, Math.PI / 2).cyl(0.17, 0.035, 24, 0.006).pop(); for (let k = 0; k < 4; k++) { const a = k * 1.571 + 0.4; bl.at(x + Math.cos(a) * 0.13, 0.29, z + Math.sin(a) * 0.13, Math.PI / 2).cyl(0.013, 0.46, 8).pop(); } }
    add(b, 'benchTop', planks); add(bl, 'benchLegs', steel);

    add(new Geo(1, 30).at(0, SLAB_TOP + 0.008, -0.35).box(0.78, 0.016, 1.95, 0.006).pop(), 'mat', fabric, false);

    // Low earthen walls either side of the line.
    const wall = new Geo(1);
    for (const s of [-1, 1]) { for (let i = 0; i < 7; i++) { const z = -4 + i * 1.32; wall.at(s * (6.5 + 0.07 * Math.sin(i * 2.1)), terrainHeight(s * 6.5, z) + 0.36 + 0.03 * Math.sin(i * 3.7), z).rbox(0.44, 0.86, 1.36, 0.07, 0.05).pop(); } }
    add(wall, 'walls', plaster);

    this.tower(plaster, planks, -66, 128); this.boards(planks, steel);
    for (const [x, z] of [[-9.5, 24], [18.5, 76], [-20, 102], [19.5, 152], [-20.5, 203], [20.5, 300]] as const) this.flag(x, z, steel);

    // Work lamps under the roof and at each target bay.
    this.lamp = new PBRMaterial('lamp', scene); this.lamp.albedoColor = Color3.Black(); this.lamp.metallic = 0; this.lamp.roughness = 0.4; this.lamp.emissiveColor = new Color3(1, 0.86, 0.66); this.lamp.emissiveIntensity = 0;
    const lens = new Geo(), body = new Geo();
    for (const x of [-2.8, 0, 2.8]) { body.at(x, 3.05, 1.1).box(0.9, 0.05, 0.1, 0.008).pop(); lens.at(x, 3.02, 1.1).box(0.84, 0.014, 0.06, 0.003).pop(); }
    for (const [z, w] of [[21, 8.6], [46.5, 9.5], [96, 13], [146, 14.5], [196, 16], [296, 17.5]] as const) for (const s of [-1, 1]) {
      const x = s * w, y = terrainHeight(x, z); body.at(x, y + 1.6, z).box(0.07, 3.2, 0.07, 0.006).pop(); body.at(x - s * 0.08, y + 3.2, z + 0.12, -0.5, -s * 0.5).box(0.44, 0.3, 0.1, 0.015).pop(); lens.at(x - s * 0.1, y + 3.18, z + 0.17, -0.5, -s * 0.5).box(0.38, 0.24, 0.02, 0.004).pop();
    }
    add(body, 'lampBody', steel); add(lens, 'lampLens', this.lamp, false);
    this.flood = new SpotLight('flood', new Vector3(0, 9, -6), new Vector3(0, -0.085, 1), 2.6, 9, scene);
    this.flood.diffuse = new Color3(1, 0.87, 0.7); this.flood.specular = this.flood.diffuse; this.flood.intensity = 0; this.flood.range = 420; this.flood.falloffType = 3; this.flood.setEnabled(false);
  }

  private onHill: { m: Mesh; x: number; z: number; base: number }[] = [];
  /** Moves the watchtower to the height of the present ground. */
  settle(tower: boolean) { for (const o of this.onHill) { o.m.setEnabled(tower); o.m.unfreezeWorldMatrix(); o.m.position.y = terrainHeight(o.x, o.z) - o.base; o.m.freezeWorldMatrix(); } }
  private tower(plaster: PBRMaterial, planks: PBRMaterial, x: number, z: number) {
    const y = terrainHeight(x, z) - 1.6, g = new Geo(1, 30), d = new Geo();
    g.at(x, y, z, -Math.PI / 2).lathe([[0, 3.9], [3.2, 3.55], [7.4, 3.2], [7.5, 3.42], [7.85, 3.42], [7.9, 3.2], [9.0, 3.12], [9.0, 2.78], [8.0, 2.78], [8.0, 0]], 40).pop();
    for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; g.at(x + Math.sin(a) * 2.95, y + 9.4, z + Math.cos(a) * 2.95, 0, a).extrude([[-0.17, -0.45], [0.17, -0.45], [0.17, 0.25], [0.1, 0.5], [-0.1, 0.5], [-0.17, 0.25]], 0.72, 0.05).pop(); }
    for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2 + 0.3; d.at(x + Math.sin(a) * 3.32, y + 6.3, z + Math.cos(a) * 3.32, 0, a).box(0.34, 0.62, 0.12, 0.01).pop(); }
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; d.at(x + Math.sin(a) * 3.3, y + 7.1, z + Math.cos(a) * 3.3, 0, a).box(0.1, 0.1, 0.7, 0.01).pop(); }
    const a = 2.5; d.at(x + Math.sin(a) * 3.62, y + 3.1, z + Math.cos(a) * 3.62, 0, a).box(1.05, 1.9, 0.22, 0.02).pop();
    // A ruined enclosure wall falls away down the slope.
    for (let i = 0; i < 9; i++) { const wx = x + 3.6 + i * 1.15, wz = z - 2 - i * 0.55; g.at(wx, terrainHeight(wx, wz) + 0.55 - i * 0.05, wz, 0, 0.44).rbox(1.25, 2.0 - i * 0.14, 0.5, 0.1, 0.06).pop(); }
    for (const [m, n, mat] of [[g, 'tower', plaster], [d, 'towerWood', planks]] as const) { const o = m.mesh(n, this.scene, mat); o.receiveShadows = true; o.freezeWorldMatrix(); this.casters.push(o); if (n.startsWith('tower')) this.onHill.push({ m: o, x, z, base: terrainHeight(x, z) }); }
  }

  private boards(planks: PBRMaterial, steel: PBRMaterial) {
    const dist = [25, 50, 100, 150, 200, 300], W = 1024, H = 1024;
    const t = new DynamicTexture('boards', { width: W, height: H }, this.scene, true), c = t.getContext() as unknown as CanvasRenderingContext2D;
    c.fillStyle = '#e9e4d8'; c.fillRect(0, 0, W, H); c.textAlign = 'center'; c.textBaseline = 'middle';
    dist.forEach((d, i) => {
      const x = (i % 2) * 512, y = Math.floor(i / 2) * 341; c.fillStyle = '#23635a'; c.fillRect(x, y + 246, 512, 95); c.fillStyle = '#1d2422'; c.font = '600 190px "IBM Plex Sans Arabic", sans-serif'; c.fillText(String(d), x + 256, y + 132);
      c.fillStyle = '#f3efe4'; c.font = '600 74px "IBM Plex Sans Arabic", sans-serif'; c.fillText(`${arabic(d)} متر`, x + 256, y + 296);
      for (let k = 0; k < 90; k++) { c.fillStyle = `rgba(90,62,35,${Math.random() * 0.12})`; c.fillRect(x + Math.random() * 512, y + Math.random() * 341, 2 + Math.random() * 26, 1 + Math.random() * 3); }
    });
    t.update();
    const m = new PBRMaterial('boardFace', this.scene); m.albedoTexture = t; m.metallic = 0; m.roughness = 0.55;
    const post = new Geo(), frame = new Geo();
    dist.forEach((d, i) => {
      const s = 1 + d / 170, x = d === 25 ? 7.4 : d === 50 ? 9 : 11.5 + d * 0.022, y = terrainHeight(x, d) + 0.72 * s;
      post.at(x - 0.42 * s, y - 0.1 * s, d + 0.05).box(0.05 * s, 1.5 * s, 0.05, 0.004).pop(); post.at(x + 0.42 * s, y - 0.1 * s, d + 0.05).box(0.05 * s, 1.5 * s, 0.05, 0.004).pop();
      frame.at(x, y + 0.12 * s, d + 0.015).box(1.16 * s, 0.8 * s, 0.03, 0.004).pop();
      const u = (i % 2) * 0.5, v = 1 - (Math.floor(i / 2) + 1) * (341 / 1024);
      const f = MeshBuilder.CreatePlane(`board${d}`, { width: 1.1 * s, height: 0.735 * s, frontUVs: new Vector4(u, v, u + 0.5, v + 341 / 1024) }, this.scene);
      f.position.set(x, y + 0.12 * s, d - 0.003); f.material = m; f.isPickable = false; f.receiveShadows = true; f.freezeWorldMatrix();
    });
    for (const [g, n, mt] of [[post, 'boardPosts', steel], [frame, 'boardFrames', planks]] as const) { const o = g.mesh(n, this.scene, mt); o.freezeWorldMatrix(); this.casters.push(o); }
  }

  private flag(x: number, z: number, steel: PBRMaterial) {
    const y = terrainHeight(x, z), H = z > 90 ? 4.2 : 3.2, L = z > 90 ? 1.9 : 1.25, w = 0.42 * (z > 90 ? 1.5 : 1), nx = 14, ny = 3;
    const pole = new Geo().at(x, y + H / 2, z, Math.PI / 2).cyl(0.022, H, 10).pop().at(x, y + H + 0.02, z).cyl(0.035, 0.05, 10, 0.01).pop().mesh('pole', this.scene, steel); pole.freezeWorldMatrix(); this.casters.push(pole);
    const m = MeshBuilder.CreateGround('flag', { width: L, height: w, subdivisionsX: nx, subdivisionsY: ny, updatable: true }, this.scene);
    const mat = this.mats.scanned('fabric', 1, '#c4502c', 'flag'); mat.backFaceCulling = false; mat.twoSidedLighting = true; m.material = mat; m.isPickable = false; m.alwaysSelectAsActiveMesh = false;
    const base = new Float32Array(m.getVerticesData(VertexBuffer.PositionKind)!); for (let i = 0; i < base.length; i += 3) { base[i] = base[i]! + L / 2; base[i + 1] = base[i + 2]!; base[i + 2] = 0; }
    m.position.set(x, y + H - w / 2 - 0.04, z); m.receiveShadows = true; this.casters.push(m);
    this.flags.push({ mesh: m, base, pos: new Float32Array(base.length), z, phase: x * 1.7 + z });
  }

  update(dt: number, weather: WeatherSim, night: number) {
    this.t += dt;
    for (const f of this.flags) {
      const w = weather.windAt(f.z), sp = Math.hypot(w.x, w.z), lift = 1 - Math.exp(-(sp * sp) / 14), yaw = Math.atan2(-w.z, w.x), t = this.t * (1.5 + sp * 0.75) + f.phase;
      for (let i = 0; i < f.base.length; i += 3) {
        const x = f.base[i]!, y = f.base[i + 1]!, hang = (1 - lift) * 1.35 + 0.07 * Math.sin(t * 0.7), c = Math.cos(hang), s = Math.sin(hang), a = x * 0.16 * (0.35 + lift);
        f.pos[i] = x * c * (1 - 0.04 * lift) + y * s * 0.3; f.pos[i + 1] = y * (0.55 + 0.45 * c) - x * s; f.pos[i + 2] = a * Math.sin(x * 5.2 - t * 2.1 + y * 1.4) + a * 0.4 * Math.sin(x * 11 - t * 3.7);
      }
      f.mesh.updateVerticesData(VertexBuffer.PositionKind, f.pos); f.mesh.rotation.y = yaw;
      const n = new Float32Array(f.pos.length); computeNormals(f.pos, f.mesh.getIndices()! as number[], n); f.mesh.updateVerticesData(VertexBuffer.NormalKind, n);
    }
    const on = night > 0.25; this.lamp.emissiveIntensity = on ? 0.6 * night : 0; this.flood.setEnabled(on); this.flood.intensity = 1.3 * night;
  }
}

function computeNormals(p: Float32Array, idx: ArrayLike<number>, n: Float32Array) {
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i]! * 3, b = idx[i + 1]! * 3, c = idx[i + 2]! * 3;
    const ax = p[a]! - p[b]!, ay = p[a + 1]! - p[b + 1]!, az = p[a + 2]! - p[b + 2]!, bx = p[c]! - p[b]!, by = p[c + 1]! - p[b + 1]!, bz = p[c + 2]! - p[b + 2]!;
    const x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx;
    for (const v of [a, b, c]) { n[v] = n[v]! + x; n[v + 1] = n[v + 1]! + y; n[v + 2] = n[v + 2]! + z; }
  }
  for (let i = 0; i < n.length; i += 3) { const l = Math.hypot(n[i]!, n[i + 1]!, n[i + 2]!) || 1; n[i] = n[i]! / l; n[i + 1] = n[i + 1]! / l; n[i + 2] = n[i + 2]! / l; }
}
