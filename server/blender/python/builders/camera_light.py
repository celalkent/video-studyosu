# Camera rig (a camera tracking a keyframed target empty) and the sun.
import math

import bpy
from mathutils import Vector


def build_sun(direction, strength=4.5, angle_deg=0.6, color=(1.0, 0.84, 0.64)):
    """direction: unit vector from the scene TOWARD the sun. Small angle = crisp desert shadows."""
    d = Vector(direction).normalized()
    light = bpy.data.lights.new("Sun", "SUN")
    light.energy = strength
    light.angle = math.radians(angle_deg)
    light.color = color
    if hasattr(light, "use_shadow"):
        light.use_shadow = True
    obj = bpy.data.objects.new("Sun", light)
    obj.rotation_euler = d.to_track_quat("Z", "Y").to_euler()  # lamp shines along its -Z
    bpy.context.scene.collection.objects.link(obj)
    return obj, d


def build_camera(keys, target_keys, lens=32.0, name="Camera"):
    """keys / target_keys: [(frame, (x, y, z))]. Smooth Bezier motion between keys."""
    cam_data = bpy.data.cameras.new(name)
    cam_data.lens = lens
    cam_data.sensor_width = 36
    cam_data.clip_start = 0.1
    cam_data.clip_end = 1000
    cam = bpy.data.objects.new(name, cam_data)
    bpy.context.scene.collection.objects.link(cam)
    target = bpy.data.objects.new(name + "Target", None)
    bpy.context.scene.collection.objects.link(target)
    for f, p in keys:
        cam.location = p
        cam.keyframe_insert("location", frame=f)
    for f, p in target_keys:
        target.location = p
        target.keyframe_insert("location", frame=f)
    c = cam.constraints.new("TRACK_TO")
    c.target = target
    c.track_axis = "TRACK_NEGATIVE_Z"
    c.up_axis = "UP_Y"
    bpy.context.scene.camera = cam
    return cam, target


# Job 22: at night the moon (a weak sun) leaves the presenter a silhouette against the dark ground. A soft-edged,
# cool spot light rides with the camera, a little above and to the side of the lens, aimed where the camera looks:
# its narrow cone lights the presenter while the near ground at the bottom of the frame (closest to the lens)
# stays dark, so the night look (dark sky, stars, dim ground) is kept.
NIGHT_FILL = {"energy": 300.0, "cone_deg": 40.0, "blend": 0.7, "radius": 0.4, "color": (0.78, 0.85, 1.0), "offset": (0.5, 0.35, 0.0)}


def build_night_fill(cam, energy=NIGHT_FILL["energy"]):
    """Spot light parented to the camera, shining where the camera looks (its -Z)."""
    light = bpy.data.lights.new("NightFill", "SPOT")
    light.energy = energy
    light.spot_size = math.radians(NIGHT_FILL["cone_deg"])
    light.spot_blend = NIGHT_FILL["blend"]
    light.shadow_soft_size = NIGHT_FILL["radius"]
    light.color = NIGHT_FILL["color"]
    if hasattr(light, "use_shadow"):
        light.use_shadow = True
    obj = bpy.data.objects.new("NightFill", light)
    bpy.context.scene.collection.objects.link(obj)
    obj.parent = cam
    obj.location = NIGHT_FILL["offset"]  # camera space: right and up of the lens; same orientation as the camera
    return obj
