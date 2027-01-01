"""Stage 3: paints the detailed figure, makes a light copy of it, and bakes the detail into pictures on the light one.
Usage: python bake.py body.json s2.blend textures_dir side out_dir"""
import bpy, bmesh, json, sys, math, struct, base64, os, time
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree
src, blend, tex, side, out = sys.argv[-5:]; side = int(side); os.makedirs(out, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=blend); C = bpy.context; sc = C.scene
D = json.load(open(src)); P = np.array(D['P']); J = np.array(D['joint']); NB = 13380; W = np.zeros((len(P), 17))
for i, l in enumerate(D['by']):
    for b, w in l: W[i, b] += w
W /= np.maximum(W.sum(1, keepdims=True), 1e-9); eyes = [np.mean([P[v] for g, f in D['faces'] if g == n for v, _ in f], 0) for n in ('helper-l-eye', 'helper-r-eye')]
def active(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); C.view_layer.objects.active = o
lin = lambda h: tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5))
class Paint:
    def __init__(s, name, rough=0.8, metal=0.0):
        s.m = bpy.data.materials.new(name); s.m.use_nodes = True; s.t = s.m.node_tree; s.b = s.t.nodes['Principled BSDF']; s.b.inputs['Roughness'].default_value = rough; s.co = s.n('ShaderNodeNewGeometry').outputs['Position']
    def n(s, k, **v):
        q = s.t.nodes.new(k)
        for a, x in v.items(): setattr(q, a, x)
        return q
    def link(s, a, b): s.t.links.new(a, b)
    def noise(s, scale, detail=3, rough=0.55, stretch=None, dist=0.0):
        q = s.n('ShaderNodeTexNoise'); q.inputs['Scale'].default_value = scale; q.inputs['Detail'].default_value = detail; q.inputs['Roughness'].default_value = rough; q.inputs['Distortion'].default_value = dist; c = s.co
        if stretch: m = s.n('ShaderNodeMapping'); m.inputs['Scale'].default_value = stretch; s.link(c, m.inputs[0]); c = m.outputs[0]
        s.link(c, q.inputs['Vector']); return q.outputs[0]
    def ramp(s, x, a, b):
        q = s.n('ShaderNodeMapRange'); q.interpolation_type = 'SMOOTHSTEP'; q.inputs[1].default_value = a; q.inputs[2].default_value = b; s.link(x, q.inputs[0]); return q.outputs[0]
    def mix(s, a, b, f, mode='MIX'):
        q = s.n('ShaderNodeMix', data_type='RGBA', blend_type=mode)
        for x, i in ((a, 6), (b, 7), (f, 0)):
            if isinstance(x, tuple): q.inputs[i].default_value = (*x, 1)
            elif isinstance(x, (int, float)): q.inputs[i].default_value = x
            else: s.link(x, q.inputs[i])
        return q.outputs[2]
    def math(s, op, a, b=0.0):
        q = s.n('ShaderNodeMath', operation=op)
        for i, x in enumerate((a, b)):
            if isinstance(x, (int, float)): q.inputs[i].default_value = x
            else: s.link(x, q.inputs[i])
        return q.outputs[0]
    def axis(s, k): q = s.n('ShaderNodeSeparateXYZ'); s.link(s.co, q.inputs[0]); return q.outputs[k]
    def attr(s, name): return s.n('ShaderNodeAttribute', attribute_name=name).outputs['Fac']
    def colour(s, c): s.c = c; (s.link(c, s.b.inputs['Base Color']) if not isinstance(c, tuple) else setattr(s.b.inputs['Base Color'], 'default_value', (*c, 1)))
    def rough(s, x): s.link(x, s.b.inputs['Roughness'])
    def bump(s, h, dist, strength=1.0): q = s.n('ShaderNodeBump'); q.inputs['Distance'].default_value = dist; q.inputs['Strength'].default_value = strength; s.link(h, q.inputs['Height']); s.link(q.outputs[0], s.b.inputs['Normal'])
    def dirt(s, c, dust=0.35, low=0.5):
        """Rubbed high edges, darker hollows, and dust that climbs from the ground."""
        geo = s.n('ShaderNodeNewGeometry').outputs['Pointiness']; c = s.mix(c, (0.01, 0.011, 0.01), s.math('MULTIPLY', s.ramp(geo, 0.495, 0.42), 0.5)); c = s.mix(c, (0.36, 0.34, 0.3), s.math('MULTIPLY', s.ramp(geo, 0.515, 0.6), 0.28)); g = s.math('MULTIPLY', s.ramp(s.axis(2), low, 0.0), s.ramp(s.noise(9, 5), 0.35, 0.62)); g = s.math('ADD', g, s.math('MULTIPLY', s.ramp(s.noise(5, 6, 0.65), 0.5, 0.72), 0.5)); return s.mix(c, lin('#8c8068'), s.math('MULTIPLY', g, dust))
