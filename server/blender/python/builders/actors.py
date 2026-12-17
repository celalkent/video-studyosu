# Actors: characters that perform a list of actions (walk, turn, point, wave, idle, talk).
#   GltfActor       an imported rigged GLB; actions play its animation clips as NLA strips with
#                   cross-fades; locomotion clips are "in place", the root is moved at the clip's
#                   measured ground speed so feet do not slide.
#   ProceduralActor the built-in low-poly guide (builders/character.py), keyframed procedurally.
# Pointing and waving use an IK constraint (arm chain, 2 bones) whose target is animated in world
# space: it works on top of any clip and does not depend on how a rig's bone axes are oriented.
import math
import os

import bpy
from mathutils import Vector

from . import character as procedural
from . import materials as M

FPS = 30
BLEND = 6  # frames of cross-fade between clips


def heading_to(src, dst):
    """Z rotation that turns a character modelled facing -Y toward dst."""
    dx, dy = dst[0] - src[0], dst[1] - src[1]
    return math.atan2(dx, -dy)


def shortest(a, b):
    d = (b - a + math.pi) % math.tau - math.pi
    return a + d


def facing_to_heading(facing_deg):
    """Spec facing (180 = toward the camera, 0 = back to it, 90 = +x, -90 = -x) to a Z rotation in
    radians. Characters are modelled facing -Y with the camera on -Y, so rotation 0 faces the camera."""
    return math.radians(180.0 - facing_deg)


def heading_keys_toward(pos, cam_at, f_end, seg_end, start_heading, step=15):
    """Heading keys [(frame, radians)] that keep a character at pos facing the camera from f_end to seg_end.
    cam_at(frame) is the camera's world position that frame; a moving camera is followed every `step`
    frames. Every key is within half a turn of the previous one so the character never spins."""
    frames = [f_end] + list(range(f_end + step, seg_end, step)) + ([seg_end] if seg_end > f_end else [])
    out, h = [], start_heading
    for f in frames:
        c = cam_at(f)
        h = shortest(h, heading_to(pos, (c[0], c[1])))
        out.append((f, h))
    return out


# Held props (job 9): character-local grip point of the right hand (the character faces -Y, its right is
# -X), for a 1.8 m character, and the prop's rotation in the character's frame. An open umbrella is held
# at chest height with the canopy leaning over the head; a closed one hangs at the side like a cane.
GRIPS = {
    "umbrella_open": ((-0.22, -0.26, 1.3), (-0.12, 0.2, 0.0)),
    "umbrella_closed": ((-0.3, -0.06, 0.88), (0.0, 0.0, 0.0)),
    "book": ((-0.2, -0.3, 1.08), (1.15, 0.0, 0.0)),
    "flask": ((-0.2, -0.3, 1.15), (0.0, 0.0, 0.0)),
}


