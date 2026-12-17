# Interiors: room, classroom, lab. Built AFTER the camera path is known, so the room is always sized
# around it: side walls and the ceiling stay outside every camera position (no camera ever ends up
# behind a wall), and there is no front wall (the camera looks toward +Y). Fixed decor only (window,
# blackboard, counter strip); movable props (table, books, computer...) come from builders/props.py and
# are kept inside the walls through bounds["props"].
# Budget: a few dozen quads, shared materials, 3-5 area lights; no textures.
import math

import bmesh
import bpy
from mathutils import Vector

from . import materials as M

KINDS = ("room", "classroom", "lab")

# kind -> walls, lower wall band, floor builder, ceiling height, light colour
STYLE = {
    "room": {"wall": (0.78, 0.7, 0.58), "band": (0.5, 0.36, 0.26), "ceiling": 3.0, "light": (1.0, 0.86, 0.68), "k": 1.0},
    "classroom": {"wall": (0.74, 0.78, 0.64), "band": (0.36, 0.46, 0.4), "ceiling": 3.3, "light": (1.0, 0.97, 0.9), "k": 0.9},
    "lab": {"wall": (0.8, 0.84, 0.86), "band": (0.5, 0.58, 0.64), "ceiling": 3.3, "light": (0.92, 0.97, 1.0), "k": 0.65},
}
# time of day -> (window colour, window glow, lamp energy factor)
WINDOW = {
    "morning": ((0.75, 0.85, 1.0), 2.2, 0.8),
    "noon": ((0.8, 0.9, 1.0), 2.8, 0.75),
    "afternoon": ((1.0, 0.9, 0.75), 2.4, 0.8),
    "sunset": ((1.0, 0.6, 0.35), 1.8, 0.95),
    "night": ((0.03, 0.05, 0.12), 1.0, 1.1),
}


def _link(o):
    bpy.context.scene.collection.objects.link(o)
    return o


def _quads(name, quads, mat):
    """One mesh from a list of 4-corner quads (world coordinates, counter-clockwise = facing out)."""
    bm = bmesh.new()
    for q in quads:
        bm.faces.new([bm.verts.new(v) for v in q])
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    return _link(bpy.data.objects.new(name, me))


def _box(name, lo, hi, mat):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    c = [(lo[i] + hi[i]) / 2 for i in range(3)]
    s = [hi[i] - lo[i] for i in range(3)]
    for v in bm.verts:
        v.co = Vector((c[0] + v.co.x * s[0], c[1] + v.co.y * s[1], c[2] + v.co.z * s[2]))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    return _link(bpy.data.objects.new(name, me))


def _area(name, loc, target, energy, size, color, shape="RECTANGLE", size_y=None):
    L = bpy.data.lights.new(name, "AREA")
    L.energy, L.color = energy, color
    L.shape = shape
    L.size = size
    if size_y is not None:
        L.size_y = size_y
    o = _link(bpy.data.objects.new(name, L))
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o


def room_box(bounds, kind):
    """Room extents (x0, x1, y_front, y_back, height) that contain every camera position and every prop
    footprint (bounds["props"]: [(x, y, radius)]; the lab counter along the back wall is 0.7 m deep)."""
    cams = bounds["camera"]
    subj = bounds["subjects"]
    props = bounds.get("props") or []
    xs = [p[0] for p in cams] + [p[0] for p in subj]
    sx = sum(p[0] for p in subj) / len(subj)
    half = max(6.0, max(abs(x - sx) for x in xs) + 1.2, max([abs(x - sx) + r + 0.6 for x, _, r in props] or [0]))
    back = max(3.5, max(p[1] for p in subj) + 3.0, max([y + r + (1.0 if kind == "lab" else 0.4) for _, y, r in props] or [0]))
    front = min(p[1] for p in cams) - 2.0
    height = min(7.5, max(STYLE[kind]["ceiling"], max(p[2] for p in cams) + 0.8))
    return sx - half, sx + half, front, back, height


