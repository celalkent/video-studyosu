# Desert environment: dune terrain, instanced rocks, an obelisk and drifting sand dust.
# Budget for RTX 4050 / 6 GB: terrain ~20k vertices, repeated objects share one mesh (linked
# duplicates = instancing), all textures procedural.
import math
import random

import bmesh
import bpy
from mathutils import Vector, noise

from . import materials as M


def _link(obj, coll=None):
    (coll or bpy.context.scene.collection).objects.link(obj)
    return obj


def smoothstep(a, b, x):
    t = max(0.0, min(1.0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)


class Terrain:
    """Height field shared by the terrain mesh and everything placed on it."""

    def __init__(self, flat_zones, seed=7, dune_height=5.5):
        self.flat = flat_zones  # [(x, y, inner_radius, outer_radius)] kept at z=0
        self.seed = Vector((seed * 13.1, seed * 7.7, 0))
        self.h = dune_height

    def height(self, x, y):
        p = Vector((x * 0.018, y * 0.022, 0)) + self.seed
        # big dunes (ridged) + rolling swell
        dunes = (1 - abs(noise.noise(p))) ** 2.2
        swell = noise.noise(p * 0.35 + Vector((3.3, 1.7, 0))) * 0.5 + 0.5
        z = self.h * (0.65 * dunes + 0.55 * swell) - self.h * 0.45
        keep = 1.0
        for fx, fy, r0, r1 in self.flat:
            d = math.hypot(x - fx, y - fy)
            keep = min(keep, smoothstep(r0, r1, d))
        return z * keep


def build_terrain(terrain, size=260.0, res=140, name="Desert"):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=res, y_segments=res, size=size / 2)
    for v in bm.verts:
        v.co.z = terrain.height(v.co.x, v.co.y)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    obj = _link(bpy.data.objects.new(name, me))
    obj.data.materials.append(M.sand())
    return obj