class Actor:
    """Timeline builder; subclasses implement play() and know their bone names."""
    arm_bones = None  # (upper_arm, forearm) of the pointing arm (character's left)
    carry_bones = None  # (forearm, hand or None) of the carrying arm (character's right)
    height = 1.8

    def __init__(self, rig, start, facing_deg):
        self.rig = rig
        self.frame = 1
        self.pos = Vector((start[0], start[1], 0.0))
        self.heading = facing_to_heading(facing_deg)
        self.path = [(1, tuple(self.pos))]
        self.cam_turns = []  # turns toward the camera, re-aimed once the camera path exists (aim_at_camera)
        self.key_root(1)
        self._ik = None

    # root motion ---------------------------------------------------------------------------------
    def key_root(self, frame):
        self.rig.location = self.pos
        self.rig.keyframe_insert("location", frame=frame)
        self.rig.rotation_euler = (0, 0, self.heading)
        self.rig.keyframe_insert("rotation_euler", index=2, frame=frame)

    def walk(self, to, speed):
        dist = (Vector((to[0], to[1], 0)) - self.pos).length
        if dist < 0.05:
            return
        start = self.frame
        target_heading = shortest(self.heading, heading_to(self.pos, to))
        turn = min(12, int(abs(target_heading - self.heading) / math.pi * 20) + 1)
        self.heading = target_heading
        self.key_root(start + turn)
        frames = max(8, int(round(dist / speed * FPS)))
        end = start + frames
        self.play("walk", start, end)
        self.pos = Vector((to[0], to[1], 0.0))
        self.key_root(end)
        self._linear_root(start, end)
        self.frame = end
        self.path.append((end, tuple(self.pos)))

    def turn(self, face_point):
        target = shortest(self.heading, heading_to(self.pos, face_point))
        frames = max(10, int(abs(target - self.heading) / math.pi * 24))
        start = self.frame
        self.key_root(start)
        self.heading = target
        self.play("idle", start, start + frames)
        self.key_root(start + frames)
        self.frame = start + frames

    def turn_to_camera(self, guess):
        """Turns toward `guess` now and remembers the turn: the camera is built after the actions (it follows
        where the subject ends up), so aim_at_camera() later points the heading at the real camera."""
        old = self.heading
        self.turn(guess)
        rec = {"end": self.frame, "old": self.heading, "before": old,
               "pos": (self.pos.x, self.pos.y), "seg_end": self.frame}
        self.cam_turns.append(rec)
        return rec

    def aim_at_camera(self, cam_at):
        """Re-aims every recorded camera turn at the camera's real position (and follows a moving camera
        while the character only talks or idles afterwards). Only rotation keys change, never the position."""
        fc = next((c for c in _fcurves(self.rig.animation_data.action if self.rig.animation_data else None)
                   if c.data_path == "rotation_euler" and c.array_index == 2), None)
        if fc is None:
            return
        for t in self.cam_turns:
            keys = heading_keys_toward(t["pos"], cam_at, t["end"], t["seg_end"], t["before"])
            last = keys[-1][1]
            for kp in fc.keyframe_points:  # later keys that kept the old heading keep the new one
                if kp.co[0] > t["end"] and abs(kp.co[1] - t["old"]) < 1e-6:
                    kp.co[1] = last
            for f, h in keys:
                fc.keyframe_points.insert(f, h)
            fc.update()

    def hold(self, kind, seconds):
        n = max(6, int(seconds * FPS))
        self.play(kind, self.frame, self.frame + n)
        self.frame += n

    def _linear_root(self, a, b):
        """Constant speed between two root keys (Bezier would ease in/out and make feet slide)."""
        ad = self.rig.animation_data
        for fc in _fcurves(ad.action if ad else None, self.rig):
            if fc.data_path == "location":
                for kp in fc.keyframe_points:
                    if a <= kp.co[0] <= b:
                        kp.interpolation = "LINEAR"

    # arm gestures through IK ---------------------------------------------------------------------
    def _ik_setup(self):
        if self._ik:
            return self._ik
        upper, fore = self.arm_bones
        target = bpy.data.objects.new(self.rig.name + "_IKTarget", None)
        bpy.context.scene.collection.objects.link(target)
        pb = self.rig.pose.bones[fore]
        c = pb.constraints.new("IK")
        c.target = target
        c.chain_count = 2
        c.use_tail = True
        c.use_stretch = False
        c.influence = 0.0
        c.keyframe_insert("influence", frame=1)
        self._ik = (target, c)
        return self._ik

    def shoulder(self):
        bpy.context.scene.frame_set(self.frame)
        pb = self.rig.pose.bones[self.arm_bones[0]]
        return self.rig.matrix_world @ pb.head

    def point(self, at, seconds=1.8):
        """Raises the arm toward a world point and holds it; the body keeps idling."""
        target, c = self._ik_setup()
        start = self.frame
        sh = self.shoulder()
        d = (Vector(at) - sh).normalized()
        reach = self.arm_length * 1.25  # slightly beyond reach: the arm straightens along d
        rest = sh + Vector((0, 0, -self.arm_length))
        target.location = rest
        target.keyframe_insert("location", frame=start)
        target.location = sh + d * reach
        target.keyframe_insert("location", frame=start + 14)
        c.influence = 0.0
        c.keyframe_insert("influence", frame=start)
        c.influence = 1.0
        c.keyframe_insert("influence", frame=start + 12)
        self.hold("idle", seconds)
        c.keyframe_insert("influence", frame=self.frame)

    def wave(self, seconds=1.6):
        target, c = self._ik_setup()
        start = self.frame
        sh = self.shoulder()
        side = Vector((math.cos(self.heading), math.sin(self.heading), 0))  # character's left (+X when facing -Y)
        fwd = Vector((math.sin(self.heading), -math.cos(self.heading), 0))
        base = sh + side * 0.25 + fwd * 0.1 + Vector((0, 0, 0.32))
        c.influence = 0.0
        c.keyframe_insert("influence", frame=start)
        c.influence = 1.0
        c.keyframe_insert("influence", frame=start + 8)
        n = max(12, int(seconds * FPS))
        for i, f in enumerate(range(start, start + n + 1, 6)):
            target.location = base + side * (0.14 if i % 2 else -0.06)
            target.keyframe_insert("location", frame=f)
        self.hold("idle", seconds)
        c.keyframe_insert("influence", frame=self.frame)
        c.influence = 0.0
        c.keyframe_insert("influence", frame=self.frame + 10)

    # holding a prop (right hand) ----------------------------------------------------------------
    def carry(self, obj, kind):
        """The right hand holds obj for the whole shot: an IK target parented to the character keeps the hand
        at the grip point (walk/talk clips keep playing on the rest of the body), and obj is attached to the
        hand bone (Copy Location of the bone, rotation from the character's heading) so it follows the hand."""
        fore, hand = self.carry_bones
        grip, rot = GRIPS[kind]
        k = self.height / 1.8 / self.rig.scale[0]
        target = bpy.data.objects.new(self.rig.name + "_GripTarget", None)
        bpy.context.scene.collection.objects.link(target)
        target.parent = self.rig
        target.location = Vector(grip) * k
        c = self.rig.pose.bones[fore].constraints.new("IK")
        c.name = "Carry"
        c.target = target
        c.chain_count = 2
        c.use_tail = True
        c.use_stretch = False
        c.influence = 1.0
        obj.parent = self.rig
        obj.location = Vector(grip) * k
        obj.rotation_euler = rot
        s = obj.scale[0] / self.rig.scale[0]
        obj.scale = (s, s, s)
        cl = obj.constraints.new("COPY_LOCATION")
        cl.target = self.rig
        cl.subtarget = hand or fore
        cl.head_tail = 0.45 if hand else 1.0  # middle of the palm / the wrist when the rig has no hand bone
        return {"bone": cl.subtarget, "grip": [round(v, 3) for v in target.location]}

    def release_arm(self):
        if self._ik:
            target, c = self._ik
            c.keyframe_insert("influence", frame=self.frame)
            c.influence = 0.0
            c.keyframe_insert("influence", frame=self.frame + 10)

    def finish(self, end_frame):
        if self.frame < end_frame:
            self.hold("idle", (end_frame - self.frame) / FPS)
        self.key_root(max(self.frame, end_frame))


