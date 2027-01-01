"""Belt and boots, shared by both sides."""
from rig import *
# ---- belt
bl = []; ring = [v for v in range(NB) if abs(P[v][1] - belt + 0.02) < 0.03 and W[v, 5:11].sum() < 0.3]; cx, cz = 0, np.mean([P[v][2] for v in ring]); rx, rz = max(abs(P[v][0]) for v in ring) + 0.032, (max(P[v][2] for v in ring) - min(P[v][2] for v in ring)) / 2 + 0.034
me = bpy.data.meshes.new('belt'); N = 96; vs = []; fs = []
for i in range(N):
    a = 2 * math.pi * i / N; n = Vector((math.cos(a) / rx, math.sin(a) / rz, 0)).normalized(); q = Vector((cx + rx * math.cos(a), -cz + rz * math.sin(a), belt - 0.03))
    vs += [q + n * d + Vector((0, 0, h)) for d, h in ((0, -0.023), (0.005, -0.023), (0.005, 0.023), (0, 0.023))]; fs += [[i * 4 + k, ((i + 1) % N) * 4 + k, ((i + 1) % N) * 4 + (k + 1) % 4, i * 4 + (k + 1) % 4] for k in range(4)]
me.from_pydata(vs, [], fs); bt = obj('belt', me); mod(bt, 'BEVEL', width=0.0012, segments=2, limit_method='ANGLE'); f = Vector((0, -cz - rz - 0.008, belt - 0.03)); buckle = box('buckle', f, (0.055, 0.009, 0.05), None, 0.004, 3)
for s, d in ((1, 0.06), (-1, 0.05)):
    bl.append(box('hp', Vector((s * (rx + d / 2 + 0.004), -cz + 0.01, belt - 0.075)), (d, 0.12, 0.13), None, 0.012, 3, 0.008)); bl.append(box('hl', Vector((s * (rx + d / 2 + 0.006), -cz + 0.01, belt - 0.035)), (d + 0.006, 0.126, 0.05), None, 0.01, 3, 0.005))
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
