"""Spec 5D add-on 4, route A: rebuild the coupe's lamp zone around lamp kit v2. Only the lamp zone changes.

  blender -b --factory-startup -P frontend/scripts/model/reshape_coupe_lamps.py -- <in coupe.glb> <out .glb> [--report r.json]

(run from v3/; the output is then compressed with gltf-transform, see scripts/build-hero.sh). Blender's axes: +X the
car's forward axis, +Y the viewer's right when facing the car, +Z up. In the front projection (y, z):
  1. each lamp's outline (public/intro/lamp/lamp-outline.json, traced from the kit's masks by lamp_outline.py) is
     rotated so its brow tilts BROW_TILT (outer end up), scaled to LAMP_SHARE of the body's width, its outer end
     OUTER_GAP of the width in from the side, its centre at CENTRE_Z;
  2. the brow: the body within BROW_REACH above the outline's top edge is pushed forward by BROW_PUSH, with a smooth
     falloff, so the edge shades the lamp;
  3. the old lamp parts go; the old lens stays as body panel (it fills what is left of the old opening, flush with
     the panels round it). The opening itself is cut at load time (imageLamps.js discards the body inside the
     outline, in front of the back plane): a boolean on these open panels deleted the bonnet;
  4. the recess: walls from the cut edge back RECESS deep to a back plane, smoked chrome (lamp_bowl_*), and the back
     plane itself carrying the lamp image (lamp_face_*: UVs 0..1 across the outline's box, each side its own image);
  5. the rim: a RIM-radius tube along the cut edge in the body paint (lamp_rim_*), the shut-line's highlight;
  6. the glass: a lens following the opening, GLASS_BACK behind the rim (lamp_glass_*).
"""
import bpy
import bmesh
import json
import math
import sys
from pathlib import Path
from mathutils import Vector
from mathutils.bvhtree import BVHTree

ARGS = sys.argv[sys.argv.index('--') + 1:]
SRC, OUT = ARGS[0], ARGS[1]
REPORT = ARGS[ARGS.index('--report') + 1] if '--report' in ARGS else None
OUTLINE = Path(__file__).resolve().parents[2] / 'public' / 'intro' / 'lamp' / 'lamp-outline.json'

# ---- add-on 4 section 0, on this coupe (Krish: the outer end near the side; the middle size, the bonnet blended)
LAMP_SHARE = 0.20          # each lamp's width / the body's width
OUTER_GAP = 0.025          # the outer end's gap from the side / the body's width
CENTRE_Z_SHARE = 0.59      # the lamp's centre, down the front from the roof (0) to the bumper's bottom (1)
BROW_TILT = 15.0           # degrees, the top edge sloping down toward the centre line
BROW_REACH, BROW_PUSH = 0.08, 0.015
RECESS, RIM, GLASS_BACK = 0.06, 0.003, 0.004

PANELS = ('body_front-bumper', 'body_hood', 'body_side-fender')
LAMP_PART = 'light_front_'


def log(*a): print('[reshape]', *a, flush=True)


bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=SRC)
dg = bpy.context.evaluated_depsgraph_get()
meshes = [o for o in bpy.data.objects if o.type == 'MESH']


def world_box(objs):
    pts = [o.matrix_world @ Vector(c) for o in objs for c in o.bound_box]
    return Vector([min(p[i] for p in pts) for i in range(3)]), Vector([max(p[i] for p in pts) for i in range(3)])


panels = [o for o in meshes if o.name.startswith(PANELS)]
lo, hi = world_box(panels)
BODY_W = hi.y - lo.y                                   # the wings' outer faces (the mirrors excluded)
ROOF = world_box(meshes)[1].z
bumper = next(o for o in panels if o.name.startswith('body_front-bumper'))
BUMPER_BOTTOM = world_box([bumper])[0].z
log(f'body width {BODY_W:.3f} m, roof {ROOF:.3f}, bumper bottom {BUMPER_BOTTOM:.3f}')

outlines = json.loads(OUTLINE.read_text())