def camo(p, a, b, c, d):
    """Blotches of an invented pattern: a base and three tones."""
    x = p.mix(a, b, p.ramp(p.noise(7.5, 2, 0.5, (1, 1, 1.9), 0.6), 0.50, 0.515)); x = p.mix(x, c, p.ramp(p.noise(9.5, 2, 0.5, (1.1, 1.1, 2.1), 0.8), 0.565, 0.58)); return p.mix(x, d, p.ramp(p.noise(17, 2, 0.5, (1, 1, 2.2), 0.6), 0.63, 0.645))
def cloth(name, tones, weave=900, dust=0.4, flat=None):
    p = Paint(name); c = camo(p, *tones) if not flat else p.mix(flat, tuple(x * 0.7 for x in flat), p.ramp(p.noise(14, 4), 0.35, 0.65)); th = p.noise(weave, 1, 0.5); c = p.mix(c, (0, 0, 0), p.math('MULTIPLY', p.ramp(th, 0.6, 0.35), 0.22)); c = p.mix(c, (0.6, 0.6, 0.57), p.math('MULTIPLY', p.ramp(p.noise(6, 4), 0.52, 0.75), 0.07)); p.colour(p.dirt(c, dust)); p.bump(p.math('ADD', p.math('MULTIPLY', th, 0.5), p.noise(120, 3, 0.6)), 0.0006); p.rough(p.ramp(p.noise(20, 3), -1.5, 0.9)); return p.m
T = [lin(h) for h in ('#86867e', '#65675f', '#43463f', '#262824')]
uni = cloth('uni', T); vestM = cloth('vestM', None, 700, 0.3, lin('#4a4a41')); web = cloth('web', None, 1400, 0.3, lin('#57574c')); packM = cloth('packM', [lin('#67675d'), lin('#505148'), lin('#3a3c34'), lin('#272924')], 650, 0.35); gait = cloth('gait', None, 500, 0.15, lin('#55554a')); cover = cloth('cover', T, 800, 0.25); glove = cloth('glove', None, 800, 0.45, lin('#2b2c2b'))
def solid(name, h, rough, dust=0.25, grain=0.0003):
    p = Paint(name, rough); c = lin(h); x = p.mix(c, tuple(min(1, v * 1.7 + 0.01) for v in c), p.ramp(p.noise(40, 5, 0.7), 0.5, 0.8)); p.colour(p.dirt(x, dust)); p.bump(p.noise(700, 2), grain); q = p.math('MULTIPLY', p.noise(30, 4), 0.3); p.rough(p.math('ADD', q, rough - 0.15)); return p.m
