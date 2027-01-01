"""Shared helpers of the dressing stages. Reads the last four arguments: body.json clothed.blend textures_dir out.blend"""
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
def hem(o, times=14):
    """Evens out the free edges of a piece cut along the body's own facets."""
    bm = bmesh.new(); bm.from_mesh(o.data); rim = {v: [e.other_vert(v) for e in v.link_edges if e.is_boundary] for v in bm.verts if v.is_boundary}
    for _ in range(times):
        new = {v: (v.co + sum((q.co for q in l), Vector()) / len(l)) / 2 for v, l in rim.items() if len(l) == 2}
        for v, c in new.items(): v.co = c
        inner = {q for v in rim for e in v.link_edges for q in [e.other_vert(v)] if q not in rim}; soft = {v: sum((e.other_vert(v).co for e in v.link_edges), Vector()) / len(v.link_edges) for v in inner}
        for v, c in soft.items(): v.co = c
    bm.to_mesh(o.data); bm.free(); return o
