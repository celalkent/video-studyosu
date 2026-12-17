# Landmarks beyond the pyramid: a columned temple and palm trees. Repeated parts (columns,
# fronds) are linked duplicates of one mesh, so a whole colonnade costs one column in memory.
import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

from . import materials as M


def _obj(name, me, loc=(0, 0, 0), parent=None):
    o = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(o)
    o.location = loc
    if parent:
        o.parent = parent
    return o


def _empty(name, loc, rot_z=0.0, scale=1.0):
    e = bpy.data.objects.new(name, None)
    bpy.context.scene.collection.objects.link(e)
    e.location = (loc[0], loc[1], 0)
    e.rotation_euler = (0, 0, rot_z)
    e.scale = (scale, scale, scale)
    return e


def temple(at, scale=1.0, rotation=0.0, name="Temple"):
    """Egyptian-style temple front: stepped platform, two rows of lotus columns, lintel, pylons."""
    root = _empty(name, at, math.radians(rotation), scale)
    stone = M.sandstone("TempleStone", base=(0.72, 0.56, 0.36))
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.62, radius2=0.5, depth=6.0, matrix=Matrix.Translation((0, 0, 3.0)))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=16, radius1=0.55, radius2=0.85, depth=0.9, matrix=Matrix.Translation((0, 0, 6.45)))
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, 0, 7.05)) @ Matrix.Diagonal((1.8, 1.8, 0.3, 1)))
    col = bpy.data.meshes.new("ColumnMesh")
    bm.to_mesh(col)
    bm.free()
    for p in col.polygons:
        p.use_smooth = True
    col.materials.append(stone)
    for row in (0, 1):
        for i in range(6):
            _obj("%s.Col%d%d" % (name, row, i), col, (-8.75 + i * 3.5, row * 3.6, 0.8), root)
    def box(n, size, loc):
        bm2 = bmesh.new()
        bmesh.ops.create_cube(bm2, size=1.0, matrix=Matrix.Translation(loc) @ Matrix.Diagonal((*size, 1)))
        me = bpy.data.meshes.new(n)
        bm2.to_mesh(me)
        bm2.free()
        me.materials.append(stone)
        return _obj("%s.%s" % (name, n), me, parent=root)
    box("Platform", (22, 9, 0.8), (0, 1.8, 0.4))
    box("Step", (22, 1.2, 0.4), (0, -3.2, 0.2))
    box("Lintel", (21, 6.2, 1.2), (0, 1.8, 8.6))
    box("Cornice", (21.6, 6.6, 0.35), (0, 1.8, 9.35))
    for sx in (-1, 1):
        box("Pylon%d" % sx, (6.5, 5.5, 13), (sx * 14.5, 2.5, 6.5))
    return root


def palm(at, scale=1.0, rotation=0.0, seed=1, name="Palm"):
    """Curved segmented trunk + instanced fronds."""
    rnd = random.Random(seed)
    root = _empty(name, at, math.radians(rotation), scale)
    bark = M.flat("PalmBark", (0.32, 0.22, 0.13), roughness=0.9)
    leaf = M.flat("PalmLeaf", (0.13, 0.3, 0.08), roughness=0.6)
    bm = bmesh.new()
    height = 7.5 + rnd.uniform(-1, 1)
    lean = rnd.uniform(0.04, 0.09)
    segs = 9
    top = Vector((0, 0, 0))
    for i in range(segs):
        z0 = height * i / segs
        r = 0.24 - 0.08 * i / segs
        bend = Vector((lean * z0 * z0 / height, 0, z0))
        bmesh.ops.create_cone(bm, cap_ends=True, segments=10, radius1=r * 1.08, radius2=r * 0.92, depth=height / segs * 1.02,
                              matrix=Matrix.Translation(bend + Vector((0, 0, height / segs / 2))))
        top = bend + Vector((0, 0, height / segs))
    me = bpy.data.meshes.new(name + "Trunk")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(bark)
    _obj(name + ".Trunk", me, parent=root)
    fm = bpy.data.meshes.get("FrondMesh")
    if fm is None:
        bmf = bmesh.new()
        n = 8
        prev = None
        for i in range(n + 1):
            t = i / n
            w = 0.38 * math.sin(math.pi * min(1.0, t * 1.1))
            y, z = 3.2 * t, -1.4 * t * t
            l = bmf.verts.new((-w, y, z))
            c = bmf.verts.new((0, y, z + 0.06))
            r = bmf.verts.new((w, y, z))
            if prev:
                bmf.faces.new((prev[0], prev[1], c, l))
                bmf.faces.new((prev[1], prev[2], r, c))
            prev = (l, c, r)
        fm = bpy.data.meshes.new("FrondMesh")
        bmf.to_mesh(fm)
        bmf.free()
        fm.materials.append(leaf)
        sol = None
    for k in range(9):
        f = _obj("%s.Frond%d" % (name, k), fm, top, root)
        f.rotation_euler = (rnd.uniform(-0.25, 0.15), 0, math.tau * k / 9 + rnd.uniform(-0.2, 0.2))
    return root