plastic = solid('plastic', '#202426', 0.5); boot = solid('boot', '#3a3128', 0.62, 0.6, 0.0006); soleM = solid('sole', '#191817', 0.85, 0.7); rubber = solid('rubber', '#1c1f20', 0.7); radioM = solid('radioM', '#15181a', 0.45); lace = solid('lace', '#26221d', 0.9, 0.4); orange = solid('orange', '#b0602c', 0.85, 0.3); metal = solid('metal', '#3a3d3e', 0.38, 0.15); lens = solid('lensM', '#1d140c', 0.1, 0.06, 0.0)
# ---- skin: a free painted skin, with brows, stubble and a little weather on top
sk = bpy.data.objects['skin']; active(sk); m = sk.modifiers.new('m', 'SUBSURF'); m.levels = 2; bpy.ops.object.modifier_apply(modifier='m')
co = np.array([v.co for v in sk.data.vertices]); G = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1); eL = eyes[0]; R = abs(eL[0]); x = np.abs(G[:, 0]); st = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((v - a) / (b - a), 0, 1)); rng = np.random.default_rng(3)
mouthY = np.mean([P[v][1] for g, f in D['faces'] if g == 'body' for v, _ in f if W[v, 4] > 0.8 and abs(P[v][0]) < 0.012 and P[v][2] > eL[2] + 0.025 and eL[1] - 0.085 < P[v][1] < eL[1] - 0.062]); front = G[:, 2] > J[4][2] + 0.03
u = (x - R) / 0.0265; arch = eL[1] + 0.0205 + 0.0045 * np.sin(np.clip(u, -1, 1) * 1.2 + 0.5) - 0.0035 * np.clip(u, 0, 1) ** 2; th = 0.0041 * (1 - 0.55 * np.clip(u, -1, 1)) ; brow = st(1.25, 0.35, np.abs(G[:, 1] - arch) / th) * st(1.1, 0.8, np.abs(u)) * front * (0.75 + 0.25 * np.sin(G[:, 0] * 5200 + G[:, 1] * 2600))
jawz = st(mouthY + 0.035, mouthY + 0.012, G[:, 1]) * st(J[4][2] - 0.01, J[4][2] + 0.03, G[:, 2]) * st(J[3][1] + 0.03, J[3][1] + 0.05, G[:, 1]); lip = st(1.25, 0.8, np.hypot(G[:, 0] / 0.027, (G[:, 1] - mouthY) / 0.0105)) * front; cheek = 1 - 0.8 * st(0.03, 0.045, x) * st(mouthY - 0.005, mouthY + 0.01, G[:, 1]); stub = jawz * (1 - lip) * cheek
for n, a in (('brow', brow), ('stub', stub)): q = sk.data.attributes.new(n, 'FLOAT', 'POINT'); q.data.foreach_set('value', a.astype(np.float32))
p = Paint('skinM', 0.5); im = p.n('ShaderNodeTexImage'); im.image = bpy.data.images.load(os.path.abspath(f'{tex}/middleage_lightskinned_male_diffuse.png')); uv = p.n('ShaderNodeUVMap', uv_map='src'); p.link(uv.outputs[0], im.inputs[0]); c = p.mix(im.outputs[0], (0.62, 0.66, 0.70), 1.0, 'MULTIPLY'); c = p.mix(c, lin('#8a5a48'), p.math('MULTIPLY', p.ramp(p.noise(38, 4), 0.5, 0.75), 0.25)); hair = p.noise(1500, 1); c = p.mix(c, lin('#2c2420'), p.math('MULTIPLY', p.attr('stub'), p.math('ADD', 0.34, p.math('MULTIPLY', p.ramp(hair, 0.45, 0.6), 0.35)))); c = p.mix(c, lin('#1e1712'), p.math('MULTIPLY', p.attr('brow'), 0.92)); g = p.math('MULTIPLY', p.ramp(p.noise(16, 5, 0.7), 0.52, 0.7), 0.22); p.colour(p.mix(c, lin('#6f6250'), g)); p.bump(p.math('ADD', p.noise(420, 3, 0.7), p.math('MULTIPLY', p.attr('stub'), hair)), 0.0005); p.rough(p.math('ADD', 0.36, p.math('MULTIPLY', p.noise(50, 3), 0.25))); skinM = p.m
def eyeM(e, k):
    p = Paint(f'eye{k}', 0.06); a = bpy.data.objects[k]; co = np.array([v.co for v in a.data.vertices]); c0 = np.array([e[0], -e[2], e[1]]); r = np.hypot(co[:, 0] - c0[0], co[:, 2] - c0[2]); r[co[:, 1] > c0[1]] = 1
    q = a.data.attributes.new('r', 'FLOAT', 'POINT'); q.data.foreach_set('value', r.astype(np.float32)); R0 = 0.0062; f = p.attr('r'); iris = p.mix(lin('#4a3220'), lin('#7a5634'), p.ramp(f, 0.0022, 0.005)); c = p.mix(iris, lin('#b9aca0'), p.ramp(f, R0 - 0.0006, R0 + 0.0003)); c = p.mix(c, lin('#140d08'), p.math('MULTIPLY', p.ramp(f, R0 - 0.0016, R0 - 0.0004), p.ramp(f, R0 + 0.0006, R0))); c = p.mix((0.002, 0.002, 0.002), c, p.ramp(f, 0.0022, 0.0027)); p.colour(c); return p.m