def brow_tilt(pts):
    """The top edge's tilt (deg, + rising outboard) from the outline's upper points, in the image's own frame."""
    top = [p for p in pts if p[1] < 0.45 and 0.15 < p[0] < 0.85]
    n = len(top)
    mx = sum(p[0] for p in top) / n; my = sum(p[1] for p in top) / n
    k = sum((p[0] - mx) * (p[1] - my) for p in top) / sum((p[0] - mx) ** 2 for p in top)
    return k


def place(side):
    """side 'right' (+y) or 'left' (-y): the outline in world (y, z), and each point's (u, v) on the image box."""
    O = outlines[side]
    (x0, y0, x1, y1) = O['box']
    bw, bh = x1 - x0, y1 - y0
    # in image px, centred on the box, y up
    P = [((u - 0.5) * bw, (0.5 - v) * bh) for u, v in O['points']]
    sgn = 1 if side == 'right' else -1                 # the right image's outer end is its right (+y), the left's its left
    # the image's own brow tilt (rising outboard), then turned to BROW_TILT
    k = brow_tilt([(u if side == 'right' else 1 - u, v) for u, v in O['points']])
    own = math.degrees(math.atan(-k * bh / bw))
    a = math.radians(BROW_TILT - own) * sgn
    c, s = math.cos(a), math.sin(a)
    P = [(x * c - y * s, x * s + y * c) for x, y in P]
    w = max(p[0] for p in P) - min(p[0] for p in P)
    scale = LAMP_SHARE * BODY_W / w
    P = [(x * scale, y * scale) for x, y in P]
    outer = sgn * (BODY_W / 2 - OUTER_GAP * BODY_W)
    shift_y = outer - (max(p[0] for p in P) if sgn > 0 else min(p[0] for p in P))
    cz = ROOF - CENTRE_Z_SHARE * (ROOF - BUMPER_BOTTOM)
    mid = (max(p[1] for p in P) + min(p[1] for p in P)) / 2
    world = [(x + shift_y, y - mid + cz) for x, y in P]
    log(f'{side}: own brow {own:.1f} deg -> {BROW_TILT} deg, {w * scale:.3f} m wide x '
        f'{max(p[1] for p in P) - min(p[1] for p in P):.3f} m, y {min(p[0] for p in world):.3f}..{max(p[0] for p in world):.3f}, centre z {cz:.3f}')
    return world, O['points']


def top_at(poly, y):
    """The outline's top (max z) at lateral y, or None outside it."""
    zs = []
    for i in range(len(poly)):
        (ya, za), (yb, zb) = poly[i], poly[(i + 1) % len(poly)]
        if (ya - y) * (yb - y) <= 0 and ya != yb:
            zs.append(za + (zb - za) * (y - ya) / (yb - ya))
    return max(zs) if zs else None


placed = {side: place(side) for side in ('left', 'right')}

# ---- 2. the brow: the body above each lamp's top edge pushed forward, smoothly
def smooth(t): t = max(0.0, min(1.0, t)); return t * t * (3 - 2 * t)


moved = 0
for o in panels:
    M, Mi = o.matrix_world, o.matrix_world.inverted()
    for v in o.data.vertices:
        p = M @ v.co
        push = 0.0
        for poly, _ in placed.values():
            ys = [q[0] for q in poly]
            if not (min(ys) - 0.03 <= p.y <= max(ys) + 0.03): continue
            t = top_at(poly, min(max(p.y, min(ys) + 1e-4), max(ys) - 1e-4))
            if t is None: continue
            d = p.z - t
            if -0.01 <= d <= BROW_REACH:
                ends = smooth((p.y - min(ys) + 0.03) / 0.06) * smooth((max(ys) + 0.03 - p.y) / 0.06)
                push = max(push, BROW_PUSH * (1 - smooth(d / BROW_REACH)) * ends)
        if push > 0:
            p.x += push
            v.co = Mi @ p
            moved += 1
    o.data.update()
