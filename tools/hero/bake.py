"""Stage 3: paints the detailed figure, makes a light copy of it, and bakes the detail into pictures on the light one.
Usage: python bake.py body.json s2.blend textures_dir side out_dir kind, where kind is army, front or hands"""
import bpy, bmesh, json, sys, math, struct, base64, os, time
import numpy as np
from mathutils import Vector
from mathutils.kdtree import KDTree
src, blend, tex, side, out, kind = sys.argv[-6:]; side = int(side); os.makedirs(out, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=blend); C = bpy.context; sc = C.scene
D = json.load(open(src)); P = np.array(D['P']); J = np.array(D['joint']); NB = 13380; W = np.zeros((len(P), 17))
for i, l in enumerate(D['by']):
    for b, w in l: W[i, b] += w
W /= np.maximum(W.sum(1, keepdims=True), 1e-9); eyes = [np.mean([P[v] for g, f in D['faces'] if g == n for v, _ in f], 0) for n in ('helper-l-eye', 'helper-r-eye')]
def active(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); C.view_layer.objects.active = o
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from paint import *
if kind == 'army':
    T = [lin(h) for h in ('#86867e', '#65675f', '#43463f', '#262824')]
    uni = cloth('uni', T); vestM = cloth('vestM', None, 700, 0.3, lin('#4a4a41')); web = cloth('web', None, 1400, 0.3, lin('#57574c')); packM = cloth('packM', [lin('#67675d'), lin('#505148'), lin('#3a3c34'), lin('#272924')], 650, 0.35); gait = cloth('gait', None, 500, 0.15, lin('#55554a')); cover = cloth('cover', T, 800, 0.25); glove = cloth('glove', None, 800, 0.45, lin('#2b2c2b'))
    plastic = solid('plastic', '#202426', 0.5); boot = solid('boot', '#3a3128', 0.62, 0.6, 0.0006); soleM = solid('sole', '#191817', 0.85, 0.7); rubber = solid('rubber', '#1c1f20', 0.7); radioM = solid('radioM', '#15181a', 0.45); lace = solid('lace', '#26221d', 0.9, 0.4); orange = solid('orange', '#b0602c', 0.85, 0.3); metal = solid('metal', '#3a3d3e', 0.38, 0.15); lens = solid('lensM', '#1d140c', 0.1, 0.06, 0.0)
    # high object(s) -> (paint, light triangles, share of the picture, bones it may follow)
    maskM = cloth('maskM', None, 600, 0.15, lin('#3b3d38'))
    features(bpy.data.objects['skin'], D, P, W, J, eyes); skinM = skin(tex)
    eL_, eR_ = eyeM(eyes[0], 'eyeL'), eyeM(eyes[1], 'eyeR'); trunk = [0, 1, 2]
    PARTS = {
        'skin': ({'skin': skinM}, 3000, 2.1, [2, 3, 4]), 'eyeL': ({'eyeL': eL_}, 130, 2.2, [4]), 'eyeR': ({'eyeR': eR_}, 130, 2.2, [4]), 'jacket': ({'jacket': uni}, 2700, 1.0, None), 'trousers': ({'trousers': uni}, 1900, 0.95, None),
        'vest': ({'vest': vestM, 'webbing': web}, 1300, 1.15, trunk), 'pouches': ({'pouches': vestM}, 1300, 1.1, trunk), 'patch': ({'patch': orange}, 120, 1.2, trunk), 'radio': ({'radio': radioM}, 190, 1.2, trunk), 'hips': ({'hips': vestM}, 260, 1.0, [0]), 'belt': ({'belt': web}, 190, 1.0, [0]), 'buckle': ({'buckle': metal}, 90, 1.0, [0]),
        'pack': ({'pack': packM}, 480, 0.95, [2]), 'helmet': ({'helmet': cover}, 560, 1.35, [4]), 'hard': ({'hard': plastic}, 460, 1.3, [4]), 'goggles': ({'goggles': rubber, 'lens': lens}, 300, 1.5, [4]), 'band': ({'band': web}, 110, 1.2, [4]), 'chin': ({'chin': web}, 200, 1.2, [4]), 'mask': ({'mask': maskM}, 900, 1.1, [2, 3, 4]), 'neck': ({'neck': gait}, 420, 1.1, [2, 3, 4]),
        'gloves': ({'gloves': glove}, 1250, 1.1, None), 'boots': ({'boots': boot, 'soles': soleM, 'laces': lace}, 1000, 1.05, None), 'pads': ({'pads': plastic}, 200, 1.0, None), 'padstraps': ({'padstraps': web}, 120, 0.9, None)}
