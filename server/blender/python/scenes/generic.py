# Builds any shot described by a shot spec (validated by server/blender/shotSpec.js):
# environment preset + time of day, landmarks, props (job 9), characters with action lists (optionally
# holding a prop), weather (job 10: rain, wind, fog; builders/weather.py) and a camera move computed from
# where the subject actually is over time.
import math

import bmesh
import bpy
from mathutils import Vector

from builders import actors, camera_light, environment, framing as F, interiors, landmarks, materials as M, outdoor, props as P, pyramid, weather as W

FPS = 30
TIME_OF_DAY = {
    # sun direction (toward the sun), sun strength, colour, sky strength
    "morning": ((-0.75, -0.55, 0.36), 3.0, (1.0, 0.86, 0.7), 0.06),
    "noon": ((-0.25, -0.3, 0.92), 4.0, (1.0, 0.97, 0.92), 0.07),
    "afternoon": ((-0.7, -0.45, 0.42), 3.4, (1.0, 0.84, 0.64), 0.07),
    "sunset": ((-0.85, 0.3, 0.16), 2.8, (1.0, 0.6, 0.36), 0.05),
    # moonlight: weak, cool, a little higher so faces still read
    "night": ((-0.6, -0.5, 0.62), 0.9, (0.62, 0.72, 1.0), 1.0),
}
# Every preset of shotSpec.js ENVIRONMENTS (a test checks the two lists match). Indoor presets and the
# city are sized around the camera path, so they are finished after the camera is built.
ENVIRONMENTS = ("desert", "grassland", "studio", "room", "classroom", "lab", "beach", "city", "space")
FALLBACK_ENV = "studio"
INDOOR_PRESETS = ("studio", "room", "classroom", "lab")  # shotSpec.js INDOOR: they have their own lights


def resolve_environment(env):
    """Known preset / time of day, or the safe defaults (studio, afternoon) for anything else."""
    env = dict(env or {})
    if env.get("preset") not in ENVIRONMENTS:
        env["preset"] = FALLBACK_ENV
    if env.get("timeOfDay") not in TIME_OF_DAY:
        env["timeOfDay"] = "afternoon"
    env.setdefault("haze", 0.4)
    env.setdefault("dust", False)
    env["weather"] = W.resolve(env.get("weather"))
    if env["preset"] in W.NO_WEATHER:  # rooms and space: never any weather (shotSpec already zeroes it)
        env["weather"] = {k: 0.0 for k in W.WEATHER}
    return env
LANDMARK_HEIGHT = {"pyramid": 23.0, "obelisk": 8.0, "temple": 9.5, "palm": 7.0, "rocks": 1.0}


def _landmark_world(lm):
    return Vector((lm["at"][0], lm["at"][1], LANDMARK_HEIGHT[lm["type"]] * lm["scale"] * 0.75))


