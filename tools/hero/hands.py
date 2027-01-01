"""Stage 2 for the player's own arm: bare fingers, a fingerless glove, and the sleeve with its settled folds. Only one side is made; the other is its mirror image.
Usage: python hands.py body.json clothed.blend textures_dir out.blend"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from mathutils import noise
A, H = J[6], J[7]; L = H - A; tips = D['tips']; far = lambda p: float(np.dot(p - A, L) / np.dot(L, L)); mine = lambda v: P[v][0] > 0.2 and W[v, 5] + W[v, 6] + W[v, 7] > 0.5
hand = cut('hand', [f for f in body if all(mine(v) and far(P[v]) > 0.72 for v, _ in f)], True); mod(hand, 'SUBSURF', levels=3)
mitt = cut('mitt', [f for f in body if all(mine(v) and far(P[v]) > 0.86 and tips[v] < 0.45 for v, _ in f)]); mod(mitt, 'SUBSURF', levels=3); hem(mitt, 60); puff(mitt, 0.0019)
ax = Vector(B(L)).normalized(); O = Vector(B(H))
for v in mitt.data.vertices: q = v.co; n = noise.noise(q * 55) + 0.5 * noise.noise(q * 120); v.co += v.normal * (0.0005 * n)
mod(mitt, 'SOLIDIFY', thickness=0.0016, offset=1); mod(mitt, 'BEVEL', width=0.0004, segments=2, limit_method='ANGLE', angle_limit=math.radians(50)); smooth(mitt)
# a strap round the wrist
Hb = bvh(mitt); u = ax.orthogonal().normalized(); w = ax.cross(u); ring = []; N = 72
for i in range(N):
    a = 2 * math.pi * i / N; d = u * math.cos(a) + w * math.sin(a)
    for e in (-0.011, 0.011): c = O + ax * (-0.012 + e); h = Hb.ray_cast(c + d * 0.08, -d); ring.append((h[0] if h[0] else c + d * 0.032) + d * 0.0012)
me = bpy.data.meshes.new('cuff'); me.from_pydata(ring, [], [[i * 2, ((i + 1) % N) * 2, ((i + 1) % N) * 2 + 1, i * 2 + 1] for i in range(N)]); cuff = smooth(obj('cuff', me)); mod(cuff, 'SMOOTH', factor=0.5, iterations=4); mod(cuff, 'SOLIDIFY', thickness=0.0024, offset=0); mod(cuff, 'BEVEL', width=0.0006, segments=2, limit_method='ANGLE')
# the sleeve is cut from the settled jacket
s = bpy.data.objects['jacket']; s.name = 'sleeve'; bm = bmesh.new(); bm.from_mesh(s.data); S0 = Vector(B(J[5])); up = (Vector(B(A)) - S0); LINE = [S0 + up * t / 12 for t in range(13)] + [Vector(B(A)) + Vector(B(L)) * t / 12 for t in range(13)]
bmesh.ops.delete(bm, geom=[f for f in bm.faces if min((f.calc_center_median() - q).length for q in LINE) > 0.115 or f.calc_center_median().x < 0.17 or (f.calc_center_median() - S0).dot(up) / up.length_squared < 0.3 and f.calc_center_median().x < 0.4], context='FACES'); bm.to_mesh(s.data); bm.free(); mod(s, 'SMOOTH', factor=0.5, iterations=2); hem(s, 25); mod(s, 'SUBSURF', levels=1)
co = [v.co.copy() for v in s.data.vertices]; end = max(far(np.array([c.x, c.z, -c.y])) for c in co)
for v in s.data.vertices:
    c = v.co; t = far(np.array([c.x, c.z, -c.y])); k = max(0, 1 - abs(t - end + 0.07) / 0.07)
    if k > 0: v.co += v.normal * 0.0016 * min(1, k * 6) # turned-up hem
    v.co += v.normal * 0.0008 * noise.noise(c * 70)
mod(s, 'SOLIDIFY', thickness=0.0026, offset=0); smooth(s); print('sleeve ends at', end)
for n in ('body', 'eyeL', 'eyeR', 'trousers'):
    if n in bpy.data.objects: bpy.data.objects.remove(bpy.data.objects[n])
print({o.name: len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'}); bpy.ops.wm.save_as_mainfile(filepath=out)