elif kind == 'front':
    jac = cloth('jac', None, 620, 0.55, lin('#6b5d47')); tro = cloth('tro', None, 560, 0.6, lin('#4d4b42')); rig = cloth('rig', None, 800, 0.4, lin('#4a4331')); web = cloth('web', None, 1400, 0.35, lin('#5a5140')); mitt = cloth('mitt', None, 700, 0.5, lin('#35332d'))
    boot = solid('boot', '#4a3826', 0.66, 0.75, 0.0007); soleM = solid('sole', '#1d1a17', 0.85, 0.7); lace = solid('lace', '#3a3024', 0.9, 0.4); metal = solid('metal', '#3a3d3e', 0.38, 0.15); weave = lattice('weave')
    features(bpy.data.objects['skin'], D, P, W, J, eyes, 1.5); skinM = skin(tex, (0.50, 0.49, 0.47)); bare = skin(tex, (0.50, 0.49, 0.47), False); eL_, eR_ = eyeM(eyes[0], 'eyeL'), eyeM(eyes[1], 'eyeR'); trunk = [0, 1, 2]
    PARTS = {
        'skin': ({'skin': skinM}, 2600, 2.0, [2, 3, 4]), 'eyeL': ({'eyeL': eL_}, 130, 2.2, [4]), 'eyeR': ({'eyeR': eR_}, 130, 2.2, [4]), 'jacket': ({'jacket': jac}, 2700, 0.85, None), 'trousers': ({'trousers': tro}, 1900, 0.8, None),
        'vest': ({'vest': rig, 'webbing': web}, 900, 1.0, trunk), 'pouches': ({'pouches': rig}, 1100, 1.05, trunk), 'belt': ({'belt': web}, 190, 1.0, [0]), 'buckle': ({'buckle': metal}, 90, 1.0, [0]), 'hips': ({'hips': rig}, 260, 0.9, [0]),
        'hood': ({'hood': weave}, 1500, 1.6, [2, 3, 4]), 'wrap': ({'wrap': weave}, 1100, 1.5, [4]), 'scarf': ({'scarf': weave}, 1600, 1.45, [2, 3]), 'hands': ({'hands': bare}, 1250, 1.1, None), 'mitts': ({'mitts': mitt}, 500, 1.0, None), 'boots': ({'boots': boot, 'soles': soleM, 'laces': lace}, 1000, 1.0, None)}
else:
    sleeve = cloth('sleeve', None, 620, 0.35, lin('#6b5d47')); mitt = cloth('mitt', None, 420, 0.3, lin('#7b7360')); strap = cloth('strap', None, 1300, 0.3, lin('#3f3b31'))
    PARTS = {'hand': ({'hand': skin(tex, (0.52, 0.51, 0.49), False)}, 3000, 1.7, None), 'mitt': ({'mitt': mitt}, 1500, 1.5, None), 'cuff': ({'cuff': strap}, 260, 1.4, None), 'sleeve': ({'sleeve': sleeve}, 1900, 0.72, None)}
O = bpy.data.objects
for hs, *_ in PARTS.values():
    for h, mt in hs.items(): O[h].data.materials.clear(); O[h].data.materials.append(mt); [setattr(q, 'material_index', 0) for q in O[h].data.polygons]
