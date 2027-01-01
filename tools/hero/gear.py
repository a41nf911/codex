"""Stage 2: skin, eyes, boots, gloves, and the fabric and hard gear worn over the clothes, in fine detail. Everything is a picture for the game, nothing here works or can be made.
Usage: python gear.py body.json clothed.blend textures_dir out.blend"""
import bpy, bmesh, json, sys, math
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
src, blend, tex, out = sys.argv[-4:]
bpy.ops.wm.open_mainfile(filepath=blend)
D = json.load(open(src)); P = np.array(D['P']); J = np.array(D['joint']); NB = 13380
W = np.zeros((len(P), 17))
for i, l in enumerate(D['by']):
    for b, w in l: W[i, b] += w
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
B = lambda p: Vector((p[0], -p[2], p[1]))
body = [f for g, f in D['faces'] if g == 'body']; C = bpy.context
eye = [np.mean([P[v] for g, f in D['faces'] if g == n for v, _ in f], 0) for n in ('helper-l-eye', 'helper-r-eye')]
def active(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); C.view_layer.objects.active = o
def mod(o, kind, **k):
    active(o); m = o.modifiers.new('m', kind)
    for a, v in k.items(): setattr(m, a, v)
    bpy.ops.object.modifier_apply(modifier='m'); return o
def smooth(o):
    for p in o.data.polygons: p.use_smooth = True
    return o
def obj(name, me): o = bpy.data.objects.new(name, me); C.collection.objects.link(o); return o
def cut(name, faces, uv=False):
    used = sorted({v for f in faces for v, _ in f}); m = {v: i for i, v in enumerate(used)}; me = bpy.data.meshes.new(name); me.from_pydata([B(P[v]) for v in used], [], [[m[v] for v, _ in f] for f in faces]); me.update()
    if uv:
        l = me.uv_layers.new(name='src'); k = 0
        for f in faces:
            for _, t in f: l.data[k].uv = D['vt'][t]; k += 1
    return smooth(obj(name, me))
def puff(o, d):
    n = [v.normal.copy() for v in o.data.vertices]
    for v in o.data.vertices: v.co += n[v.index] * d
    o.data.update(); return o
def join(name, l):
    bpy.ops.object.select_all(action='DESELECT')
    for o in l: o.select_set(True)
    C.view_layer.objects.active = l[0]; bpy.ops.object.join(); l[0].name = name; return l[0]
