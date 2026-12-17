# Props (job 9): small everyday objects drawn in code: umbrella (open / closed), table, book, computer,
# flask, chair, tree, cloud. The type names must match shotSpec.js PROPS (a test checks this).
# Low poly on purpose: every prop is a few boxes / cones / spheres with shared flat materials, so a full
# list (shotSpec MAX.props = 10) costs a few thousand triangles and no textures.
# Desk objects (book, computer, flask) are slightly oversized (DESK_SCALE): at the usual full-body framing a
# real-size book is only a few dozen pixels wide.
import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

from . import materials as M

PROPS = ("umbrella", "table", "book", "computer", "flask", "chair", "tree", "cloud")
TABLE_TOP = 0.76      # table height at scale 1 (desk objects stand on it)
DESK_SCALE = 1.3
# footprint radius (m, at scale 1): rooms are sized so that every prop fits inside the walls
RADIUS = {"umbrella": 0.6, "table": 0.8, "book": 0.2, "computer": 0.25, "flask": 0.15, "chair": 0.35, "tree": 1.6, "cloud": 0.0}
# where on a table the n-th object goes (table-local x, y; the table is 1.4 x 0.8 m)
TABLE_SLOTS = ((-0.32, -0.02), (0.34, 0.04), (0.0, 0.12), (-0.5, 0.18), (0.5, -0.16))


def _link(o):
    bpy.context.scene.collection.objects.link(o)
    return o


def _root(name):
    return _link(bpy.data.objects.new(name, None))


def _mesh(name, build, mat, parent, smooth=False):
    """One mesh object from a bmesh builder function; mat may be a list (faces keep their material_index)."""
    bm = bmesh.new()
    build(bm)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in (mat if isinstance(mat, (list, tuple)) else [mat]):
        me.materials.append(m)
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    o = _link(bpy.data.objects.new(name, me))
    o.parent = parent
    return o


def _box(bm, center, size, rot_x=0.0):
    m = Matrix.Translation(center) @ Matrix.Rotation(rot_x, 4, "X") @ Matrix.Diagonal((*size, 1))
    bmesh.ops.create_cube(bm, size=1.0, matrix=m)


def _cyl(bm, center, r1, r2, depth, seg=10, rot=None):
    m = Matrix.Translation(center) @ (rot or Matrix.Identity(4))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r1, radius2=r2, depth=depth, matrix=m)


def _tube(bm, points, r, seg=6):
    """A tube swept along a polyline (shaft + hook handle in one piece)."""
    rings = []
    pts = [Vector(p) for p in points]
    for i, p in enumerate(pts):
        d = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        a = d.orthogonal().normalized()
        b = d.cross(a)
        rings.append([bm.verts.new(p + (a * math.cos(t) + b * math.sin(t)) * r) for t in (math.tau * k / seg for k in range(seg))])
    for r0, r1 in zip(rings, rings[1:]):
        for k in range(seg):
            bm.faces.new((r0[k], r0[(k + 1) % seg], r1[(k + 1) % seg], r1[k]))


def _transparent(mat, alpha):
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Alpha"].default_value = alpha
    if hasattr(mat, "surface_render_method"):  # EEVEE Next (4.2+)
        mat.surface_render_method = "BLENDED"
    elif hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"
    if hasattr(mat, "use_backface_culling"):
        mat.use_backface_culling = False
    return mat


def _glow(name, color, base_strength):
    """Flat colour that also emits a little: reads well in EEVEE without bounce light (liquid, cloud)."""
    mat = M.flat(name, color, roughness=0.5)
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    for key in ("Emission Color", "Emission"):
        if key in bsdf.inputs:
            bsdf.inputs[key].default_value = (*color, 1)
            break
    if "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = base_strength
    return mat


# --- the props (each builds under an empty "root" at its local origin, standing on z = 0) --------------

