# A rigged low-poly human (≈1.75 m, ancient Egyptian guide: linen kilt, broad collar).
# One skinned mesh (vertex groups = bone names) deformed by an armature through an Armature
# modifier, the same setup an imported rigged GLB character uses. ~3k vertices.
import math

import bmesh
import bpy
from mathutils import Matrix, Vector

from . import materials as M

BONES = [
    # name, head, tail, parent
    ("hips", (0, 0, 0.95), (0, 0, 1.08), None),
    ("spine", (0, 0, 1.08), (0, 0, 1.45), "hips"),
    ("head", (0, 0, 1.5), (0, 0, 1.8), "spine"),
    ("upper_arm.L", (0.25, 0, 1.42), (0.25, 0, 1.12), "spine"),
    ("forearm.L", (0.25, 0, 1.12), (0.26, 0, 0.85), "upper_arm.L"),
    ("upper_arm.R", (-0.25, 0, 1.42), (-0.25, 0, 1.12), "spine"),
    ("forearm.R", (-0.25, 0, 1.12), (-0.26, 0, 0.85), "upper_arm.R"),
    ("thigh.L", (0.1, 0, 0.95), (0.1, 0, 0.52), "hips"),
    ("shin.L", (0.1, 0, 0.52), (0.1, 0, 0.08), "thigh.L"),
    ("thigh.R", (-0.1, 0, 0.95), (-0.1, 0, 0.52), "hips"),
    ("shin.R", (-0.1, 0, 0.52), (-0.1, 0, 0.08), "thigh.R"),
]
FRONT = Vector((0, -1, 0))  # the character is modelled facing -Y


def _mat(loc, scale=(1, 1, 1), rot=(0, 0, 0)):
    return (Matrix.Translation(loc) @ Matrix.Rotation(rot[2], 4, "Z") @ Matrix.Rotation(rot[1], 4, "Y")
            @ Matrix.Rotation(rot[0], 4, "X") @ Matrix.Diagonal((*scale, 1)))