def _fcurves(action, owner=None):
    """F-curves of an action in Blender 4.4+ (layered actions) and older versions."""
    if action is None:
        return []
    if hasattr(action, "fcurves") and not hasattr(action, "layers"):
        return list(action.fcurves)
    out = []
    try:
        for layer in action.layers:
            for strip in layer.strips:
                for bag in strip.channelbags:
                    out.extend(bag.fcurves)
    except AttributeError:
        out = list(getattr(action, "fcurves", []))
    return out


# --- GLB characters ------------------------------------------------------------------------------

class GltfActor(Actor):
    def __init__(self, spec, asset, root_dir):
        self.asset = asset
        rig, meshes = import_gltf_character(os.path.join(root_dir, asset["file"]), asset)
        self.meshes = meshes
        self.arm_bones = (asset["bones"]["upperArmL"], asset["bones"]["forearmL"])
        self.carry_bones = (asset["bones"].get("forearmR", "DEF-forearm.R"), asset["bones"].get("handR", "DEF-hand.R"))
        self.height = asset.get("height", 1.8)
        self.clips = asset["clips"]
        self.track_a = rig.animation_data.nla_tracks.new()
        self.track_b = rig.animation_data.nla_tracks.new(prev=self.track_a)
        self.flip = False
        self.last_strip = None
        self.walk_speed = measure_ground_speed(rig, self.clips["walk"], asset["bones"]["footL"], asset["bones"]["footR"]) or 1.0
        self.arm_length = asset.get("armLength", 0.55)
        super().__init__(rig, spec["at"], spec["facing"])
        apply_costume(rig, asset, spec.get("costume") or asset.get("costume") or "casual")

    def play(self, kind, start, end):
        name = self.clips.get(kind) or self.clips["idle"]
        action = bpy.data.actions.get(name)
        if action is None:
            raise RuntimeError("clip %s missing from %s" % (name, self.asset["id"]))
        track = self.track_b if self.flip else self.track_a
        self.flip = not self.flip
        s = max(1, int(start) - (BLEND if self.last_strip else 0))
        try:
            strip = track.strips.new("%s_%d" % (name, s), s, action)
        except RuntimeError:  # no room on this track: give the strip its own track
            track = self.rig.animation_data.nla_tracks.new()
            strip = track.strips.new("%s_%d" % (name, s), s, action)
        if hasattr(strip, "action_slot") and getattr(action, "slots", None) and len(action.slots):
            strip.action_slot = action.slots[0]
        clip_len = max(1.0, action.frame_range[1] - action.frame_range[0])
        needed = int(end) + BLEND - s
        if needed < clip_len:  # shorter than one cycle: play only the part that is needed
            strip.action_frame_end = strip.action_frame_start + needed
            strip.repeat = 1.0
        else:
            strip.repeat = needed / clip_len
        strip.blend_in = BLEND if self.last_strip else 0
        strip.blend_out = 0
        # the newest strip holds its last pose; the previous one fades out under the new one
        strip.extrapolation = "HOLD_FORWARD"
        if self.last_strip is not None:
            self.last_strip.blend_out = BLEND
            self.last_strip.extrapolation = "NOTHING"
        self.last_strip = strip