def build(kind, time_of_day, bounds):
    st = STYLE[kind]
    x0, x1, yf, yb, H = room_box(bounds, kind)
    wall = M.flat("%sWall" % kind.title(), st["wall"], roughness=0.85)
    if kind == "lab":
        wall = M.tiles("LabWallTiles", st["wall"], (0.6, 0.62, 0.64), size=(0.3, 0.3), grout_w=0.006, on_wall=True, roughness=0.3, variation=0.03)
    band = M.flat("%sBand" % kind.title(), st["band"], roughness=0.6)
    if kind == "room":
        floor = M.wood_floor()
    elif kind == "classroom":
        floor = M.tiles("ClassFloor", (0.3, 0.27, 0.23), (0.18, 0.16, 0.14), size=(0.5, 0.5), grout_w=0.006, roughness=0.5, variation=0.15)
    else:
        floor = M.tiles("LabFloor", (0.24, 0.28, 0.31), (0.14, 0.15, 0.17), size=(0.6, 0.6), grout_w=0.005, roughness=0.3, variation=0.06)
    ceil = M.flat("Ceiling", (0.88, 0.88, 0.86), roughness=0.9)
    _quads("Floor", [((x0, yf, 0), (x1, yf, 0), (x1, yb, 0), (x0, yb, 0))], floor)
    _quads("Ceiling", [((x0, yf, H), (x0, yb, H), (x1, yb, H), (x1, yf, H))], ceil)
    _quads("Walls", [
        ((x0, yb, 0), (x1, yb, 0), (x1, yb, H), (x0, yb, H)),   # back
        ((x0, yf, 0), (x0, yb, 0), (x0, yb, H), (x0, yf, H)),   # left
        ((x1, yb, 0), (x1, yf, 0), (x1, yf, H), (x1, yb, H)),   # right
    ], wall)
    # lower wall band (wainscot / skirting), a thin box along the three walls
    bh = 1.0 if kind != "lab" else 0.12
    _box("WallBand.B", (x0, yb - 0.03, 0), (x1, yb, bh), band)
    _box("WallBand.L", (x0, yf, 0), (x0 + 0.03, yb, bh), band)
    _box("WallBand.R", (x1 - 0.03, yf, 0), (x1, yb, bh), band)
    wcol, wglow, lamp_k = WINDOW.get(time_of_day, WINDOW["afternoon"])
    glass = M.emissive("WindowGlass.%s" % time_of_day, wcol, wglow)
    frame = M.flat("WindowFrame", (0.92, 0.92, 0.9), roughness=0.5)
    cx = (x0 + x1) / 2
    info = {"size": [round(x1 - x0, 1), round(yb - yf, 1), round(H, 1)]}
    if kind == "room":
        _window(cx + 3.2, yb, 1.7, 1.5, 0.95, glass, frame)
        pic = M.flat("PictureCanvas", (0.25, 0.4, 0.5), roughness=0.7)
        _box("Picture.Frame", (cx - 4.1, yb - 0.04, 1.35), (cx - 2.5, yb - 0.01, 2.3), M.flat("PictureFrame", (0.2, 0.13, 0.08), roughness=0.5))
        _box("Picture", (cx - 4.0, yb - 0.05, 1.45), (cx - 2.6, yb - 0.04, 2.2), pic)
        _box("Door", (x0, yb - 2.6, 0), (x0 + 0.05, yb - 1.6, 2.1), M.flat("Door", (0.42, 0.28, 0.17), roughness=0.5))
    elif kind == "classroom":
        board = M.flat("Blackboard", (0.06, 0.16, 0.11), roughness=0.9)
        wood = M.flat("BoardFrame", (0.45, 0.3, 0.17), roughness=0.6)
        bw = min(4.4, (x1 - x0) * 0.4)
        _box("Blackboard.Frame", (cx - bw / 2 - 0.08, yb - 0.04, 0.92), (cx + bw / 2 + 0.08, yb - 0.01, 2.38), wood)
        _box("Blackboard", (cx - bw / 2, yb - 0.05, 1.0), (cx + bw / 2, yb - 0.04, 2.3), board)
        _box("Blackboard.Tray", (cx - bw / 2, yb - 0.14, 0.95), (cx + bw / 2, yb - 0.04, 0.99), wood)
        for i, y in enumerate((yb - 2.0, yb - 5.0, yb - 8.0)):  # windows along the right wall
            if y - 0.8 > yf:
                _window_side(x1, y, 1.6, 1.6, 0.9, glass, frame, i)
    else:  # lab: base cabinets + worktop along the back wall, a wall shelf above
        cab = M.tiles("LabCabinet", (0.24, 0.38, 0.5), (0.08, 0.1, 0.12), size=(0.6, 0.9), grout_w=0.012, on_wall=True, roughness=0.45, variation=0.02)
        top = M.flat("LabWorktop", (0.05, 0.055, 0.06), roughness=0.25)
        _box("Counter", (x0 + 0.4, yb - 0.65, 0), (x1 - 0.4, yb, 0.88), cab)
        _box("Counter.Top", (x0 + 0.35, yb - 0.7, 0.88), (x1 - 0.35, yb, 0.93), top)
        _box("Counter.Kick", (x0 + 0.4, yb - 0.62, 0), (x1 - 0.4, yb - 0.6, 0.1), top)
        _box("Shelf", (x0 + 0.6, yb - 0.3, 1.75), (x1 - 0.6, yb, 1.79), top)
        for i, y in enumerate((yb - 2.0, yb - 5.0)):
            if y - 0.8 > yf:
                _window_side(x1, y, 1.6, 1.4, 1.0, glass, frame, i)
    info["lights"] = _lights(kind, (x0, x1, yf, yb, H), bounds, lamp_k * st["k"], st["light"])
    world = bpy.data.worlds.new("Interior")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (*[c * 0.5 for c in st["wall"]], 1)
    bg.inputs[1].default_value = 0.35 if time_of_day != "night" else 0.22
    bpy.context.scene.world = world
    return info


