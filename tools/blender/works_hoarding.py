"""Works kit: a site hoarding panel (web/src/tiles.js construction, web/src/headquarters.js),
original design.

One panel 2.5 m long (x) and 2.4 m high, its face to +z, origin at its foot's centre; panels in a
row make the hoarding. A printed face (blank: the renderer gives it a palette colour) framed by two
posts and a top rail, a raking prop behind each post, and a thin band along the top of the face for
the site's sodium light. Slots: printed (face, posts, rail, props), band.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from detail import beam, block, run  # noqa: E402


def hoarding():
    L, H = 2.5, 2.4
    block("printed", L, H - 0.1, 0.04, 0, (H - 0.1) / 2, 0)
    for x in (-L / 2 + 0.05, L / 2 - 0.05):
        block("printed", 0.1, H, 0.1, x, H / 2, -0.07)
        beam("printed", (x, 1.6, -0.12), (x, 0.02, -1.3), 0.07)  # raking prop
    block("printed", L, 0.08, 0.1, 0, H - 0.04, -0.03)
    block("band", L, 0.08, 0.04, 0, H - 0.17, 0.04)


run("hoarding", hoarding, "kit-works")
