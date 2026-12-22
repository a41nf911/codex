import { Color3, DynamicTexture, Matrix, Mesh, MeshBuilder, PBRMaterial, Quaternion, Vector3, type Scene } from '../engine/babylon';
import { Geo } from '../engine/geo';
import type { MaterialLibrary } from '../engine/materials';
import { HALL, STAND, terrainHeight } from '../sim/terrain';
import { game } from '../core/state';

const ROOF = 15;

/** Buildings that belong to one place: the indoor hall and the competition arena. Each is built on first use. */
export class VenueManager {
  private hall: Mesh[] | null = null; private arena: Mesh[] | null = null;
  private board: { tex: DynamicTexture; key: string } | null = null; private light: PBRMaterial | null = null;
  constructor(private scene: Scene, private lib: MaterialLibrary) {}

  show(land: number) {
    if (land === 4) this.hall ??= this.buildHall(); if (land === 5) this.arena ??= this.buildArena();
    for (const m of this.hall ?? []) m.setEnabled(land === 4); for (const m of this.arena ?? []) m.setEnabled(land === 5);
  }
  private keep(list: Mesh[]) { return (g: Geo, n: string, m: PBRMaterial) => { const x = g.mesh(n, this.scene, m); x.receiveShadows = true; x.isPickable = false; x.freezeWorldMatrix(); list.push(x); return x; }; }
  private glow(name: string, c: Color3, k: number) { const m = new PBRMaterial(name, this.scene); m.albedoColor = Color3.Black(); m.metallic = 0; m.roughness = 0.5; m.emissiveColor = c; m.emissiveIntensity = k; return m; }

  private buildHall(): Mesh[] {
    const out: Mesh[] = [], add = this.keep(out), L = HALL.back - HALL.front, mid = (HALL.back + HALL.front) / 2, w = HALL.half, concrete = this.lib.scanned('concrete', 0.25, '#cfc3ae', 'hall'), wood = this.lib.scanned('planks', 0.35, '#c9a77c', 'hall'), steel = this.lib.metal('hallSteel', '#6a645c', 0.55, 0.3), roofM = this.lib.polymer('hallRoof', '#a39c90', 0.9), band = this.lib.polymer('hallBand', '#1f6f74', 0.7);
    const walls = new Geo(1, 30), panels = new Geo(1, 30), frame = new Geo(1, 30), roof = new Geo(1, 30), strip = new Geo(1, 30), line = new Geo(1, 30);
    for (const s of [-1, 1]) {
      for (let z = HALL.front + 7.5; z < HALL.back; z += 15) {
        walls.at(s * (w + 0.2), ROOF / 2 - 0.6, z).box(0.4, ROOF + 1.2, 14.98, 0.02).pop(); frame.at(s * (w - 0.18), ROOF / 2, z - 7.5).box(0.36, ROOF, 0.4, 0.02).pop();
        // Sound panels: slatted timber between the frames.
        for (let k = 0; k < 9; k++) panels.at(s * (w - 0.12), 2.1 + k * 0.78, z).box(0.12, 0.6, 13.6, 0.02).pop();
        line.at(s * (w - 0.04), 1.25, z).box(0.05, 0.5, 14.6, 0.01).pop();
      }
    }
    walls.at(0, ROOF / 2 - 0.6, HALL.back + 0.2).box(2 * w + 0.8, ROOF + 1.2, 0.4, 0.02).pop(); walls.at(0, ROOF / 2 - 0.6, HALL.front - 0.2).box(2 * w + 0.8, ROOF + 1.2, 0.4, 0.02).pop();
    for (let k = 0; k < 6; k++) panels.at(0, 5 + k * 1.5, HALL.back - 0.1).box(2 * w - 2, 1.2, 0.14, 0.02).pop();
    roof.at(0, ROOF + 0.15, mid).box(2 * w + 0.8, 0.3, L, 0.02).pop();
    for (let z = HALL.front + 15; z < HALL.back; z += 15) {
      frame.at(0, ROOF - 0.25, z).box(2 * w, 0.22, 0.24, 0.02).pop(); frame.at(0, ROOF - 1.9, z).box(2 * w, 0.16, 0.18, 0.02).pop();
      for (let i = 0; i < 12; i++) { const x = -w + 2.5 + i * 5; frame.at(x, ROOF - 1.07, z, 0, 0, (i & 1 ? 1 : -1) * 0.98).box(0.1, 2.9, 0.1, 0.01).pop(); }
    }
    for (const x of [-20, -7, 7, 20]) for (let z = HALL.front + 7.5; z < HALL.back; z += 7.5) strip.at(x, ROOF - 2.15, z).box(0.42, 0.08, 5.4, 0.01).pop();
    add(walls, 'hallWalls', concrete); add(panels, 'hallPanels', wood); add(frame, 'hallFrame', steel); add(roof, 'hallRoof', roofM); add(line, 'hallBand', band); add(strip, 'hallLight', this.glow('hallLight', new Color3(1, 0.96, 0.88), 3.2)); return out;
  }