def _window(x, y_wall, w, h, sill, glass, frame):
    _box("Window.Frame", (x - w / 2 - 0.08, y_wall - 0.04, sill - 0.08), (x + w / 2 + 0.08, y_wall - 0.005, sill + h + 0.08), frame)
    _box("Window.Glass", (x - w / 2, y_wall - 0.05, sill), (x + w / 2, y_wall - 0.04, sill + h), glass)
    _box("Window.Bar", (x - 0.03, y_wall - 0.06, sill), (x + 0.03, y_wall - 0.05, sill + h), frame)


def _window_side(x_wall, y, w, h, sill, glass, frame, i):
    _box("WindowR%d.Frame" % i, (x_wall - 0.04, y - w / 2 - 0.08, sill - 0.08), (x_wall - 0.005, y + w / 2 + 0.08, sill + h + 0.08), frame)
    _box("WindowR%d.Glass" % i, (x_wall - 0.05, y - w / 2, sill), (x_wall - 0.04, y + w / 2, sill + h), glass)


def _lights(kind, box, bounds, k, color):
    """Ceiling panel (visible, emissive) + a soft overhead area light, and key/fill lights near the
    camera side so faces are lit (EEVEE without ray tracing has no bounce light indoors)."""
    x0, x1, yf, yb, H = box
    subj = bounds["subjects"]
    sx = sum(p[0] for p in subj) / len(subj)
    sy = sum(p[1] for p in subj) / len(subj)
    panel = M.emissive("CeilingPanel", color, 6.0)
    n = 0
    for px in (sx - 2.2, sx + 2.2) if kind != "room" else (sx,):
        for py in (sy - 1.0, sy + 1.6):
            if kind == "room" and py > sy:
                continue
            if x0 + 0.5 < px < x1 - 0.5 and yf < py < yb - 0.5:
                _box("CeilingLamp.%d" % n, (px - 0.6, py - 0.3, H - 0.03), (px + 0.6, py + 0.3, H), panel)
                n += 1
    zl = H - 0.05
    out = []
    out.append(_area("Overhead", (sx, sy + 0.3, zl), (sx, sy + 0.3, 0), 900 * k * (H / 3.0) ** 2, min(6.0, x1 - x0), color, size_y=3.0))
    kz = min(H - 0.25, 2.8)
    out.append(_area("Key", (sx - 3.0, sy - 3.5, kz), (sx, sy, 1.2), 420 * k, 2.0, color))
    out.append(_area("Fill", (sx + 3.2, sy - 3.0, kz - 0.6), (sx, sy, 1.2), 160 * k, 3.0, (0.9, 0.93, 1.0)))
    out.append(_area("Back", (sx + 0.5, yb - 0.8, zl - 0.2), (sx, sy, 1.4), 250 * k, 2.0, color))
    return [o.name for o in out]
