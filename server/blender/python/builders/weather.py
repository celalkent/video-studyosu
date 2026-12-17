# Weather (job 10): rain, wind and fog, plus the storm look that comes with them (overcast sky, weaker and softer
# sun, wet ground). The channel names must match shotSpec.js WEATHER (a test checks this). Values are 0..1 and
# already zero indoors and in space (shotSpec.normalizeWeather); scenes/generic.py also skips those presets.
#
# Cheap on purpose (EEVEE, RTX 4050 / 6 GB):
#  - rain: RAIN_LAYERS meshes of thin camera-facing quads ("streaks", stretched along the fall direction to fake
#    motion blur), placed only in a box in front of the camera path. Each mesh is a vertically repeating tile
#    moved by one keyframe per frame (a sawtooth), so the fall is seamless and deterministic per frame: no
#    particle cache, nothing to bake, any frame can be rendered alone. Streak count <= RAIN_MAX_STREAKS.
#  - wind: keyframed rotations (sway) of trees, palms, open umbrellas (standing or held in the hand: only the
#    umbrella moves, never the character; job 12: an umbrella leans into the wind in world space and its canopy
#    rim ripples through shape keys), drifting clouds, a choppier sea and faster desert dust.
#  - fog: the bounded haze volume of builders/environment.py made denser and grey (no extra volume object).
import math
import random

import bmesh
import bpy
from mathutils import Vector, noise

WEATHER = ("rain", "wind", "fog")
RAIN_MAX_STREAKS = 24000   # at rain 1, all layers together (each streak is one quad, stored twice for the wrap)
RAIN_LAYERS = 3
FALL_SPEED = 9.0           # m/s (big raindrops)
WIND_SPEED = 6.0           # horizontal rain drift at wind 1, m/s; the wind blows toward +x (screen right)
FPS = 30
NO_WEATHER = ("studio", "room", "classroom", "lab", "space")


def resolve(w):
    """{rain, wind, fog} clamped to 0..1; missing / invalid values are 0."""
    out = {}
    for k in WEATHER:
        try:
            v = float((w or {}).get(k, 0) or 0)
        except (TypeError, ValueError, AttributeError):
            v = 0.0
        out[k] = min(1.0, max(0.0, v if v == v else 0.0))
    return out


def mist_amount(w):
    """Fog seen in the shot: explicit fog, or the grey veil heavy rain brings with it."""
    return max(w["fog"], 0.35 * w["rain"])


def fog_density(mist):
    """Haze-volume density: mist 1 -> ~35 m visibility, 0.7 -> ~70 m, 0.3 (rain 0.85) -> ~300 m."""
    return 0.003 + 0.08 * mist * mist


def overcast(w):
    """0..0.9: how grey the sky and how weak the sun are."""
    return min(0.9, 0.85 * w["rain"] + 0.5 * w["fog"])


def _link(o):
    bpy.context.scene.collection.objects.link(o)
    return o