def import_gltf_character(path, asset):
    """Imports a rigged GLB; keeps the armature and its skinned meshes, drops helpers and the
    importer's per-clip NLA tracks, scales to the asset's real height."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    new = [o for o in bpy.data.objects if o not in before]
    rig = next(o for o in new if o.type == "ARMATURE")
    keep = {rig}
    meshes = []
    for o in new:
        if o.type == "MESH" and any(m.type == "ARMATURE" and m.object == rig for m in o.modifiers):
            keep.add(o)
            meshes.append(o)
    for o in new:
        if o not in keep:
            bpy.data.objects.remove(o, do_unlink=True)
    ad = rig.animation_data or rig.animation_data_create()
    for t in list(ad.nla_tracks):
        ad.nla_tracks.remove(t)
    ad.action = None
    # root object for placement: the armature itself (meshes are parented to it by the importer)
    for m in meshes:
        if m.parent is None:
            m.parent = rig
    scale = asset.get("scale", 1.0)
    rig.scale = (scale, scale, scale)
    rig.rotation_mode = "XYZ"
    # a moving root needs its own action: create one for location/rotation keys
    rig.animation_data.action = bpy.data.actions.new(rig.name + "_Root")
    rig.animation_data.action_blend_type = "REPLACE"
    return rig, meshes


def measure_ground_speed(rig, clip_name, foot_l, foot_r):
    """m/s at which the clip's planted foot moves backward: the speed the root must travel."""
    action = bpy.data.actions.get(clip_name)
    if action is None:
        return None
    ad = rig.animation_data
    saved = ad.action
    ad.action = action
    if hasattr(ad, "action_slot") and getattr(action, "slots", None) and len(action.slots):
        ad.action_slot = action.slots[0]
    sc = bpy.context.scene
    f0, f1 = int(action.frame_range[0]), int(action.frame_range[1])
    samples = {foot_l: [], foot_r: []}
    for f in range(f0, f1 + 1):
        sc.frame_set(f)
        for b in samples:
            p = rig.pose.bones[b].head  # armature space: unaffected by the root's world motion
            samples[b].append((p.y, p.z))
    speeds = []
    for b, pts in samples.items():
        zmin = min(z for _, z in pts)
        for (y0, z0), (y1, z1) in zip(pts, pts[1:]):
            if z0 < zmin + 0.02 and z1 < zmin + 0.02:
                speeds.append((y1 - y0) * sc.render.fps)
    ad.action = saved
    if not speeds:
        return None
    return abs(sum(speeds) / len(speeds)) * rig.scale[0]


