"""Street trees: three original species and their planters, placed by web/src/trees.js (by place).

broad: a tapered trunk forking into three limbs under a layered crown of six leaf clusters.
columnar: a short trunk under a narrow crown of stacked clusters, for tight sidewalks.
umbrella: a stout trunk branching into a broad, flattened canopy of rounded lobes, for plazas,
the HQ court and parks.
Each has a far version (<name>_far, about 50 triangles). Built 6 m tall from the trunk's foot;
the renderer scales the tree to its height and keeps the planter at full size:
planter_ring (a low octagonal kerb round a grate plate), planter_box (a chamfered box with a
light line under its lip), planter_round (an eight-sided tub with a light ring). Slots: graphite
(trunk and planter), leaf (foliage, tinted per tree by the renderer), lamp (the light lines).
Run from the repo root with the pinned build:
    "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --factory-startup
        --python tools/blender/street_trees.py
It writes web/assets/models/kit-trees/<part>.gltf + .bin through tools/blender/detail.py run().
Two runs give byte-identical files; copy the printed hashes into the folder's manifest.json.
"""

import math
import os
import sys

import bmesh
from mathutils import Matrix, Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit  # noqa: E402
from detail import annulus, beam, block, cylinder, run  # noqa: E402

kit.ROLES.setdefault("leaf", kit.ROLES["olive"])  # preview only


def jitter(i, k):
    """A fixed pseudo-random number in [-1, 1] for vertex i of cluster k (no RNG state)."""
    return math.sin(i * 12.9898 + k * 78.233) * 43758.5453 % 1 * 2 - 1


def cluster(c, r, k, subdiv=1, squash=(1, 0.78, 1), lump=0.26):
    """A lumpy leaf cluster: an icosphere of radius r at c, pushed in and out per vertex and
    squashed (flatter underneath, like a real crown's mass)."""
    bm = bmesh.new()
    # Blender's subdivisions 1 is the plain icosahedron
    bmesh.ops.create_icosphere(bm, subdivisions=subdiv + 1, radius=r)
    for i, v in enumerate(bm.verts):
        s = 1 + lump * jitter(i, k)
        v.co = Vector((v.co.x * s * squash[0], v.co.y * s * squash[1], v.co.z * s * squash[2]))
        if v.co.y < -0.3 * r:
            v.co.y = -0.3 * r + (v.co.y + 0.3 * r) * 0.45  # a flat-ish underside
    return kit.add(bm, "leaf", Matrix.Translation(c), smooth_angle=80)


def puff(c, r, k, seg=7, rings=4, squash=0.45, lump=0.08):
    """A soft, rounded lobe for the umbrella canopy: a low UV sphere (round in plan, no points),
    squashed and pushed in and out a little per vertex."""
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    for i, v in enumerate(bm.verts):
        s = 1 + lump * jitter(i, k)
        v.co = Vector((v.co.x * s, v.co.y * s * squash, v.co.z * s))
    return kit.add(bm, "leaf", Matrix.Translation(c), smooth_angle=89)


def trunk(rings, seg=7):
    """A trunk through rings [(x, y, z, r), ...], capped at both ends."""
    bm = bmesh.new()
    loops = []
    for x, y, z, r in rings:
        loops.append(
            [
                bm.verts.new(
                    (
                        x + r * math.cos(2 * math.pi * j / seg),
                        y,
                        z + r * math.sin(2 * math.pi * j / seg),
                    )
                )
                for j in range(seg)
            ]
        )
    for a, b in zip(loops, loops[1:], strict=False):
        for j in range(seg):
            bm.faces.new((a[j], b[j], b[(j + 1) % seg], a[(j + 1) % seg]))
    bm.faces.new(loops[0][::-1])
    bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return kit.add(bm, "graphite", None, smooth_angle=60)


def broad():
    trunk([(0, 0, 0, 0.17), (0, 1.2, 0, 0.14), (0.05, 2.4, 0, 0.12)])
    # three limbs into the crown
    for end in ((0.85, 3.7, 0.35), (-0.75, 3.8, -0.45), (0.15, 4.2, -0.6)):
        beam("graphite", (0.05, 2.3, 0), end, 0.09)
    for k, (c, r, sub) in enumerate(
        (
            ((0.0, 4.35, 0.0), 1.25, 1),
            ((0.95, 3.85, 0.4), 0.95, 1),
            ((-0.85, 3.95, -0.5), 1.0, 1),
            ((0.2, 5.05, -0.55), 0.8, 0),
            ((-0.45, 4.95, 0.7), 0.75, 0),
            ((1.05, 4.7, -0.65), 0.62, 0),
        )
    ):
        cluster(c, r, k, sub)