def umbrella(root, state="open", seed=0, planted=False):
    """Rain umbrella. Local origin = the grip (top of the hook handle); the canopy is above it.
    Open: 8 scalloped gores in two colours, ribs, shaft. Closed: the canopy furled into a pleated spindle.
    planted: open and standing on the ground like a parasol: the shaft goes into the ground, no hook."""
    red = M.flat("UmbrellaRed", (0.72, 0.05, 0.06), roughness=0.55)
    cream = M.flat("UmbrellaCream", (0.92, 0.88, 0.78), roughness=0.6)
    dark = M.flat("UmbrellaDark", (0.07, 0.07, 0.08), roughness=0.4, metallic=0.6)
    handle = M.flat("UmbrellaHandle", (0.25, 0.13, 0.06), roughness=0.45)
    top = 0.95
    if planted:
        _mesh(root.name + ".Shaft", lambda bm: _tube(bm, [(0, 0, -0.2), (0, 0, top)], 0.014, 6), dark, root)
    else:
        _mesh(root.name + ".Shaft", lambda bm: _tube(bm, [(0, 0, -0.01), (0, 0, top)], 0.011, 6), dark, root)
    hook = [(0, 0, 0.0)] + [(0.045 - 0.045 * math.cos(a), 0, -0.07 - 0.045 * math.sin(a)) for a in [math.pi * k / 6 for k in range(7)]]
    if not planted:
        _mesh(root.name + ".Handle", lambda bm: _tube(bm, [(0, 0, 0.06), (0, 0, -0.07)] + hook[1:], 0.017, 8), handle, root)
    n = 8
    if state == "closed":
        def furl(bm):
            # pleated spindle around the shaft: radius alternates between ribs (folds) and the gaps between them
            prof = [(0.88, 0.0), (0.8, 0.018), (0.6, 0.04), (0.42, 0.048), (0.3, 0.04), (0.22, 0.016)]
            rings = []
            for z, r in prof:
                rings.append([bm.verts.new((math.cos(math.pi * k / n) * r * (1.0 if k % 2 else 0.62),
                                            math.sin(math.pi * k / n) * r * (1.0 if k % 2 else 0.62), z)) for k in range(2 * n)])
            for r0, r1 in zip(rings, rings[1:]):
                for k in range(2 * n):
                    bm.faces.new((r1[k], r1[(k + 1) % (2 * n)], r0[(k + 1) % (2 * n)], r0[k]))
        _mesh(root.name + ".Furled", furl, red, root, smooth=True)
        _mesh(root.name + ".Strap", lambda bm: _cyl(bm, (0, 0, 0.5), 0.05, 0.05, 0.03, 10), dark, root)
        return {"grip": (0, 0, 0), "foot": -0.115}
    R, z_apex, z_rim = 0.58, 0.9, 0.56

    def canopy(bm):
        apex = bm.verts.new((0, 0, z_apex))
        mid, rim = [], []
        for k in range(2 * n):
            a = math.pi * k / n
            between = k % 2 == 1  # gaps between ribs sit a little higher and inward: scalloped edge
            rr = R * (0.9 if between else 1.0)
            mid.append(bm.verts.new((math.cos(a) * rr * 0.55, math.sin(a) * rr * 0.55, z_apex - 0.1 - (0.0 if between else 0.02))))
            rim.append(bm.verts.new((math.cos(a) * rr, math.sin(a) * rr, z_rim + (0.06 if between else 0.0))))
        for k in range(2 * n):
            k1 = (k + 1) % (2 * n)
            f1 = bm.faces.new((apex, mid[k], mid[k1]))
            f2 = bm.faces.new((mid[k], rim[k], rim[k1], mid[k1]))
            f1.material_index = f2.material_index = (k // 2) % 2  # one gore = two segments
    _mesh(root.name + ".Canopy", canopy, [red, cream], root, smooth=True)

    def ribs(bm):
        for k in range(n):
            a = math.tau * k / n
            _tube(bm, [(0, 0, z_apex - 0.01), (math.cos(a) * R * 0.55, math.sin(a) * R * 0.55, z_apex - 0.13),
                       (math.cos(a) * R * 0.995, math.sin(a) * R * 0.995, z_rim - 0.01)], 0.005, 4)
            _tube(bm, [(0, 0, 0.62), (math.cos(a) * R * 0.5, math.sin(a) * R * 0.5, z_apex - 0.13)], 0.004, 4)  # stretchers
        _cyl(bm, (0, 0, 0.62), 0.02, 0.02, 0.05, 8)  # runner
    _mesh(root.name + ".Ribs", ribs, dark, root)
    return {"grip": (0, 0, 0), "foot": -0.115}


def table(root, seed=0):
    wood = M.flat("PropWood", (0.46, 0.29, 0.16), roughness=0.5)
    legs = M.flat("PropWoodDark", (0.26, 0.16, 0.09), roughness=0.55)
    _mesh(root.name + ".Top", lambda bm: _box(bm, (0, 0, TABLE_TOP - 0.025), (1.4, 0.8, 0.05)), wood, root)

    def lg(bm):
        for sx in (-1, 1):
            for sy in (-1, 1):
                _box(bm, (sx * 0.63, sy * 0.33, (TABLE_TOP - 0.05) / 2), (0.06, 0.06, TABLE_TOP - 0.05))
        _box(bm, (0, 0.33, TABLE_TOP - 0.11), (1.2, 0.03, 0.1))   # apron (back)
        _box(bm, (0, -0.33, TABLE_TOP - 0.11), (1.2, 0.03, 0.1))  # apron (front)
    _mesh(root.name + ".Legs", lg, legs, root)
    return {"top": TABLE_TOP}


def chair(root, seed=0):
    wood = M.flat("PropWood", (0.46, 0.29, 0.16), roughness=0.5)
    seat = M.flat("ChairSeat", (0.18, 0.32, 0.5), roughness=0.7)
    h = 0.46

    def frame(bm):
        for sx in (-1, 1):
            for sy in (-1, 1):
                _box(bm, (sx * 0.2, sy * 0.2, h / 2), (0.04, 0.04, h))
            _box(bm, (sx * 0.2, 0.2, h + 0.24), (0.04, 0.04, 0.48))   # back posts (chair faces -Y)
        _box(bm, (0, 0.2, h + 0.38), (0.44, 0.03, 0.18))               # backrest board
    _mesh(root.name + ".Frame", frame, wood, root)
    _mesh(root.name + ".Seat", lambda bm: _box(bm, (0, 0, h + 0.02), (0.46, 0.44, 0.05)), seat, root)
    return {}


BOOK_COLOURS = ((0.62, 0.1, 0.1), (0.1, 0.25, 0.5), (0.12, 0.42, 0.2), (0.75, 0.55, 0.12))


def _one_book(root, name, center, size, rot_z, colour):
    cover = M.flat("BookCover%d" % BOOK_COLOURS.index(colour), colour, roughness=0.6)
    pages = M.flat("BookPages", (0.93, 0.9, 0.8), roughness=0.9)
    w, d, t = size
    rot = Matrix.Translation(center) @ Matrix.Rotation(rot_z, 4, "Z")

    def cov(bm):
        _box(bm, (0, 0, t / 2 - 0.004), (w, d, 0.008))       # bottom board
        _box(bm, (0, 0, -t / 2 + 0.004), (w, d, 0.008))      # top board
        _box(bm, (-w / 2 + 0.005, 0, 0), (0.01, d, t))       # spine
        bmesh.ops.transform(bm, matrix=rot, verts=bm.verts)
    _mesh(name + ".Cover", cov, cover, root)

    def pg(bm):
        _box(bm, (0.004, 0, 0), (w - 0.016, d - 0.012, t - 0.014))
        bmesh.ops.transform(bm, matrix=rot, verts=bm.verts)
    _mesh(name + ".Pages", pg, pages, root)


def book(root, seed=0, single=False):
    """A stack of three books (one when held)."""
    rnd = random.Random(seed)
    s = DESK_SCALE
    sizes = [(0.26, 0.19, 0.04), (0.24, 0.17, 0.035), (0.22, 0.16, 0.045)][: 1 if single else 3]
    z = 0.0
    for i, (w, d, t) in enumerate(sizes):
        w, d, t = w * s, d * s, t * s
        col = BOOK_COLOURS[(seed + i) % len(BOOK_COLOURS)]
        _one_book(root, "%s.Book%d" % (root.name, i), (0, 0, z + t / 2), (w, d, t), 0 if single else rnd.uniform(-0.25, 0.25), col)
        z += t
    return {"height": z}


def computer(root, seed=0):
    """Laptop, the lit screen toward -Y (the camera) at rotation 0."""
    s = DESK_SCALE
    body = M.flat("LaptopBody", (0.55, 0.57, 0.6), roughness=0.35, metallic=0.5)
    keys = M.flat("LaptopKeys", (0.08, 0.08, 0.09), roughness=0.6)
    screen = M.emissive("LaptopScreen", (0.35, 0.62, 1.0), 2.2)
    ui = M.emissive("LaptopUI", (0.92, 0.96, 1.0), 3.0)
    w, d = 0.34 * s, 0.24 * s
    tilt = math.radians(-12)  # lid leans back, away from the screen side
    # the keyboard side is toward +Y (the user's side), the lid stands at -Y facing the camera
    _mesh(root.name + ".Base", lambda bm: _box(bm, (0, 0, 0.01 * s), (w, d, 0.02 * s)), body, root)
    _mesh(root.name + ".Keys", lambda bm: _box(bm, (0, 0.02 * s, 0.021 * s), (w * 0.84, d * 0.45, 0.003)), keys, root)
    hinge = Vector((0, -d / 2 + 0.006, 0.02 * s))
    rot = Matrix.Translation(hinge) @ Matrix.Rotation(-tilt, 4, "X")
    lid_h = 0.23 * s

    def lid(bm):
        _box(bm, (0, 0, lid_h / 2), (w, 0.012, lid_h))
        bmesh.ops.transform(bm, matrix=rot, verts=bm.verts)

    def panel(bm):
        _box(bm, (0, -0.0075, lid_h / 2 + 0.004), (w * 0.9, 0.002, lid_h * 0.84))
        bmesh.ops.transform(bm, matrix=rot, verts=bm.verts)

    def bars(bm):
        for i, (x, z, bw) in enumerate(((-0.25, 0.75, 0.35), (-0.25, 0.6, 0.5), (-0.25, 0.47, 0.42), (0.22, 0.4, 0.3))):
            _box(bm, (x * w + bw * w * 0.5 - 0.1 * w, -0.0095, z * lid_h), (bw * w, 0.002, 0.045 * lid_h if i < 3 else 0.3 * lid_h))
        bmesh.ops.transform(bm, matrix=rot, verts=bm.verts)
    _mesh(root.name + ".Lid", lid, body, root)
    _mesh(root.name + ".Screen", panel, screen, root)
    _mesh(root.name + ".UI", bars, ui, root)
    return {}


def flask(root, seed=0):
    """Erlenmeyer flask: clear glass cone + neck, coloured liquid inside."""
    s = DESK_SCALE * 1.15
    glass = _transparent(M.flat("FlaskGlass", (0.85, 0.95, 1.0), roughness=0.05), 0.28)
    colours = ((0.1, 0.85, 0.35), (0.15, 0.45, 1.0), (0.95, 0.35, 0.1))
    col = colours[seed % len(colours)]
    liquid = _glow("FlaskLiquid%d" % (seed % len(colours)), col, 0.8)
    h, r = 0.16 * s, 0.085 * s

    def body(bm):
        _cyl(bm, (0, 0, h / 2), r, 0.024 * s, h, 16)
        _cyl(bm, (0, 0, h + 0.035 * s), 0.024 * s, 0.024 * s, 0.07 * s, 12)
        _cyl(bm, (0, 0, h + 0.072 * s), 0.03 * s, 0.03 * s, 0.008 * s, 12)  # lip
    _mesh(root.name + ".Glass", body, glass, root, smooth=True)
    lh = h * 0.55
    _mesh(root.name + ".Liquid", lambda bm: _cyl(bm, (0, 0, lh / 2 + 0.003), r * 0.93, r * 0.93 - (r - 0.024 * s) * lh / h, lh, 16), liquid, root, smooth=True)
    return {}


def tree(root, seed=0):
    """Low-poly leafy tree (~5 m): tapered trunk + clustered faceted foliage blobs."""
    rnd = random.Random(seed)
    bark = M.flat("TreeBark", (0.3, 0.2, 0.12), roughness=0.9)
    leaf = M.flat("TreeLeaf%d" % (seed % 2), (0.15, 0.36, 0.1) if seed % 2 == 0 else (0.2, 0.42, 0.12), roughness=0.8)
    _mesh(root.name + ".Trunk", lambda bm: _cyl(bm, (0, 0, 1.4), 0.2, 0.12, 2.8, 8), bark, root)

    def crown(bm):
        blobs = [((0, 0, 3.6), 1.5)] + [((math.cos(a) * 0.9, math.sin(a) * 0.9, 3.0 + rnd.uniform(-0.2, 0.5)), rnd.uniform(0.9, 1.2))
                                       for a in (math.tau * k / 4 + rnd.uniform(-0.3, 0.3) for k in range(4))]
        blobs.append(((rnd.uniform(-0.3, 0.3), rnd.uniform(-0.3, 0.3), 4.5), 1.0))
        for c, r in blobs:
            bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r, matrix=Matrix.Translation(c))
    _mesh(root.name + ".Crown", crown, leaf, root)
    return {}