COSTUMES = {}


def costume(name):
    def reg(fn):
        COSTUMES[name] = fn
        return fn
    return reg


def _attach(obj, rig, bone):
    """Rigid attachment to a bone, keeping the object's current world transform."""
    bpy.context.view_layer.update()  # matrix_world is stale until the depsgraph has evaluated
    mw = obj.matrix_world.copy()
    obj.parent = rig
    obj.parent_type = "BONE"
    obj.parent_bone = bone
    bpy.context.view_layer.update()
    obj.matrix_world = mw


@costume("casual")
def _casual(rig, asset, meshes):
    """Plain everyday look: the mannequin with a neutral skin tone and no added geometry."""
    for m in meshes:
        for i, mat in enumerate(m.data.materials):
            if mat and "Joint" not in mat.name:
                m.data.materials[i] = M.skin("CasualSkin", color=(0.62, 0.43, 0.32))
            elif mat:
                m.data.materials[i] = M.skin("CasualSkinDark", color=(0.45, 0.30, 0.22))


@costume("egyptian")
def _egyptian(rig, asset, meshes):
    """Linen kilt (shendyt), gold belt and broad lapis collar over the mannequin; skin-tone body."""
    import bmesh
    b = asset["bones"]
    for m in meshes:
        for i, mat in enumerate(m.data.materials):
            if mat and "Joint" not in mat.name:
                m.data.materials[i] = M.skin("MannequinSkin", color=(0.47, 0.29, 0.18))
            elif mat:
                m.data.materials[i] = M.skin("MannequinSkinDark", color=(0.36, 0.21, 0.13))
    bpy.context.scene.frame_set(1)
    hips = rig.matrix_world @ rig.pose.bones[b["hips"]].head
    neck = rig.matrix_world @ rig.pose.bones[b["neck"]].head
    h = asset.get("height", 1.8)

    def ring(name, center, r1, r2, depth, mat, seg=24, sx=1.0, sy=0.8):
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=False, segments=seg, radius1=r1, radius2=r2, depth=depth)
        for v in bm.verts:
            v.co.x *= sx
            v.co.y *= sy
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        for p in me.polygons:
            p.use_smooth = True
        me.materials.append(mat)
        o = bpy.data.objects.new(name, me)
        bpy.context.scene.collection.objects.link(o)
        o.location = center
        sol = o.modifiers.new("Thickness", "SOLIDIFY")
        sol.thickness = 0.012
        return o

    skinned_skirt(rig, b, h, M.cloth())
    belt = ring("Belt", hips + Vector((0, 0, h * 0.005)), h * 0.097, h * 0.094, h * 0.03, M.flat("Gold", (0.83, 0.62, 0.22), 0.3, 1.0))
    # broad collar (wesekh): a flat disc-like ring resting on the shoulders around the neck
    collar = ring("Collar", neck - Vector((0, 0, h * 0.016)), h * 0.1, h * 0.045, h * 0.035,
                  M.flat("Lapis", (0.08, 0.18, 0.5), 0.35), sx=0.92, sy=0.62)
    _attach(belt, rig, b["hips"])
    _attach(collar, rig, b["spineTop"])


