"""Works kit: site clutter (web/src/tiles.js construction), original design. Each its own part,
origin at its foot's centre.

pallets: four pallets stacked, 1.2 by 0.8 m. Slot: board.
rebar: a bundle of nine bars 6 m long along x, on two timber bearers. Slot: tube.
rubble: a low heap about 3 m across of broken concrete. Slot: rubble.
"""

import math
import os
import sys

import bmesh
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit  # noqa: E402
from detail import block, cylinder, run  # noqa: E402


def pallets():
    for k in range(4):
        y = k * 0.15
        for z in (-0.33, 0, 0.33):
            block("board", 1.2, 0.08, 0.1, 0, y + 0.04, z)  # bearers
        block("board", 1.2, 0.03, 0.8, 0, y + 0.135, 0)  # deck


def rebar():
    for x in (-2.0, 2.0):
        block("board", 0.12, 0.1, 1.0, x, 0.05, 0)
    for k in range(9):
        y, z = 0.14 + (k // 3) * 0.05, -0.06 + (k % 3) * 0.06
        cylinder("tube", 0.02, 6.0, 0, y, z, seg=5, axis="X")


def rubble():
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1.0)
    for v in bm.verts:  # a squat, lumpy heap: fixed bumps, no randomness
        x, y, z = v.co
        bump = (
            1 + 0.18 * math.sin(5.1 * x + 1.7) * math.cos(4.3 * z) + 0.1 * math.sin(9.7 * (x + z))
        )
        v.co = (1.5 * x * bump, max(y, -0.05) * 0.6 * bump, 1.5 * z * bump)
    kit.add(bm, "rubble", Matrix.Translation((0, 0.03, 0)), smooth_angle=20)


run("pallets", pallets, "kit-works")
run("rebar", rebar, "kit-works")
run("rubble", rubble, "kit-works")
