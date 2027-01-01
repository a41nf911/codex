"""Stage 4: writes the light figure, a still lighter one for far away, and the two pictures they share.
Usage: python export.py body.json bake_dir kind assets_dir side, where kind is army, front or hands"""
import bpy, json, sys, math, base64, struct, os
import numpy as np
from mathutils.kdtree import KDTree
from PIL import Image
src, bake, kind, assets, side = sys.argv[-5:]; side = int(side)
bpy.ops.wm.open_mainfile(filepath=bake + '/low.blend'); C = bpy.context
D = json.load(open(src)); P = np.array(D['P']); J = np.array(D['joint']); NB = 13380; W = np.zeros((len(P), 17))
for i, l in enumerate(D['by']):
    for b, w in l: W[i, b] += w
W = (W / np.maximum(W.sum(1, keepdims=True), 1e-9))[:NB]
tree = KDTree(NB); [tree.insert((p[0], -p[2], p[1]), i) for i, p in enumerate(P[:NB])]; tree.balance(); trunk = [0, 1, 2]
# Looks that share one picture: what each leaves out, which parts hide the face but for the eyes, and its tints.
SETS = {
    'army': ('hero', [(('mask',), False, {}), (('goggles', 'band', 'pack', 'pads', 'padstraps', 'radio', 'patch', 'neck'), True, {'jacket': (0.9, 0.86, 0.74), 'trousers': (0.9, 0.86, 0.74), 'helmet': (0.9, 0.86, 0.74), 'vest': (0.72, 0.72, 0.7), 'pouches': (0.72, 0.72, 0.7), 'hips': (0.72, 0.72, 0.7)})]),
    'front': ('fighter', [(('wrap',), True, {}), (('hood',), False, {'jacket': (0.72, 0.78, 0.74), 'trousers': (1.15, 1.02, 0.84), 'vest': (0.8, 0.78, 0.72), 'pouches': (0.8, 0.78, 0.72)})]),
    'hands': ('hands', [((), False, {})])}
file, LOOKS = SETS[kind]; eye = np.mean([P[v] for g, f in D['faces'] if g == 'helper-l-eye' for v, _ in f], 0)
ONLY = {'skin': [2, 3, 4], 'eyeL': [4], 'eyeR': [4], 'vest': trunk, 'pouches': trunk, 'patch': trunk, 'radio': trunk, 'hips': [0], 'belt': [0], 'buckle': [0], 'pack': [2], 'helmet': [4], 'hard': [4], 'goggles': [4], 'band': [4], 'chin': [4], 'neck': [2, 3, 4], 'mask': [2, 3, 4], 'hood': [2, 3, 4], 'wrap': [4], 'scarf': [2, 3]}
def weigh(co, n):
    near = tree.find_n(co, 14); m = near[0][2]; s = 0.012 if n in ('gloves', 'skin', 'hands', 'mitts', 'hand', 'mitt', 'cuff') else 0.05 if n in ('vest', 'pouches', 'pads', 'padstraps') else 0.03; w = np.zeros(17)
    for _, i, d in near: w += W[i] * math.exp(-((d - m) / s) ** 2)
    if n in ONLY:
        keep = ONLY[n]; q = np.zeros(17)
        if w[keep].sum() < 1e-4: q[keep[-1]] = 1
        else: q[keep] = w[keep]
        w = q
    if n in ('vest', 'pouches', 'patch', 'radio', 'pack'): y = co[2]; t = min(1, max(0, (y - J[1][1] + 0.03) / (J[2][1] - J[1][1] + 0.06))); w[:] = 0; w[1] = 1 - t; w[2] = t
    if n in ('pads', 'padstraps'): s = co[0] > 0; a, b = (11, 12) if s else (14, 15); w[:] = 0; w[a] = 0.45; w[b] = 0.55
    o = np.argsort(-w)[:4]; q = w[o]; return o, q / q.sum()