def skinned_skirt(rig, b, h, mat, rings=7, seg=28):
    """A skirt skinned like the body: built in the rig's rest pose (armature space), weighted from
    the hips at the waistband to each thigh at the hem, deformed by an Armature modifier, so the
    cloth follows the legs instead of the legs passing through a rigid tube."""
    import bmesh
    bones = rig.data.bones
    hips = bones[b["hips"]].head_local
    thigh_l, thigh_r = b.get("thighL", "DEF-thigh.L"), b.get("thighR", "DEF-thigh.R")
    top_z = hips.z - h * 0.005
    hem_z = hips.z - h * 0.21  # shendyt: ends above the knee
    bm = bmesh.new()
    dl = bm.verts.layers.deform.verify()
    groups = [b["hips"], thigh_l, thigh_r]
    grid = []
    for i in range(rings):
        t = i / (rings - 1)
        z = top_z + (hem_z - top_z) * t
        r = h * (0.1 + 0.055 * t)  # flares toward the hem so a striding thigh stays inside the cloth
        row = []
        for j in range(seg):
            a = math.tau * j / seg
            x, y = math.cos(a) * r, math.sin(a) * r * 0.8
            v = bm.verts.new((hips.x + x, hips.y + y, z))
            side = 0.5 + 0.5 * max(-1.0, min(1.0, x / (r * 0.55)))  # 1 = left thigh, 0 = right thigh
            w_leg = 0.75 * t ** 1.4
            v[dl][0] = 1.0 - w_leg
            v[dl][1] = w_leg * side
            v[dl][2] = w_leg * (1.0 - side)
            row.append(v)
        grid.append(row)
    for i in range(rings - 1):
        for j in range(seg):
            k = (j + 1) % seg
            bm.faces.new((grid[i][j], grid[i][k], grid[i + 1][k], grid[i + 1][j]))
    me = bpy.data.meshes.new("Kilt")
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(mat)
    kilt = bpy.data.objects.new("Kilt", me)
    bpy.context.scene.collection.objects.link(kilt)
    for g in groups:
        kilt.vertex_groups.new(name=g)
    kilt.parent = rig  # armature space, like the body mesh
    sol = kilt.modifiers.new("Thickness", "SOLIDIFY")
    sol.thickness = 0.01
    arm = kilt.modifiers.new("Armature", "ARMATURE")
    arm.object = rig
    # armature deformation must come before the thickness is added
    bpy.context.view_layer.objects.active = kilt
    try:
        kilt.modifiers.move(1, 0)
    except AttributeError:
        pass
    return kilt


def apply_costume(rig, asset, name):
    fn = COSTUMES.get(name) if name else None
    meshes = [o for o in bpy.data.objects if o.type == "MESH" and o.parent == rig]
    if fn:
        fn(rig, asset, meshes)


# --- procedural fallback -----------------------------------------------------------------------

class ProceduralActor(Actor):
    arm_bones = ("upper_arm.L", "forearm.L")
    carry_bones = ("forearm.R", None)  # no hand bone: the prop is attached at the wrist (forearm tail)
    height = 1.75

    def __init__(self, spec):
        rig, body = procedural.build_character(costume=spec.get("costume") or "casual")
        self.body = body
        self.walk_speed = 1.03
        self.arm_length = 0.57
        self.rigctl = procedural.Rig(rig)
        super().__init__(rig, spec["at"], spec["facing"])

    def play(self, kind, start, end):
        r = self.rigctl
        cycle = 32
        for f in range(int(start), int(end) + 1, 2):
            if kind == "walk":
                ph = math.tau * (f - start) / cycle
                ease = min(1.0, (f - start) / 6.0, (end - f) / 6.0)
                for side, p in (("L", ph), ("R", ph + math.pi)):
                    r.rot("thigh." + side, f, x=r.fwd["thigh." + side] * 0.42 * math.sin(p) * ease)
                    r.rot("shin." + side, f, x=r.knee["shin." + side] * (0.05 + 0.7 * max(0.0, math.cos(p)) ** 1.5) * ease)
                    r.rot("upper_arm." + side, f, x=r.fwd["upper_arm." + side] * 0.32 * math.sin(p + math.pi) * ease,
                          z=r.abduct["upper_arm." + side] * 0.06)
                    r.rot("forearm." + side, f, x=r.elbow["forearm." + side] * 0.25)
            else:
                breathe = 0.015 * math.sin(math.tau * f / 90)
                for side in ("L", "R"):
                    r.rot("thigh." + side, f)
                    r.rot("shin." + side, f, x=r.knee["shin." + side] * 0.04)
                    r.rot("upper_arm." + side, f, z=r.abduct["upper_arm." + side] * 0.06)
                    r.rot("forearm." + side, f, x=r.elbow["forearm." + side] * (0.2 + (0.15 * math.sin(f / 5.0) if kind == "talk" else 0)))
                r.rot("spine", f, x=breathe)