def build_body(name="GuideBody", skin_color=(0.5, 0.32, 0.2), costume="egyptian"):
    """costume "egyptian": linen kilt, gold belt and bracelets, lapis collar. Anything else (the default of
    the actors is "casual"): plain shirt and trousers, none of those."""
    egypt = costume == "egyptian"
    mats = [M.skin(color=skin_color), M.cloth(), M.flat("Gold", (0.83, 0.62, 0.22), roughness=0.3, metallic=1.0),
            M.flat("Hair", (0.03, 0.025, 0.02), roughness=0.55), M.flat("Eye", (0.02, 0.02, 0.02), roughness=0.2),
            M.flat("Lapis", (0.08, 0.18, 0.5), roughness=0.35),
            M.flat("Shirt", (0.2, 0.34, 0.52), roughness=0.7), M.flat("Trousers", (0.16, 0.17, 0.2), roughness=0.75),
            M.flat("Shoe", (0.07, 0.06, 0.06), roughness=0.6)]
    SKIN, LINEN, GOLD, HAIR, EYE, LAPIS, SHIRT, TROUSERS, SHOE = range(9)
    legs = SKIN if egypt else TROUSERS
    arms = SKIN if egypt else SHIRT
    bone_index = {b[0]: i for i, b in enumerate(BONES)}
    bm = bmesh.new()
    deform = bm.verts.layers.deform.verify()

    def add(kind, bone, matrix, mat, smooth=True, **kw):
        if kind == "sphere":
            res = bmesh.ops.create_uvsphere(bm, u_segments=kw.get("u", 16), v_segments=kw.get("v", 10), radius=1.0, matrix=matrix)
        elif kind == "cyl":
            res = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=kw.get("seg", 10),
                                        radius1=kw.get("r1", 1.0), radius2=kw.get("r2", 1.0), depth=1.0, matrix=matrix)
        elif kind == "torus":
            res = _torus(bm, matrix, kw.get("major", 1.0), kw.get("minor", 0.2))
        else:
            res = bmesh.ops.create_cube(bm, size=1.0, matrix=matrix)
        verts = res["verts"]
        gi = bone_index[bone]
        faces = {f for v in verts for f in v.link_faces}
        for v in verts:
            v[deform][gi] = 1.0
        for f in faces:
            f.material_index = mat
            f.smooth = smooth

    for side, sx in (("L", 1), ("R", -1)):
        add("cube", "shin." + side, _mat((sx * 0.1, -0.045, 0.04), (0.11, 0.25, 0.08)), SKIN if egypt else SHOE, smooth=False)
        add("cyl", "shin." + side, _mat((sx * 0.1, 0, 0.3), (0.05, 0.05, 0.46)), legs, r1=1.0, r2=1.2)
        add("cyl", "thigh." + side, _mat((sx * 0.1, 0, 0.73), (0.07, 0.07, 0.44)), legs, r1=0.85, r2=1.1)
        add("sphere", "spine", _mat((sx * 0.225, 0, 1.415), (0.07, 0.07, 0.07)), SKIN)
        add("cyl", "upper_arm." + side, _mat((sx * 0.25, 0, 1.27), (0.045, 0.045, 0.31)), arms, r1=0.85, r2=1.0)
        add("cyl", "forearm." + side, _mat((sx * 0.255, 0, 0.99), (0.038, 0.038, 0.27)), SKIN, r1=0.8, r2=1.0)
        if egypt:
            add("cyl", "forearm." + side, _mat((sx * 0.255, 0, 1.06), (0.045, 0.045, 0.05)), GOLD)  # bracelet
        add("sphere", "forearm." + side, _mat((sx * 0.258, -0.005, 0.815), (0.04, 0.03, 0.06)), SKIN)
        add("sphere", "head", _mat((sx * 0.036, -0.094, 1.655), (0.012, 0.008, 0.012)), EYE, u=8, v=6)
    if egypt:
        # kilt (shendyt), belt, torso, collar
        add("cyl", "hips", _mat((0, 0, 0.8), (0.22, 0.17, 0.4)), LINEN, seg=16, r1=1.12, r2=0.92)
        add("cyl", "hips", _mat((0, 0, 1.0), (0.2, 0.15, 0.07)), GOLD, seg=16)
        add("sphere", "spine", _mat((0, 0, 1.25), (0.185, 0.12, 0.25)), SKIN, u=18, v=12)
        add("torus", "spine", _mat((0, -0.005, 1.43), (1, 0.82, 0.45)), LAPIS, major=0.15, minor=0.035)
        add("torus", "spine", _mat((0, -0.01, 1.4), (1, 0.85, 0.45)), GOLD, major=0.17, minor=0.022)
    else:
        # trousers' hip block and a plain shirt torso: no kilt, belt or collar
        add("cyl", "hips", _mat((0, 0, 0.93), (0.2, 0.15, 0.2)), TROUSERS, seg=16, r1=0.95, r2=1.05)
        add("sphere", "spine", _mat((0, 0, 1.25), (0.185, 0.12, 0.25)), SHIRT, u=18, v=12)
    add("cyl", "spine", _mat((0, 0, 1.5), (0.05, 0.05, 0.12)), SKIN)
    # head: face, hair cap (khat-like), nose
    add("sphere", "head", _mat((0, -0.01, 1.64), (0.098, 0.105, 0.12)), SKIN, u=18, v=12)
    add("sphere", "head", _mat((0, 0.018, 1.665), (0.108, 0.108, 0.115)), HAIR, u=18, v=12)
    add("cyl", "head", _mat((0, 0.03, 1.56), (0.1, 0.07, 0.18)), HAIR, seg=12, r1=1.1, r2=0.9)
    add("cyl", "head", _mat((0, -0.105, 1.625), (0.016, 0.02, 0.05), rot=(math.radians(-15), 0, 0)), SKIN, seg=6, r1=1.0, r2=0.5)

    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    obj = bpy.data.objects.new(name, me)
    for b in BONES:
        obj.vertex_groups.new(name=b[0])
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _torus(bm, matrix, major, minor, seg=20, ring=6):
    verts = []
    for i in range(seg):
        a = math.tau * i / seg
        for j in range(ring):
            b = math.tau * j / ring
            p = Vector(((major + minor * math.cos(b)) * math.cos(a), (major + minor * math.cos(b)) * math.sin(a), minor * math.sin(b)))
            verts.append(bm.verts.new(matrix @ p))
    for i in range(seg):
        for j in range(ring):
            a, b = i * ring + j, ((i + 1) % seg) * ring + j
            c, d = ((i + 1) % seg) * ring + (j + 1) % ring, i * ring + (j + 1) % ring
            bm.faces.new((verts[a], verts[b], verts[c], verts[d]))
    return {"verts": verts}