log(f'brow: {moved} vertices pushed forward')

# ---- 3. the old lamp parts go, the old lens stays as body panel
body_mat = bpy.data.materials.get('car-body') or next(m for m in bpy.data.materials if m.name.startswith('car-body'))
fillers = []
for o in list(meshes):
    if not o.name.startswith(LAMP_PART): continue
    if o.name.endswith('_1'):
        o.name = 'body_lamp-filler.' + ('l' if 'front_l' in o.name else 'r')
        o.data.materials.clear(); o.data.materials.append(body_mat)
        fillers.append(o)
    else:
        bpy.data.objects.remove(o, do_unlink=True)
cut_targets = panels + fillers        # (the surfaces the opening goes through)
dg = bpy.context.evaluated_depsgraph_get()
trees = [(o, BVHTree.FromObject(o, dg), o.matrix_world.copy()) for o in cut_targets]


def front_hit(y, z):
    """The frontmost body surface along the forward axis at (y, z): its x, or None."""
    best = None
    for o, tree, M in trees:
        Mi = M.inverted()
        org, end = Mi @ Vector((5.0, y, z)), Mi @ Vector((-5.0, y, z))
        hit = tree.ray_cast(org, (end - org).normalized(), (end - org).length)
        if hit[0] is not None:
            x = (M @ hit[0]).x
            best = x if best is None else max(best, x)
    return best


def new_object(name, bm, mat, parent):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    for f in me.polygons: f.use_smooth = True
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if parent is not None:
        ob.parent = parent
        ob.matrix_parent_inverse = parent.matrix_world.inverted()
    return ob