def box(name, c, size, rot=None, bevel=0.006, seg=3, bulge=0.0):
    """A soft box; bulge swells its faces like stuffed cloth."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, 0, 0)); o = C.object; o.name = name; o.data.transform(Matrix.Diagonal((*size, 1)))
    if bulge:
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=9, use_grid_fill=True)
        for v in bm.verts:
            q = [2 * v.co[i] / size[i] for i in range(3)]; k = [1 - a * a for a in q]
            for i in range(3):
                j, l = (i + 1) % 3, (i + 2) % 3
                if abs(abs(q[i]) - 1) < 1e-3: v.co[i] += math.copysign(bulge * max(0, k[j]) ** 0.5 * max(0, k[l]) ** 0.5, q[i])
        bm.to_mesh(o.data); bm.free()
    mod(o, 'BEVEL', width=bevel, segments=seg, limit_method='ANGLE', angle_limit=math.radians(50)); o.data.transform((rot or Matrix.Identity(4))); o.data.transform(Matrix.Translation(c)); return smooth(o)
def tube(name, pts, r, flat=1.0, cyclic=False, res=4):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = res; s = cu.splines.new('NURBS'); s.points.add(len(pts) - 1)
    for p, q in zip(s.points, pts): p.co = (*q, 1)
    s.use_endpoint_u = True; s.order_u = 3; s.use_cyclic_u = cyclic; cu.resolution_u = 6; o = obj(name, cu); active(o); bpy.ops.object.convert(target='MESH'); return smooth(C.object)
def bvh(o): dg = C.evaluated_depsgraph_get(); return BVHTree.FromObject(o, dg)

belt = J[0][1] + 0.045; eL = eye[0]; head = lambda v: W[v, 4] + W[v, 3] > 0.5
jk, tr = bpy.data.objects['jacket'], bpy.data.objects['trousers']
for o in (jk, tr): mod(o, 'SMOOTH', factor=0.5, iterations=3); smooth(o)
bpy.data.objects.remove(bpy.data.objects['body'])
skin = cut('skin', [f for f in body if all(head(v) and P[v][1] > J[3][1] - 0.06 for v, _ in f)], True); mod(skin, 'SUBSURF', levels=1)
# ---- torso shell: the clothed trunk, smoothed, as the base of the vest
torso = cut('torso', [f for f in body if all(W[v, 5:11].sum() < 0.55 and belt - 0.06 < P[v][1] < J[3][1] + 0.0 for v, _ in f)])
puff(torso, 0.036); mod(torso, 'SMOOTH', factor=0.5, iterations=25); mod(torso, 'SUBSURF', levels=2)
def shell(name, outline, thick, off, back=None):
    """The part of the trunk seen through an outline drawn from the front."""
    o = torso.copy(); o.data = torso.data.copy(); o.name = name; C.collection.objects.link(o); puff(o, off); mod(o, 'SOLIDIFY', thickness=-thick, offset=-1)
    me = bpy.data.meshes.new('k'); n = len(outline); vs = [(x, -0.5, y) for x, y in outline] + [(x, 0.5, y) for x, y in outline]; me.from_pydata(vs, [], [list(range(n)), list(range(2 * n - 1, n - 1, -1))] + [[i, i + n, (i + 1) % n + n, (i + 1) % n] for i in range(n)]); k = obj('k', me); active(k); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.normals_make_consistent(inside=False); bpy.ops.object.mode_set(mode='OBJECT')
    mod(o, 'BOOLEAN', object=k, operation='INTERSECT', solver='EXACT'); bpy.data.objects.remove(k); return o
mirror = lambda l: l + [(-x, y) for x, y in reversed(l)]
lo, hi = J[1][1] - 0.05, J[2][1] + 0.215
vest = shell('vest', mirror([(0.26, lo), (0.26, lo + 0.15), (0.155, lo + 0.165), (0.148, hi - 0.09), (0.125, hi - 0.03), (0.13, hi + 0.25), (0.07, hi + 0.25), (0.062, hi - 0.005)]), 0.014, 0.0)
mod(vest, 'BEVEL', width=0.0035, segments=2, limit_method='ANGLE', angle_limit=math.radians(55)); smooth(vest)
strips = []
for i in range(9):
    y = lo + 0.018 + i * 0.039
    if y + 0.025 < hi - 0.055: strips.append(shell(f'web{i}', mirror([(0.25 if y < lo + 0.13 else 0.14, y), (0.25 if y < lo + 0.13 else 0.14, y + 0.025)]), 0.0026, 0.0142))
T = bvh(torso)
def on(x, y, side=1):
    """A spot on the vest and its frame: out of the chest, and upward."""
    q = T.ray_cast(Vector((x, -side * 1.0, y)), Vector((0, side, 0)))
    if not q[0] or abs(x) > 0.15: q = T.find_nearest(Vector((x * 1.25, -side * 0.10, y)))
    n = q[1].copy(); n.z *= 0.3; n.normalize(); m = q[0] - Vector((0, 0.02, y)); m.z = 0
    if n.dot(m) < 0: n = -n
    u = Vector((0, 0, 1)); u = (u - n * u.dot(n)).normalized(); r = u.cross(n); return q[0], Matrix((r, n, u)).transposed().to_4x4()
def pouch(name, x, y, w, h, d, side=1, lid=0.4, bulge=0.004):
    p, R = on(x, y, side); c = p + R @ Vector((0, d / 2 + 0.002, 0)); l = [box(name, c, (w, d, h), R, 0.007, 3, bulge)]
    if lid:
        l.append(box('l', c + R @ Vector((0, 0.0035, h * (0.5 - lid / 2) + 0.004)), (w + 0.006, d + 0.006, h * lid), R, 0.006, 3, bulge)); l.append(box('t', c + R @ Vector((0, d / 2 + 0.008, h * (0.5 - lid) - 0.004)), (0.018, 0.004, 0.03), R, 0.0015, 2))
    return l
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
# ---- belt
bl = []; ring = [v for v in range(NB) if abs(P[v][1] - belt + 0.02) < 0.03 and W[v, 5:11].sum() < 0.3]; cx, cz = 0, np.mean([P[v][2] for v in ring]); rx, rz = max(abs(P[v][0]) for v in ring) + 0.032, (max(P[v][2] for v in ring) - min(P[v][2] for v in ring)) / 2 + 0.034
me = bpy.data.meshes.new('belt'); N = 96; vs = []; fs = []
for i in range(N):
    a = 2 * math.pi * i / N; n = Vector((math.cos(a) / rx, math.sin(a) / rz, 0)).normalized(); q = Vector((cx + rx * math.cos(a), -cz + rz * math.sin(a), belt - 0.03))
    vs += [q + n * d + Vector((0, 0, h)) for d, h in ((0, -0.023), (0.005, -0.023), (0.005, 0.023), (0, 0.023))]; fs += [[i * 4 + k, ((i + 1) % N) * 4 + k, ((i + 1) % N) * 4 + (k + 1) % 4, i * 4 + (k + 1) % 4] for k in range(4)]
me.from_pydata(vs, [], fs); bt = obj('belt', me); mod(bt, 'BEVEL', width=0.0012, segments=2, limit_method='ANGLE'); f = Vector((0, -cz - rz - 0.008, belt - 0.03)); buckle = box('buckle', f, (0.055, 0.009, 0.05), None, 0.004, 3)
for s, d in ((1, 0.06), (-1, 0.05)):
    bl.append(box('hp', Vector((s * (rx + d / 2 + 0.004), -cz + 0.01, belt - 0.075)), (d, 0.12, 0.13), None, 0.012, 3, 0.008)); bl.append(box('hl', Vector((s * (rx + d / 2 + 0.006), -cz + 0.01, belt - 0.035)), (d + 0.006, 0.126, 0.05), None, 0.01, 3, 0.005))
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
# ---- gloves
hands = cut('gloves', [f for f in body if all(W[v, 5:11].sum() > 0.5 and np.dot(P[v] - J[6 if P[v][0] > 0 else 9], J[7 if P[v][0] > 0 else 10] - J[6 if P[v][0] > 0 else 9]) / np.dot(J[7] - J[6], J[7] - J[6]) > 0.84 for v, _ in f)], True); puff(hands, 0.0018); mod(hands, 'SUBSURF', levels=1)
# ---- boots
bts = []; laces = []; shaft = 0.298
for s in (1, -1):
    f = cut('boot', [f for f in body if all(P[v][1] < shaft + 0.02 and P[v][0] * s > 0 for v, _ in f)]); puff(f, 0.008); mod(f, 'REMESH', mode='VOXEL', voxel_size=0.005) if False else None
    bm = bmesh.new(); bm.from_mesh(f.data); bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary]); bm.to_mesh(f.data); bm.free(); mod(f, 'REMESH', mode='VOXEL', voxel_size=0.0045); mod(f, 'SMOOTH', factor=0.5, iterations=14); puff(f, 0.005)
    xs = [v.co for v in f.data.vertices if v.co.z < 0.06]; x0, x1, y0, y1 = min(c.x for c in xs), max(c.x for c in xs), min(c.y for c in xs), max(c.y for c in xs)
    for v in f.data.vertices:
        c = v.co
        if c.z < 0.02: c.z = max(c.z, 0.012)
    sole = f.copy(); sole.data = f.data.copy(); sole.name = 'sole'; C.collection.objects.link(sole)
    F0 = [v.co.z for v in sole.data.vertices]
    for v in sole.data.vertices: c = v.co; c.z = 0.0 if c.z < 0.019 else 0.03 if c.z > 0.03 else c.z
    bm = bmesh.new(); bm.from_mesh(sole.data); bmesh.ops.delete(bm, geom=[v for v in bm.verts if F0[v.index] > 0.036], context='VERTS'); bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary]); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0015); cen = Vector(((x0 + x1) / 2, (y0 + y1) / 2, 0))
    bm.to_mesh(sole.data); bm.free(); puff(sole, 0.004)
    for v in sole.data.vertices:
        c = v.co; c.z = min(0.034, max(0.0, c.z))
        if c.z < 0.006 and (int((c.y + 5) / 0.011) % 2): c.z = 0.006
    F = bvh(f); cyx = Vector((J[13 if s > 0 else 16][0], -J[13 if s > 0 else 16][2], 0))
    for i in range(9):
        t = i / 8; h = 0.105 + 0.145 * t; yy = (y0 + 0.095) if t < .01 else None; o = Vector((cyx.x + s * 0.004, y0 + 0.11 if h < 0.13 else cyx.y, 0)); dirn = Vector((s * 0.12, -1, 0.75 * max(0, 1 - t * 2.2))).normalized(); src0 = Vector((cyx.x, cyx.y + 0.01, h if t > 0.3 else 0.07 + t * 0.15)); q = F.ray_cast(src0 + dirn * 0.3, -dirn)
        if not q[0]: continue
        sd = Vector((1, s * 0.12, 0)).normalized(); l = []
        for k in np.linspace(-1, 1, 7): g = F.find_nearest(q[0] + sd * 0.021 * k + Vector((0, 0, 0.007 * k * (1 if i % 2 else -1)))); l.append(g[0] + g[1] * 0.002)
        laces.append(tube('lace', l, 0.0024, res=2))
    collar = tube('col', [], 0.001) if False else None; bts += [f, sole]
boots = join('boots', bts[::2]); soles = join('soles', bts[1::2]); laces = join('laces', laces)
# the trouser legs are tucked into the boots
for v in tr.data.vertices:
    c = v.co; t = min(1, max(0, (0.315 - c.z) / 0.065))
    if t > 0: k = 13 if c.x > 0 else 16; m = k - 1; f = min(1, (c.z - J[k][1]) / (J[m][1] - J[k][1])); ax = Vector((J[k][0] + (J[m][0] - J[k][0]) * f, -(J[k][2] + (J[m][2] - J[k][2]) * f) + 0.012, c.z)); d = c - ax; h = max(1e-5, math.hypot(d.x, d.y)); g = h + (min(h, 0.045) - h) * t * t * (3 - 2 * t); c.x = ax.x + d.x * g / h; c.y = ax.y + d.y * g / h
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
