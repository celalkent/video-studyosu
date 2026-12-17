# Stepped limestone pyramid: real stacked courses (each one a closed box) in a single mesh,
# so the steps cast real shadows. Extra pyramids are linked duplicates of the same mesh.
import bmesh
import bpy

from . import materials as M


def pyramid_mesh(base=36.0, height=23.0, courses=30, name="PyramidMesh"):
    bm = bmesh.new()
    step_h = height / courses
    for i in range(courses):
        w = base * (1 - i / courses) / 2
        z0, z1 = i * step_h, (i + 1) * step_h
        # slight inset per course reads as individual stone rows
        res = bmesh.ops.create_cube(bm, size=1.0)
        for v in res["verts"]:
            v.co.x *= 2 * w
            v.co.y *= 2 * w
            v.co.z = z0 if v.co.z < 0 else z1
    # capstone
    w = base / courses / 2
    apex_z = height + step_h * 1.4
    top = [bm.verts.new((sx * w, sy * w, height)) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    apex = bm.verts.new((0, 0, apex_z))
    for i in range(4):
        bm.faces.new((top[i], top[(i + 1) % 4], apex))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(M.sandstone())
    return me


def build_pyramids(main_location, extra=(), **kw):
    """main_location: (x, y, z). extra: [((x, y, z), scale, rotation_z)] reusing the same mesh."""
    me = pyramid_mesh(**kw)
    main = bpy.data.objects.new("Pyramid", me)
    main.location = main_location
    bpy.context.scene.collection.objects.link(main)
    others = []
    for i, (loc, scale, rot) in enumerate(extra):
        o = bpy.data.objects.new("Pyramid.%d" % (i + 1), me)  # instance: shares mesh data
        o.location = loc
        o.scale = (scale, scale, scale)
        o.rotation_euler = (0, 0, rot)
        bpy.context.scene.collection.objects.link(o)
        others.append(o)
    return main, others
