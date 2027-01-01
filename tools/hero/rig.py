"""Skin, and the trunk that everything on the chest is fitted to."""
from kit import *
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