# --- Manken: a user's character image on a flat plane -----------------------------------------------

class PlaneActor(Actor):
    """A character image (Mankenler library) on an upright plane that always faces the camera. Only the root
    moves (walk / turn keys); there is no mouth, hand or arm animation in this mode: point and wave only hold,
    and the plane cannot carry props."""
    height = 1.75

    def __init__(self, spec, asset, root_dir):
        self.asset = asset
        self.height = float(asset.get("height", 1.75))
        self.walk_speed = 1.0
        self.arm_length = 0.55
        aspect = float(asset.get("aspect", 0.5))
        rig = bpy.data.objects.new("Manken_" + asset["id"], None)
        bpy.context.scene.collection.objects.link(rig)
        self.plane = build_image_plane(os.path.join(root_dir, asset["file"]), self.height, self.height * aspect, asset["id"])
        self.plane.parent = rig
        self.meshes = [self.plane]
        super().__init__(rig, spec["at"], spec["facing"])

    def play(self, kind, start, end):
        pass  # a still image: nothing to animate besides the root

    def point(self, at, seconds=1.8):
        self.hold("idle", seconds)

    def wave(self, seconds=1.6):
        self.hold("idle", seconds)

    def carry(self, obj, kind):
        return None

    def shoulder(self):
        return self.rig.matrix_world.translation + Vector((0, 0, self.height * 0.8))

    def aim_at_camera(self, cam_at):
        cam = bpy.context.scene.camera
        if cam is None:
            return
        c = self.plane.constraints.new("LOCKED_TRACK")  # turns only around Z: the image stays upright
        c.target = cam
        c.track_axis = "TRACK_NEGATIVE_Y"
        c.lock_axis = "LOCK_Z"


def build_image_plane(path, height, width, name):
    """Upright plane (faces -Y, bottom edge on the ground) with the image as base colour and alpha."""
    mesh = bpy.data.meshes.new("MankenPlane_" + name)
    w = width / 2.0
    mesh.from_pydata([(-w, 0, 0), (w, 0, 0), (w, 0, height), (-w, 0, height)], [], [(0, 1, 2, 3)])
    uv = mesh.uv_layers.new(name="UVMap")
    for loop, co in zip(mesh.polygons[0].loop_indices, [(0, 0), (1, 0), (1, 1), (0, 1)]):
        uv.data[loop].uv = co
    obj = bpy.data.objects.new("MankenPlane_" + name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    mat = bpy.data.materials.new("Manken_" + name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == "BSDF_PRINCIPLED")
    tex = nt.nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(path)
    tex.interpolation = "Linear"
    tex.extension = "CLIP"
    nt.links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    if "Roughness" in bsdf.inputs:
        bsdf.inputs["Roughness"].default_value = 0.9
    if hasattr(mat, "surface_render_method"):  # Blender 4.2+ EEVEE Next
        mat.surface_render_method = "DITHERED"
    if hasattr(mat, "blend_method"):
        try:
            mat.blend_method = "HASHED"
        except TypeError:
            pass
    obj.data.materials.append(mat)
    return obj


def make_actor(spec, assets, root_dir):
    asset = assets.get(spec["asset"]) if assets else None
    if asset and asset.get("kind") == "gltf":
        return GltfActor(spec, asset, root_dir)
    if asset and asset.get("kind") == "plane":
        return PlaneActor(spec, asset, root_dir)
    return ProceduralActor(spec)
