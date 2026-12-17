# Procedural materials: no image textures, so nothing to load into VRAM beyond the shader itself.
# Every material works in both EEVEE and Cycles (Principled BSDF + noise/voronoi/wave textures).
import bpy


def _principled(mat):
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    out = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    return nt, bsdf, out


def _new(name):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat, None, None, None
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt, bsdf, out = _principled(mat)
    return mat, nt, bsdf, out


def _set_input(node, names, value):
    for n in names:
        if n in node.inputs:
            node.inputs[n].default_value = value
            return True
    return False


def _ramp(nt, colors):
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    els = ramp.color_ramp.elements
    els[0].position, els[0].color = colors[0]
    els[1].position, els[1].color = colors[-1]
    for pos, col in colors[1:-1]:
        e = els.new(pos)
        e.color = col
    return ramp


def flat(name, color, roughness=0.6, metallic=0.0):
    mat, nt, bsdf, _ = _new(name)
    if nt is None:
        return mat
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def sand(name="Sand"):
    """Desert sand: large tonal variation + wind ripples (bump only, no displacement)."""
    mat, nt, bsdf, out = _new(name)
    if nt is None:
        return mat
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 0.06
    noise.inputs["Detail"].default_value = 4
    ramp = _ramp(nt, [(0.0, (0.5, 0.31, 0.15, 1)), (0.5, (0.66, 0.44, 0.22, 1)), (1.0, (0.76, 0.54, 0.3, 1))])
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.inputs["Scale"].default_value = 1.6
    wave.inputs["Distortion"].default_value = 6
    wave.inputs["Detail"].default_value = 2
    fine = nt.nodes.new("ShaderNodeTexNoise")
    fine.inputs["Scale"].default_value = 40
    mix = nt.nodes.new("ShaderNodeMath")
    mix.operation = "ADD"
    nt.links.new(tc.outputs["Object"], wave.inputs["Vector"])
    nt.links.new(tc.outputs["Object"], fine.inputs["Vector"])
    nt.links.new(wave.outputs["Fac"], mix.inputs[0])
    nt.links.new(fine.outputs["Fac"], mix.inputs[1])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.18
    bump.inputs["Distance"].default_value = 0.05
    nt.links.new(mix.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.92
    _set_input(bsdf, ["Specular IOR Level", "Specular"], 0.25)
    return mat


def grass(name="Grass"):
    """Meadow ground: patchy greens with dry spots, fine bump."""
    mat, nt, bsdf, out = _new(name)
    if nt is None:
        return mat
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 0.12
    noise.inputs["Detail"].default_value = 6
    ramp = _ramp(nt, [(0.0, (0.11, 0.2, 0.05, 1)), (0.55, (0.2, 0.33, 0.08, 1)), (1.0, (0.42, 0.4, 0.16, 1))])
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    fine = nt.nodes.new("ShaderNodeTexNoise")
    fine.inputs["Scale"].default_value = 90
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.4
    nt.links.new(tc.outputs["Object"], fine.inputs["Vector"])
    nt.links.new(fine.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.95
    _set_input(bsdf, ["Specular IOR Level", "Specular"], 0.2)
    return mat


def sandstone(name="Sandstone", base=(0.68, 0.5, 0.3)):
    """Weathered limestone blocks: voronoi cells give stone-to-stone variation, noise adds wear."""
    mat, nt, bsdf, out = _new(name)
    if nt is None:
        return mat
    tc = nt.nodes.new("ShaderNodeTexCoord")
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = 1.4
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 6
    noise.inputs["Detail"].default_value = 6
    r, g, b = base
    ramp = _ramp(nt, [(0.0, (r * 0.72, g * 0.7, b * 0.66, 1)), (0.55, (r, g, b, 1)), (1.0, (min(1, r * 1.12), min(1, g * 1.1), min(1, b * 1.08), 1))])
    mixc = nt.nodes.new("ShaderNodeMath")
    mixc.operation = "MULTIPLY_ADD"
    mixc.inputs[1].default_value = 0.5
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(vor.outputs["Color"] if "Color" in vor.outputs else vor.outputs[1], mixc.inputs[0])
    nt.links.new(noise.outputs["Fac"], mixc.inputs[2])
    nt.links.new(mixc.outputs["Value"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.35
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.88
    _set_input(bsdf, ["Specular IOR Level", "Specular"], 0.2)
    return mat


def skin(name="Skin", color=(0.55, 0.36, 0.24)):
    mat, nt, bsdf, _ = _new(name)
    if nt is None:
        return mat
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = 0.5
    _set_input(bsdf, ["Subsurface Weight", "Subsurface"], 0.15)
    _set_input(bsdf, ["Subsurface Radius"], (0.4, 0.15, 0.08))
    return mat


def cloth(name="Linen", color=(0.9, 0.86, 0.76)):
    """Linen: soft sheen + faint weave bump."""
    mat, nt, bsdf, _ = _new(name)
    if nt is None:
        return mat
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = 0.82
    _set_input(bsdf, ["Sheen Weight", "Sheen"], 0.4)
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 120
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.08
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


# --- environments added in job 8 (rooms, beach, city, space) -----------------------------------

def emissive(name, color, strength=1.0):
    """Self-lit surface (window glass, lamp panels, the moon). Not a light source in EEVEE."""
    mat, nt, bsdf, _ = _new(name)
    if nt is None:
        return mat
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    _set_input(bsdf, ["Emission Color", "Emission"], (*color, 1))
    _set_input(bsdf, ["Emission Strength"], strength)
    bsdf.inputs["Roughness"].default_value = 0.4
    return mat


def _mix_rgba(nt, blend="MIX"):
    """Colour Mix node; returns (factor, a, b, result) sockets (by index: Mix has float/vector/colour
    sockets with the same names, so names alone would pick the float ones)."""
    m = nt.nodes.new("ShaderNodeMix")
    m.data_type = "RGBA"
    m.blend_type = blend
    return m.inputs[0], m.inputs[6], m.inputs[7], m.outputs[2]


def _world_xy(nt):
    """Vector (x, y, 0) in world metres for floors (objects are built at the origin, unscaled)."""
    tc = nt.nodes.new("ShaderNodeTexCoord")
    return tc.outputs["Object"]


def _wall_uv(nt):
    """Vector (x + y, z, 0): a wall's horizontal metre + height, valid for walls facing X or Y
    (along a wall one of x / y is constant, so x + y runs along it)."""
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    add = nt.nodes.new("ShaderNodeMath")
    add.operation = "ADD"
    comb = nt.nodes.new("ShaderNodeCombineXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs[0])
    nt.links.new(sep.outputs["X"], add.inputs[0])
    nt.links.new(sep.outputs["Y"], add.inputs[1])
    nt.links.new(add.outputs["Value"], comb.inputs["X"])
    nt.links.new(sep.outputs["Z"], comb.inputs["Y"])
    return comb.outputs["Vector"]


def tiles(name, color, grout, size=(0.6, 0.6), grout_w=0.012, on_wall=False, roughness=0.35, variation=0.06):
    """Square tiles (floor or wall) from a Brick texture without stagger; slight per-tile tint."""
    mat, nt, bsdf, _ = _new(name)
    if nt is None:
        return mat
    vec = _wall_uv(nt) if on_wall else _world_xy(nt)
    br = nt.nodes.new("ShaderNodeTexBrick")
    br.offset = 0.0
    br.squash = 1.0
    r, g, b = color
    v = variation
    br.inputs["Color1"].default_value = (r * (1 - v), g * (1 - v), b * (1 - v), 1)
    br.inputs["Color2"].default_value = (min(1, r * (1 + v)), min(1, g * (1 + v)), min(1, b * (1 + v)), 1)
    br.inputs["Mortar"].default_value = (*grout, 1)
    br.inputs["Scale"].default_value = 1.0
    br.inputs["Mortar Size"].default_value = grout_w
    br.inputs["Brick Width"].default_value = size[0]
    br.inputs["Row Height"].default_value = size[1]
    nt.links.new(vec, br.inputs["Vector"])
    nt.links.new(br.outputs["Color"], bsdf.inputs["Base Color"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.25
    bump.inputs["Distance"].default_value = 0.004
    nt.links.new(br.outputs["Fac"], bump.inputs["Height"])
    bump.invert = True
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = roughness
    return mat


def wood_floor(name="WoodFloor", base=(0.42, 0.26, 0.14)):
    """Plank floor: staggered planks (Brick) with grain (stretched noise) and per-plank tint."""
    mat, nt, bsdf, _ = _new(name)
    if nt is None:
        return mat
    vec = _world_xy(nt)
    br = nt.nodes.new("ShaderNodeTexBrick")
    br.offset = 0.5
    br.inputs["Scale"].default_value = 1.0
    br.inputs["Brick Width"].default_value = 1.6
    br.inputs["Row Height"].default_value = 0.2
    br.inputs["Mortar Size"].default_value = 0.004
    r, g, b = base
    br.inputs["Color1"].default_value = (r * 0.8, g * 0.8, b * 0.8, 1)
    br.inputs["Color2"].default_value = (min(1, r * 1.15), min(1, g * 1.12), min(1, b * 1.1), 1)
    br.inputs["Mortar"].default_value = (r * 0.35, g * 0.35, b * 0.35, 1)
    nt.links.new(vec, br.inputs["Vector"])
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (0.6, 14.0, 1.0)
    nt.links.new(vec, mp.inputs["Vector"])
    grain = nt.nodes.new("ShaderNodeTexNoise")
    grain.inputs["Scale"].default_value = 3.0
    grain.inputs["Detail"].default_value = 3
    nt.links.new(mp.outputs["Vector"], grain.inputs["Vector"])
    f, a, b, res = _mix_rgba(nt, "MULTIPLY")
    f.default_value = 0.35
    nt.links.new(br.outputs["Color"], a)
    nt.links.new(grain.outputs["Color"], b)
    nt.links.new(res, bsdf.inputs["Base Color"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.3
    bump.inputs["Distance"].default_value = 0.003
    bump.invert = True
    nt.links.new(br.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.45
    return mat


def water(name="Sea", frames=(1, 150), wind=0.0):
    """Sea surface: dark blue-green, glossy (reflects the sky), moving ripples via an animated 4D noise.
    wind (job 10, 0..1): faster, rougher waves with white caps."""
    mat, nt, bsdf, _ = _new(name)
    if nt is None:
        return mat
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (1.0, 2.2, 1.0)  # swell runs along x (parallel to the shore)
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    nz = nt.nodes.new("ShaderNodeTexNoise")
    nz.noise_dimensions = "4D"
    nz.inputs["Scale"].default_value = 0.9
    nz.inputs["Detail"].default_value = 6
    nt.links.new(mp.outputs["Vector"], nz.inputs["Vector"])
    w = nz.inputs["W"]
    w.default_value = 0.0
    w.keyframe_insert("default_value", frame=frames[0])
    w.default_value = (frames[1] - frames[0]) / 30.0 * 0.35 * (1.0 + 2.5 * wind)
    w.keyframe_insert("default_value", frame=frames[1])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = min(1.0, 0.6 + 0.4 * wind)
    bump.inputs["Distance"].default_value = 0.12
    nt.links.new(nz.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    big = nt.nodes.new("ShaderNodeTexNoise")
    big.inputs["Scale"].default_value = 0.03
    ramp = _ramp(nt, [(0.3, (0.005, 0.06, 0.09, 1)), (0.7, (0.01, 0.16, 0.2, 1))])
    nt.links.new(tc.outputs["Object"], big.inputs["Vector"])
    nt.links.new(big.outputs["Fac"], ramp.inputs["Fac"])
    if wind > 0.3:
        # white caps: the crests of the moving ripple noise turn to foam
        foam = nt.nodes.new("ShaderNodeMapRange")
        foam.inputs["From Min"].default_value = 0.78 - 0.12 * wind
        foam.inputs["From Max"].default_value = 0.84 - 0.1 * wind
        nt.links.new(nz.outputs["Fac"], foam.inputs["Value"])
        fac, a, b, res = _mix_rgba(nt)
        nt.links.new(foam.outputs["Result"], fac)
        nt.links.new(ramp.outputs["Color"], a)
        b.default_value = (0.75, 0.8, 0.82, 1)
        nt.links.new(res, bsdf.inputs["Base Color"])
    else:
        nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.1 + 0.15 * wind
    _set_input(bsdf, ["Specular IOR Level", "Specular"], 0.4)
    return mat


def beach_sand(name="BeachSand", sea_level=-0.35):
    """Pale warm beach sand; darker and glossier (wet) in a band above the waterline, with a broken
    white foam line right at sea_level (world height; the ground is built at the origin)."""
    mat, nt, bsdf, _ = _new(name)
    if nt is None:
        return mat
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 0.25
    noise.inputs["Detail"].default_value = 5
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    dry = _ramp(nt, [(0.0, (0.7, 0.48, 0.25, 1)), (0.6, (0.84, 0.62, 0.36, 1)), (1.0, (0.9, 0.71, 0.45, 1))])
    nt.links.new(noise.outputs["Fac"], dry.inputs["Fac"])
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(tc.outputs["Object"], sep.inputs[0])
    wet = nt.nodes.new("ShaderNodeMapRange")
    wet.inputs["From Min"].default_value = sea_level + 0.3
    wet.inputs["From Max"].default_value = sea_level + 0.06
    nt.links.new(sep.outputs["Z"], wet.inputs["Value"])
    f, a, b, res = _mix_rgba(nt, "MULTIPLY")
    b.default_value = (0.5, 0.45, 0.42, 1)
    nt.links.new(wet.outputs["Result"], f)
    nt.links.new(dry.outputs["Color"], a)
    # foam: a thin band at the waterline, broken up by noise
    band = nt.nodes.new("ShaderNodeMapRange")
    band.inputs["From Min"].default_value = sea_level + 0.07
    band.inputs["From Max"].default_value = sea_level + 0.01
    nt.links.new(sep.outputs["Z"], band.inputs["Value"])
    fn = nt.nodes.new("ShaderNodeTexNoise")
    fn.inputs["Scale"].default_value = 1.5
    fn.inputs["Detail"].default_value = 6
    nt.links.new(tc.outputs["Object"], fn.inputs["Vector"])
    fr = nt.nodes.new("ShaderNodeMapRange")
    fr.inputs["From Min"].default_value = 0.42
    fr.inputs["From Max"].default_value = 0.56
    nt.links.new(fn.outputs["Fac"], fr.inputs["Value"])
    fm = nt.nodes.new("ShaderNodeMath")
    fm.operation = "MULTIPLY"
    nt.links.new(band.outputs["Result"], fm.inputs[0])
    nt.links.new(fr.outputs["Result"], fm.inputs[1])
    f2, a2, b2, res2 = _mix_rgba(nt)
    b2.default_value = (0.92, 0.94, 0.95, 1)
    nt.links.new(fm.outputs["Value"], f2)
    nt.links.new(res, a2)
    nt.links.new(res2, bsdf.inputs["Base Color"])
    rough = nt.nodes.new("ShaderNodeMapRange")
    rough.inputs["To Min"].default_value = 0.95
    rough.inputs["To Max"].default_value = 0.35
    nt.links.new(wet.outputs["Result"], rough.inputs["Value"])
    nt.links.new(rough.outputs["Result"], bsdf.inputs["Roughness"])
    fine = nt.nodes.new("ShaderNodeTexNoise")
    fine.inputs["Scale"].default_value = 60
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.12
    nt.links.new(tc.outputs["Object"], fine.inputs["Vector"])
    nt.links.new(fine.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    _set_input(bsdf, ["Specular IOR Level", "Specular"], 0.3)
    return mat


def facade(name, wall, night=False):
    """Building facade in world metres (x + y along the wall, z up): a grid of windows (Brick texture
    bricks) in a wall colour (mortar). At night a random share of the windows glows warm."""
    mat, nt, bsdf, _ = _new(name)
    if nt is None:
        return mat
    vec = _wall_uv(nt)
    br = nt.nodes.new("ShaderNodeTexBrick")
    br.offset = 0.0
    br.squash = 1.0
    br.inputs["Scale"].default_value = 1.0
    br.inputs["Brick Width"].default_value = 3.0
    br.inputs["Row Height"].default_value = 3.3
    br.inputs["Mortar Size"].default_value = 0.85
    br.inputs["Bias"].default_value = -0.4 if night else 0.0
    br.inputs["Color1"].default_value = (0.0, 0.0, 0.0, 1) if night else (0.05, 0.07, 0.09, 1)
    br.inputs["Color2"].default_value = (1.0, 0.72, 0.38, 1) if night else (0.16, 0.2, 0.25, 1)
    br.inputs["Mortar"].default_value = (*wall, 1)
    nt.links.new(vec, br.inputs["Vector"])
    if night:
        f, a, b, res = _mix_rgba(nt)
        a.default_value = (0.03, 0.035, 0.045, 1)
        b.default_value = (*wall, 1)
        nt.links.new(br.outputs["Fac"], f)
        nt.links.new(res, bsdf.inputs["Base Color"])
        f, a, b, res = _mix_rgba(nt)
        b.default_value = (0, 0, 0, 1)
        nt.links.new(br.outputs["Fac"], f)
        nt.links.new(br.outputs["Color"], a)
        nt.links.new(res, bsdf.inputs["Emission Color"])
        _set_input(bsdf, ["Emission Strength"], 2.5)
    else:
        nt.links.new(br.outputs["Color"], bsdf.inputs["Base Color"])
    rough = nt.nodes.new("ShaderNodeMapRange")
    rough.inputs["To Min"].default_value = 0.12
    rough.inputs["To Max"].default_value = 0.85
    nt.links.new(br.outputs["Fac"], rough.inputs["Value"])
    nt.links.new(rough.outputs["Result"], bsdf.inputs["Roughness"])
    return mat


def regolith(name="Regolith"):
    """Lunar soil: grey, very rough, fine pitted bump."""
    mat, nt, bsdf, _ = _new(name)
    if nt is None:
        return mat
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = 0.08
    noise.inputs["Detail"].default_value = 6
    ramp = _ramp(nt, [(0.0, (0.2, 0.2, 0.2, 1)), (0.5, (0.34, 0.33, 0.32, 1)), (1.0, (0.46, 0.45, 0.43, 1))])
    nt.links.new(tc.outputs["Object"], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], bsdf.inputs["Base Color"])
    vor = nt.nodes.new("ShaderNodeTexVoronoi")
    vor.inputs["Scale"].default_value = 9
    nt.links.new(tc.outputs["Object"], vor.inputs["Vector"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.3
    nt.links.new(vor.outputs["Distance"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    bsdf.inputs["Roughness"].default_value = 0.97
    _set_input(bsdf, ["Specular IOR Level", "Specular"], 0.1)
    return mat


def planet(name="Earth"):
    """A blue planet seen from far away: oceans, land patches and a cloud layer, all noise."""
    mat, nt, bsdf, _ = _new(name)
    if nt is None:
        return mat
    tc = nt.nodes.new("ShaderNodeTexCoord")
    land = nt.nodes.new("ShaderNodeTexNoise")
    land.inputs["Scale"].default_value = 2.2
    land.inputs["Detail"].default_value = 8
    nt.links.new(tc.outputs["Object"], land.inputs["Vector"])
    ramp = _ramp(nt, [(0.5, (0.02, 0.06, 0.25, 1)), (0.53, (0.12, 0.2, 0.08, 1)), (0.62, (0.32, 0.3, 0.16, 1))])
    nt.links.new(land.outputs["Fac"], ramp.inputs["Fac"])
    cloud = nt.nodes.new("ShaderNodeTexNoise")
    cloud.inputs["Scale"].default_value = 3.5
    cloud.inputs["Detail"].default_value = 6
    nt.links.new(tc.outputs["Object"], cloud.inputs["Vector"])
    cr = nt.nodes.new("ShaderNodeMapRange")
    cr.inputs["From Min"].default_value = 0.52
    cr.inputs["From Max"].default_value = 0.68
    nt.links.new(cloud.outputs["Fac"], cr.inputs["Value"])
    f, a, b, res = _mix_rgba(nt)
    b.default_value = (0.9, 0.92, 0.95, 1)
    nt.links.new(cr.outputs["Result"], f)
    nt.links.new(ramp.outputs["Color"], a)
    nt.links.new(res, bsdf.inputs["Base Color"])
    bsdf.inputs["Roughness"].default_value = 0.7
    return mat