def broad_far():
    beam("graphite", (0, 0, 0), (0, 4.0, 0), 0.24)
    cluster((0.1, 4.3, 0.0), 1.55, 0, 0, lump=0.12)
    cluster((-0.5, 4.9, 0.4), 0.95, 1, 0, lump=0.12)


def columnar():
    trunk([(0, 0, 0, 0.13), (0, 1.3, 0, 0.1)])
    for k, (c, r, sub) in enumerate(
        (
            ((0.0, 2.0, 0.0), 0.7, 1),
            ((0.1, 2.85, -0.06), 0.8, 1),
            ((-0.08, 3.75, 0.08), 0.74, 1),
            ((0.05, 4.6, -0.04), 0.58, 0),
            ((0.0, 5.35, 0.02), 0.4, 0),
        )
    ):
        cluster(c, r, k + 10, sub, squash=(1, 1.3, 1), lump=0.22)


def columnar_far():
    beam("graphite", (0, 0, 0), (0, 2.8, 0), 0.2)
    cluster((0, 2.9, 0), 0.8, 10, 0, squash=(1, 1.5, 1), lump=0.1)
    cluster((0, 4.3, 0), 0.68, 11, 0, squash=(1, 1.5, 1), lump=0.1)


def umbrella():
    trunk([(0, 0, 0, 0.24), (0, 1.2, 0, 0.2), (0, 2.2, 0, 0.17)])
    # four limbs spreading under the canopy
    for k in range(4):
        a = math.pi / 4 + k * math.pi / 2
        beam("graphite", (0, 2.1, 0), (1.15 * math.cos(a), 3.25, 1.15 * math.sin(a)), 0.1)
    # a broad, flattened canopy: a wide middle mass and a ring of five softer lobes round it
    puff((0, 3.85, 0), 1.7, 30, seg=10, rings=5, squash=0.42)
    for k in range(5):
        a = 2 * math.pi * k / 5 + 0.25 * jitter(k, 31)
        r = 1.5 + 0.15 * jitter(k, 32)
        c = (r * math.cos(a), 3.6 + 0.12 * jitter(k, 33), r * math.sin(a))
        puff(c, 1.0, 34 + k)


def umbrella_far():
    beam("graphite", (0, 0, 0), (0, 3.4, 0), 0.3)
    puff((0, 3.75, 0), 2.4, 30, seg=8, rings=3, squash=0.36, lump=0.04)


def planter_ring():
    annulus("graphite", 0.62, 0.78, 0.0, 0.3, 8, a0=math.pi / 8, a1=math.pi / 8 + 2 * math.pi)
    block("graphite", 0.9, 0.04, 0.9, 0, 0.24, 0)  # the grate, a plate inside the kerb


def planter_box():
    block("graphite", 1.0, 0.5, 1.0, 0, 0.25, 0, bevel=0.06)
    block("graphite", 0.86, 0.04, 0.86, 0, 0.51, 0)  # the soil cap
    # the light line: a thin square band just under the lip
    # (an annulus of four sides, corners on the diagonals)
    annulus("lamp", 0.712, 0.73, 0.4, 0.43, 4, a0=math.pi / 4, a1=math.pi / 4 + 2 * math.pi)


def planter_round():
    cylinder("graphite", 0.72, 0.55, 0, 0.275, 0, seg=8)  # the tub, its top the soil
    cylinder("lamp", 0.735, 0.03, 0, 0.445, 0, seg=8)  # the light ring


for name, build in (
    ("broad", broad),
    ("broad_far", broad_far),
    ("columnar", columnar),
    ("columnar_far", columnar_far),
    ("umbrella", umbrella),
    ("umbrella_far", umbrella_far),
    ("planter_ring", planter_ring),
    ("planter_box", planter_box),
    ("planter_round", planter_round),
):
    run(name, build, "kit-trees")