if 'paint' in os.environ: bpy.ops.wm.save_as_mainfile(filepath=out + '/painted.blend')
# ---- light copies
KEEP = ('skin',) # these use the layout of the painted skin
lows = []
for n, (hs, tris, share, _) in PARTS.items():
    h = O[next(iter(hs))]; o = h.copy(); o.data = h.data.copy(); o.name = 'low_' + n; C.collection.objects.link(o)
    if n == 'boots': # the sole is one piece with the upper here
        s = O['soles'].copy(); s.data = s.data.copy(); C.collection.objects.link(s); active(o); s.select_set(True); bpy.ops.object.join(); m = o.modifiers.new('m', 'REMESH'); m.mode = 'VOXEL'; m.voxel_size = 0.006; bpy.ops.object.modifier_apply(modifier='m')
    active(o); m = o.modifiers.new('t', 'TRIANGULATE'); bpy.ops.object.modifier_apply(modifier='t'); k = len(o.data.polygons)
    if k > tris: m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / k; m.use_symmetry = n in ('helmet',); m.symmetry_axis = 'X'; bpy.ops.object.modifier_apply(modifier='d'); m = o.modifiers.new('t', 'TRIANGULATE'); bpy.ops.object.modifier_apply(modifier='t')
    o.data.materials.clear(); o.data.shade_smooth()
    for l in list(o.data.uv_layers):
        if l.name != 'src' or n not in KEEP: o.data.uv_layers.remove(l)
    if n in KEEP: o.data.uv_layers['src'].name = 'atlas'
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
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.render.bake.use_selected_to_active = True; sc.render.bake.use_clear = False; sc.render.bake.margin = max(1, side // 1024) # islands sit close: a wider edge would paint over the neighbours; sc.render.bake.margin_type = 'EXTEND'; sc.cycles.use_denoising = False
IM = {}
for k, bg in (('NORMAL', (0.5, 0.5, 1)), ('COLOR', (0.05, 0.05, 0.05)), ('ROUGH', (0.8, 0.8, 0.8)), ('AO', (1, 1, 1))):
    im = bpy.data.images.new(k, side, side, float_buffer=True, is_data=k != 'COLOR'); im.pixels.foreach_set(np.tile(np.array([*bg, 1], np.float32), side * side)); IM[k] = im
REACH = {'pouches': 0.016, 'mask': 0.008, 'hood': 0.016, 'wrap': 0.016, 'scarf': 0.016, 'hands': 0.008, 'mitts': 0.006, 'hand': 0.005, 'mitt': 0.005, 'cuff': 0.006, 'sleeve': 0.016, 'jacket': 0.02, 'trousers': 0.02, 'vest': 0.018, 'goggles': 0.014, 'boots': 0.016, 'skin': 0.008, 'gloves': 0.008, 'neck': 0.012, 'eyeL': 0.002, 'eyeR': 0.002, 'chin': 0.004, 'band': 0.006, 'patch': 0.004, 'radio': 0.008}
for o in lows: o.hide_render = True
t0 = time.time()
for o, (n, (hs, *_)) in zip(lows, PARTS.items()):
    for h in ('mask', 'hood', 'wrap'): # worn by one look only: no shade from them on the rest
        if h in O: O[h].hide_render = h not in hs
    if 'goggles' in O: O['goggles'].hide_render = O['lens'].hide_render = n == 'mask'
    mt = bpy.data.materials.new('t'); mt.use_nodes = True; node = mt.node_tree.nodes.new('ShaderNodeTexImage'); mt.node_tree.nodes.active = node; o.data.materials.append(mt); o.hide_render = False; r = REACH.get(n, 0.012)
    for k in IM:
        node.image = IM[k]; bpy.ops.object.select_all(action='DESELECT'); [O[h].select_set(True) for h in hs]; o.select_set(True); C.view_layer.objects.active = o; sc.cycles.samples = {'NORMAL': 4, 'COLOR': 6, 'ROUGH': 4, 'AO': 48}[k]; sc.world = None if k != 'AO' else sc.world
        bpy.ops.object.bake(type={'COLOR': 'DIFFUSE', 'ROUGH': 'ROUGHNESS'}.get(k, k), pass_filter={'COLOR'} if k == 'COLOR' else set(), cage_extrusion=r, max_ray_distance=r * 2.2, use_selected_to_active=True, margin=sc.render.bake.margin, use_clear=False)
    o.hide_render = True; print(n, round(time.time() - t0), flush=True)
px = {}
for k, im in IM.items(): a = np.zeros(side * side * 4, np.float32); im.pixels.foreach_get(a); px[k] = a.reshape(side, side, 4)[::-1, :, :3]; np.save(f'{out}/{k}.npy', px[k])
bpy.ops.wm.save_as_mainfile(filepath=out + '/low.blend')