  private buildArena(): Mesh[] {
    const out: Mesh[] = [], add = this.keep(out), concrete = this.lib.scanned('concrete', 0.33, '#cfcac0', 'arena'), steel = this.lib.metal('arenaSteel', '#aab0b4', 0.42, 0.7), canopy = this.lib.polymer('arenaCanopy', '#e6e3da', 0.75), red = this.lib.polymer('arenaRed', '#a8322b', 0.6), green = this.lib.polymer('arenaGreen', '#1d6b45', 0.6);
    const steps = new Geo(1, 30), st = new Geo(1, 30), roof = new Geo(1, 30), lens = new Geo(1, 30), bandA = new Geo(1, 30), bandB = new Geo(1, 30), len = STAND.back - STAND.front, mid = (STAND.back + STAND.front) / 2, seats: Matrix[][] = [[], []];
    for (const s of [-1, 1]) {
      for (let r = 0; r < STAND.rows; r++) {
        const x = STAND.x + 0.7 + r * 1.4, y = 1.3 + r * 0.7; steps.at(s * x, y / 2 - 0.4, mid).box(1.42, y + 0.8, len, 0.02).pop();
        for (let z = STAND.front + 1; z < STAND.back - 0.5; z += 0.95) { const k = Math.floor((z - STAND.front) / 14.2); if ((z - STAND.front) % 14.2 < 1.2) continue; (seats[(k + (r >> 2)) & 1]!).push(Matrix.Compose(new Vector3(s, 1, 1), Quaternion.Identity(), new Vector3(s * (x + 0.1), y, z))); }
      }
      (s < 0 ? bandA : bandB).at(s * (STAND.x - 0.06), 0.62, mid).box(0.08, 1.1, len, 0.01).pop(); (s < 0 ? bandB : bandA).at(s * (STAND.x - 0.06), 1.28, mid).box(0.09, 0.16, len, 0.01).pop();
      const top = 1.3 + STAND.rows * 0.7, back = STAND.x + STAND.rows * 1.4;
      steps.at(s * (back + 0.2), (top + 6) / 2, mid).box(0.4, top + 6, len, 0.03).pop(); roof.at(s * (back - 6.5), top + 6.6, mid, 0, 0, s * 0.09).box(16, 0.25, len + 3, 0.04).pop();
      for (let z = STAND.front + 6; z < STAND.back; z += 14.2) { st.at(s * (back - 6.5), top + 6.25, z, 0, 0, s * 0.09).box(15.6, 0.32, 0.22, 0.03).pop(); st.at(s * (back - 9.6), (top + 6) / 2 + 1.5, z).box(0.2, top + 3.2, 0.2, 0.02).pop(); }
      for (const z of [-14, 62, 138, 214, 300]) {
        const x = s * (z > 170 ? 40 : back + 4), y = terrainHeight(x, z) - 0.5; st.at(x, y + 14, z).box(0.7, 28, 0.7, 0.05).pop(); st.at(x - s * 0.5, y + 27.6, z).box(0.4, 3.6, 7, 0.05).pop();
        for (let i = 0; i < 3; i++) for (let k = 0; k < 6; k++) lens.at(x - s * 0.74, y + 26.5 + i * 1.1, z - 2.75 + k * 1.1, 0, 0, s * 0.2).box(0.06, 0.8, 0.8, 0.02).pop();
      }
    }
    add(steps, 'arenaSteps', concrete); add(st, 'arenaSteel', steel); add(roof, 'arenaRoof', canopy); add(bandA, 'arenaRed', red); add(bandB, 'arenaGreen', green); this.light = this.glow('arenaLight', new Color3(1, 0.95, 0.84), 1.5); add(lens, 'arenaLens', this.light);
    // Empty seats: one small shape drawn many times.
    const paint = [this.lib.polymer('seatWhite', '#dcd8cc', 0.5), red]; seats.forEach((l, i) => { const g = new Geo(1, 30); g.at(0, 0.42, 0).rbox(0.46, 0.07, 0.62, 0.03).pop(); g.at(0.24, 0.68, 0).rbox(0.07, 0.5, 0.62, 0.03).pop(); g.at(0.05, 0.2, 0).box(0.07, 0.4, 0.3).pop(); const m = g.mesh(`seat${i}`, this.scene, paint[i]!); const buf = new Float32Array(l.length * 16); l.forEach((x, k) => x.copyToArray(buf, k * 16)); m.thinInstanceSetBuffer('matrix', buf, 16, true); m.thinInstanceRefreshBoundingInfo(); m.isPickable = false; m.receiveShadows = true; m.freezeWorldMatrix(); (m.material as PBRMaterial).backFaceCulling = false; out.push(m); });
    // Two live scoreboards face the firing line.
    const tex = new DynamicTexture('score', { width: 1024, height: 448 }, this.scene, true), mat = new PBRMaterial('score', this.scene); mat.albedoColor = Color3.Black(); mat.metallic = 0; mat.roughness = 0.35; mat.emissiveTexture = tex; mat.emissiveColor = Color3.White(); mat.emissiveIntensity = 1.1; this.board = { tex, key: '' };
    const frame = new Geo(1, 30); for (const s of [-1, 1]) { const x = s * 24.5, z = 66, ry = s * 0.36, y = terrainHeight(x, z); frame.at(x, y + 9.4, z + 0.3, 0, ry).box(14.7, 6.8, 0.4, 0.05).pop(); for (const d of [-4, 4]) frame.at(x + d * Math.cos(ry), y + 3.4, z + 0.5 - d * Math.sin(ry)).box(0.35, 7.4, 0.35, 0.03).pop(); const p = MeshBuilder.CreatePlane('scorePlane', { width: 14, height: 6.12 }, this.scene); p.position.set(x, y + 9.4, z + 0.07); p.rotation.y = ry; p.material = mat; p.isPickable = false; p.freezeWorldMatrix(); out.push(p); }
    add(frame, 'scoreFrame', this.lib.metal('frame', '#3a3d40', 0.45, 0.9)); return out;
  }
  /** Keeps the arena scoreboard and lamps in step with the game. */
  update(land: number, night: number) {
    if (land !== 5 || !this.board) return; this.light!.emissiveIntensity = 1.2 + 4 * night; const g = game.get(), key = `${g.score}|${g.hits}|${g.shots}|${g.streak}|${g.timeLeft > 0 ? Math.ceil(g.timeLeft) : ''}`; if (key === this.board.key) return; this.board.key = key;
    const c = this.board.tex.getContext() as unknown as CanvasRenderingContext2D; c.fillStyle = '#0a1210'; c.fillRect(0, 0, 1024, 448); c.fillStyle = '#a8322b'; c.fillRect(0, 0, 1024, 14); c.fillStyle = '#1d6b45'; c.fillRect(0, 434, 1024, 14); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#ffd9a0'; c.font = '600 230px "IBM Plex Sans", sans-serif'; c.fillText(String(g.score), 512, 180);
    c.fillStyle = '#e8efe9'; c.font = '600 84px "IBM Plex Sans", sans-serif'; c.fillText(`${Math.min(g.hits, g.shots)} / ${g.shots}`, g.timeLeft > 0 ? 250 : 512, 356); if (g.timeLeft > 0) c.fillText(`${Math.floor(Math.ceil(g.timeLeft) / 60)}:${String(Math.ceil(g.timeLeft) % 60).padStart(2, '0')}`, 780, 356); this.board.tex.update();
  }
}
