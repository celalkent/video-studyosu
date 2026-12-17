# Capability probe: Blender/Python versions, render engines, Cycles GPU backends and devices,
# and the adapter EEVEE renders on. Prints one VS_RESULT line. Renders nothing.
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy  # noqa: E402

import vs_common as vs  # noqa: E402

prefs = vs.cycles_prefs()
vs.emit("RESULT", {
    "blender": bpy.app.version_string,
    "versionTuple": list(bpy.app.version),
    "python": sys.version.split()[0],
    "buildHash": bpy.app.build_hash.decode() if isinstance(bpy.app.build_hash, bytes) else str(bpy.app.build_hash),
    "background": bpy.app.background,
    "cyclesAddon": prefs is not None,
    "computeBackends": vs.compute_backends(prefs) if prefs else [],
    "cyclesDevices": vs.list_cycles_devices(),
    "eeveeEngine": vs.eevee_engine_id(),
    # EEVEE's adapter is only known once a render has initialised the GPU module: gpu_test.py reports it
})
