"""Paints for the detailed figures: cloth, hard gear, skin and eyes, all worked out in space and baked into pictures later."""
import bpy, os, math
import numpy as np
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
def lattice(name):
    """The invented keffiyeh: a diamond net in teal with a small lozenge in each cell and bars, on undyed cotton. ku and kv are metres along the cloth."""
    p = Paint(name, 0.9); ku, kv = p.attr('ku'), p.attr('kv'); M = p.math; cell = lambda x: M('ABSOLUTE', M('SUBTRACT', M('FRACT', M('MULTIPLY', x, 44.0)), 0.5)); a, b = cell(M('ADD', ku, kv)), cell(M('SUBTRACT', ku, kv))
    net = p.ramp(M('MAXIMUM', a, b), 0.39, 0.43); dot = p.ramp(M('ADD', a, b), 0.17, 0.11); bar = M('MULTIPLY', p.ramp(M('FRACT', M('MULTIPLY', kv, 4.1)), 0.86, 0.88), p.ramp(M('SINE', M('MULTIPLY', ku, 420.0)), -0.2, 0.2)); ink = M('MINIMUM', M('ADD', M('MAXIMUM', net, dot), bar), 1.0); ink = M('MULTIPLY', ink, M('ADD', 0.72, M('MULTIPLY', p.noise(60, 3), 0.35)))
    c = p.mix(lin('#cfc4a8'), lin('#b3a688'), p.ramp(p.noise(9, 4), 0.4, 0.7)); c = p.mix(c, lin('#22555a'), ink); th = p.noise(1000, 1); c = p.mix(c, (0, 0, 0), M('MULTIPLY', p.ramp(th, 0.6, 0.35), 0.2)); p.colour(p.dirt(c, 0.25)); p.bump(M('ADD', M('MULTIPLY', th, 0.5), M('MULTIPLY', ink, 0.6)), 0.0006); return p.m
def solid(name, h, rough, dust=0.25, grain=0.0003):
    p = Paint(name, rough); c = lin(h); x = p.mix(c, tuple(min(1, v * 1.7 + 0.01) for v in c), p.ramp(p.noise(40, 5, 0.7), 0.5, 0.8)); p.colour(p.dirt(x, dust)); p.bump(p.noise(700, 2), grain); q = p.math('MULTIPLY', p.noise(30, 4), 0.3); p.rough(p.math('ADD', q, rough - 0.15)); return p.m

def active(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def skin(tex, tone=(0.62, 0.66, 0.70), face=True):
    """A free painted skin (MakeHuman, CC0) with a little weather; a face also has brows and stubble from attributes."""
    p = Paint('skinM', 0.5); im = p.n('ShaderNodeTexImage'); im.image = bpy.data.images.load(os.path.abspath(f'{tex}/middleage_lightskinned_male_diffuse.png')); uv = p.n('ShaderNodeUVMap', uv_map='src'); p.link(uv.outputs[0], im.inputs[0]); c = p.mix(im.outputs[0], tone, 1.0, 'MULTIPLY'); c = p.mix(c, lin('#8a5a48'), p.math('MULTIPLY', p.ramp(p.noise(38, 4), 0.5, 0.75), 0.25))
    hair = p.noise(1500, 1); relief = p.noise(420, 3, 0.7)
    if face: c = p.mix(c, lin('#2c2420'), p.math('MULTIPLY', p.attr('stub'), p.math('ADD', 0.34, p.math('MULTIPLY', p.ramp(hair, 0.45, 0.6), 0.35)))); c = p.mix(c, lin('#1e1712'), p.math('MULTIPLY', p.attr('brow'), 0.92)); relief = p.math('ADD', relief, p.math('MULTIPLY', p.attr('stub'), hair))
    g = p.math('MULTIPLY', p.ramp(p.noise(16, 5, 0.7), 0.52, 0.7), 0.22); p.colour(p.mix(c, lin('#6f6250'), g)); p.bump(relief, 0.0005); p.rough(p.math('ADD', 0.36, p.math('MULTIPLY', p.noise(50, 3), 0.25))); return p.m
def features(sk, D, P, W, J, eyes, beard=1.0):
    """Marks brows and stubble on the finer skin."""
    active(sk); m = sk.modifiers.new('m', 'SUBSURF'); m.levels = 2; bpy.ops.object.modifier_apply(modifier='m')
    co = np.array([v.co for v in sk.data.vertices]); G = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1); eL = eyes[0]; R = abs(eL[0]); x = np.abs(G[:, 0]); st = lambda a, b, v: np.clip((v - a) / (b - a), 0, 1) ** 2 * (3 - 2 * np.clip((v - a) / (b - a), 0, 1)); rng = np.random.default_rng(3)
    mouthY = np.mean([P[v][1] for g, f in D['faces'] if g == 'body' for v, _ in f if W[v, 4] > 0.8 and abs(P[v][0]) < 0.012 and P[v][2] > eL[2] + 0.025 and eL[1] - 0.085 < P[v][1] < eL[1] - 0.062]); front = G[:, 2] > J[4][2] + 0.03
    u = (x - R) / 0.0265; arch = eL[1] + 0.0205 + 0.0045 * np.sin(np.clip(u, -1, 1) * 1.2 + 0.5) - 0.0035 * np.clip(u, 0, 1) ** 2; th = 0.0041 * (1 - 0.55 * np.clip(u, -1, 1)) ; brow = st(1.25, 0.35, np.abs(G[:, 1] - arch) / th) * st(1.1, 0.8, np.abs(u)) * front * (0.75 + 0.25 * np.sin(G[:, 0] * 5200 + G[:, 1] * 2600))
    jawz = st(mouthY + 0.035, mouthY + 0.012, G[:, 1]) * st(J[4][2] - 0.01, J[4][2] + 0.03, G[:, 2]) * st(J[3][1] + 0.03, J[3][1] + 0.05, G[:, 1]); lip = st(1.25, 0.8, np.hypot(G[:, 0] / 0.027, (G[:, 1] - mouthY) / 0.0105)) * front; cheek = 1 - 0.8 * st(0.03, 0.045, x) * st(mouthY - 0.005, mouthY + 0.01, G[:, 1]); stub = beard * jawz * (1 - lip) * cheek
    for n, a in (('brow', brow), ('stub', stub)): q = sk.data.attributes.new(n, 'FLOAT', 'POINT'); q.data.foreach_set('value', a.astype(np.float32))
def eyeM(e, k):
    p = Paint(f'eye{k}', 0.06); a = bpy.data.objects[k]; co = np.array([v.co for v in a.data.vertices]); c0 = np.array([e[0], -e[2], e[1]]); r = np.hypot(co[:, 0] - c0[0], co[:, 2] - c0[2]); r[co[:, 1] > c0[1]] = 1
    q = a.data.attributes.new('r', 'FLOAT', 'POINT'); q.data.foreach_set('value', r.astype(np.float32)); R0 = 0.0062; f = p.attr('r'); iris = p.mix(lin('#4a3220'), lin('#7a5634'), p.ramp(f, 0.0022, 0.005)); c = p.mix(iris, lin('#b9aca0'), p.ramp(f, R0 - 0.0006, R0 + 0.0003)); c = p.mix(c, lin('#140d08'), p.math('MULTIPLY', p.ramp(f, R0 - 0.0016, R0 - 0.0004), p.ramp(f, R0 + 0.0006, R0))); c = p.mix((0.002, 0.002, 0.002), c, p.ramp(f, 0.0022, 0.0027)); p.colour(c); return p.m