def build_environment(env, flat, n):
    """Builds what does not depend on the camera. Returns info; info["finish"] (if any) must be called
    with the camera/subject bounds once the camera path exists (rooms, city)."""
    env = resolve_environment(env)
    preset, tod = env["preset"], env["timeOfDay"]
    sun_dir, sun_e, sun_col, sky_e = TIME_OF_DAY[tod]
    night = tod == "night"
    info = {"preset": preset, "timeOfDay": tod}
    w = env["weather"]
    if any(w.values()):
        info["weather"] = dict(w)
    if preset == "studio":
        _studio()
        info["lighting"] = "three-point area lights"
        return info
    if preset in interiors.KINDS:
        info["finish"] = lambda bounds: info.update(interiors.build(preset, tod, bounds))
        return info
    if preset == "space":
        info["terrain"] = outdoor.build_space(flat)
        info["sky"] = "stars"
        return info
    if preset == "beach":
        terrain = outdoor.build_beach(flat, n, wind=w["wind"])
    elif preset == "city":
        terrain = environment.Terrain(flat_zones=[], dune_height=0.0)  # flat: rocks landmarks sit on the street
    else:
        hilly = 5.5 if preset == "desert" else 2.2
        terrain = environment.Terrain(flat_zones=flat, dune_height=hilly)
        ground = environment.build_terrain(terrain, name="Ground")
        if preset == "grassland":
            ground.data.materials[0] = M.grass()
    sun, d = camera_light.build_sun(sun_dir, strength=sun_e, color=sun_col)
    if preset == "city":
        info["finish"] = lambda bounds: info.update(outdoor.build_city(bounds, sun_dir=tuple(d), night=night))
    haze = 0.0022 * env["haze"] * (0.4 if preset == "city" else 1.0)
    # fog (and the veil of heavy rain): the same bounded haze volume, denser and grey; costs no more than haze
    mist = W.mist_amount(w)
    sky_kw = {}
    if mist > 0:
        haze = max(haze * (0.5 if night else 1.0), W.fog_density(mist)) / (0.5 if night else 1.0)
        grey = (0.92, 0.8, 0.68) if tod == "sunset" else (0.84, 0.86, 0.9)  # job 12: a stormy sunset stays warm
        sky_kw = {"haze_color": (0.2, 0.23, 0.3) if night else grey, "anisotropy": 0.15}
        e = bpy.context.scene.eevee
        if hasattr(e, "volumetric_end"):
            e.volumetric_end = 220.0  # default 100 m: farther buildings would stay crisp behind the fog
        info["fog"] = {"mist": round(mist, 2), "density": round(haze * (0.5 if night else 1.0), 4)}
    cloudy = W.overcast(w)
    if night:
        info["sky"] = outdoor.night_sky(d, haze_density=haze * 0.5, stars=max(0.0, 1.0 - 1.3 * cloudy), moon=cloudy < 0.4, **sky_kw)
    else:
        info["sky"] = environment.build_sky(d, strength=sky_e, haze_density=haze, **sky_kw)
    if cloudy > 0:
        warm = tod == "sunset"  # job 12: warm band on the horizon, the low sun glows under the clouds
        W.storm_sky(bpy.context.scene.world, cloudy, warm=warm, sun_dir=tuple(d))
        W.soften_sun(sun, cloudy, warm=warm)
        if warm and mist > 0 and W.warm_haze(cloudy, tuple(d)):
            info["warmHorizon"] = True
        info["overcast"] = round(cloudy, 2)
    if env["dust"] and preset == "desert" and not night:
        environment.build_dust(count=60, frames=(1, n), drift=(1.6 * (1 + 2.0 * w["wind"]), 0.3, 0.15))
    info["terrain"] = terrain
    return info


