# Real render tests. Detecting a GPU is not proof that it renders, so this script renders a small
# lit scene with every requested device and reports time, success and the device actually used.
# Config: {"outDir", "tests": ["EEVEE", "OPTIX", "CUDA", "CPU"], "width", "height", "samples"}
import math
import os
import sys
import time
import traceback

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402

import vs_common as vs  # noqa: E402

cfg = vs.read_config()
out_dir = cfg["outDir"]
W, H = int(cfg.get("width", 960)), int(cfg.get("height", 540))
SAMPLES = int(cfg.get("samples", 64))


def build_test_scene():
    vs.reset_scene()
    scene = bpy.context.scene
    world = bpy.data.worlds.new("TestWorld")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.35, 0.45, 0.6, 1)
    scene.world = world
    bpy.ops.mesh.primitive_plane_add(size=20)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=(0, 0, 1), segments=48, ring_count=24)
    bpy.ops.object.shade_smooth()
    bpy.ops.mesh.primitive_cone_add(vertices=4, radius1=1.4, depth=1.8, location=(2.6, 1.2, 0.9))
    mat = bpy.data.materials.new("Test")
    mat.use_nodes = True
    mat.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.8, 0.55, 0.25, 1)
    for o in scene.objects:
        if o.type == "MESH":
            o.data.materials.append(mat)
    sun = bpy.data.lights.new("Sun", "SUN")
    sun.energy = 4
    so = bpy.data.objects.new("Sun", sun)
    so.rotation_euler = (math.radians(50), 0, math.radians(30))
    scene.collection.objects.link(so)
    cam = bpy.data.cameras.new("Cam")
    co = bpy.data.objects.new("Cam", cam)
    co.location = (0, -8, 3.2)
    co.rotation_euler = (math.radians(75), 0, 0)
    scene.collection.objects.link(co)
    scene.camera = co
    scene.frame_start = scene.frame_end = 1


def run(test):
    build_test_scene()
    if test == "EEVEE":
        r = {"engine": "EEVEE", "width": W, "height": H, "samples": 16}
    else:
        r = {"engine": "CYCLES", "width": W, "height": H, "samples": SAMPLES, "denoise": True,
             "devices": [test], "allowCpu": test == "CPU"}
    res = {"test": test}
    try:
        applied = vs.apply_render_settings(r)
        res["applied"] = applied
        if test in ("OPTIX", "CUDA") and applied.get("device", {}).get("backend") != test:
            res.update(ok=False, error="backend %s has no device" % test)
            return res
        path = os.path.join(out_dir, "test_%s.png" % test.lower())
        vs.set_png_output(path)
        # First render includes kernel loading/shader compilation; the second one is the real speed.
        t0 = time.time()
        bpy.ops.render.render(write_still=True)
        res["firstSeconds"] = round(time.time() - t0, 2)
        t0 = time.time()
        bpy.ops.render.render(write_still=True)
        res["seconds"] = round(time.time() - t0, 2)
        res["output"] = path
        res["ok"] = os.path.isfile(path) and os.path.getsize(path) > 1000
        if not res["ok"]:
            res["error"] = "no output image"
    except Exception as e:  # noqa: BLE001 - reported, never hidden
        res.update(ok=False, error=str(e), trace=traceback.format_exc(limit=3))
    vs.emit("PROGRESS", {"test": test, "ok": res.get("ok"), "seconds": res.get("seconds")})
    return res


results = [run(t) for t in cfg.get("tests", ["EEVEE", "OPTIX", "CUDA", "CPU"])]
vs.emit("RESULT", {"tests": results, "eeveeGpu": vs.gpu_renderer()})