def _bsdf(mat):
    return next((n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None) if mat and mat.node_tree else None


# --- storm sky, sun ------------------------------------------------------------------------------

WARM_BAND = (2.4, 1.05, 0.35)   # multiplier of the grey storm sky at the horizon under a setting sun
WARM_SKY = (1.12, 1.0, 0.86)     # the rest of a stormy sunset sky: dark but warm, not neutral grey
WARM_SUN = (1.0, 0.52, 0.26)


def storm_sky(world, k, warm=False, sun_dir=None):
    """Overcast: every Background colour of the world desaturated and darkened (the Nishita sky turns grey,
    keeping its brightness gradient). warm (sunset): less grey, and a warm orange band low on the horizon,
    strongest toward the sun, as if the low sun shone under the clouds."""
    if world is None or not world.use_nodes or k <= 0:
        return
    nt = world.node_tree
    for bg in [n for n in nt.nodes if n.type == "BACKGROUND"]:
        col = bg.inputs["Color"]
        if col.is_linked:
            src = col.links[0].from_socket
            hsv = nt.nodes.new("ShaderNodeHueSaturation")
            hsv.inputs["Saturation"].default_value = 1.0 - (0.45 if warm else 0.85) * k
            hsv.inputs["Value"].default_value = 1.0 - (0.3 if warm else 0.4) * k
            nt.links.new(src, hsv.inputs["Color"])
            out = hsv.outputs["Color"]
            if warm:
                out = _warm_horizon(nt, out, k, sun_dir)
            nt.links.new(out, col)
        else:
            c = col.default_value
            g = (c[0] + c[1] + c[2]) / 3
            col.default_value = tuple(((1 - k) * c[i] + k * g) * (1 - 0.4 * k) * (WARM_SKY[i] if warm else 1.0) for i in range(3)) + (1,)


def _warm_horizon(nt, colour, k, sun_dir):
    """colour x tint, tint = WARM_SKY overhead -> WARM_BAND near the horizon (x 0.35..1 by the sun's azimuth)."""
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])  # world: the view direction
    band = nt.nodes.new("ShaderNodeMapRange")
    band.interpolation_type = "SMOOTHSTEP"
    band.inputs["From Min"].default_value = -0.03
    band.inputs["From Max"].default_value = 0.28
    band.inputs["To Min"].default_value = 1.0
    band.inputs["To Max"].default_value = 0.0
    nt.links.new(sep.outputs["Z"], band.inputs["Value"])
    fac = band.outputs["Result"]
    if sun_dir is not None:
        sx, sy = sun_dir[0], sun_dir[1]
        ln = math.hypot(sx, sy) or 1.0
        dot = nt.nodes.new("ShaderNodeVectorMath")
        dot.operation = "DOT_PRODUCT"
        dot.inputs[1].default_value = (sx / ln, sy / ln, 0.0)
        nt.links.new(tc.outputs["Generated"], dot.inputs[0])
        az = nt.nodes.new("ShaderNodeMapRange")
        az.inputs["From Min"].default_value = -1.0
        az.inputs["From Max"].default_value = 1.0
        az.inputs["To Min"].default_value = 0.35
        az.inputs["To Max"].default_value = 1.0
        nt.links.new(dot.outputs["Value"], az.inputs["Value"])
        mul = nt.nodes.new("ShaderNodeMath")
        mul.operation = "MULTIPLY"
        nt.links.new(fac, mul.inputs[0])
        nt.links.new(az.outputs["Result"], mul.inputs[1])
        fac = mul.outputs[0]
    tint = nt.nodes.new("ShaderNodeMix")
    tint.data_type = "RGBA"
    nt.links.new(fac, tint.inputs[0])
    tint.inputs[6].default_value = (*WARM_SKY, 1)
    s = min(1.0, 0.4 + k)  # the heavier the storm, the more the band has to make up for
    tint.inputs[7].default_value = tuple(1.0 + (c - 1.0) * s for c in WARM_BAND) + (1,)
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.blend_type = "MULTIPLY"
    mix.inputs[0].default_value = 1.0
    nt.links.new(colour, mix.inputs[6])
    nt.links.new(tint.outputs[2], mix.inputs[7])
    return mix.outputs[2]


HAZE_BAND = (1.0, 0.42, 0.12)   # far, low haze of a stormy sunset: the light of the low sun under the clouds


