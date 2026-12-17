# Outdoor environments added in job 8: beach (sand + sea), city street (building blocks along a paved
# street, sized around the camera path), space (lunar ground, starfield, a planet) and the night sky
# used by every outdoor preset at timeOfDay "night".
# Budget: terrain ~20k vertices (same as the desert), buildings are 8-vertex boxes, lamps are linked
# duplicates of one mesh, stars are a world shader (no geometry).
import math
import random

import bmesh
import bpy
from mathutils import Vector, noise

from . import environment, materials as M


def _link(o):
    bpy.context.scene.collection.objects.link(o)
    return o


# --- beach -------------------------------------------------------------------------------------

SHORE_Y = 11.0     # the sand starts to slope into the sea here (characters stay within |y| < 6)
SEA_LEVEL = -0.35


class BeachTerrain(environment.Terrain):
    """Low wind-blown sand that slopes under the sea beyond SHORE_Y."""

    def height(self, x, y):
        z = environment.Terrain.height(self, x, y)
        if y > SHORE_Y:
            z -= min(3.0, (y - SHORE_Y) * 0.09)
        return z


def build_beach(flat, n, wind=0.0):
    terrain = BeachTerrain(flat_zones=flat, seed=5, dune_height=0.9)
    ground = environment.build_terrain(terrain, name="Ground")
    ground.data.materials[0] = M.beach_sand(sea_level=SEA_LEVEL)
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=2, y_segments=2, size=500.0)
    me = bpy.data.meshes.new("Sea")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(M.water(frames=(1, n), wind=wind))
    sea = _link(bpy.data.objects.new("Sea", me))
    sea.location = (0, SHORE_Y + 480.0, SEA_LEVEL)
    sea.visible_shadow = False
    return terrain


# --- city street -------------------------------------------------------------------------------

FACADES = [(0.62, 0.5, 0.42), (0.72, 0.68, 0.6), (0.48, 0.3, 0.24), (0.8, 0.76, 0.68), (0.55, 0.56, 0.58), (0.66, 0.58, 0.46)]


def _box_world(name, lo, hi, mat):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co = Vector(tuple(lo[i] + (v.co[i] + 0.5) * (hi[i] - lo[i]) for i in range(3)))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    me.materials.append(mat)
    return _link(bpy.data.objects.new(name, me))


def street_half_width(bounds):
    xs = [p[0] for p in bounds["camera"]] + [p[0] for p in bounds["subjects"]]
    return max(7.0, max(abs(x) for x in xs) + 2.0)


def _ray_box(o, d, lo, hi):
    """Entry distance of the ray o + t*d (t >= 0) into the box lo..hi, or None."""
    t0, t1 = 0.0, 1e9
    for i in range(3):
        if abs(d[i]) < 1e-9:
            if not lo[i] <= o[i] <= hi[i]:
                return None
            continue
        a, b = (lo[i] - o[i]) / d[i], (hi[i] - o[i]) / d[i]
        t0, t1 = max(t0, min(a, b)), min(t1, max(a, b))
        if t0 > t1:
            return None
    return t0


def _keep_sunlit(lo, hi, sun_dir, points):
    """Height a building may have so it casts no shadow on the subject (rays from the subject toward
    the sun must pass over it). Returns the reduced height, or None when it must be left out."""
    h = hi[2]
    for p in points:
        for z in (0.3, 1.5):
            o = (p[0], p[1], z)
            t = _ray_box(o, sun_dir, lo, (hi[0], hi[1], h))
            if t is not None:
                h = min(h, z + t * sun_dir[2] - 0.5)
    return h if h >= 4.0 else None


