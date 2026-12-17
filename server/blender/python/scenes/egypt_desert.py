# "Ancient Egyptian desert": a guide walks in front of the Giza-style pyramids, stops, turns to
# the viewer and points at the great pyramid while the camera dollies and tilts up to reveal it.
# 5 s at 30 fps. Layout (metres, Z up): camera looks toward +Y; pyramid at (14, 46); guide walks
# along +X near the origin.
from mathutils import Vector

from builders import camera_light, character, environment, pyramid

DEFAULTS = {
    "frames": 150,
    "sunDirection": [-0.7, -0.45, 0.42],  # ~27° elevation: warm late-afternoon light, long shadows
    "sunStrength": 3.4,
    "skyStrength": 0.07,  # the physical sky is very bright; above ~0.1 it greys out the sand
    "haze": 0.0009,
    "dust": 70,
    "rocks": 16,
}


def build(params=None):
    p = dict(DEFAULTS, **(params or {}))
    n = int(p["frames"])
    pyr_loc = (14.0, 46.0, 0.0)
    terrain = environment.Terrain(flat_zones=[(0, 0, 9, 22), (pyr_loc[0], pyr_loc[1], 26, 40),
                                              (-36, 108, 22, 32), (40, 150, 18, 28)])
    environment.build_terrain(terrain)
    main, extra = pyramid.build_pyramids(pyr_loc, extra=[((-36, 108, 0), 0.85, 0.3), ((40, 150, 0), 0.62, -0.2)])
    environment.build_obelisk((-13.0, 12.0, 0), height=8.0)
    environment.build_rocks(terrain, count=int(p["rocks"]), avoid=[(0, 0, 6), (pyr_loc[0], pyr_loc[1], 24), (-13, 12, 2)])
    if p["dust"]:
        environment.build_dust(count=int(p["dust"]), frames=(1, n))
    arm, body = character.build_character()
    anim = character.animate_walk_and_point(arm, start=(-3.6, 0.0), stop_frame=int(n * 2 / 3), end_frame=n,
                                            final_heading=0.45)
    sun, sun_dir = camera_light.build_sun(p["sunDirection"], strength=float(p["sunStrength"]))
    sky = environment.build_sky(sun_dir, strength=float(p["skyStrength"]), haze_density=float(p["haze"]))
    # dolly right and slightly in; target follows the guide, then tilts up to the pyramid
    stop = anim["stopAt"]
    # 26 mm keeps both the guide's feet and the pyramid's apex in frame at the end of the tilt
    camera_light.build_camera(
        keys=[(1, (-6.2, -8.6, 1.6)), (n, (2.6, -9.6, 1.9))],
        target_keys=[(1, (-3.0, 0.0, 1.2)), (int(n * 2 / 3), (stop[0] + 0.8, stop[1] + 2.0, 1.6)), (n, (3.0, 8.0, 3.4))],
        lens=26.0,
    )
    return {"scene": "egypt_desert", "frames": n, "character": anim, "sky": sky,
            "landmark": {"name": main.name, "instances": [o.name for o in extra]},
            "sunDirection": [round(c, 3) for c in Vector(p["sunDirection"]).normalized()]}
