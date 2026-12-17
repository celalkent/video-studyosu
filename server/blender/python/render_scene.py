# Entry point for scene jobs: builds a scene from a module in scenes/, applies the render preset,
# renders PNG frames and reports. Started by server/blender/service.js:
#   blender -b --factory-startup --python-exit-code 1 --python render_scene.py -- --config job.json
# job.json: {"scene", "params", "render": {preset}, "outDir", "mode": "animation"|"stills",
#            "stills": [frames], "frameStart", "frameEnd", "saveBlend"}
import importlib
import os
import sys
import time
import traceback

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402

import vs_common as vs  # noqa: E402

SCENES = {"egypt_desert", "generic"}  # whitelist: the job file cannot import arbitrary modules


def main():
    cfg = vs.read_config()
    name = cfg.get("scene")
    if name not in SCENES:
        raise ValueError("unknown scene %r" % name)
    vs.reset_scene()
    t0 = time.time()
    module = importlib.import_module("scenes." + name)
    # generic: params is a validated shot spec; ctx carries the asset library (paths + metadata)
    r = cfg.get("render") or {}
    ctx = {"assets": cfg.get("assets"), "aspect": (r.get("width") or 16) / float(r.get("height") or 9)}
    built = module.build(cfg.get("params") or {}, ctx) if name == "generic" else module.build(cfg.get("params") or {})
    scene = bpy.context.scene
    frames = int(built["frames"])
    scene.frame_start = int(cfg.get("frameStart", 1))
    scene.frame_end = int(cfg.get("frameEnd", frames))
    applied = vs.apply_render_settings(cfg["render"])
    stats = vs.scene_stats()
    vs.info(stage="built", seconds=round(time.time() - t0, 2), scene=built, render=applied, stats=stats)
    out_dir = cfg["outDir"]
    os.makedirs(out_dir, exist_ok=True)
    if cfg.get("saveBlend"):
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out_dir, "scene.blend"), compress=True)
    t1 = time.time()
    written = []
    if cfg.get("mode") == "stills":
        stills = [int(f) for f in cfg.get("stills", [1])]
        vs.attach_progress(len(stills))
        for f in stills:
            scene.frame_set(f)
            path = os.path.join(out_dir, "still_%04d.png" % f)
            vs.set_png_output(path)
            bpy.ops.render.render(write_still=True)
            written.append(path)
    else:
        total = scene.frame_end - scene.frame_start + 1
        vs.attach_progress(total)
        vs.set_png_output(os.path.join(out_dir, "frames", "f_"))
        bpy.ops.render.render(animation=True)
        written = [os.path.join(out_dir, "frames", "f_%04d.png" % f) for f in range(scene.frame_start, scene.frame_end + 1)]
    missing = [w for w in written if not os.path.isfile(w)]
    vs.emit("RESULT", {"ok": not missing, "renderSeconds": round(time.time() - t1, 2), "files": len(written),
                       "missing": missing[:5], "render": applied, "stats": stats, "scene": built,
                       "frameStart": scene.frame_start, "frameEnd": scene.frame_end})


try:
    main()
except Exception as e:  # noqa: BLE001 - the error reaches Node as a structured result
    vs.emit("RESULT", {"ok": False, "error": str(e), "trace": traceback.format_exc(limit=6)})
    sys.exit(1)