def gather(ratio, skip, veiled, tint):
    V = {}; col = []; pos = []; nor = []; uv = []; bo = []; we = []; tri = []
    for o in [o for o in bpy.data.objects if o.name.startswith('low_')]:
        n = o.name[4:]
        if n in skip: continue
        shade = [round(255 * min(1, x)) for x in tint.get(n, (1, 1, 1))]; c = o.copy(); c.data = o.data.copy(); C.collection.objects.link(c); k = ratio(n)
        if k < 1: m = c.modifiers.new('d', 'DECIMATE'); m.ratio = k; dg = C.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(c.evaluated_get(dg))
        else: me = c.data
        me.calc_loop_triangles(); ul = me.uv_layers['atlas'].data; cn = me.corner_normals; cache = {}
        for t in me.loop_triangles:
            q = []
            if n == 'skin' and veiled: m = sum((me.vertices[v].co for v in t.vertices), me.vertices[0].co * 0) / 3; hid = abs(m.x) > 0.075 or abs(m.z - eye[1]) > 0.034 or -m.y < eye[2] - 0.06
            else: hid = False
            if hid: continue
            for l in t.loops:
                v = me.loops[l].vertex_index; p = me.vertices[v].co; nn = cn[l].vector; u = ul[l].uv; key = (n, v, round(u.x * 8192), round(u.y * 8192), *(round(x * 24) for x in nn))
                if key not in V:
                    if v not in cache: cache[v] = weigh(p, n)
                    V[key] = len(pos); pos.append((p.x, p.z, -p.y)); nor.append((nn.x, nn.z, -nn.y)); uv.append((u.x, u.y)); bo.append(cache[v][0]); we.append(cache[v][1]); col.append(shade)
                q.append(V[key])
            if len(set(q)) == 3: tri += q
        bpy.data.objects.remove(c)
    if kind == 'hands': # one side is built, the other is its mirror image in the same picture
        k = len(pos); SWAP = {5: 8, 6: 9, 7: 10, 8: 5, 9: 6, 10: 7}; pos += [(-x, y, z) for x, y, z in pos]; nor += [(-x, y, z) for x, y, z in nor]; uv += uv[:]; col += col[:]; bo += [np.array([SWAP.get(int(b), int(b)) for b in l]) for l in bo]; we += we[:]; tri += [k + tri[i + d] for i in range(0, len(tri), 3) for d in (0, 2, 1)]
    return [np.array(x) for x in (pos, nor, uv, bo, we, tri, col)]