def warm_haze(k, sun_dir=None, emission=0.005):
    """Stormy sunset: the far, low part of the haze volume (that is where the horizon is seen through it)
    turns orange and glows a little, so a warm band stays on the horizon although the sky behind the rain
    veil is grey. Near and high haze keeps its colour. Returns True when the haze material was found."""
    mat = bpy.data.materials.get("Haze")
    obj = bpy.data.objects.get("Haze")
    if mat is None or obj is None or not mat.use_nodes or k <= 0:
        return False
    nt = mat.node_tree
    vol = next((n for n in nt.nodes if n.type == "PRINCIPLED_VOLUME"), None)
    if vol is None:
        return False
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs[0])  # the box is a unit cube scaled to its size
    sx, sy, sz = obj.scale
    ox, oy, oz = obj.location
    # world distance from the scene centre (0, 0) and height above the ground, from the box-local coordinates
    wx = nt.nodes.new("ShaderNodeMath")
    wx.operation = "MULTIPLY_ADD"
    nt.links.new(sep.outputs["X"], wx.inputs[0])
    wx.inputs[1].default_value = sx
    wx.inputs[2].default_value = ox
    wy = nt.nodes.new("ShaderNodeMath")
    wy.operation = "MULTIPLY_ADD"
    nt.links.new(sep.outputs["Y"], wy.inputs[0])
    wy.inputs[1].default_value = sy
    wy.inputs[2].default_value = oy
    wz = nt.nodes.new("ShaderNodeMath")
    wz.operation = "MULTIPLY_ADD"
    nt.links.new(sep.outputs["Z"], wz.inputs[0])
    wz.inputs[1].default_value = sz
    wz.inputs[2].default_value = oz
    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(wx.outputs[0], comb.inputs["X"])
    nt.links.new(wy.outputs[0], comb.inputs["Y"])
    ln = nt.nodes.new("ShaderNodeVectorMath")
    ln.operation = "LENGTH"
    nt.links.new(comb.outputs[0], ln.inputs[0])
    far = nt.nodes.new("ShaderNodeMapRange")
    far.interpolation_type = "SMOOTHSTEP"
    far.inputs["From Min"].default_value = 70.0
    far.inputs["From Max"].default_value = 170.0
    nt.links.new(ln.outputs["Value"], far.inputs["Value"])
    low = nt.nodes.new("ShaderNodeMapRange")
    low.interpolation_type = "SMOOTHSTEP"
    low.inputs["From Min"].default_value = 3.0
    low.inputs["From Max"].default_value = 40.0
    low.inputs["To Min"].default_value = 1.0
    low.inputs["To Max"].default_value = 0.0
    nt.links.new(wz.outputs[0], low.inputs["Value"])
    band = nt.nodes.new("ShaderNodeMath")
    band.operation = "MULTIPLY"
    nt.links.new(far.outputs["Result"], band.inputs[0])
    nt.links.new(low.outputs["Result"], band.inputs[1])
    col = nt.nodes.new("ShaderNodeMix")
    col.data_type = "RGBA"
    nt.links.new(band.outputs[0], col.inputs[0])
    col.inputs[6].default_value = tuple(vol.inputs["Color"].default_value)
    col.inputs[7].default_value = (*HAZE_BAND, 1)
    nt.links.new(col.outputs[2], vol.inputs["Color"])
    if "Emission Color" in vol.inputs and "Emission Strength" in vol.inputs:
        vol.inputs["Emission Color"].default_value = (*HAZE_BAND, 1)
        em = nt.nodes.new("ShaderNodeMath")
        em.operation = "MULTIPLY"
        em.inputs[1].default_value = emission * min(1.0, 0.4 + k)
        nt.links.new(band.outputs[0], em.inputs[0])
        nt.links.new(em.outputs[0], vol.inputs["Emission Strength"])
    return True


def soften_sun(sun, k, warm=False):
    """Sun dimmed and its shadows softened under clouds. warm (sunset): it still glows orange from under the
    clouds, a little less dimmed."""
    if sun is None or k <= 0:
        return
    sun.data.energy *= 1.0 - (0.5 if warm else 0.7) * k
    sun.data.angle = math.radians(0.6 + 14.0 * k)
    if warm:
        sun.data.color = WARM_SUN


# --- wet ground ----------------------------------------------------------------------------------

WET_OBJECTS = ("Ground", "Street")
WET_PREFIXES = ("Sidewalk.", "Kerb.")


def _wet(mat, k):
    bsdf = _bsdf(mat)
    if bsdf is None:
        return
    nt = mat.node_tree
    rough = bsdf.inputs["Roughness"]
    f = 1.0 - 0.6 * k
    if rough.is_linked:
        src = rough.links[0].from_socket
        mul = nt.nodes.new("ShaderNodeMath")
        mul.operation = "MULTIPLY"
        mul.inputs[1].default_value = f
        nt.links.new(src, mul.inputs[0])
        nt.links.new(mul.outputs[0], rough)
    else:
        rough.default_value *= f
    base = bsdf.inputs["Base Color"]
    d = 1.0 - 0.3 * k  # wet surfaces are darker
    if base.is_linked:
        src = base.links[0].from_socket
        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs[0].default_value = 1.0
        nt.links.new(src, mix.inputs[6])
        mix.inputs[7].default_value = (d, d, d, 1)
        nt.links.new(mix.outputs[2], base)
    else:
        c = base.default_value
        base.default_value = (c[0] * d, c[1] * d, c[2] * d, c[3])


def wet_ground(k):
    done = set()
    for o in bpy.data.objects:
        if o.type != "MESH" or not (o.name in WET_OBJECTS or o.name.startswith(WET_PREFIXES)):
            continue
        for m in o.data.materials:
            if m and m.name not in done:
                done.add(m.name)
                _wet(m, k)
    return sorted(done)


# --- rain ----------------------------------------------------------------------------------------