# high object(s) -> (paint, light triangles, share of the picture, bones it may follow)
eL_, eR_ = eyeM(eyes[0], 'eyeL'), eyeM(eyes[1], 'eyeR'); trunk = [0, 1, 2]
PARTS = {
    'skin': ({'skin': skinM}, 3000, 2.1, [2, 3, 4]), 'eyeL': ({'eyeL': eL_}, 130, 2.2, [4]), 'eyeR': ({'eyeR': eR_}, 130, 2.2, [4]), 'jacket': ({'jacket': uni}, 2700, 1.0, None), 'trousers': ({'trousers': uni}, 1900, 0.95, None),
    'vest': ({'vest': vestM, 'webbing': web}, 1300, 1.15, trunk), 'pouches': ({'pouches': vestM}, 1300, 1.1, trunk), 'patch': ({'patch': orange}, 120, 1.2, trunk), 'radio': ({'radio': radioM}, 190, 1.2, trunk), 'hips': ({'hips': vestM}, 260, 1.0, [0]), 'belt': ({'belt': web}, 190, 1.0, [0]), 'buckle': ({'buckle': metal}, 90, 1.0, [0]),
    'pack': ({'pack': packM}, 480, 0.95, [2]), 'helmet': ({'helmet': cover}, 560, 1.35, [4]), 'hard': ({'hard': plastic}, 460, 1.3, [4]), 'goggles': ({'goggles': rubber, 'lens': lens}, 300, 1.5, [4]), 'band': ({'band': web}, 110, 1.2, [4]), 'chin': ({'chin': web}, 200, 1.2, [4]), 'neck': ({'neck': gait}, 420, 1.1, [2, 3, 4]),
    'gloves': ({'gloves': glove}, 1250, 1.1, None), 'boots': ({'boots': boot, 'soles': soleM, 'laces': lace}, 1000, 1.05, None), 'pads': ({'pads': plastic}, 200, 1.0, None), 'padstraps': ({'padstraps': web}, 120, 0.9, None)}
O = bpy.data.objects
for hs, *_ in PARTS.values():
    for h, mt in hs.items(): O[h].data.materials.clear(); O[h].data.materials.append(mt); [setattr(q, 'material_index', 0) for q in O[h].data.polygons]