def material(name, rgb, metal, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*rgb, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    return m


bowl_mat = material('lamp-bowl', (0.035, 0.037, 0.042), 0.9, 0.35)
face_mat = material('lamp-face', (0.05, 0.05, 0.05), 0.0, 0.5)
glass_mat = material('lamp-glass', (0.0, 0.0, 0.0), 0.0, 0.03)
parent = bumper.parent
report = {'body_width': BODY_W, 'roof': ROOF, 'bumper_bottom': BUMPER_BOTTOM, 'lamps': {}}

for side, (poly, uvs) in placed.items():
    tag = 'R' if side == 'right' else 'L'
    # the cut edge on the body (before the cut), the back plane RECESS behind it
    E = []
    for y, z in poly:
        x = front_hit(y, z)
        E.append(x)
    known = [x for x in E if x is not None]
    E = [x if x is not None else max(known) for x in E]
    n = len(poly)
    # the back plane: x = a + b y + c z through the cut edge (least squares), RECESS behind it
    sy = sum(p[0] for p in poly) / n; sz = sum(p[1] for p in poly) / n; sx = sum(E) / n
    Syy = sum((p[0] - sy) ** 2 for p in poly); Szz = sum((p[1] - sz) ** 2 for p in poly)
    Syz = sum((p[0] - sy) * (p[1] - sz) for p in poly)
    Sxy = sum((E[i] - sx) * (poly[i][0] - sy) for i in range(n)); Sxz = sum((E[i] - sx) * (poly[i][1] - sz) for i in range(n))
    det = Syy * Szz - Syz * Syz
    b = (Sxy * Szz - Sxz * Syz) / det; c = (Sxz * Syy - Sxy * Syz) / det
    plane = lambda y, z: sx + b * (y - sy) + c * (z - sz)
    B = [min(plane(y, z) - RECESS, E[i] - 0.03) for i, (y, z) in enumerate(poly)]
    log(f'{side}: cut edge x {min(E):.3f}..{max(E):.3f}, back plane x {min(B):.3f}..{max(B):.3f}')

    # (the opening itself is cut at load time, not here: Blender's boolean, even hole-tolerant, deleted the whole
    # bonnet, an open surface, round 12. imageLamps.js discards the body's fragments inside the outline and in front
    # of the back plane, from the outline written to the report; a pixel-exact opening, no surgery)

    # the recess walls: from just in front of the cut edge back to the plane
    bm = bmesh.new()
    front = [bm.verts.new((E[i] + 0.004, y, z)) for i, (y, z) in enumerate(poly)]
    back = [bm.verts.new((B[i], y, z)) for i, (y, z) in enumerate(poly)]
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((front[i], front[j], back[j], back[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.reverse_faces(bm, faces=bm.faces)       # facing in, toward the lamp
    new_object(f'lamp_bowl_{tag}', bm, bowl_mat, parent)

    # the back plane, carrying the image: a fan from the centre, UVs across the outline's box (v up)
    bm = bmesh.new()
    uv = bm.loops.layers.uv.new('UVMap')
    cy = sum(p[0] for p in poly) / n; cz = sum(p[1] for p in poly) / n
    cu = sum(t[0] for t in uvs) / n; cv = sum(t[1] for t in uvs) / n
    centre = bm.verts.new((plane(cy, cz) - RECESS, cy, cz))
    ring = [bm.verts.new((B[i], y, z)) for i, (y, z) in enumerate(poly)]
    for i in range(n):
        j = (i + 1) % n
        f = bm.faces.new((centre, ring[j], ring[i]))
        for loop, (u, v) in zip(f.loops, ((cu, cv), uvs[j], uvs[i])):
            loop[uv].uv = (u, 1 - v)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    face = new_object(f'lamp_face_{tag}', bm, face_mat, parent)
    # facing forward (+X): the camera's side
    if sum(p.normal.x for p in face.data.polygons) < 0:
        for p in face.data.polygons: p.flip()

    # the glass: following the opening, GLASS_BACK behind the rim, bulging a little at the centre
    bm = bmesh.new()
    gc = bm.verts.new((max(E) - GLASS_BACK + 0.004, cy, cz))
    gr = [bm.verts.new((E[i] - GLASS_BACK, y, z)) for i, (y, z) in enumerate(poly)]
    for i in range(n):
        bm.faces.new((gc, gr[(i + 1) % n], gr[i]))
    glass = new_object(f'lamp_glass_{tag}', bm, glass_mat, parent)
    if sum(p.normal.x for p in glass.data.polygons) < 0:
        for p in glass.data.polygons: p.flip()

    # the rim: a thin tube along the cut edge, in the body's paint
    cu_data = bpy.data.curves.new(f'rim_{tag}', 'CURVE')
    cu_data.dimensions = '3D'
    sp = cu_data.splines.new('POLY')
    sp.points.add(n - 1)
    for i, (y, z) in enumerate(poly):
        sp.points[i].co = (E[i], y, z, 1)
    sp.use_cyclic_u = True
    cu_data.bevel_depth = RIM; cu_data.bevel_resolution = 1
    co = bpy.data.objects.new(f'rim_curve_{tag}', cu_data)
    bpy.context.scene.collection.objects.link(co)
    dg = bpy.context.evaluated_depsgraph_get()
    rim_me = bpy.data.meshes.new_from_object(co.evaluated_get(dg))
    bpy.data.objects.remove(co, do_unlink=True)
    rim_me.materials.clear(); rim_me.materials.append(body_mat)
    for f in rim_me.polygons: f.use_smooth = True
    rim = bpy.data.objects.new(f'lamp_rim_{tag}', rim_me)
    bpy.context.scene.collection.objects.link(rim)
    rim.parent = parent; rim.matrix_parent_inverse = parent.matrix_world.inverted()

    ys = [p[0] for p in poly]; zs = [p[1] for p in poly]
    report['lamps'][side] = {'y': [min(ys), max(ys)], 'z': [min(zs), max(zs)], 'outline': poly,
                             'cut_x': [min(E), max(E)], 'back_x': [min(B), max(B)],
                             'plane': [sx - RECESS, b, c, sy, sz]}

tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
report['triangles'] = tris
log(f'triangles: {tris}')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=True, export_apply=False)
if REPORT: Path(REPORT).write_text(json.dumps(report, indent=1))
log('written', OUT)