def cloud(root, seed=0):
    """Cartoon cumulus: flattened cluster of spheres, bright white, a little self-lit so it reads on any sky."""
    rnd = random.Random(seed)
    mat = _glow("CloudWhite", (0.96, 0.97, 1.0), 0.35)

    def puff(bm):
        parts = [((0, 0, 0.6), 2.2), ((-2.2, 0.2, 0.1), 1.6), ((2.3, -0.1, 0.2), 1.7), ((-0.9, -0.4, 1.4), 1.5), ((1.1, 0.3, 1.2), 1.4)]
        for (x, y, z), r in parts:
            r *= rnd.uniform(0.85, 1.1)
            bmesh.ops.create_icosphere(bm, subdivisions=2, radius=r, matrix=Matrix.Translation((x, y, z)) @ Matrix.Diagonal((1.15, 0.8, 0.75, 1)))
        for v in bm.verts:  # flat-ish bottom
            if v.co.z < -0.6:
                v.co.z = -0.6 + (v.co.z + 0.6) * 0.25
    o = _mesh(root.name + ".Puffs", puff, mat, root, smooth=True)
    o.visible_shadow = False  # a cloud this close would throw a hard blot on the ground
    return {}


BUILDERS = {"umbrella": umbrella, "table": table, "book": book, "computer": computer, "flask": flask,
            "chair": chair, "tree": tree, "cloud": cloud}