def build_city(bounds, sun_dir=None, night=False, seed=4):
    """A street running toward +Y: paved ground, sidewalks with kerbs, blocks of buildings on both
    sides (heights 9-34 m, a cross street now and then) and a row closing the far end. The street
    is at least as wide as the camera path, so no camera position is ever inside a building."""
    rnd = random.Random(seed)
    hw = street_half_width(bounds)
    y_start = min(p[1] for p in bounds["camera"]) - 12.0
    paving = M.tiles("Paving", (0.46, 0.45, 0.43), (0.28, 0.27, 0.26), size=(0.8, 0.4), grout_w=0.01, roughness=0.75, variation=0.12)
    kerb = M.flat("Kerb", (0.6, 0.6, 0.58), roughness=0.7)
    _box_world("Street", (-hw - 40, y_start - 20, -0.1), (hw + 40, 240, 0.0), paving)
    side = min(4.0, hw * 0.35)  # sidewalk width; the middle is a car-free paved street
    for s in (-1, 1):
        x_in, x_out = s * (hw - side), s * hw
        tag = "L" if s < 0 else "R"
        _box_world("Sidewalk.%s" % tag, (min(x_in, x_out), y_start, 0), (max(x_in, x_out), 230, 0.14), paving)
        _box_world("Kerb.%s" % tag, (x_in - 0.06, y_start, 0), (x_in + 0.06, 230, 0.15), kerb)
    mats = [M.facade("Facade%d%s" % (i, "N" if night else ""), c, night=night) for i, c in enumerate(FACADES)]
    roof = M.flat("Roof", (0.2, 0.2, 0.21), roughness=0.9)
    count = 0
    for s in (-1, 1):
        y = y_start
        while y < 200 and count < 40:
            length = rnd.uniform(9, 20)
            depth = rnd.uniform(12, 18)
            h = rnd.uniform(9, 34) if y > 25 else rnd.uniform(9, 20)
            x_face = s * (hw + rnd.uniform(0.0, 0.4))
            lo = (min(x_face, x_face + s * depth), y, 0)
            hi = (max(x_face, x_face + s * depth), y + length, h)
            if sun_dir is not None and sun_dir[2] > 0.05:
                h = _keep_sunlit(lo, hi, sun_dir, bounds["subjects"])
                if h is None:  # would shade the subject: leave a gap (a small square)
                    y += length
                    continue
                hi = (hi[0], hi[1], h)
            _box_world("Building.%02d" % count, lo, hi, mats[rnd.randrange(len(mats))])
            _box_world("Building.%02d.Roof" % count, (lo[0], lo[1], h), (hi[0], hi[1], h + 0.6), roof)
            count += 1
            y += length + (rnd.uniform(8, 12) if rnd.random() < 0.18 else rnd.uniform(0.0, 0.4))
    for i, x in enumerate(range(int(-hw - 18), int(hw + 18), 14)):  # the far end of the street
        _box_world("Building.End%d" % i, (x, 205, 0), (x + 14, 220, rnd.uniform(14, 40)), mats[rnd.randrange(len(mats))])
        count += 1
    lamps = _street_lamps(hw - side + 0.5, max(p[1] for p in bounds["camera"]) + 2.0, bounds, night)
    return {"buildings": count, "streetWidth": round(2 * hw, 1), "lamps": lamps}


def _street_lamps(x_off, y_start, bounds, night):
    """Lamp posts on both sidewalks, starting in front of the camera (never next to it). At night
    the heads glow and the few lamps near the subject get a real point light."""
    bm = bmesh.new()
    from mathutils import Matrix
    bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.09, radius2=0.06, depth=4.6, matrix=Matrix.Translation((0, 0, 2.3)))
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((0, 0, 4.7)) @ Matrix.Diagonal((0.45, 0.45, 0.28, 1)))
    me = bpy.data.meshes.new("StreetLampMesh")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(M.flat("LampPost", (0.08, 0.09, 0.1), roughness=0.5, metallic=0.6))
    head = M.emissive("LampGlow", (1.0, 0.78, 0.45), 8.0 if night else 0.0)
    me.materials.append(head)
    for p in me.polygons:  # the box (last 6 faces) is the lamp head
        p.material_index = 1 if p.center.z > 4.5 else 0
    sy = sum(p[1] for p in bounds["subjects"]) / len(bounds["subjects"])
    n = 0
    lights = 0
    y = y_start
    while y < 120:
        for s in (-1, 1):
            o = _link(bpy.data.objects.new("StreetLamp.%02d" % n, me))
            o.location = (s * x_off, y + (7 if s > 0 else 0), 0.14)
            n += 1
            ly = o.location.y
            if night and lights < 6 and -8 < ly - sy < 30:
                L = bpy.data.lights.new("LampLight.%d" % lights, "POINT")
                L.energy, L.color = 2200, (1.0, 0.75, 0.45)
                L.shadow_soft_size = 0.3
                lo = _link(bpy.data.objects.new(L.name, L))
                lo.location = (s * x_off, ly, 4.45)
                lights += 1
        y += 14
    return n