def pack(ratio, *look):
    pos, nor, uv, bo, we, tri, col = gather(ratio, *look); lo, hi = pos.min(0), pos.max(0); b = bytearray()
    for i in range(len(pos)):
        w = np.round(we[i] * 255).astype(int); w = np.pad(w, (0, 4 - len(w))); w[0] += 255 - w.sum(); q = np.pad(bo[i], (0, 4 - len(bo[i])))
        b += struct.pack('<3H', *np.round((pos[i] - lo) / (hi - lo) * 65535).astype(int)) + struct.pack('<4b', *np.round(nor[i] / max(1e-6, np.linalg.norm(nor[i])) * 127).astype(int), 0) + struct.pack('<4B', *(int(x) for x in col[i]), 255) + struct.pack('<2h', *np.round(uv[i] * 16384).astype(int)) + struct.pack('<4B', *q.astype(int)) + struct.pack('<4B', *w.astype(int))
    print('corners', len(pos), 'triangles', len(tri) // 3); return {'n': len(pos), 'lo': [round(float(x), 5) for x in lo], 'hi': [round(float(x), 5) for x in hi], 'uvs': 16384, 'v': base64.b64encode(bytes(b)).decode(), 'i': base64.b64encode(tri.astype('<u2').tobytes()).decode()}
rig = {'joints': [[round(x, 4) for x in j] for j in D['joint']], 'ends': D['ends'], 'height': D['height'], 'palms': D['palms']}
FAR = {'skin': 0.16, 'eyeL': 0.25, 'eyeR': 0.25, 'pouches': 0.25, 'hard': 0.12, 'chin': 0.25, 'gloves': 0.2, 'hands': 0.2, 'mitts': 0.2, 'mask': 0.2, 'hood': 0.2, 'wrap': 0.2, 'scarf': 0.22, 'neck': 0.3, 'goggles': 0.35, 'radio': 0.3}
packs = [(pack(lambda n: 1, *l), pack(lambda n: FAR.get(n, 0.24), *l) if kind != 'hands' else None) for l in LOOKS]
N, K, R, A = (np.load(f'{bake}/{k}.npy') for k in ('NORMAL', 'COLOR', 'ROUGH', 'AO')); 
free0 = np.all(np.abs(K - 0.05) < 1e-4, 2); hole = free0 | (K.sum(2) < (0.06 if kind == 'hands' else 0.006))
for _ in range(40): # spots that no ray reached take the colour beside them
    w = (~hole).astype(np.float32); t = np.zeros_like(K); n = np.zeros(K.shape[:2], np.float32)
    for dy, dx in ((0, 1), (0, -1), (1, 0), (-1, 0)): q = np.roll(w, (dy, dx), (0, 1)); t += np.roll(K, (dy, dx), (0, 1)) * q[..., None]; n += q
    g = hole & (n > 0); K[g] = t[g] / n[g][:, None]; hole &= ~g
# Ridges catch the light and creases lose it: read from the slope of the fine relief at two sizes.
def curve(k): nx, ny = N[..., 0], N[..., 1]; return (np.roll(nx, -k, 1) - np.roll(nx, k, 1)) + (np.roll(ny, k, 0) - np.roll(ny, -k, 0))
bend = np.clip(curve(max(1, side // 1024)) * 0.9 + curve(side // 256) * 0.7, -0.45, 0.3); K = K * (1 + bend * (0.45 if kind == 'front' else 1))[..., None]
ao = np.clip(A.mean(2), 0, 1) ** 1.15; c = np.clip(K, 0, 1) * ((0.45 + 0.55 * ao) if kind == 'hands' else (0.18 + 0.82 * ao))[..., None]; s = np.where(c < 0.0031308, c * 12.92, 1.055 * np.clip(c, 1e-6, 1) ** (1 / 2.4) - 0.055)
# An unused corner of the picture is left white, for parts that bring their own colour.
q = side // 128; free = free0; spot = next((y, x) for y in range(0, side - q, q) for x in range(0, side - q, q) if free[y:y + q, x:x + q].all()); s[spot[0]:spot[0] + q, spot[1]:spot[1] + q] = 1; white = [(spot[1] + q / 2) / side, 1 - (spot[0] + q / 2) / side]
out = [{k: {**p, **rig, 'white': white} for k, p in (('near', a), ('far', b)) if p} for a, b in packs]
json.dump(out, open(f'{assets}/models/{file}.json', 'w'), separators=(',', ':'))
rgba = np.dstack([s, np.clip(R.mean(2), 0.05, 1)]); u8 = lambda a: (np.clip(a, 0, 1) * 255 + 0.5).astype(np.uint8); ci = Image.fromarray(u8(rgba), 'RGBA'); ni = Image.fromarray(u8(N), 'RGB')
for d, z in (('textures', side), ('textures/lite', 1024)):
    a, b = ci, ni
    if z != ci.width: a = Image.merge('RGBA', [q.resize((z, z), Image.LANCZOS) for q in ci.split()]); b = ni.resize((z, z), Image.LANCZOS)
    if kind == 'hands' and d != 'textures': b = ni.resize((512, 512), Image.LANCZOS) # phones are short of graphics memory
    a.save(f'{assets}/{d}/{file}_c.webp', quality=88, method=6, exact=True); b.save(f'{assets}/{d}/{file}_n.webp', quality=90, method=6); print(d, os.path.getsize(f'{assets}/{d}/{file}_c.webp') // 1024, os.path.getsize(f'{assets}/{d}/{file}_n.webp') // 1024)
print(os.path.getsize(f'{assets}/models/{file}.json') // 1024, 'KB')