if 'paint' in os.environ: bpy.ops.wm.save_as_mainfile(filepath=out + '/painted.blend')
# ---- light copies
lows = []
for n, (hs, tris, share, _) in PARTS.items():
    h = O[next(iter(hs))]; o = h.copy(); o.data = h.data.copy(); o.name = 'low_' + n; C.collection.objects.link(o)
    if n == 'boots': # the sole is one piece with the upper here
        s = O['soles'].copy(); s.data = s.data.copy(); C.collection.objects.link(s); active(o); s.select_set(True); bpy.ops.object.join(); m = o.modifiers.new('m', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = 0.006; bpy.ops.object.modifier_apply(modifier='m')
    active(o); m = o.modifiers.new('t', 'TRIANGULATE'); bpy.ops.object.modifier_apply(modifier='t'); k = len(o.data.polygons)
    if k > tris: m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / k; m.use_symmetry = n in ('helmet',); m.symmetry_axis = 'X'; bpy.ops.object.modifier_apply(modifier='d'); m = o.modifiers.new('t', 'TRIANGULATE'); bpy.ops.object.modifier_apply(modifier='t')
    o.data.materials.clear(); o.data.shade_smooth()
    for l in list(o.data.uv_layers):
        if l.name != 'src' or n not in ('skin',): o.data.uv_layers.remove(l)
    if n in ('skin',): o.data.uv_layers['src'].name = 'atlas'
    else: o.data.uv_layers.new(name='atlas'); o.data.uv_layers.active = o.data.uv_layers['atlas']; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=0.0); bpy.ops.object.mode_set(mode='OBJECT')
    # Even scale: metres, times this part's share.
    uvl = o.data.uv_layers['atlas'].data; A = U = 0
    for f in o.data.polygons: a, b, c = (uvl[i].uv for i in f.loop_indices); U += abs((b - a).cross(c - a)) / 2; A += f.area
    k = math.sqrt(A / max(U, 1e-9)) * share
    for l in uvl: l.uv = l.uv * k
    lows.append(o); print(n, len(o.data.polygons), flush=True)
bpy.ops.object.select_all(action='DESELECT')
for o in lows: o.select_set(True)
C.view_layer.objects.active = lows[0]; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=0.0022, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
# ---- baking
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.render.bake.use_selected_to_active = True; sc.render.bake.use_clear = False; sc.render.bake.margin = max(4, side // 170); sc.render.bake.margin_type = 'EXTEND'; sc.cycles.use_denoising = False
IM = {}
for k, bg in (('NORMAL', (0.5, 0.5, 1)), ('COLOR', (0.05, 0.05, 0.05)), ('ROUGH', (0.8, 0.8, 0.8)), ('AO', (1, 1, 1))):
    im = bpy.data.images.new(k, side, side, float_buffer=True, is_data=k != 'COLOR'); im.pixels.foreach_set(np.tile(np.array([*bg, 1], np.float32), side * side)); IM[k] = im
REACH = {'pouches': 0.016, 'jacket': 0.02, 'trousers': 0.02, 'vest': 0.018, 'goggles': 0.014, 'boots': 0.016, 'skin': 0.008, 'gloves': 0.008, 'neck': 0.012, 'eyeL': 0.002, 'eyeR': 0.002, 'chin': 0.004, 'band': 0.006, 'patch': 0.004, 'radio': 0.008}
for o in lows: o.hide_render = True
t0 = time.time()
for o, (n, (hs, *_)) in zip(lows, PARTS.items()):
    mt = bpy.data.materials.new('t'); mt.use_nodes = True; node = mt.node_tree.nodes.new('ShaderNodeTexImage'); mt.node_tree.nodes.active = node; o.data.materials.append(mt); o.hide_render = False; r = REACH.get(n, 0.012)
    for k in IM:
        node.image = IM[k]; bpy.ops.object.select_all(action='DESELECT'); [O[h].select_set(True) for h in hs]; o.select_set(True); C.view_layer.objects.active = o; sc.cycles.samples = {'NORMAL': 4, 'COLOR': 6, 'ROUGH': 4, 'AO': 48}[k]; sc.world = None if k != 'AO' else sc.world
        bpy.ops.object.bake(type={'COLOR': 'DIFFUSE', 'ROUGH': 'ROUGHNESS'}.get(k, k), pass_filter={'COLOR'} if k == 'COLOR' else set(), cage_extrusion=r, max_ray_distance=r * 2.2, use_selected_to_active=True, margin=sc.render.bake.margin, use_clear=False)
    o.hide_render = True; print(n, round(time.time() - t0), flush=True)
px = {}
for k, im in IM.items(): a = np.zeros(side * side * 4, np.float32); im.pixels.foreach_get(a); px[k] = a.reshape(side, side, 4)[::-1, :, :3]; np.save(f'{out}/{k}.npy', px[k])
bpy.ops.wm.save_as_mainfile(filepath=out + '/low.blend')
