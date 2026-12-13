"""The pinned gltfpack (meshoptimizer 1.3, MIT) used by the asset packing steps (ADR-0020).

Only the official Windows release of v1.3 (gltfpack-windows.zip from the meshoptimizer GitHub
release, zip SHA-256 f6e9c09d66af23da3da71b86f0652d2413e81c734e0aecd1cd3d0e6e6e8645c0); the
executable's SHA-256 and the version it prints are checked before every run, and anything else
stops the step. Found on PATH, or at the path in the GLTFPACK environment variable.
"""

import hashlib
import json
import os
import shutil
import subprocess

VERSION = "1.3"
SHA256 = "a082a0db2332908133100332caeeddaa304afcf5e8094adc755ebdea8c720984"


def exe():
    """The checked gltfpack executable's path."""
    path = os.environ.get("GLTFPACK") or shutil.which("gltfpack")
    if not path or not os.path.isfile(path):
        raise SystemExit("gltfpack: not found (PATH or GLTFPACK)")
    with open(path, "rb") as f:
        digest = hashlib.sha256(f.read()).hexdigest()
    if digest != SHA256:
        raise SystemExit(f"gltfpack: {path} has SHA-256 {digest}, the pin is {SHA256}")
    out = subprocess.run([path, "-v"], capture_output=True, text=True).stdout.strip()
    if out != f"gltfpack {VERSION}":
        raise SystemExit(f"gltfpack: {path} prints {out!r}, the pin is {VERSION}")
    return path


def run(*args):
    """Run the pinned gltfpack with args; stop on any error."""
    done = subprocess.run([exe(), *args], capture_output=True, text=True)
    if done.returncode:
        raise SystemExit(f"gltfpack {' '.join(args)}: {done.stderr.strip() or done.stdout.strip()}")


# Models: meshopt compression with float positions, UVs and normals (web/src/merge.js reads the
# raw Float32 arrays; UVs are in metres), 16-bit mantissas; every node, material, extra and
# attribute kept; textures stay external files.
MODEL_FLAGS = "-c -vpf -vtf -vnf -vp 16 -vt 16 -vn 16 -kn -km -ke -kv -tr".split()


def pack(gltf):
    """Pack <name>.gltf into <name>.glb next to it and remove the .gltf and its buffer files
    (texture files stay); returns the .glb's path."""
    with open(gltf, encoding="utf-8") as f:
        buffers = [b["uri"] for b in json.load(f).get("buffers", []) if "uri" in b]
    glb = gltf[:-5] + ".glb"
    run("-i", gltf, "-o", glb, *MODEL_FLAGS)
    for uri in buffers:
        if not uri.startswith("data:"):
            os.remove(os.path.join(os.path.dirname(gltf), uri))
    os.remove(gltf)
    return glb
