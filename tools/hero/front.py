"""Stage 2 for the city's defenders: keffiyeh of an invented weave in two ways of wearing it, a plain chest rig, bare hands with fingerless gloves, belt and boots.
Usage: python front.py body.json clothed.blend textures_dir out.blend"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from rig import *
from lower import *
from mathutils import noise
bpy.data.objects['skin']
# ---- chest rig: lower and simpler than the army's vest
vest = shell('vest', mirror([(0.24, lo + 0.02), (0.24, lo + 0.13), (0.12, lo + 0.15), (0.112, hi - 0.02), (0.115, hi + 0.25), (0.075, hi + 0.25), (0.07, hi - 0.03), (0.06, lo + 0.17)]), 0.009, 0.0); mod(vest, 'BEVEL', width=0.0025, segments=2, limit_method='ANGLE', angle_limit=math.radians(55)); smooth(vest)
web = [shell(f'web{i}', mirror([(0.235, y), (0.235, y + 0.022)]), 0.0026, 0.0095) for i, y in enumerate((lo + 0.03, lo + 0.108))]
fab = []
for x in (-0.12, -0.042, 0.042, 0.12): fab += pouch('p', x, lo + 0.085, 0.07, 0.125, 0.032, 1, 0.45, 0.006)
fab += pouch('p', 0.2, lo + 0.07, 0.07, 0.1, 0.045, 1, 0.35, 0.008) + pouch('p', -0.2, lo + 0.07, 0.07, 0.1, 0.045, 1, 0.35, 0.008)
# ---- cloth wound round the head and neck
hx, hz = J[4][0], J[4][2]
def drape(o, flow, amp, lay):
    """Lays folds along a flow, sharp in the valleys, and marks where on the woven cloth each spot lies."""
    me = o.data; n = [v.normal.copy() for v in me.vertices]; ku = []; kv = []
    for v in me.vertices:
        c = v.co; q = noise.noise(c * 7) * 3.0 + noise.noise(c * 19 + Vector((3, 1, 7))) * 0.7; f = flow(c) + q; r = abs(math.sin(f)); big = 0.55 + 0.45 * noise.noise(c * 13 + Vector((9, 4, 2)))
        ku.append(0); kv.append(0); a, b = lay(c); ku[-1] = a + 0.006 * noise.noise(c * 14); kv[-1] = b + 0.004 * r; v.co = c + n[v.index] * (amp * (r ** 0.55 - 0.55) * (0.6 + big) + 0.0006 * noise.noise(c * 90))
    for k, l in (('ku', ku), ('kv', kv)): me.attributes.new(k, 'FLOAT', 'POINT').data.foreach_set('value', np.array(l, np.float32))
    me.update()
ang = lambda c: math.atan2(c.x, -(c.y + hz)); side = lambda c: 1 if c.x > 0 else -1
def headpiece(name, test, off, gap=None, smoothing=22, levels=4):
    o = cut(name, [f for f in body if all(test(P[v], v) for v, _ in f)]); puff(o, off); mod(o, 'SMOOTH', factor=0.5, iterations=smoothing); mod(o, 'SUBSURF', levels=levels)
    if gap: bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if gap(f.calc_center_median())], context='FACES'); bm.to_mesh(o.data); bm.free()
    return o
eyes_open = lambda c: (abs(c.x) / 0.062) ** 3 + (abs(c.z - eL[1] - 0.003) / 0.0225) ** 2.6 < 1 and -c.y > eL[2] - 0.055
hood = headpiece('hood', lambda p, v: head(v) and p[1] > J[3][1] - 0.005, 0.017, eyes_open, 14, 3); hem(hood, 6)
# over the crown the folds run back from the brow, over the face they cross from ear to ear and sag
drape(hood, lambda c: (c.z * 78 + abs(c.x) * 62) if c.z < eL[1] - 0.008 and -c.y > hz - 0.02 else (c.z * 66 + c.y * 42 + c.x * 26), 0.0044, lambda c: (ang(c) * 0.105, c.z + 0.25 * c.y)); mod(hood, 'SOLIDIFY', thickness=0.004, offset=-1); smooth(hood)
brow = lambda p: eL[1] + 0.036 - 0.085 * max(0, min(1, (eL[2] - 0.02 - p[2]) / 0.13))
wrap = headpiece('wrap', lambda p, v: head(v) and p[1] > brow(p), 0.019, None, 10); hem(wrap, 10)
for v in wrap.data.vertices: c = v.co; e = max(0, 1 - (c.z - brow((c.x, c.z, -c.y))) / 0.05); d = Vector((c.x, c.y + hz - 0.0, 0)).normalized(); v.co += d * (0.007 * e * e * (3 - 2 * e) if e < 1 else 0.004)
drape(wrap, lambda c: c.z * 112 + c.x * 60 + c.y * 30, 0.0052, lambda c: (ang(c) * 0.105 + c.x * 0.2, c.z + 0.2 * c.x)); mod(wrap, 'SOLIDIFY', thickness=0.005, offset=-1); smooth(wrap)
drop = lambda p: J[3][1] - 0.085 - (0.17 * max(0, 1 - abs(p[0]) / 0.13) if p[2] > J[3][2] else 0.06 * max(0, 1 - abs(p[0]) / 0.16))
scarf = headpiece('scarf', lambda p, v: W[v, 5:11].sum() < 0.55 and p[1] > drop(p) and p[1] < J[3][1] + 0.062 - 0.3 * max(0, p[2] - J[3][2] - 0.02), 0.046, None, 26, 3); hem(scarf, 12)
for v in scarf.data.vertices: c = v.co; k = max(0, 1 - abs(c.z - J[3][1] - 0.02) / 0.05); d = Vector((c.x, c.y + J[3][2], 0)).normalized(); v.co += d * 0.012 * k
drape(scarf, lambda c: c.z * 105 + (abs(c.x) * 85 if -c.y > J[3][2] else abs(c.x) * 25) + 1.1 * side(c), 0.0062, lambda c: (ang(c) * 0.13, c.z + 0.5 * abs(c.x))); mod(scarf, 'SOLIDIFY', thickness=0.005, offset=-1); smooth(scarf)
# ---- hands
tips = D['tips']; fore = lambda v: W[v, 5:11].sum() > 0.5; along = lambda v: np.dot(P[v] - J[6 if P[v][0] > 0 else 9], J[7 if P[v][0] > 0 else 10] - J[6 if P[v][0] > 0 else 9]) / np.dot(J[7] - J[6], J[7] - J[6])
hands = cut('hands', [f for f in body if all(fore(v) and along(v) > 0.84 for v, _ in f)], True); mod(hands, 'SUBSURF', levels=1)
mitts = cut('mitts', [f for f in body if all(fore(v) and along(v) > 0.9 and tips[v] < 0.45 for v, _ in f)]); mod(mitts, 'SUBSURF', levels=2); hem(mitts, 12); puff(mitts, 0.002); mod(mitts, 'SOLIDIFY', thickness=0.0016, offset=1); smooth(mitts)
for n, l in {'webbing': web, 'pouches': fab, 'hips': bl}.items(): join(n, l)
for n in ('eyeL', 'eyeR'): o = bpy.data.objects[n]; mod(o, 'SUBSURF', levels=2); smooth(o)
bpy.data.objects.remove(torso); print({o.name: len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'}); bpy.ops.wm.save_as_mainfile(filepath=out)
