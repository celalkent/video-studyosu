# Shared helpers for every script the BlenderService runs inside Blender (background mode).
# Protocol with Node (server/blender/service.js): lines on stdout that start with
#   VS_INFO <json>       information (device chosen, scene stats, warnings)
#   VS_PROGRESS <json>   {"frame", "done", "total"} after each rendered frame
#   VS_RESULT <json>     final result; the script's last line on success
# Anything else is ordinary Blender log output.
import json
import sys
import time

import bpy


def emit(kind, data):
    print("VS_%s %s" % (kind, json.dumps(data, ensure_ascii=False)), flush=True)


def info(**data):
    emit("INFO", data)


def read_config():
    """Reads the job JSON whose path follows '--config' after Blender's '--' separator."""
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    cfg = {}
    if "--config" in argv:
        with open(argv[argv.index("--config") + 1], "r", encoding="utf-8") as f:
            cfg = json.load(f)
    return cfg


def set_safe(obj, attr, value, warnings=None):
    """Sets a property only if this Blender version has it and accepts the value."""
    if obj is None or not hasattr(obj, attr):
        if warnings is not None:
            warnings.append("unsupported:%s" % attr)
        return False
    try:
        setattr(obj, attr, value)
        return True
    except (TypeError, ValueError, AttributeError) as e:
        if warnings is not None:
            warnings.append("rejected:%s=%r (%s)" % (attr, value, e))
        return False


def enum_ids(obj, attr):
    """Static enum items. Dynamic enums (filled at runtime) come back empty: use try_set for those."""
    try:
        return [i.identifier for i in obj.bl_rna.properties[attr].enum_items]
    except (KeyError, AttributeError):
        return []


def try_set(obj, attr, candidates):
    """Sets the first accepted value from candidates (works for dynamic enums). Returns it or None."""
    for v in candidates:
        try:
            setattr(obj, attr, v)
            return v
        except (TypeError, ValueError, AttributeError):
            continue
    return None


def compute_backends(prefs):
    try:
        return [t[0] for t in prefs.get_device_types(bpy.context) if t[0] != "NONE"]
    except Exception:  # noqa: BLE001
        return [b for b in ("OPTIX", "CUDA", "HIP", "ONEAPI", "METAL") if try_set(prefs, "compute_device_type", [b])]


# --- Devices -------------------------------------------------------------------------------------

def cycles_prefs():
    addon = bpy.context.preferences.addons.get("cycles")
    return addon.preferences if addon else None


def list_cycles_devices():
    """{backend: [device names]} for every GPU backend this Blender build knows."""
    prefs = cycles_prefs()
    out = {}
    if not prefs:
        return out
    for backend in compute_backends(prefs):
        try:
            prefs.compute_device_type = backend
            prefs.refresh_devices()
        except Exception:  # noqa: BLE001 - a backend without a driver raises here
            continue
        names = [d.name for d in prefs.devices if d.type == backend]
        if names:
            out[backend] = names
    return out


def setup_cycles_device(order=("OPTIX", "CUDA"), allow_cpu=True):
    """Enables only the first backend in `order` that has a device. Returns the choice.
    Detection is not proof: callers verify with a real render (gpu_test.py)."""
    prefs = cycles_prefs()
    scene = bpy.context.scene
    if prefs:
        for backend in order:
            if backend == "CPU":
                break
            try:
                prefs.compute_device_type = backend
                prefs.refresh_devices()
            except Exception:  # noqa: BLE001
                continue
            gpus = [d for d in prefs.devices if d.type == backend]
            if not gpus:
                continue
            for d in prefs.devices:
                d.use = d.type == backend  # GPU only: a CPU device in the mix hides GPU failures
            scene.cycles.device = "GPU"
            return {"backend": backend, "devices": [d.name for d in gpus]}
        try:
            prefs.compute_device_type = "NONE"
        except Exception:  # noqa: BLE001
            pass
    if not allow_cpu:
        raise RuntimeError("No GPU backend from %s is available" % (list(order),))
    scene.cycles.device = "CPU"
    return {"backend": "CPU", "devices": ["CPU"]}


def gpu_renderer():
    """The graphics adapter Blender's GPU module (used by EEVEE) runs on."""
    try:
        import gpu
        return {
            "backend": gpu.platform.backend_type_get(),
            "vendor": gpu.platform.vendor_get(),
            "renderer": gpu.platform.renderer_get(),
            "version": gpu.platform.version_get(),
        }
    except Exception as e:  # noqa: BLE001 - no GPU context in some background setups
        return {"error": str(e)}


def eevee_engine_id():
    ids = enum_ids(bpy.context.scene.render, "engine")
    for e in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
        if e in ids:
            return e
    return "BLENDER_EEVEE"


# --- Render settings -----------------------------------------------------------------------------