def _studio():
    """Seamless cyclorama + key/fill/rim area lights: clean look for explanations."""
    bm = bmesh.new()
    prev = None
    W, R, D, H = 40.0, 4.0, 14.0, 14.0
    rows = []
    for i in range(13):
        a = (math.pi / 2) * i / 12
        rows.append((D - R + R * math.sin(a), R - R * math.cos(a)))
    rows = [(-12.0, 0.0)] + rows + [(D, H)]
    for y, z in rows:
        l = bm.verts.new((-W / 2, y, z))
        r = bm.verts.new((W / 2, y, z))
        if prev:
            bm.faces.new((prev[0], prev[1], r, l))
        prev = (l, r)
    me = bpy.data.meshes.new("Cyclorama")
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(M.flat("StudioFloor", (0.62, 0.64, 0.66), roughness=0.55))
    o = bpy.data.objects.new("Cyclorama", me)
    bpy.context.scene.collection.objects.link(o)
    world = bpy.data.worlds.new("Studio")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.05, 0.055, 0.06, 1)
    world.node_tree.nodes["Background"].inputs[1].default_value = 0.6
    bpy.context.scene.world = world
    for name, loc, energy, size, col in (("Key", (-4.5, -5.5, 5.5), 900, 3.0, (1, 0.95, 0.88)),
                                         ("Fill", (5.0, -5.0, 3.5), 300, 4.0, (0.85, 0.9, 1)),
                                         ("Rim", (2.5, 4.5, 5.0), 600, 2.0, (1, 1, 1))):
        L = bpy.data.lights.new(name, "AREA")
        L.energy, L.size, L.color = energy, size, col
        lo = bpy.data.objects.new(name, L)
        bpy.context.scene.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = (Vector((0, 0, 1.2)) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()


def build_landmarks(items, terrain):
    built = []
    pyr_mesh = None
    for i, lm in enumerate(items):
        x, y = lm["at"]
        rot = math.radians(lm["rotation"])
        s = lm["scale"]
        if lm["type"] == "pyramid":
            if pyr_mesh is None:
                pyr_mesh = pyramid.pyramid_mesh()
            o = bpy.data.objects.new("Pyramid.%d" % i, pyr_mesh)  # instances share one mesh
            bpy.context.scene.collection.objects.link(o)
            o.location, o.rotation_euler, o.scale = (x, y, 0), (0, 0, rot), (s, s, s)
        elif lm["type"] == "obelisk":
            o = environment.build_obelisk((x, y, 0), height=8.0 * s, base=0.9 * s, name="Obelisk.%d" % i)
            o.rotation_euler = (0, 0, rot)
        elif lm["type"] == "temple":
            o = landmarks.temple((x, y), s, lm["rotation"], name="Temple.%d" % i)
        elif lm["type"] == "palm":
            o = landmarks.palm((x, y), s, lm["rotation"], seed=i + 3, name="Palm.%d" % i)
        else:
            o = None
            if terrain is not None:
                environment.build_rocks(terrain, count=int(10 * s), seed=i + 5, area=((x - 25, x + 25), (y - 15, y + 25)), avoid=[(0, 0, 6)])
        built.append({"type": lm["type"], "name": o.name if o else "rocks", "world": list(_landmark_world(lm))})
    return built


def run_actions(actor, ch, landmarks_world, n):
    cam_turn = None  # open camera turn: its segment lasts while the character only idles or talks
    acts = ch["actions"]
    for k, a in enumerate(acts):
        t = a["type"]
        if cam_turn is not None and t not in ("idle", "talk"):
            cam_turn["seg_end"], cam_turn = actor.frame, None
        if t == "walk":
            actor.walk(a["to"], actor.walk_speed)
        elif t == "turn":
            f = a["face"]
            if f == "camera":
                cam_turn = actor.turn_to_camera((actor.pos.x + 1.5, actor.pos.y - 10.0))  # rough; see aim_at_camera
                if actor.frame >= n:
                    break
                continue
            elif isinstance(f, str):
                w = landmarks_world[int(f.split(":")[1])]
                p = (w[0], w[1])
            else:
                p = f
            actor.turn(p)
        elif t == "point":
            at = a["at"]
            target = landmarks_world[int(at.split(":")[1])] if isinstance(at, str) else at
            # the arm stays up to the end of the shot only when nothing follows (job 11: a following talk must happen)
            actor.point(target, seconds=max(1.2, (n - actor.frame) / FPS) if k == len(acts) - 1 else 1.5)
        elif t == "wave":
            actor.wave(a.get("seconds", 1.6))
        elif t in ("idle", "talk"):
            actor.hold(t, a.get("seconds", 1.0))
        if actor.frame >= n:
            break
    if acts and acts[-1]["type"] == "talk" and actor.frame < n:
        actor.hold("talk", (n - actor.frame) / FPS)  # job 11: a closing talk lasts to the end of the shot
    actor.finish(n)
    if cam_turn is not None:
        cam_turn["seg_end"] = actor.frame


def _subject_track(actor, n):
    """Root position of an actor at any frame (piecewise linear between its path keys)."""
    return _track(actor.path + [(max(actor.frame, n), tuple(actor.pos))])


def _camera_steps(n):
    return list(range(1, n + 1, 15)) + ([n] if (n - 1) % 15 else [])


def _track(keys):

    def at(f):
        if f <= keys[0][0]:
            return Vector(keys[0][1])
        for (f0, p0), (f1, p1) in zip(keys, keys[1:]):
            if f0 <= f <= f1:
                t = (f - f0) / max(1, f1 - f0)
                return Vector(p0).lerp(Vector(p1), t)
        return Vector(keys[-1][1])
    return at


def build_camera(cam, subject_at, reveal_world, n, subject_height, aspect=16 / 9):
    lens = cam["lens"]
    if aspect < 1:
        lens = lens * 0.62  # portrait: keep a similar horizontal field of view to the landscape framing
    # sensor_fit AUTO: the 36 mm sensor spans the longer image side
    vfov = 2 * math.atan((18.0 / aspect if aspect >= 1 else 18.0) / lens)
    frac = (0.3 if cam["move"] == "reveal" else 0.42) * (0.75 if aspect < 1 else 1.0)
    d = subject_height / (frac * 2 * math.tan(vfov / 2))
    side = 1 if cam["side"] == "right" else -1
    look_h = subject_height * 0.7
    keys, tkeys = [], []
    steps = _camera_steps(n)
    for f in steps:
        t = (f - 1) / max(1, n - 1)
        s = subject_at(f)
        move = cam["move"]
        if move == "static":
            s0 = subject_at(1)
            pos = s0 + Vector((side * d * 0.3, -d, 1.6))
        elif move == "dolly":
            pos = s + Vector((side * d * (-0.5 + t), -d, 1.6 + 0.1 * t))
        elif move == "push_in":
            pos = s + Vector((side * d * 0.2 * (1 - t), -d * (1.3 - 0.55 * t), 1.7 - 0.1 * t))
        elif move == "orbit":
            ang = math.radians(-28 + 56 * t) * side
            pos = s + Vector((math.sin(ang) * d, -math.cos(ang) * d, 1.6))
        elif move == "crane_up":
            pos = s + Vector((side * d * 0.25, -d, 0.7 + 4.0 * t))
        else:  # reveal
            pos = s + Vector((side * d * (-0.35 + 0.7 * t), -d * (1.0 + 0.1 * t), 1.6 + 0.3 * t))
        keys.append((f, tuple(pos)))
        tgt = s + Vector((0, 0, look_h))
        if move == "reveal" and reveal_world is not None and t > 0.66:
            k = (t - 0.66) / 0.34
            k = k * k * (3 - 2 * k)
            lw = Vector(reveal_world)
            end = s + (lw - s) * 0.2
            end.z = look_h + 0.087 * lw.z
            tgt = tgt.lerp(end, k)
        tkeys.append((f, tuple(tgt)))
    camera_light.build_camera(keys, tkeys, lens=lens)
    return [p for _, p in keys], [p for _, p in tkeys], F.fov_tans(lens, aspect)


# job 13: centre height above the ground (x scale) of a prop, and footprint radius (x scale) of the landmarks
# that may be moved into the frame (small ones nothing refers to; pyramids and temples stay as background)
FRAME_CENTER = {"umbrella": 0.85, "table": 0.5, "chair": 0.45, "tree": 1.5, "book": 0.08, "computer": 0.12, "flask": 0.12}
FRAME_LANDMARKS = {"palm": 0.6, "obelisk": 0.9}
LANDMARK_RADIUS = {"pyramid": 22.0, "temple": 16.0, "obelisk": 0.9, "palm": 0.6}


def _landmark_refs(spec):
    refs = set()
    cam = spec["camera"]
    for v in (cam.get("subject"), cam.get("reveal")):
        if isinstance(v, str) and v.startswith("landmark:"):
            refs.add(int(v.split(":")[1]))
    for c in spec["characters"]:
        for a in c["actions"]:
            for v in (a.get("at"), a.get("face")):
                if isinstance(v, str) and v.startswith("landmark:"):
                    refs.add(int(v.split(":")[1]))
    return refs


def keep_in_frame(spec, items, built, lms, held, actor_objs, subject_at, cam_path, cam_tgts, tans, n, terrain, preset):
    """Moves every prop / small free landmark whose centre is outside the safe area of the frame while the
    presenter talks (builders/framing.py). Tables move with what stands on them; held props, clouds, big or
    referenced landmarks stay. Returns [{name, type, from, to}] (or "kept" when no free spot was found)."""
    steps = _camera_steps(n)
    idx = [i for i, f in enumerate(steps) if f >= F.SPEAK_FROM * n] or [len(steps) - 1]
    views = [(cam_path[i], cam_tgts[i]) for i in idx]
    frames = [steps[i] for i in idx]
    subj = spec["camera"]["subject"]
    if subj and subj.startswith("character:") and actor_objs:
        track = _subject_track(actor_objs[int(subj.split(":")[1])], n)
    elif actor_objs:
        track = _subject_track(actor_objs[0], n)
    else:
        track = subject_at
    chest = [(track(f).x, track(f).y, 1.1) for f in frames] if actor_objs else []
    mid = track(frames[len(frames) // 2])
    anchor = (mid.x, mid.y)
    people = []
    for a in actor_objs:
        at = _subject_track(a, n)
        people += [(p[0], p[1]) for _, p in a.path] + [(at(f).x, at(f).y) for f in steps]

    def ground(x, y):
        return terrain.height(x, y) if terrain is not None else 0.0

    def allowed_for(r):
        if preset == "beach":
            return lambda x, y: y < outdoor.SHORE_Y - 1.5 - r
        if preset == "city":
            hw = outdoor.street_half_width({"camera": cam_path, "subjects": people or [anchor]})
            return lambda x, y: abs(x) < hw - 1.0 - r
        return None

    # (kind, index, x, y, radius, centre height above ground)
    movers = []
    on_table = {}
    for k, p in enumerate(items):
        if k in held or p["type"] == "cloud":
            continue
        if p.get("on") and int(p["on"].split(":")[1]) in range(len(items)) and items[int(p["on"].split(":")[1])]["type"] == "table":
            on_table.setdefault(int(p["on"].split(":")[1]), []).append(k)
            continue
        h = FRAME_CENTER.get(p["type"], 0.5)
        if p["type"] == "umbrella" and p.get("state") == "closed":
            h = 0.5
        movers.append(("prop", k, built[k]["world"][0], built[k]["world"][1], P.RADIUS[p["type"]] * p["scale"], h * p["scale"]))
    movers.sort(key=lambda m: m[0] != "prop" or items[m[1]]["type"] != "table")
    refs = _landmark_refs(spec)
    for k, lm in enumerate(spec["landmarks"]):
        if lm["type"] in FRAME_LANDMARKS and k not in refs:
            movers.append(("landmark", k, lm["at"][0], lm["at"][1], FRAME_LANDMARKS[lm["type"]] * lm["scale"], 1.0))
    pos = {(m[0], m[1]): (m[2], m[3], m[4]) for m in movers}
    fixed = [(lm["at"][0], lm["at"][1], LANDMARK_RADIUS[lm["type"]] * lm["scale"]) for k, lm in enumerate(spec["landmarks"])
             if lm["type"] in LANDMARK_RADIUS and ("landmark", k) not in pos]
    out = []
    for kind, k, x, y, r, h in movers:
        obj = {"x": x, "y": y, "z": ground(x, y) + h, "radius": r}
        is_lm = kind == "landmark"
        cover = [] if is_lm or items[k]["type"] == "tree" else chest  # tall ones show above the presenter anyway
        if F.visible(obj, views, tans, cover, check_v=not is_lm):
            continue
        others = [v for key, v in pos.items() if key != (kind, k)] + fixed
        spot = F.find_spot(obj, views, tans, anchor, people=people, obstacles=others, allowed=allowed_for(r),
                           lateral_only=is_lm, check_v=not is_lm, z_at=lambda a, b, h=h: ground(a, b) + h, anchors=cover)
        name = lms[k]["name"] if is_lm else built[k]["name"]
        typ = spec["landmarks"][k]["type"] if is_lm else items[k]["type"]
        if spot is None:
            out.append({"name": name, "type": typ, "at": [round(x, 2), round(y, 2)], "kept": True})
            continue
        nx, ny = spot
        dx, dy, dz = nx - x, ny - y, ground(nx, ny) - ground(x, y)
        moved = [k] + (on_table.get(k, []) if not is_lm else [])
        for j in moved:
            o = bpy.data.objects.get(lms[j]["name"] if is_lm else built[j]["name"])
            if o is None:
                continue
            o.location = (o.location.x + dx, o.location.y + dy, o.location.z + dz)
            if is_lm:
                spec["landmarks"][j]["at"] = [nx, ny]
                lms[j]["world"] = [lms[j]["world"][0] + dx, lms[j]["world"][1] + dy, lms[j]["world"][2]]
            else:
                w = built[j]["world"]
                built[j]["world"] = [round(w[0] + dx, 3), round(w[1] + dy, 3), round(w[2] + dz, 3)]
                items[j]["at"] = [items[j]["at"][0] + dx, items[j]["at"][1] + dy]
        pos[(kind, k)] = (nx, ny, r)
        out.append({"name": name, "type": typ, "from": [round(x, 2), round(y, 2)], "to": [round(nx, 2), round(ny, 2)],
                    **({"with": [built[j]["name"] for j in moved[1:]]} if len(moved) > 1 else {})})
    return out


def build(spec, ctx=None):
    ctx = ctx or {}
    scene = bpy.context.scene
    scene.render.fps = FPS  # before any GLB import: clips are converted to the scene frame rate
    n = int(spec.get("frames") or round(spec["seconds"] * FPS))  # exact length when cut to a narration timeline
    flat = [(c["at"][0], c["at"][1], 10, 22) for c in spec["characters"]]
    for c in spec["characters"]:
        for a in c["actions"]:
            if a["type"] == "walk":
                flat.append((a["to"][0], a["to"][1], 8, 18))
    items = spec.get("props") or []
    for p in items:
        if p["type"] in ("tree", "table", "chair", "umbrella"):
            r = P.RADIUS[p["type"]] * p["scale"]
            flat.append((p["at"][0], p["at"][1], r + 1.0, r + 6.0))
    for lm in spec["landmarks"]:
        if lm["type"] in ("pyramid", "temple"):
            r = (22 if lm["type"] == "pyramid" else 16) * lm["scale"]
            flat.append((lm["at"][0], lm["at"][1], r + 4, r + 16))
    env = build_environment(spec["environment"], flat, n)
    terrain = env.pop("terrain", None)
    finish = env.pop("finish", None)
    lms = build_landmarks(spec["landmarks"], terrain)
    lworld = [Vector(l["world"]) for l in lms]
    held = {int(c["holds"].split(":")[1]): k for k, c in enumerate(spec["characters"]) if c.get("holds")}
    built_props = P.build(items, terrain, held=set(held))
    assets = (ctx.get("assets") or {}).get("characters", {})
    root_dir = (ctx.get("assets") or {}).get("root", "")
    cast = []
    actor_objs = []
    for i, ch in enumerate(spec["characters"]):
        actor = actors.make_actor(ch, assets, root_dir)
        hold = None
        if ch.get("holds"):
            k = int(ch["holds"].split(":")[1])
            p = items[k]
            kind = "umbrella_%s" % p.get("state", "open") if p["type"] == "umbrella" else p["type"]
            hold = actor.carry(bpy.data.objects[built_props[k]["name"]], kind)
            built_props[k]["heldBy"] = i
        run_actions(actor, ch, lworld, n)
        actor_objs.append(actor)
        cast.append({"asset": ch["asset"], "type": type(actor).__name__, "walkSpeed": round(actor.walk_speed, 3),
                     "endFrame": actor.frame, "endsAt": [round(actor.pos.x, 2), round(actor.pos.y, 2)], **({"holds": hold} if hold else {})})
    cam = spec["camera"]
    subj = cam["subject"]
    if subj and subj.startswith("character:") and actor_objs:
        subject_at = _subject_track(actor_objs[int(subj.split(":")[1])], n)
        height = 1.8
    elif subj and subj.startswith("landmark:") and lworld:
        w = lworld[int(subj.split(":")[1])]
        subject_at = lambda f, w=w: Vector((w.x, w.y, 0))  # noqa: E731
        height = max(2.0, w.z * 1.1)
    else:
        subject_at = lambda f: Vector((0, 0, 0))  # noqa: E731
        height = 1.8
    reveal = lworld[int(cam["reveal"].split(":")[1])] if cam.get("reveal") and lworld else None
    cam_path, cam_tgts, tans = build_camera(cam, subject_at, reveal, n, height, ctx.get("aspect") or 16 / 9)
    if env.get("timeOfDay") == "night" and env.get("preset") not in INDOOR_PRESETS and bpy.context.scene.camera:
        camera_light.build_night_fill(bpy.context.scene.camera)  # job 22: the presenter reads at night
    cam_at = _track(list(zip(_camera_steps(n), cam_path)))
    for actor in actor_objs:  # turns toward the camera: aim at where the camera really is
        actor.aim_at_camera(cam_at)
    # job 13: props (and small free landmarks) the camera does not show while the presenter talks are moved in
    framed = keep_in_frame(spec, items, built_props, lms, held, actor_objs, subject_at, cam_path, cam_tgts, tans, n,
                           terrain, env.get("preset"))
    if finish:
        subjects = [p for a in actor_objs for _, p in a.path] + [tuple(a.pos) for a in actor_objs]
        if not subjects:
            subjects = [tuple(subject_at(1))]
        finish({"camera": cam_path, "subjects": subjects, "props": P.footprints([p for k, p in enumerate(items) if k not in held])})
    wx = W.resolve(spec["environment"].get("weather"))
    if env.get("weather"):  # outdoor presets only (build_environment leaves it out indoors and in space)
        subjects = [p for a in actor_objs for _, p in a.path] + [tuple(a.pos) for a in actor_objs] or [tuple(subject_at(1))]
        bounds = {"camera": cam_path, "subjects": subjects}
        if wx["rain"] > 0:
            env["rain"] = W.build_rain(wx["rain"], wx["wind"], bounds, n, night=env["timeOfDay"] == "night",
                                       dry_zones=W.umbrella_dry_zones(built_props))
            env["wet"] = W.wet_ground(wx["rain"])
        if wx["wind"] > 0:
            env["wind"] = W.apply_wind(wx["wind"], n, built_props, lms)
    out = {"scene": "generic", "frames": n, "environment": env, "landmarks": lms, "props": built_props, "cast": cast, "camera": cam}
    if framed:
        out["framed"] = framed
    return out