def build_armature(name="GuideRig"):
    arm_data = bpy.data.armatures.new(name)
    arm = bpy.data.objects.new(name, arm_data)
    bpy.context.scene.collection.objects.link(arm)
    bpy.context.view_layer.objects.active = arm
    arm.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    eb = {}
    for bname, head, tail, parent in BONES:
        b = arm_data.edit_bones.new(bname)
        b.head, b.tail = head, tail
        b.roll = 0
        if parent:
            b.parent = eb[parent]
            b.use_connect = Vector(head) == Vector(eb[parent].tail)
        eb[bname] = b
    bpy.ops.object.mode_set(mode="OBJECT")
    for pb in arm.pose.bones:
        pb.rotation_mode = "XYZ"
    return arm


def build_character(location=(0, 0, 0), costume="egyptian"):
    """The default stays Egyptian (scenes/egypt_desert.py); the actors pass "casual" unless told otherwise."""
    body = build_body(costume=costume)
    arm = build_armature()
    body.parent = arm
    mod = body.modifiers.new("Armature", "ARMATURE")
    mod.object = arm
    arm.location = location
    return arm, body


# --- Animation ------------------------------------------------------------------------------------

class Rig:
    """Calibrates rotation signs once (so 'forward' really is forward for this rig), then poses."""

    def __init__(self, arm):
        self.arm = arm
        self.pb = arm.pose.bones
        up = Vector((0, 0, 1))
        out_l, out_r = Vector((1, 0, 0)), Vector((-1, 0, 0))
        self.fwd = {b: self._sign(b, 0, FRONT) for b in ("thigh.L", "thigh.R", "upper_arm.L", "upper_arm.R")}
        self.knee = {b: self._sign(b, 0, -FRONT) for b in ("shin.L", "shin.R")}  # knee bends backward
        self.elbow = {b: self._sign(b, 0, FRONT) for b in ("forearm.L", "forearm.R")}
        self.abduct = {"upper_arm.L": self._sign("upper_arm.L", 2, out_l), "upper_arm.R": self._sign("upper_arm.R", 2, out_r)}
        self.yaw = self._sign("head", 1, out_l, probe=FRONT)  # positive = look toward +X (character's left)
        self.nod = self._sign("head", 0, up, probe=FRONT)  # positive = look up

    def _sign(self, bone, axis, desired, probe=None):
        pb = self.pb[bone]
        rest = pb.bone.matrix_local.to_3x3()
        probe_bone = rest.inverted() @ probe if probe is not None else Vector((0, 1, 0))
        before = rest @ probe_bone
        e = [0.0, 0.0, 0.0]
        e[axis] = 0.3
        pb.rotation_euler = e
        bpy.context.view_layer.update()
        after = pb.matrix.to_3x3() @ probe_bone
        pb.rotation_euler = (0, 0, 0)
        bpy.context.view_layer.update()
        return 1 if (after - before).dot(desired) > 0 else -1

    def rot(self, bone, frame, x=0.0, y=0.0, z=0.0):
        pb = self.pb[bone]
        pb.rotation_euler = (x, y, z)
        pb.keyframe_insert("rotation_euler", frame=frame)

    def loc(self, bone, frame, vec):
        pb = self.pb[bone]
        pb.location = vec
        pb.keyframe_insert("location", frame=frame)

    def root(self, frame, location=None, heading=None):
        if location is not None:
            self.arm.location = location
            self.arm.keyframe_insert("location", frame=frame)
        if heading is not None:
            self.arm.rotation_euler = (0, 0, heading)
            self.arm.keyframe_insert("rotation_euler", index=2, frame=frame)


