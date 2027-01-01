"""Stage 1: dresses the bare body. The jacket and trousers are cut from the body, given spare length and left to settle as cloth, so the folds are real ones.
Usage: python cloth.py body.json out.blend"""
import bpy, json, sys, math
import numpy as np
from mathutils import Vector
src, out = sys.argv[-2], sys.argv[-1]
bpy.ops.wm.read_factory_settings(use_empty=True)
D = json.load(open(src)); P = np.array(D['P']); J = np.array(D['joint']); NB = 13380
B = lambda p: (p[0], -p[2], p[1])
JOINTS = ['hips', 'spine', 'chest', 'neck', 'head', 'armL1', 'armL2', 'handL', 'armR1', 'armR2', 'handR', 'legL1', 'legL2', 'footL', 'legR1', 'legR2', 'footR']
W = np.zeros((len(P), 17))
for i, l in enumerate(D['by']):
    for b, w in l: W[i, b] += w
W /= np.maximum(W.sum(1, keepdims=True), 1e-9)
def make(name, faces, pts=P, uv=True):
    used = sorted({v for f in faces for v, _ in f}); m = {v: i for i, v in enumerate(used)}
    me = bpy.data.meshes.new(name); me.from_pydata([B(pts[v]) for v in used], [], [[m[v] for v, _ in f] for f in faces]); me.update()
    if uv:
        l = me.uv_layers.new(name='src'); k = 0
        for f in faces:
            for _, t in f: l.data[k].uv = D['vt'][t]; k += 1
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    g = o.vertex_groups
    for b, n in enumerate(JOINTS):
        q = g.new(name=n)
        for v in used:
            if W[v, b] > 0.003: q.add([m[v]], float(W[v, b]), 'REPLACE')
    for p in me.polygons: p.use_smooth = True
    return o, used
body = [f for g, f in D['faces'] if g == 'body']
skin, _ = make('body', body)
eyeL, _ = make('eyeL', [f for g, f in D['faces'] if g == 'helper-l-eye']); eyeR, _ = make('eyeR', [f for g, f in D['faces'] if g == 'helper-r-eye'])
belt = J[0][1] + 0.045; ankle = 0.245
def along(p, side):
    a, b = J[6 if side > 0 else 9], J[7 if side > 0 else 10]; return float(np.dot(p - a, b - a) / np.dot(b - a, b - a))
arm = lambda v: W[v, 5:11].sum() > 0.5
def jacket(v):
    p = P[v]
    if arm(v): return along(p, p[0]) < 0.93
    return belt - 0.10 < p[1] < J[3][1] + 0.035 and W[v, 4] < 0.4
def trousers(v): return not arm(v) and ankle - 0.02 < P[v][1] < belt + 0.05
def active(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def garment(name, test, off, levels, grow, pin, mass):
    o, used = make(name, [f for f in body if all(test(v) for v, _ in f)]); me = o.data
    # Loose cut: away from the skin, with the small shapes of the body smoothed out of it.
    n = [v.normal.copy() for v in me.vertices]
    for v in me.vertices: v.co += n[v.index] * off(Vector(v.co))
    active(o)
    s = o.modifiers.new('s', 'SMOOTH'); s.factor = 0.5; s.iterations = 6; bpy.ops.object.modifier_apply(modifier='s')
    s = o.modifiers.new('s', 'SUBSURF'); s.levels = levels; bpy.ops.object.modifier_apply(modifier='s')
    g = o.vertex_groups.new(name='pin')
    for v in me.vertices:
        w = pin(Vector(v.co))
        if w > 0: g.add([v.index], min(1, w), 'REPLACE')
    c = o.modifiers.new('cloth', 'CLOTH'); t = c.settings; t.quality = 6; t.mass = mass; t.tension_stiffness = t.compression_stiffness = 12; t.shear_stiffness = 4; t.bending_stiffness = 0.35; t.tension_damping = t.compression_damping = 8; t.air_damping = 3; t.vertex_group_mass = 'pin'; t.pin_stiffness = 1; t.shrink_min = -grow; t.effector_weights.gravity = 0.55
    k = c.collision_settings; k.distance_min = 0.004; k.use_self_collision = True; k.self_distance_min = 0.003; k.collision_quality = 2
    c.point_cache.frame_end = 48
    return o
step = lambda a, b, x: max(0.0, min(1.0, (x - a) / (b - a)))
# The body pushes back, with the hands left out of the way.
hit, _ = make('hit', [f for f in body if all(W[v, 7] + W[v, 10] < 0.5 for v, _ in f)], uv=False); hit.modifiers.new('c', 'COLLISION'); hit.collision.thickness_outer = 0.004; hit.collision.cloth_friction = 12
def pinJ(c):
    p = np.array([c.x, c.z, -c.y]); a = along(p, p[0]) if abs(p[0]) > 0.3 else 0
    return max(step(0.9, 0.93, a), step(belt + 0.0, belt - 0.03, p[1]) if abs(p[0]) < 0.24 else 0, step(J[3][1] + 0.005, J[3][1] + 0.03, p[1]))
def pinT(c): return max(step(belt + 0.0, belt + 0.03, c.z), step(ankle + 0.012, ankle - 0.005, c.z))
jk = garment('jacket', jacket, lambda c: 0.020, 2, 0.075, pinJ, 0.3)
tr = garment('trousers', trousers, lambda c: 0.018 + 0.012 * step(0.6, 0.3, c.z), 2, 0.085, pinT, 0.35)
print('verts', len(jk.data.vertices), len(tr.data.vertices), flush=True)
sc = bpy.context.scene; sc.frame_start = 1; sc.frame_end = 48
import time; t0 = time.time()
for f in range(1, 49):
    sc.frame_set(f)
    if f % 10 == 0: print(f, round(time.time() - t0), flush=True)
for o in (jk, tr):
    active(o); bpy.ops.object.modifier_apply(modifier='cloth')
bpy.data.objects.remove(hit)
bpy.ops.wm.save_as_mainfile(filepath=out)