def cloud_height(x, y):
    """Clouds float high and far; the further away, the higher, so they stay in the upper part of the frame."""
    return max(7.0, 2.5 + 0.17 * math.hypot(x, y + 6.0))  # ~10 degrees above the horizon from the usual camera


def build(items, terrain=None, held=()):
    """Builds every prop of the spec. held: indexes carried by a character (built at the origin, standing,
    then attached by actors.Actor.carry). Returns [{type, name, world, top?}] in spec order."""
    out = [None] * len(items)
    tables = {}
    on_count = {}
    for i in sorted(range(len(items)), key=lambda k: items[k]["type"] != "table"):  # tables first: "on" may point forward
        p = items[i]
        t = p["type"]
        s = p["scale"]
        root = _root("Prop.%d.%s" % (i, t))
        kw = {"state": p.get("state", "open"), "planted": i not in held and p.get("state", "open") == "open"} if t == "umbrella" else {}
        if t == "book" and i in held:
            kw["single"] = True
        info = BUILDERS[t](root, seed=i, **kw)
        x, y = p["at"]
        z = terrain.height(x, y) if terrain is not None else 0.0
        rot = math.radians(p["rotation"])
        rx = 0.0
        on = p.get("on")
        if i in held:
            pass  # placed by the character
        elif on and int(on.split(":")[1]) in tables:
            tk = int(on.split(":")[1])
            tx, ty, tz, trot, ts = tables[tk]
            n = on_count.get(tk, 0)
            on_count[tk] = n + 1
            sx, sy = TABLE_SLOTS[n % len(TABLE_SLOTS)]
            off = Matrix.Rotation(trot, 4, "Z") @ Vector((sx * ts, sy * ts, 0))
            x, y, z = tx + off.x, ty + off.y, tz + TABLE_TOP * ts
            rot = trot + rot
        elif t == "cloud":
            z = cloud_height(x, y)
        elif t == "umbrella":
            if p.get("state") == "closed":
                rx = math.pi - math.radians(8)  # stands on its tip, handle up, leaning a little
                z += 0.95 * s
            else:
                z += -info["foot"] * s  # open, planted upright on its handle like a parasol
        root.location = (x, y, z)
        root.rotation_euler = (rx, 0, rot)
        root.scale = (s, s, s)
        if t == "table":
            tables[i] = (x, y, z, rot, s)
        out[i] = ({"type": t, "name": root.name, "world": [round(x, 3), round(y, 3), round(z, 3)], "radius": RADIUS[t] * s,
                    **({"state": p["state"]} if t == "umbrella" else {}), **({"on": on} if on and i not in held else {})})
    return out


def footprints(items):
    """(x, y, radius) of every floor-standing prop: interiors.room_box keeps the walls outside them."""
    return [(p["at"][0], p["at"][1], RADIUS[p["type"]] * p["scale"]) for p in items if p["type"] != "cloud"]