def _rain_material(night, dry_zones):
    """Thin, slightly self-lit, semi-transparent streaks. dry_zones: [(object, radius, top_z)] of open umbrellas:
    in the umbrella's own space (it may sway and walk) no streak is drawn below the canopy."""
    mat = bpy.data.materials.new("RainStreak")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = _bsdf(mat)
    col = (0.78, 0.82, 0.9, 1)
    bsdf.inputs["Base Color"].default_value = col
    bsdf.inputs["Roughness"].default_value = 0.2
    for key in ("Emission Color", "Emission"):
        if key in bsdf.inputs:
            bsdf.inputs[key].default_value = col
            break
    if "Emission Strength" in bsdf.inputs:
        bsdf.inputs["Emission Strength"].default_value = 0.18 if night else 0.55
    alpha = 0.16 if night else 0.32
    a_sock = None
    for obj, radius, top in dry_zones:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        tc.object = obj
        sep = nt.nodes.new("ShaderNodeSeparateXYZ")
        nt.links.new(tc.outputs["Object"], sep.inputs[0])
        flat = nt.nodes.new("ShaderNodeCombineXYZ")
        nt.links.new(sep.outputs["X"], flat.inputs["X"])
        nt.links.new(sep.outputs["Y"], flat.inputs["Y"])
        ln = nt.nodes.new("ShaderNodeVectorMath")
        ln.operation = "LENGTH"
        nt.links.new(flat.outputs[0], ln.inputs[0])
        inside = nt.nodes.new("ShaderNodeMath")
        inside.operation = "LESS_THAN"
        inside.inputs[1].default_value = radius
        nt.links.new(ln.outputs["Value"], inside.inputs[0])
        below = nt.nodes.new("ShaderNodeMath")
        below.operation = "LESS_THAN"
        below.inputs[1].default_value = top
        nt.links.new(sep.outputs["Z"], below.inputs[0])
        dry = nt.nodes.new("ShaderNodeMath")
        dry.operation = "MULTIPLY"
        nt.links.new(inside.outputs[0], dry.inputs[0])
        nt.links.new(below.outputs[0], dry.inputs[1])
        keep = nt.nodes.new("ShaderNodeMath")
        keep.operation = "SUBTRACT"
        keep.inputs[0].default_value = 1.0
        nt.links.new(dry.outputs[0], keep.inputs[1])
        mul = nt.nodes.new("ShaderNodeMath")
        mul.operation = "MULTIPLY"
        if a_sock is None:
            mul.inputs[0].default_value = alpha
        else:
            nt.links.new(a_sock, mul.inputs[0])
        nt.links.new(keep.outputs[0], mul.inputs[1])
        a_sock = mul.outputs[0]
    if a_sock is None:
        bsdf.inputs["Alpha"].default_value = alpha
    else:
        nt.links.new(a_sock, bsdf.inputs["Alpha"])
    if hasattr(mat, "surface_render_method"):  # EEVEE Next (4.2+)
        mat.surface_render_method = "BLENDED"
    elif hasattr(mat, "blend_method"):
        mat.blend_method = "BLEND"
    if hasattr(mat, "use_backface_culling"):
        mat.use_backface_culling = False
    return mat