def animate_walk_and_point(arm, start=(-3.6, 0.0), stop_frame=100, end_frame=150, walk_dir=(1, 0),
                           final_heading=0.45, cycle=32, stride=0.55):
    """Walks along walk_dir, stops, turns toward the camera and points up-left at the landmark."""
    rig = Rig(arm)
    heading_walk = math.atan2(walk_dir[0], -walk_dir[1])  # rotate FRONT (-Y) onto walk_dir
    speed = 2 * stride / (cycle / 30.0)  # metres per second
    x0, y0 = start
    t_stop = (stop_frame - 1) / 30.0
    dist = speed * t_stop
    x1, y1 = x0 + walk_dir[0] * dist, y0 + walk_dir[1] * dist

    def leg_pose(phase):
        thigh = 0.42 * math.sin(phase)
        knee = 0.05 + 0.7 * max(0.0, math.cos(phase)) ** 1.5
        return thigh, knee

    for f in range(1, stop_frame + 1, 2):
        t = (f - 1) / 30.0
        rig.root(f, location=(x0 + walk_dir[0] * speed * t, y0 + walk_dir[1] * speed * t, 0.0), heading=heading_walk)
        ph = math.tau * (f - 1) / cycle
        ease = min(1.0, (stop_frame - f) / 10.0)  # legs settle over the last steps
        for side, p in (("L", ph), ("R", ph + math.pi)):
            th, kn = leg_pose(p)
            rig.rot("thigh." + side, f, x=rig.fwd["thigh." + side] * th * ease)
            rig.rot("shin." + side, f, x=rig.knee["shin." + side] * kn * ease)
            other = "R" if side == "L" else "L"
            arm_swing = 0.32 * math.sin(p + math.pi)  # arms swing opposite to the same-side leg
            rig.rot("upper_arm." + side, f, x=rig.fwd["upper_arm." + side] * arm_swing * ease,
                    z=rig.abduct["upper_arm." + side] * 0.06)
            rig.rot("forearm." + side, f, x=rig.elbow["forearm." + side] * (0.25 + 0.12 * math.sin(p + math.pi)) * ease)
            _ = other
        rig.loc("hips", f, (0, -0.018 * (1 - math.cos(2 * ph)) / 2 * ease, 0))
        rig.rot("spine", f, y=0.05 * math.sin(ph) * ease)
        rig.rot("head", f)

    # turn toward the camera
    turn_end = stop_frame + 18
    rig.root(turn_end, location=(x1, y1, 0.0), heading=final_heading)
    for side in ("L", "R"):
        rig.rot("thigh." + side, turn_end)
        rig.rot("shin." + side, turn_end, x=rig.knee["shin." + side] * 0.04)
    # point up-left (character's left = +X side) at the landmark, look there
    raise_start, raise_end = stop_frame + 10, stop_frame + 30
    rig.rot("upper_arm.L", raise_start, z=rig.abduct["upper_arm.L"] * 0.06)
    rig.rot("forearm.L", raise_start, x=rig.elbow["forearm.L"] * 0.25)
    # ~110° from the body: above horizontal, toward a landmark that is far away and high
    rig.rot("upper_arm.L", raise_end, x=-rig.fwd["upper_arm.L"] * 0.2, z=rig.abduct["upper_arm.L"] * 1.85)
    rig.rot("forearm.L", raise_end, x=rig.elbow["forearm.L"] * 0.12)
    rig.rot("upper_arm.L", end_frame, x=-rig.fwd["upper_arm.L"] * 0.24, z=rig.abduct["upper_arm.L"] * 1.92)
    rig.rot("forearm.L", end_frame, x=rig.elbow["forearm.L"] * 0.1)
    rig.rot("upper_arm.R", raise_start, z=rig.abduct["upper_arm.R"] * 0.06)
    rig.rot("upper_arm.R", end_frame, x=rig.fwd["upper_arm.R"] * 0.12, z=rig.abduct["upper_arm.R"] * 0.1)
    rig.rot("forearm.R", end_frame, x=rig.elbow["forearm.R"] * 0.5)
    rig.rot("head", stop_frame + 8)
    rig.rot("head", raise_end, x=rig.nod * 0.22, y=rig.yaw * 0.55)
    rig.rot("head", end_frame, x=rig.nod * 0.25, y=rig.yaw * 0.6)
    rig.rot("spine", raise_end, y=0.05)
    rig.loc("hips", turn_end, (0, 0, 0))
    rig.root(end_frame, location=(x1, y1, 0.0), heading=final_heading)
    return {"walkSpeed": round(speed, 2), "stopAt": [round(x1, 2), round(y1, 2)],
            "signs": {"forward": rig.fwd, "knee": rig.knee, "abduct": rig.abduct, "yaw": rig.yaw}}
