"""Works kit: a modular road barrier (where a street meets the built edge, and at the ring road's
gaps), original design.

barrier: one block 2.0 m long (x), 0.82 m high, origin at its foot's centre; blocks in a row stand
end to end. A low dark block of trapezoid section (0.56 m wide at the foot, 0.24 m at the top),
a shallow plinth, a reflective band along both faces, and on top a short post carrying a lamp
housing for a steady red light. Slots: body (the block), band (the reflective bands), frame (the
post and housing), lamp (the light's face, both sides).
"""

import os
import sys

import bmesh
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit  # noqa: E402
from detail import block, cylinder, run  # noqa: E402

L, H = 2.0, 0.82  # length and height (m)
SECTION = [
    (-0.28, 0.0),
    (0.28, 0.0),
    (0.28, 0.12),
    (0.12, 0.34),
    (0.12, H),
    (-0.12, H),
    (-0.12, 0.34),
    (-0.28, 0.12),
]


def prism(slot, section, x0, x1):
    """A closed prism along x from x0 to x1 through a section [(z, y), ...] (counter-clockwise)."""
    bm = bmesh.new()
    a = [bm.verts.new((x0, y, z)) for z, y in section]
    b = [bm.verts.new((x1, y, z)) for z, y in section]
    n = len(section)
    for k in range(n):
        bm.faces.new((a[k], a[(k + 1) % n], b[(k + 1) % n], b[k]))
    bm.faces.new(a[::-1])
    bm.faces.new(b)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return kit.add(bm, slot, Matrix(), smooth_angle=30)


def barrier():
    prism("body", SECTION, -L / 2 + 0.02, L / 2 - 0.02)
    for s in (-1, 1):  # the reflective band on each sloped face, a little proud of it
        band = [(s * 0.205, 0.215), (s * 0.235, 0.215), (s * 0.165, 0.305), (s * 0.135, 0.305)]
        prism("band", band if s < 0 else band[::-1], -L / 2 + 0.12, L / 2 - 0.12)
    block("frame", 0.3, 0.05, 0.2, 0, H + 0.025, 0)  # the lamp's mount
    cylinder("frame", 0.025, 0.16, 0, H + 0.13, 0, seg=6)
    block("frame", 0.16, 0.14, 0.12, 0, H + 0.27, 0)  # the housing
    for s in (-1, 1):
        block("lamp", 0.12, 0.1, 0.01, 0, H + 0.27, s * 0.062)


run("barrier", barrier, "kit-works")