def apply_render_settings(r):
    """r: the preset dict built by server/blender/presets.js. Returns what was actually applied."""
    scene = bpy.context.scene
    rs = scene.render
    warnings = []
    applied = {}
    engine = r.get("engine", "EEVEE")
    rs.resolution_x, rs.resolution_y = int(r["width"]), int(r["height"])
    rs.resolution_percentage = 100
    rs.fps = int(r.get("fps", 30))
    rs.fps_base = 1.0
    if engine == "CYCLES":
        rs.engine = "CYCLES"
        device = setup_cycles_device(tuple(r.get("devices", ["OPTIX", "CUDA"])), allow_cpu=r.get("allowCpu", True))
        applied["device"] = device
        c = scene.cycles
        set_safe(c, "samples", int(r.get("samples", 48)), warnings)
        set_safe(c, "use_adaptive_sampling", bool(r.get("adaptive", True)), warnings)
        set_safe(c, "adaptive_threshold", float(r.get("adaptiveThreshold", 0.05)), warnings)
        set_safe(c, "use_denoising", bool(r.get("denoise", True)), warnings)
        if r.get("denoise", True):
            # OptiX denoiser runs on the RTX card; OpenImageDenoise works everywhere (and on GPU in 4.1+)
            order = ["OPTIX", "OPENIMAGEDENOISE"] if device["backend"] == "OPTIX" else ["OPENIMAGEDENOISE"]
            applied["denoiser"] = try_set(c, "denoiser", order)
            # OIDN can run on the GPU too (Blender 4.1+)
            set_safe(c, "denoising_use_gpu", device["backend"] != "CPU")
        set_safe(c, "max_bounces", int(r.get("maxBounces", 6)), warnings)
        set_safe(c, "diffuse_bounces", int(r.get("diffuseBounces", 3)), warnings)
        set_safe(c, "glossy_bounces", int(r.get("glossyBounces", 2)), warnings)
        set_safe(c, "transmission_bounces", 2, warnings)
        set_safe(c, "volume_bounces", 0, warnings)
        set_safe(c, "transparent_max_bounces", 4, warnings)
        set_safe(c, "caustics_reflective", False, warnings)
        set_safe(c, "caustics_refractive", False, warnings)
        set_safe(rs, "use_persistent_data", True, warnings)  # keeps BVH/textures between frames: faster animation
        applied["textureLimit"] = try_set(c, "texture_limit_render", [str(r.get("textureLimit", 2048)), "2048"])
        rs.use_simplify = True
        set_safe(rs, "simplify_subdivision_render", int(r.get("maxSubdivision", 2)), warnings)
    else:
        rs.engine = eevee_engine_id()
        e = scene.eevee
        set_safe(e, "taa_render_samples", int(r.get("samples", 32)), warnings)
        set_safe(e, "use_shadows", True)
        set_safe(e, "shadow_ray_count", int(r.get("shadowRays", 1)))
        set_safe(e, "shadow_step_count", int(r.get("shadowSteps", 6)))
        set_safe(e, "shadow_resolution_scale", float(r.get("shadowResolution", 0.5)))
        set_safe(e, "use_raytracing", bool(r.get("raytracing", False)))
        set_safe(e, "use_gtao", bool(r.get("ambientOcclusion", True)))
        set_safe(e, "use_volumetric_shadows", bool(r.get("volumetricShadows", False)))
        set_safe(e, "volumetric_tile_size", str(r.get("volumeTile", "8")))
        set_safe(e, "use_bloom", False)
        applied["gpu"] = gpu_renderer()
        rs.use_simplify = True
        set_safe(rs, "simplify_subdivision_render", int(r.get("maxSubdivision", 1)))
    set_safe(rs, "film_transparent", False)
    vs = scene.view_settings
    if "AgX" in enum_ids(vs, "view_transform"):
        vs.view_transform = "AgX"
        look = r.get("look", "AgX - Punchy")
        set_safe(vs, "look", look) or set_safe(vs, "look", "Punchy") or set_safe(vs, "look", "None")
        applied["look"] = vs.look
    set_safe(vs, "exposure", float(r.get("exposure", -0.3)))
    applied.update({"engine": rs.engine, "width": rs.resolution_x, "height": rs.resolution_y, "fps": rs.fps})
    if warnings:
        applied["warnings"] = warnings
    return applied


def set_png_output(path_prefix):
    rs = bpy.context.scene.render
    rs.image_settings.file_format = "PNG"
    rs.image_settings.color_mode = "RGB"
    rs.image_settings.color_depth = "8"
    set_safe(rs.image_settings, "compression", 15)
    rs.filepath = path_prefix
    rs.use_file_extension = True
    rs.use_overwrite = True
    set_safe(rs, "use_placeholder", False)


def attach_progress(total_frames):
    state = {"done": 0, "t0": time.time()}

    def on_post(scene, *_):
        state["done"] += 1
        if state["done"] == 1 and scene.render.engine != "CYCLES":
            # EEVEE's adapter is only known once the GPU module is initialised by a render
            emit("INFO", {"stage": "device", "gpu": gpu_renderer()})
        emit("PROGRESS", {"frame": scene.frame_current, "done": state["done"], "total": total_frames,
                          "elapsed": round(time.time() - state["t0"], 2)})

    bpy.app.handlers.render_post.append(on_post)
    return state


def scene_stats():
    objs = [o for o in bpy.context.scene.objects]
    deps = bpy.context.evaluated_depsgraph_get()
    verts = tris = 0
    for o in objs:
        if o.type != "MESH":
            continue
        ev = o.evaluated_get(deps)
        me = ev.to_mesh()
        verts += len(me.vertices)
        me.calc_loop_triangles()
        tris += len(me.loop_triangles)
        ev.to_mesh_clear()
    return {
        "objects": len(objs),
        "meshes": sum(1 for o in objs if o.type == "MESH"),
        "uniqueMeshData": len({o.data.name for o in objs if o.type == "MESH"}),
        "armatures": sum(1 for o in objs if o.type == "ARMATURE"),
        "lights": sum(1 for o in objs if o.type == "LIGHT"),
        "cameras": sum(1 for o in objs if o.type == "CAMERA"),
        "vertices": verts,
        "triangles": tris,
        "materials": len(bpy.data.materials),
        "images": len(bpy.data.images),
    }


def reset_scene():
    """Empty scene; used before building and to release data between scenes in one process."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    try:
        bpy.data.orphans_purge(do_local_ids=True, do_linked_ids=True, do_recursive=True)
    except Exception:  # noqa: BLE001
        pass
