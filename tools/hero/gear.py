"""Stage 2: skin, eyes, boots, gloves, and the fabric and hard gear worn over the clothes, in fine detail. Everything is a picture for the game, nothing here works or can be made.
Usage: python gear.py body.json clothed.blend textures_dir out.blend"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rig import *
from lower import *
vest = shell('vest', mirror([(0.26, lo), (0.26, lo + 0.15), (0.155, lo + 0.165), (0.148, hi - 0.09), (0.125, hi - 0.03), (0.13, hi + 0.25), (0.07, hi + 0.25), (0.062, hi - 0.005)]), 0.014, 0.0)
mod(vest, 'BEVEL', width=0.0035, segments=2, limit_method='ANGLE', angle_limit=math.radians(55)); smooth(vest)
strips = []
for i in range(9):
    y = lo + 0.018 + i * 0.039
    if y + 0.025 < hi - 0.055: strips.append(shell(f'web{i}', mirror([(0.25 if y < lo + 0.13 else 0.14, y), (0.25 if y < lo + 0.13 else 0.14, y + 0.025)]), 0.0026, 0.0142))
fab = []; 
for x in (-0.098, -0.033, 0.033, 0.098): fab += pouch('p', x, lo + 0.078, 0.06, 0.118, 0.03)
fab += pouch('p', 0.185, lo + 0.06, 0.07, 0.10, 0.045, 1, 0.35, 0.007) + pouch('p', -0.188, lo + 0.065, 0.07, 0.12, 0.045, 1, 0.3, 0.008)
fab += pouch('p', -0.075, lo + 0.235, 0.085, 0.06, 0.018, 1, 0.45)
p, R = on(0.095, lo + 0.245); radio = [box('radio', p + R @ Vector((0, 0.018, 0.0)), (0.05, 0.028, 0.10), R, 0.004, 3), box('k', p + R @ Vector((-0.012, 0.018, 0.058)), (0.012, 0.012, 0.018), R, 0.003, 2), box('k', p + R @ Vector((0, 0.034, 0.018)), (0.034, 0.004, 0.03), R, 0.001, 2)]
a = p + R @ Vector((0.014, 0.018, 0.045)); radio.append(tube('ant', [a, a + Vector((0.01, 0.004, 0.08)), a + Vector((0.03, 0.02, 0.17))], 0.0036))
p, R = on(0.0, hi - 0.085); patch = box('patch', p + R @ Vector((0, 0.019, 0)), (0.062, 0.004, 0.026), R, 0.0015, 2)
# ---- pack
py = J[2][1] + 0.01; z = min(T.ray_cast(Vector((x, 1, y)), Vector((0, -1, 0)))[0].y for x in (-0.08, 0, 0.08) for y in (py - 0.1, py, py + 0.08))
pk = [box('pack', Vector((0, z + 0.075, py)), (0.27, 0.13, 0.36), None, 0.022, 4, 0.016), box('l', Vector((0, z + 0.078, py + 0.145)), (0.285, 0.14, 0.085), None, 0.02, 4, 0.012), box('f', Vector((0, z + 0.155, py - 0.06)), (0.19, 0.05, 0.17), None, 0.014, 4, 0.012)]
pk += [box('s', Vector((x, z + 0.16, py + 0.085)), (0.022, 0.006, 0.17), None, 0.001, 2) for x in (-0.07, 0.07)] + [box('b', Vector((x, z + 0.166, py + 0.03)), (0.032, 0.01, 0.022), None, 0.003, 2) for x in (-0.07, 0.07)]
# ---- helmet
top = D['height']; hc = Vector((0, -(eL[2] - 0.088), eL[1] + 0.042)); R0 = (0.126, 0.15, 0.128)
bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=64, radius=1); hm = C.object; hm.name = 'helmet'; hm.data.transform(Matrix.Translation(hc) @ Matrix.Diagonal((*R0, 1)))
def rim(x, y):
    """Height of the edge: level at the brow, cut up round the ears, low at the nape. y runs backwards."""
    t = y - hc.y; ear = max(0, 1 - abs(t - 0.005) / 0.055) ** 0.5 * min(1, max(0, (abs(x) - 0.07) / 0.03)); return hc.z - 0.008 - 0.052 * min(1, max(0, (t + 0.03) / 0.09)) + 0.026 * ear
bm = bmesh.new(); bm.from_mesh(hm.data)
for v in bm.verts:
    r = rim(v.co.x, v.co.y)
    if v.co.z < r: v.co.z = max(v.co.z, r - 0.0001)
bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(abs(v.co.z - rim(v.co.x, v.co.y)) < 0.002 and math.hypot((v.co.x) / R0[0], (v.co.y - hc.y) / R0[1]) < 0.9 for v in f.verts)], context='FACES'); bm.to_mesh(hm.data); bm.free(); smooth(hm); mod(hm, 'SMOOTH', factor=0.3, iterations=2); mod(hm, 'SOLIDIFY', thickness=0.009, offset=-1); mod(hm, 'BEVEL', width=0.002, segments=2, limit_method='ANGLE', angle_limit=math.radians(50)); smooth(hm)
Hb = bvh(hm)
def dome(az, el, off=0.0):
    d = Vector((math.sin(az) * math.cos(el), -math.cos(az) * math.cos(el), math.sin(el))); q = Hb.ray_cast(hc + d * 0.5, -d); return q[0] + d * off, d
edge = [Vector((R0[0] * 1.0 * math.sin(a), hc.y - R0[1] * 1.0 * math.cos(a), 0)) for a in np.linspace(0, 2 * math.pi, 64, endpoint=False)]
for v in edge: v.z = rim(v.x, v.y) + 0.002; k = math.sqrt(max(0.5, 1 - ((v.z - hc.z) / R0[2]) ** 2)); v.x *= k; v.y = hc.y + (v.y - hc.y) * k
trim = tube('trim', edge, 0.0042, cyclic=True); hard = [trim]
for s in (1, -1):
    for a, e in ((0.95, 0.19), (1.25, 0.25), (1.6, 0.27), (1.95, 0.24)):
        q, d = dome(s * a, e, 0.004); n = d; u = (Vector((0, 0, 1)) - n * n.z).normalized(); hard.append(box('rail', q, (0.045, 0.009, 0.016), Matrix((u.cross(n), n, u)).transposed().to_4x4(), 0.0025, 2))
q, d = dome(0, 0.42, 0.004); u = (Vector((0, 0, 1)) - d * d.z).normalized(); F = Matrix((u.cross(d), d, u)).transposed().to_4x4(); hard += [box('mnt', q, (0.042, 0.009, 0.05), F, 0.004, 3), box('mnt', q + d * 0.006, (0.026, 0.008, 0.03), F, 0.003, 2)]
# goggles pushed up on the brow, strap round the dome
gs = []; gp = []
for a in np.linspace(-1.05, 1.05, 25):
    q, d = dome(a, 0.20 + 0.10 * math.cos(a * 1.5), 0.0); gs.append((q, d, a))
me = bpy.data.meshes.new('gog'); vs = []; fs = []; n = len(gs)
for q, d, a in gs:
    t = 0.030 * (1 - 0.35 * (abs(a) / 1.05) ** 4) - 0.008 * math.exp(-(a / 0.14) ** 2); dep = 0.020 * (1 - 0.5 * (abs(a) / 1.05) ** 3); u = (Vector((0, 0, 1)) - d * d.z).normalized()
    vs += [q - u * t, q - u * t * 0.96 + d * dep, q + u * t * 0.96 + d * dep, q + u * t]
fs = [[i * 4 + k, i * 4 + k + 1, i * 4 + k + 5, i * 4 + k + 4] for i in range(n - 1) for k in range(3)] + [[0, 3, 2, 1], [n * 4 - 4, n * 4 - 3, n * 4 - 2, n * 4 - 1]]; me.from_pydata(vs, [], fs); gog = obj('goggles', me); active(gog); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT'); lens = gog.copy(); lens.data = gog.data.copy(); lens.name = 'lens'; C.collection.objects.link(lens)
mod(gog, 'BEVEL', width=0.005, segments=3, limit_method='ANGLE', angle_limit=math.radians(40)); smooth(gog)
bm = bmesh.new(); bm.from_mesh(lens.data); bm.faces.ensure_lookup_table(); keep = {f.index for f in bm.faces if f.index < (n - 1) * 3 and f.index % 3 == 1}; bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.index not in keep], context='FACES'); bm.to_mesh(lens.data); bm.free()
for v in lens.data.vertices: i = v.index // 2; q, d, a = gs[min(n - 1, i)]
mod(lens, 'SOLIDIFY', thickness=0.0035, offset=1 if False else -1)
c0 = sum((v.co for v in lens.data.vertices), Vector()) / len(lens.data.vertices)
for v in lens.data.vertices: u = Vector((0, 0, 1)); v.co += (v.co - hc).normalized() * 0.0042; v.co.z = c0.z + (v.co.z - c0.z) * 0.72; v.co.x *= 0.94
smooth(lens); band = tube('band', [dome(a, 0.15, 0.003)[0] for a in np.linspace(1.0, 2 * math.pi - 1.0, 40)], 0.003); 
for v in band.data.vertices: q = Hb.find_nearest(v.co); v.co.z = q[0].z + (v.co.z - q[0].z) * 3.6 if False else v.co.z
wide = []
for a in np.linspace(1.0, 2 * math.pi - 1.0, 60):
    for e in (0.16, 0.25): wide.append(dome(a, e, 0.0022)[0])
me = bpy.data.meshes.new('strap'); me.from_pydata(wide, [], [[i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2] for i in range(59)]); bpy.data.objects.remove(band); band = smooth(obj('band', me)); active(band); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT'); mod(band, 'SOLIDIFY', thickness=0.003, offset=0)
# chin strap laid on the face
Sk = bvh(skin); chin = []
jaw = min((P[v] for v in range(NB) if W[v, 4] > 0.6 and abs(P[v][0]) < 0.01 and P[v][2] > eL[2] - 0.022 and P[v][1] > eL[1] - 0.14), key=lambda p: p[1])
for s in (1, -1):
    a = Vector((s * 0.098, hc.y + 0.0, rim(0.11, hc.y) + 0.01)); b = B(jaw) + Vector((s * 0.022, -0.002, 0.006)); l = []
    for t in np.linspace(0, 1, 22):
        q = a.lerp(b, t) + Vector((s * 0.02 * math.sin(math.pi * t), 0, -0.012 * math.sin(math.pi * t))); h = Sk.find_nearest(q); l.append((h[0] + h[1] * 0.0035, h[1]) if t > 0.12 else (q, h[1]))
    vs = []
    for i, (q, nn) in enumerate(l): d = (l[min(i + 1, 21)][0] - l[max(i - 1, 0)][0]).normalized(); sd = d.cross(nn).normalized() * 0.008; vs += [q - sd, q + sd]
    me = bpy.data.meshes.new('chin'); me.from_pydata(vs, [], [[i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2] for i in range(21)]); o = smooth(obj('chin', me)); mod(o, 'SOLIDIFY', thickness=0.0028, offset=0); chin.append(o)
cup = cut('cup', [f for f in body if all(W[v, 4] > 0.5 and math.hypot(P[v][0], P[v][1] - jaw[1] - 0.004) < 0.034 and P[v][2] > jaw[2] - 0.03 and P[v][1] < jaw[1] + 0.03 for v, _ in f)]); puff(cup, 0.004); mod(cup, 'SUBSURF', levels=1); mod(cup, 'SOLIDIFY', thickness=0.004, offset=0); smooth(cup)
# ---- neck gaiter
neck = cut('neck', [f for f in body if all(W[v, 5:11].sum() < 0.3 and J[3][1] - 0.075 < P[v][1] < J[3][1] + 0.075 - 0.35 * max(0, P[v][2] - J[3][2] - 0.03) for v, _ in f)]); puff(neck, 0.013); mod(neck, 'SMOOTH', factor=0.5, iterations=8); mod(neck, 'SUBSURF', levels=3)
for v in neck.data.vertices: c = v.co; a = math.atan2(c.x, c.y); k = 1 + (0.006 * math.sin(c.z * 190 + 2.2 * math.sin(a * 2 + c.z * 20))) / 0.07; c.x *= k; c.y = -J[3][2] + (c.y + J[3][2]) * k
mod(neck, 'SOLIDIFY', thickness=0.006, offset=-1); smooth(neck)
# ---- a knitted mask for the second look, open at the eyes
mask = cut('mask', [f for f in body if all(head(v) and J[3][1] - 0.02 < P[v][1] < eL[1] + 0.085 for v, _ in f)]); mod(mask, 'SUBSURF', levels=3); bm = bmesh.new(); bm.from_mesh(mask.data)
gap = lambda c: (abs(c.x) / 0.061) ** 3 + (abs(c.z - eL[1] - 0.001) / 0.0195) ** 2.6 < 1 and -c.y > eL[2] - 0.045
bmesh.ops.delete(bm, geom=[f for f in bm.faces if gap(f.calc_center_median())], context='FACES'); bm.to_mesh(mask.data); bm.free(); puff(mask, 0.0045); mod(mask, 'SMOOTH', factor=0.5, iterations=9); puff(mask, 0.0015)
for v in mask.data.vertices: c = v.co; a = math.atan2(c.x, c.y); low = max(0, min(1, (eL[1] - 0.03 - c.z) / 0.06)); k = 1 + low * 0.0022 * math.sin(c.z * 260 + 2.4 * math.sin(a * 2.0 + c.z * 30)) / 0.08; c.x *= k; c.y = -J[4][2] + (c.y + J[4][2]) * k
mod(mask, 'SOLIDIFY', thickness=0.0022, offset=1); smooth(mask)
# ---- gloves
hands = cut('gloves', [f for f in body if all(W[v, 5:11].sum() > 0.5 and np.dot(P[v] - J[6 if P[v][0] > 0 else 9], J[7 if P[v][0] > 0 else 10] - J[6 if P[v][0] > 0 else 9]) / np.dot(J[7] - J[6], J[7] - J[6]) > 0.84 for v, _ in f)], True); puff(hands, 0.0018); mod(hands, 'SUBSURF', levels=1)
# ---- knee pads
Tr = bvh(tr); pads = []; kstr = []
for k in (12, 15):
    c = B(J[k]) + Vector((0, 0, 0.005)); q = Tr.ray_cast(c + Vector((0, -0.4, 0)), Vector((0, 1, 0))); n = Vector((0, -1, 0.05)).normalized(); u = Vector((0, 0, 1)); Rk = Matrix((u.cross(n), n, u)).transposed().to_4x4()
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=32, radius=1); o = C.object; o.name = 'pad'
    for v in o.data.vertices: w = v.co; r = (abs(w.x) ** 3.2 + abs(w.y) ** 3.2 + abs(w.z) ** 3.2) ** (1 / 3.2); w /= r; w.y += 0.35 * w.x * w.x + 0.15 * w.z * w.z
    o.data.transform(Matrix.Translation(q[0] + Vector((0, 0.008, 0))) @ Matrix.Diagonal((0.06, 0.026, 0.088, 1))); pads.append(smooth(o))
    for dz in (-0.05, 0.05):
        l = []
        for a in np.linspace(0, 2 * math.pi, 28, endpoint=False): d = Vector((math.sin(a), -math.cos(a), 0)); h = Tr.ray_cast(c + Vector((0, 0, dz)) + d * 0.105, -d); l.append((h[0] if h[0] else c + Vector((0, 0, dz)) + d * 0.07) + d * 0.001)
        vs = [q + Vector((0, 0, e)) for q in l for e in (-0.011, 0.011)]; me = bpy.data.meshes.new('ks'); me.from_pydata(vs, [], [[i * 2, ((i + 1) % 28) * 2, ((i + 1) % 28) * 2 + 1, i * 2 + 1] for i in range(28)]); o = smooth(obj('ks', me)); mod(o, 'SMOOTH', factor=0.5, iterations=4); mod(o, 'SOLIDIFY', thickness=0.004, offset=1); kstr.append(o)
groups = {'vest': [vest], 'webbing': strips, 'pouches': fab, 'hips': bl, 'radio': radio, 'pack': pk, 'hard': hard, 'chin': chin + [cup], 'pads': pads, 'padstraps': kstr}
for n, l in groups.items(): join(n, l)
for n in ('eyeL', 'eyeR'): o = bpy.data.objects[n]; mod(o, 'SUBSURF', levels=2); smooth(o)
bpy.data.objects.remove(torso); print({o.name: len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'}); bpy.ops.wm.save_as_mainfile(filepath=out)