def build_rocks(terrain, count=16, seed=3, area=((-40, 40), (-6, 60)), avoid=()):
    """One low-poly rock mesh, many linked duplicates (instancing)."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    for v in bm.verts:
        v.co *= 0.75 + rnd.random() * 0.45
        v.co.z *= 0.6
    me = bpy.data.meshes.new("RockMesh")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(M.sandstone("RockStone", base=(0.55, 0.42, 0.3)))
    placed = []
    tries = 0
    while len(placed) < count and tries < count * 20:
        tries += 1
        x = rnd.uniform(*area[0])
        y = rnd.uniform(*area[1])
        if any(math.hypot(x - ax, y - ay) < ar for ax, ay, ar in avoid):
            continue
        s = rnd.uniform(0.25, 1.3)
        o = _link(bpy.data.objects.new("Rock.%02d" % len(placed), me))  # shares `me`
        o.location = (x, y, terrain.height(x, y) - s * 0.15)
        o.rotation_euler = (rnd.uniform(-0.2, 0.2), rnd.uniform(-0.2, 0.2), rnd.uniform(0, math.tau))
        o.scale = (s * rnd.uniform(0.8, 1.4), s, s)
        placed.append(o)
    return placed


def build_obelisk(location, height=7.0, base=0.9, name="Obelisk"):
    bm = bmesh.new()
    top = base * 0.62
    shaft = height * 0.9
    verts = []
    for z, w in ((0, base), (shaft, top)):
        for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
            verts.append(bm.verts.new((sx * w / 2, sy * w / 2, z)))
    apex = bm.verts.new((0, 0, height))
    b, t = verts[:4], verts[4:]
    bm.faces.new(list(reversed(b)))
    for i in range(4):
        j = (i + 1) % 4
        bm.faces.new((b[i], b[j], t[j], t[i]))
        bm.faces.new((t[i], t[j], apex))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(M.sandstone("ObeliskStone", base=(0.78, 0.6, 0.42)))
    obj = _link(bpy.data.objects.new(name, me))
    obj.location = location
    bev = obj.modifiers.new("Bevel", "BEVEL")
    bev.width = 0.03
    bev.segments = 2
    return obj


def build_dust(count=70, seed=11, box=((-9, 9), (-6, 6), (0.1, 2.4)), drift=(1.6, 0.3, 0.15), frames=(1, 150)):
    """Sand grains blown by the wind: one tiny shared mesh, keyframed drift."""
    rnd = random.Random(seed)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1, radius=0.012)
    me = bpy.data.meshes.new("DustMesh")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(M.flat("Dust", (0.85, 0.7, 0.5), roughness=0.9))
    out = []
    for i in range(count):
        o = _link(bpy.data.objects.new("Dust.%03d" % i, me))
        start = Vector((rnd.uniform(*box[0]), rnd.uniform(*box[1]), rnd.uniform(*box[2])))
        speed = rnd.uniform(0.6, 1.4)
        s = rnd.uniform(0.6, 1.8)
        o.scale = (s, s, s)
        o.location = start
        o.keyframe_insert("location", frame=frames[0])
        dur = (frames[1] - frames[0]) / 30.0
        o.location = start + Vector(drift) * speed * dur
        o.keyframe_insert("location", frame=frames[1])
        out.append(o)
    return out


def build_sky(sun_dir, strength=0.35, haze_density=0.0, haze_color=None, anisotropy=0.4):
    """Physical sky matching the sun lamp; optional thin world haze for depth (aerial perspective)."""
    scene = bpy.context.scene
    world = bpy.data.worlds.new("DesertSky")
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes["Background"]
    out = nt.nodes["World Output"]
    sky = nt.nodes.new("ShaderNodeTexSky")
    kind = None
    for k in ("MULTIPLE_SCATTERING", "NISHITA", "SINGLE_SCATTERING", "HOSEK_WILKIE", "PREETHAM"):
        try:
            sky.sky_type = k
            kind = k
            break
        except (TypeError, ValueError):
            continue
    elev = math.asin(max(-1.0, min(1.0, sun_dir.z)))
    azim = math.atan2(sun_dir.x, sun_dir.y)
    for attr, val in (("sun_elevation", elev), ("sun_rotation", azim % math.tau), ("sun_disc", False),
                      ("altitude", 300.0), ("air_density", 1.0), ("dust_density", 1.2), ("ozone_density", 1.0)):
        if hasattr(sky, attr):
            try:
                setattr(sky, attr, val)
            except (TypeError, ValueError):
                pass
    if kind in ("HOSEK_WILKIE", "PREETHAM") and hasattr(sky, "sun_direction"):
        sky.sun_direction = sun_dir
    nt.links.new(sky.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = strength
    scene.world = world
    if haze_density > 0:
        build_haze(haze_density, **({"color": haze_color} if haze_color else {}), anisotropy=anisotropy)
    return {"skyType": kind, "sunElevationDeg": round(math.degrees(elev), 1), "haze": haze_density}


def build_haze(density, size=(420.0, 420.0, 70.0), color=(0.96, 0.86, 0.72), anisotropy=0.4):
    """Aerial perspective: a bounded volume around the scene. A *world* volume would be infinite
    and swallow the sun and the sky completely (renders black), so the haze is a finite box."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    me = bpy.data.meshes.new("HazeMesh")
    bm.to_mesh(me)
    bm.free()
    mat = bpy.data.materials.new("Haze")
    mat.use_nodes = True
    nt = mat.node_tree
    for n in list(nt.nodes):
        if n.type != "OUTPUT_MATERIAL":
            nt.nodes.remove(n)
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    vol = nt.nodes.new("ShaderNodeVolumePrincipled")
    vol.inputs["Density"].default_value = density
    vol.inputs["Color"].default_value = (*color, 1)
    if "Anisotropy" in vol.inputs:
        vol.inputs["Anisotropy"].default_value = anisotropy
    nt.links.new(vol.outputs["Volume"], out.inputs["Volume"])
    me.materials.append(mat)
    obj = _link(bpy.data.objects.new("Haze", me))
    obj.scale = size
    obj.location = (0, size[1] / 2 - 40, size[2] / 2 - 5)
    obj.visible_shadow = False  # haze must not shade the ground
    return obj