# --- night sky (outdoor presets at night) and space --------------------------------------------

def star_world(name, horizon=(0.02, 0.03, 0.07), zenith=(0.002, 0.003, 0.008), strength=1.0, stars=1.0):
    """World shader: a dark gradient (horizon -> zenith) plus procedural stars (tiny Voronoi cells
    on the view direction). No textures, no geometry."""
    world = bpy.data.worlds.new(name)
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes["Background"]
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    up = nt.nodes.new("ShaderNodeMapRange")
    up.inputs["From Min"].default_value = 0.0
    up.inputs["From Max"].default_value = 0.6
    nt.links.new(sep.outputs["Z"], up.inputs["Value"])
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    nt.links.new(up.outputs["Result"], mix.inputs[0])
    mix.inputs[6].default_value = (*horizon, 1)
    mix.inputs[7].default_value = (*zenith, 1)
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = 260.0
    if "Randomness" in vor.inputs:
        vor.inputs["Randomness"].default_value = 1.0
    nt.links.new(tc.outputs["Generated"], vor.inputs["Vector"])
    dot = nt.nodes.new("ShaderNodeMapRange")  # small distance to a cell centre = a star
    dot.inputs["From Min"].default_value = 0.06
    dot.inputs["From Max"].default_value = 0.0
    dot.inputs["To Max"].default_value = 6.0 * stars
    nt.links.new(vor.outputs["Distance"], dot.inputs["Value"])
    bright = nt.nodes.new("ShaderNodeMath")  # vary star brightness with the cell's random colour
    bright.operation = "MULTIPLY"
    nt.links.new(dot.outputs["Result"], bright.inputs[0])
    nt.links.new(vor.outputs["Color"], bright.inputs[1])
    above = nt.nodes.new("ShaderNodeMath")  # no stars below the horizon
    above.operation = "GREATER_THAN"
    above.inputs[1].default_value = -0.02
    nt.links.new(sep.outputs["Z"], above.inputs[0])
    mask = nt.nodes.new("ShaderNodeMath")
    mask.operation = "MULTIPLY"
    nt.links.new(bright.outputs["Value"], mask.inputs[0])
    nt.links.new(above.outputs["Value"], mask.inputs[1])
    add = nt.nodes.new("ShaderNodeMix")
    add.data_type = "RGBA"
    add.blend_type = "ADD"
    add.inputs[0].default_value = 1.0
    nt.links.new(mix.outputs[2], add.inputs[6])
    nt.links.new(mask.outputs["Value"], add.inputs[7])
    nt.links.new(add.outputs[2], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = strength
    # stars must not light the scene: the world light (ambient) uses only the gradient
    lp = nt.nodes.new("ShaderNodeLightPath")
    amb = nt.nodes.new("ShaderNodeBackground")
    nt.links.new(mix.outputs[2], amb.inputs["Color"])
    amb.inputs["Strength"].default_value = strength
    sel = nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(lp.outputs["Is Camera Ray"], sel.inputs[0])
    nt.links.new(amb.outputs[0], sel.inputs[1])
    nt.links.new(bg.outputs[0], sel.inputs[2])
    out = nt.nodes["World Output"]
    nt.links.new(sel.outputs[0], out.inputs["Surface"])
    bpy.context.scene.world = world
    return world


def build_moon(direction, distance=700.0, radius=9.0):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=12, radius=radius)
    me = bpy.data.meshes.new("Moon")
    bm.to_mesh(me)
    bm.free()
    me.materials.append(M.emissive("MoonGlow", (0.85, 0.88, 0.95), 3.0))
    o = _link(bpy.data.objects.new("Moon", me))
    o.location = Vector(direction).normalized() * distance
    o.visible_shadow = False
    return o


