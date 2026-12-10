"""Works kit: a 20-foot shipping container (building sites, the city's outskirts), original design.

6.06 m long (x), 2.59 m high and 2.44 m wide, doors at its +x end, origin at its foot's centre. A
box with corrugated sides (ribs along both long sides and the roof edge), corner posts with corner
castings, two door leaves with locking bars. Slots: body (the colour, from the palette per box),
trim (posts, castings, rails, door gear).
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from detail import block, run  # noqa: E402


def container():
    L, H, W = 6.06, 2.59, 2.44
    block("body", L - 0.2, H - 0.24, W - 0.08, 0, H / 2, 0)
    for k in range(14):  # corrugation on both long sides
        x = -L / 2 + 0.3 + k * 0.42
        for z in (-W / 2, W / 2):
            block("body", 0.2, H - 0.36, 0.04, x, H / 2, z)
    for x in (-L / 2 + 0.08, L / 2 - 0.08):
        for z in (-W / 2 + 0.08, W / 2 - 0.08):
            block("trim", 0.16, H, 0.16, x, H / 2, z)  # corner posts
            for y in (0.09, H - 0.09):
                block("trim", 0.18, 0.18, 0.18, x, y, z)  # castings
    for y in (0.06, H - 0.06):
        for z in (-W / 2 + 0.04, W / 2 - 0.04):
            block("trim", L, 0.12, 0.08, 0, y, z)  # top and bottom rails
    block("trim", 0.04, H - 0.3, W - 0.3, L / 2 - 0.02, H / 2, 0)  # the doors
    for z in (-0.85, -0.35, 0.35, 0.85):
        block("trim", 0.05, H - 0.4, 0.05, L / 2 + 0.02, H / 2, z)  # locking bars


run("container", container, "kit-works")
