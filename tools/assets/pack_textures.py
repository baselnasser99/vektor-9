"""Encode the texture maps served as WebP (web/assets/textures, ADR-0020) and write the manifest.

Run from the repo root with the folder of source JPGs, laid out <set>/<map>.jpg (the Poly Haven
1k downloads, as committed before the WebP switch: git archive 2f11595 web/assets/textures):
    uv run python tools/assets/pack_textures.py <source folder>
It writes web/assets/textures/<set>/<map>.webp for every map not in JPG below, and
web/assets/textures/manifest.json: every served file's SHA-256, and for each WebP its source JPG's
SHA-256, the encoder and its flags. Two runs give byte-identical files. The maps in JPG stay the
committed downloads, unchanged; tests/js/texture_manifest.test.mjs checks the files, the manifest
and materials.js's MAP_FORMAT agree.

Each set is wrapped in a one-triangle glTF so gltfpack encodes every map in its class (diff
colour, nor normal, arm attributes); -tfy as for the trial, which leaves WebP unflipped.
"""

import base64
import hashlib
import json
import os
import shutil
import struct
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import gltfpack  # noqa: E402

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(REPO, "web", "assets", "textures")
FLAGS = ["-tw", "-tfy"]
# Kept as JPG: their WebP measured softer (asphalt colour and relief, the grate's roughness).
JPG = {"aerial_asphalt_01/diff", "aerial_asphalt_01/nor", "metal_grate_rusty/arm"}
MAPS = ("diff", "nor", "arm")


def sha(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def wrapper(maps):
    """A one-triangle glTF whose material uses each map in its class."""
    data = struct.pack("<9f", 0, 0, 0, 1, 0, 0, 0, 1, 0) + struct.pack("<6f", 0, 0, 1, 0, 0, 1)
    index = {m: {"index": i} for i, m in enumerate(maps)}
    pbr = {}
    if "diff" in index:
        pbr["baseColorTexture"] = index["diff"]
    if "arm" in index:
        pbr["metallicRoughnessTexture"] = index["arm"]
    mat = {"name": "set", "pbrMetallicRoughness": pbr}
    if "nor" in index:
        mat["normalTexture"] = index["nor"]
    uri = "data:application/octet-stream;base64," + base64.b64encode(data).decode()
    return {
        "asset": {"version": "2.0"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"mesh": 0, "name": "set"}],
        "meshes": [
            {"primitives": [{"attributes": {"POSITION": 0, "TEXCOORD_0": 1}, "material": 0}]}
        ],
        "materials": [mat],
        "samplers": [{}],
        "textures": [{"source": i, "sampler": 0} for i in range(len(maps))],
        "images": [{"uri": m + ".jpg"} for m in maps],
        "buffers": [{"byteLength": len(data), "uri": uri}],
        "bufferViews": [
            {"buffer": 0, "byteOffset": 0, "byteLength": 36},
            {"buffer": 0, "byteOffset": 36, "byteLength": 24},
        ],
        "accessors": [
            {
                "bufferView": 0,
                "componentType": 5126,
                "count": 3,
                "type": "VEC3",
                "min": [0, 0, 0],
                "max": [1, 1, 0],
            },
            {"bufferView": 1, "componentType": 5126, "count": 3, "type": "VEC2"},
        ],
    }


def main(src):
    files = {}
    for name in sorted(os.listdir(src)):
        maps = [m for m in MAPS if os.path.exists(os.path.join(src, name, m + ".jpg"))]
        webp = [m for m in maps if f"{name}/{m}" not in JPG]
        with tempfile.TemporaryDirectory() as tmp:
            for m in maps:
                shutil.copy(os.path.join(src, name, m + ".jpg"), tmp)
            with open(os.path.join(tmp, "set.gltf"), "w", encoding="utf-8") as f:
                json.dump(wrapper(maps), f)
            os.makedirs(os.path.join(tmp, "out"))
            gltfpack.run(
                "-i",
                os.path.join(tmp, "set.gltf"),
                "-o",
                os.path.join(tmp, "out", "set.gltf"),
                *FLAGS,
            )
            for m in webp:
                shutil.copy(
                    os.path.join(tmp, "out", m + ".webp"), os.path.join(OUT, name, m + ".webp")
                )
        for m in maps:
            jpg = os.path.join(src, name, m + ".jpg")
            if m in webp:
                served = os.path.join(OUT, name, m + ".webp")
                files[f"{name}/{m}.webp"] = {"sha256": sha(served), "source_jpg_sha256": sha(jpg)}
            else:
                files[f"{name}/{m}.jpg"] = {"sha256": sha(jpg)}
            print(f"{name}/{m}: {'webp' if m in webp else 'jpg'}")
    manifest = {
        "encoder": {
            "gltfpack": gltfpack.VERSION,
            "sha256": gltfpack.SHA256,
            "flags": " ".join(FLAGS),
        },
        "files": files,
    }
    with open(os.path.join(OUT, "manifest.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(manifest, f, indent=1)
        f.write("\n")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    main(sys.argv[1])
