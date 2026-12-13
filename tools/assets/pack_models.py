"""Pack the models outside the Blender kits into one .glb each (ADR-0020), and write the manifest.

The kits (models/kit-*, models/telecom_tower) are packed by their own export (tools/blender/
detail.py run(), telecom_tower.py). The other models (landmarks, props, shops, skybridge,
billboards, the CC0 kit pieces) were exported by unpinned Blender versions or downloaded; they
are packed from their committed files. Run from the repo root with the folder of those files,
laid out <name>/<name>.gltf (+ .bin) as committed before the switch (git archive 2f11595
web/assets/models):
    uv run python tools/assets/pack_models.py <source models folder>
It writes web/assets/models/<name>/<name>.glb with the pinned gltfpack (tools/assets/gltfpack.py)
and web/assets/models/manifest.json: each .glb's SHA-256, its sources' SHA-256, the encoder and
its flags. Two runs give byte-identical files. Textures stay external files, unchanged. The
manifest's "meshes" (each model's meshes, material and triangles as three.js reads the source,
for tests/js/model_pack.test.mjs) is recorded once from the sources and carried over unchanged.
"""

import hashlib
import json
import os
import shutil
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gltfpack  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(REPO, "web", "assets", "models")
# Not loaded by any page: left as committed (.gltf + .bin).
SKIP = {"modular_industrial_pipes_01", "utility_box_01"}


def sha(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def main(src):
    path = os.path.join(OUT, "manifest.json")
    meshes = {}
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            meshes = json.load(f).get("meshes", {})
    files = {}
    for name in sorted(os.listdir(src)):
        gltf = os.path.join(src, name, name + ".gltf")
        if (
            name in SKIP
            or name.startswith("kit-")
            or name == "telecom_tower"
            or not os.path.isfile(gltf)
        ):
            continue
        with open(gltf, encoding="utf-8") as f:
            uris = [b["uri"] for b in json.load(f).get("buffers", []) if "uri" in b]
        sources = {os.path.basename(gltf): sha(gltf)}
        with tempfile.TemporaryDirectory() as tmp:
            shutil.copy(gltf, tmp)
            for uri in uris:
                shutil.copy(os.path.join(src, name, uri), tmp)
                sources[uri] = sha(os.path.join(src, name, uri))
            glb = gltfpack.pack(os.path.join(tmp, name + ".gltf"))
            shutil.copy(glb, os.path.join(OUT, name, name + ".glb"))
        files[f"{name}/{name}.glb"] = {
            "sha256": sha(os.path.join(OUT, name, name + ".glb")),
            "source_sha256": sources,
        }
        print(f"{name}/{name}.glb")
    manifest = {
        "gltfpack": {
            "version": gltfpack.VERSION,
            "sha256": gltfpack.SHA256,
            "flags": " ".join(gltfpack.MODEL_FLAGS),
        },
        "files": files,
        "meshes": meshes,
    }
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(manifest, f, indent=1)
        f.write("\n")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