def build_rain(amount, wind, bounds, n, night=False, dry_zones=(), seed=21):
    """Rain in the box the camera actually looks into: from 2 m in front of the nearest camera position to
    22 m behind the furthest subject, 16 m (+ wind drift) to each side of the camera path, ground to 13 m."""
    if amount <= 0:
        return None
    cams = [Vector(p) for p in bounds["camera"]]
    subs = [Vector(p) for p in bounds["subjects"]] or [Vector((0, 0, 0))]
    xs = [p.x for p in cams + subs]
    y0 = min(p.y for p in cams) + 2.0      # a streak right at the lens would be a big white bar
    y1 = max(p.y for p in subs) + 22.0
    z0, H = -0.6, 13.6
    mat = _rain_material(night, list(dry_zones))
    total = int(RAIN_MAX_STREAKS * min(1.0, amount))
    rnd = random.Random(seed)
    out = []
    for layer, speed in enumerate((0.88, 1.0, 1.12)[:RAIN_LAYERS]):
        vz = FALL_SPEED * speed
        vx = WIND_SPEED * wind * speed
        T = H / vz                          # one tile height per period
        drift = vx * T
        x0, x1 = min(xs) - 16.0 - drift, max(xs) + 16.0
        d = Vector((vx, 0, -vz)).normalized()
        side = Vector((d.z, 0, -d.x)).normalized()
        L = (0.5 + 0.3 * amount) * speed    # streak length: ~2 frames of fall (fake motion blur)
        w = 0.011
        bm = bmesh.new()
        # the tile repeats every (-drift, 0, H): what leaves at the bottom comes back from the copy above
        for _ in range(total // RAIN_LAYERS):
            p = Vector((rnd.uniform(x0, x1), rnd.uniform(y0, y1), rnd.uniform(z0, z0 + H)))
            for off in (Vector((0, 0, 0)), Vector((-drift, 0, H))):
                c = p + off
                a, b = c - d * (L / 2), c + d * (L / 2)
                vs = [bm.verts.new(a - side * (w / 2)), bm.verts.new(a + side * (w / 2)),
                      bm.verts.new(b + side * (w / 2)), bm.verts.new(b - side * (w / 2))]
                bm.faces.new(vs)
        me = bpy.data.meshes.new("Rain.%d" % layer)
        bm.to_mesh(me)
        bm.free()
        me.materials.append(mat)
        o = _link(bpy.data.objects.new("Rain.%d" % layer, me))
        o.visible_shadow = False
        if hasattr(o, "visible_volume_scatter"):
            o.visible_volume_scatter = False
        phase = rnd.uniform(0, T)
        for f in range(1, n + 1):
            k = (((f - 1) / FPS + phase) % T) / T
            o.location = (drift * k, 0, -H * k)
            o.keyframe_insert("location", frame=f)
        out.append(o.name)
    return {"streaks": (total // RAIN_LAYERS) * RAIN_LAYERS, "layers": len(out), "box": [round(min(xs) - 16, 1), round(max(xs) + 16, 1), round(y0, 1), round(y1, 1)]}


# --- wind ----------------------------------------------------------------------------------------
# Job 12: the wind has to read in a single frame. Everything that sways scales with wind_visible(wind) (a light
# breeze still moves things a little), and an open umbrella leans INTO the wind (its shaft parallel to the rain
# streaks, which fall toward +x: the canopy faces the rain, the way people tilt an umbrella or a beach parasol),
# rocks back and forth in gusts, and its canopy edge ripples (shape keys).
UMBRELLA_LEAN_DEG = 18.5      # at wind 1 (wind 0.8 -> ~15 degrees)
UMBRELLA_SWAY_DEG = 6.0       # gusts push it back toward upright, around the lean
HELD_LEAN_DEG = 10.0          # a held umbrella: the hand holds it more upright
CANOPY_WAVE = 0.075           # canopy rim ripple amplitude at wind 1 (m, at umbrella scale 1)


def wind_visible(wind):
    """Motion amplitude factor 0..1: grows faster than the wind so a light breeze (0.2-0.35) still shows."""
    return max(0.0, min(1.0, wind)) ** 0.6


def umbrella_lean(wind):
    """World tilt (ax, ay) in radians of an open umbrella at rest in the wind: a rotation about world y,
    negative = the top toward -x, against the wind (rain drifts toward +x, WIND_SPEED)."""
    return 0.0, -math.radians(UMBRELLA_LEAN_DEG) * max(0.0, min(1.0, wind))


def rain_angle(wind):
    """Angle of the rain streaks from the vertical (rad) for a wind value (see build_rain)."""
    return math.atan2(WIND_SPEED * wind, FALL_SPEED)


def _gust(t, seed):
    return noise.noise(Vector((t * 0.45, seed * 3.7, 0.5)))


def _tilt(rot_z, ax, ay):
    """A small world-space tilt (rotation vector (ax, ay, 0)) as local Euler x/y of an object turned rot_z."""
    c, s = math.cos(-rot_z), math.sin(-rot_z)
    return ax * c - ay * s, ax * s + ay * c


def _frames(n, step=2):
    return list(range(1, n + 1, step)) + ([n] if (n - 1) % step else [])


def _key_rotation(obj, delta, n, step=2):
    base = Vector(obj.rotation_euler)
    for f in _frames(n, step):
        dx, dy, dz = delta((f - 1) / FPS)
        obj.rotation_euler = (base.x + dx, base.y + dy, base.z + dz)
        obj.keyframe_insert("rotation_euler", frame=f)
    obj.rotation_euler = base


def _sway_upright(root, wind, n, seed, lean_deg, freq):
    """Plants: lean downwind (+x) and rock back and forth, with gusts."""
    A = math.radians(lean_deg) * wind_visible(wind)
    rz = root.rotation_euler.z
    ph = seed * 1.7

    def delta(t):
        ay = A * (0.55 + 0.45 * math.sin(math.tau * freq * t + ph) + 0.35 * _gust(t, seed))
        ax = A * 0.3 * math.sin(math.tau * freq * 1.33 * t + ph * 2)
        lx, ly = _tilt(rz, ax, ay)
        return lx, ly, 0.0
    _key_rotation(root, delta, n)


def _umbrella_tilt(t, wind, seed, lean_deg, sway_deg):
    """World tilt (ax, ay) of an umbrella at time t: the lean into the wind, pushed back by gusts."""
    _, lean = umbrella_lean(wind)
    lean *= lean_deg / UMBRELLA_LEAN_DEG
    S = math.radians(sway_deg) * wind_visible(wind)
    ph = seed * 1.3
    g = _gust(t, seed)
    ay = lean + S * (0.6 * math.sin(math.tau * 0.75 * t + ph) + 0.25 * math.sin(math.tau * 2.1 * t + 2 * ph) + 0.7 * g)
    ax = S * 0.45 * math.sin(math.tau * 0.55 * t + ph * 3)
    return ax, ay


def _standing_umbrella(root, wind, n, seed):
    rz = root.rotation_euler.z

    def delta(t):
        lx, ly = _tilt(rz, *_umbrella_tilt(t, wind, seed, UMBRELLA_LEAN_DEG, UMBRELLA_SWAY_DEG))
        return lx, ly, 0.0
    _key_rotation(root, delta, n)


def _flutter(obj, wind, n, seed, deg, freq, axis=0):
    A = math.radians(deg) * wind_visible(wind)
    ph = seed * 2.3

    def delta(t):
        v = A * (math.sin(math.tau * freq * t + ph) + 0.4 * math.sin(math.tau * freq * 2.7 * t + ph * 3))
        return (v, 0, 0) if axis == 0 else (0, v, 0)
    _key_rotation(obj, delta, n)


def _heading_at(rig):
    """f(frame) -> the character's heading (its rotation keys after aim_at_camera), or a constant."""
    from . import actors  # late: actors imports a lot of Blender-only code
    ad = rig.animation_data if rig is not None else None
    fc = next((c for c in actors._fcurves(ad.action if ad else None)
               if c.data_path == "rotation_euler" and c.array_index == 2), None)
    if fc is None:
        h = rig.rotation_euler.z if rig is not None else 0.0
        return lambda f: h
    return fc.evaluate


def _held_umbrella(root, wind, n, seed):
    """The umbrella in the hand leans into the wind in WORLD space (whichever way the character turns) and
    jerks in the gusts around the grip; the character does not move. Its rotation keys are in the
    character's frame, so the world tilt is turned by the character's heading at every key."""
    from mathutils import Matrix
    heading = _heading_at(root.parent)
    base = root.rotation_euler.to_matrix()
    prev = root.rotation_euler.copy()
    A = math.radians(4.0) * wind_visible(wind)
    for f in _frames(n):
        t = (f - 1) / FPS
        ax, ay = _umbrella_tilt(t, wind, seed, HELD_LEAN_DEG, 7.0)
        lx, ly = _tilt(heading(f), ax, ay)
        ang = math.hypot(lx, ly)
        rot = Matrix.Rotation(ang, 3, Vector((lx / ang, ly / ang, 0))) if ang > 1e-9 else Matrix.Identity(3)
        twist = Matrix.Rotation(A * math.sin(math.tau * 0.5 * t + 2.0), 3, "Z")
        e = (rot @ base @ twist).to_euler("XYZ", prev)
        root.rotation_euler = e
        root.keyframe_insert("rotation_euler", frame=f)
        prev = e
    root.rotation_euler = base.to_euler("XYZ")


def wave_offsets(x, y, radius, m=3):
    """Canopy ripple shape keys at a canopy point: (dz of key A, dz of key B, dz of key Lift) per unit amplitude.
    A and B are cos / sin of m lobes around the rim, so A cos(wt) + B sin(wt) is a wave running round the edge;
    Lift raises the whole rim (a gust from below). Zero at the shaft, full at the rim."""
    r = math.hypot(x, y)
    w = min(1.0, r / radius) ** 2
    a = math.atan2(y, x)
    return w * math.cos(m * a), w * math.sin(m * a), w


def _canopy_wave(root, wind, n, seed, radius=0.58):
    """Shape-key ripple of the canopy rim (and the ribs, so they stay under the cloth)."""
    amp = CANOPY_WAVE * wind_visible(wind)
    if amp <= 0:
        return []
    done = []
    for part in (".Canopy", ".Ribs"):
        o = _child(root, part)
        if o is None or o.type != "MESH":
            continue
        o.shape_key_add(name="Basis", from_mix=False)
        keys = [o.shape_key_add(name=nm, from_mix=False) for nm in ("WaveA", "WaveB", "Lift")]
        for i, v in enumerate(o.data.vertices):
            offs = wave_offsets(v.co.x, v.co.y, radius)
            for kb, d in zip(keys, offs):
                kb.data[i].co = (v.co.x, v.co.y, v.co.z + d * amp)
        for kb in keys:
            kb.slider_min = -1.0
        ph = seed * 0.9
        for f in _frames(n):
            t = (f - 1) / FPS
            g = 0.75 + 0.35 * _gust(t * 1.6, seed + 7)
            w = math.tau * 1.7 * t + ph
            for kb, val in zip(keys, (g * math.cos(w), g * math.sin(w), 0.5 * max(0.0, _gust(t * 2.2, seed + 3)) - 0.15)):
                kb.value = max(-1.0, min(1.0, val))
                kb.keyframe_insert("value", frame=f)
        done.append(o.name)
    return done


def _drift(obj, wind, n, speed=4.0):
    x0 = obj.location.x
    for f in list(range(1, n + 1, 10)) + [n]:
        obj.location.x = x0 + speed * wind_visible(wind) * (f - 1) / FPS
        obj.keyframe_insert("location", index=0, frame=f)
    obj.location.x = x0


def _child(root, suffix):
    return bpy.data.objects.get(root.name + suffix)


def apply_wind(wind, n, props=(), landmarks=()):
    """props: built prop records of builders/props.build (with heldBy); landmarks: built landmark records."""
    if wind <= 0:
        return {}
    swayed = []
    rippled = []
    for i, p in enumerate(props):
        root = bpy.data.objects.get(p["name"])
        if root is None:
            continue
        t = p["type"]
        if t == "tree":
            _sway_upright(root, wind, n, i, 8.0, 0.4)
            crown = _child(root, ".Crown")
            if crown:
                _flutter(crown, wind, n, i, 6.0, 1.1, axis=1)
        elif t == "umbrella" and p.get("state", "open") == "open":
            if p.get("heldBy") is not None:
                _held_umbrella(root, wind, n, i)
            else:
                _standing_umbrella(root, wind, n, i)
            for part in (".Canopy", ".Ribs"):
                c = _child(root, part)
                if c:
                    _flutter(c, wind, n, i, 3.0, 2.2)
            rippled += _canopy_wave(root, wind, n, i)
        elif t == "cloud":
            _drift(root, wind, n)
        else:
            continue
        swayed.append(root.name)
    for k, lm in enumerate(landmarks):
        if lm["type"] != "palm":
            continue
        root = bpy.data.objects.get(lm["name"])
        if root is None:
            continue
        _sway_upright(root, wind, n, 10 + k, 5.0, 0.35)
        for j in range(9):
            fr = _child(root, ".Frond%d" % j)
            if fr:
                _flutter(fr, wind, n, 20 + k * 9 + j, 14.0, 1.3)
        swayed.append(root.name)
    out = {"swayed": swayed, "visible": round(wind_visible(wind), 2)}
    if rippled:
        out["rippled"] = rippled
    if any(p["type"] == "umbrella" and p.get("state", "open") == "open" for p in props):
        out["umbrellaLeanDeg"] = round(-math.degrees(umbrella_lean(wind)[1]), 1)
    return out


def umbrella_dry_zones(props):
    """(umbrella root, radius, canopy top) of every open umbrella: the rain material keeps the space below dry."""
    out = []
    for p in props:
        if p["type"] == "umbrella" and p.get("state", "open") == "open":
            o = bpy.data.objects.get(p["name"])
            if o is not None:
                out.append((o, 0.66, 0.9))
    return out[:4]