def night_sky(moon_dir, haze_density=0.0, haze_color=(0.35, 0.42, 0.6), stars=1.0, moon=True, anisotropy=0.4):
    """stars / moon (job 10): an overcast night (rain, fog) hides the moon and dims the stars."""
    star_world("NightSky", horizon=(0.03, 0.05, 0.11), zenith=(0.004, 0.006, 0.016), strength=1.0, stars=stars)
    if moon:
        build_moon(moon_dir)
    if haze_density > 0:
        environment.build_haze(haze_density, color=haze_color, anisotropy=anisotropy)
    return {"sky": "night", "moon": [round(c, 2) for c in moon_dir]}


class MoonTerrain(environment.Terrain):
    """Gently rolling regolith with bowl craters (raised rims); flat around the characters."""

    def __init__(self, flat_zones, seed=9):
        super().__init__(flat_zones, seed=seed, dune_height=1.4)
        rnd = random.Random(seed)
        self.craters = []
        while len(self.craters) < 26:
            x, y = rnd.uniform(-120, 120), rnd.uniform(-20, 125)
            r = rnd.uniform(4, 22)
            if all(math.hypot(x - fx, y - fy) > r + r1 * 0.6 for fx, fy, _, r1 in flat_zones):
                self.craters.append((x, y, r, r * rnd.uniform(0.12, 0.2)))

    def height(self, x, y):
        p = Vector((x * 0.03, y * 0.03, 0)) + self.seed
        z = self.h * noise.noise(p)
        for cx, cy, r, depth in self.craters:
            d = math.hypot(x - cx, y - cy) / r
            if d < 1.0:
                z += -depth * (1 - d * d) + depth * 0.35 * d ** 6
            elif d < 1.5:
                z += depth * 0.35 * (1 - (d - 1) / 0.5) ** 2
        keep = 1.0
        for fx, fy, r0, r1 in self.flat:
            keep = min(keep, environment.smoothstep(r0, r1, math.hypot(x - fx, y - fy)))
        return z * keep


def build_space(flat):
    """Lunar surface under a black starry sky, a blue planet low above the horizon, hard sunlight
    (no atmosphere) and a faint blue 'earthshine' fill so faces in shadow are not pure black."""
    terrain = MoonTerrain(flat)
    ground = environment.build_terrain(terrain, name="Ground")
    ground.data.materials[0] = M.regolith()
    star_world("Space", horizon=(0.004, 0.005, 0.01), zenith=(0.0, 0.0, 0.0), strength=1.0, stars=1.4)
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=24, radius=1.0)
    me = bpy.data.meshes.new("Planet")
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(M.planet())
    planet = _link(bpy.data.objects.new("Planet", me))
    planet.location = (-25, 430, 100)
    planet.scale = (42, 42, 42)
    planet.rotation_euler = (0.4, 0.2, 1.0)
    planet.visible_shadow = False
    from . import camera_light
    # raking light from the left: crater rims and the subject's shape both read
    camera_light.build_sun((-0.85, -0.12, 0.32), strength=4.2, angle_deg=0.5, color=(1.0, 0.98, 0.95))
    fill = bpy.data.lights.new("Earthshine", "SUN")
    fill.energy, fill.color = 0.35, (0.6, 0.75, 1.0)
    if hasattr(fill, "use_shadow"):
        fill.use_shadow = False
    fo = _link(bpy.data.objects.new("Earthshine", fill))
    fo.rotation_euler = Vector((0.5, -0.8, 0.35)).to_track_quat("Z", "Y").to_euler()
    return terrain
