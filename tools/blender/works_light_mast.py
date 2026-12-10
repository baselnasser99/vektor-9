"""Works kit: a site work-light mast (building sites, works, the outskirts), original design.

A tripod of three splayed legs carrying a mast to 7 m, a crossbar at the top with four lamp heads
facing +z, origin at the mast's foot. Slots: frame, lit (the lamps' faces).
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from detail import beam, block, cylinder, run  # noqa: E402


def light_mast():
    for k in range(3):
        a = k * 2 * math.pi / 3 + math.pi / 2
        beam("frame", (1.3 * math.cos(a), 0.02, 1.3 * math.sin(a)), (0, 2.4, 0), 0.07)
    cylinder("frame", 0.06, 7.0, 0, 3.5, 0, seg=8)
    block("frame", 1.8, 0.1, 0.1, 0, 7.0, 0)
    for x in (-0.75, -0.25, 0.25, 0.75):
        block("frame", 0.36, 0.3, 0.2, x, 7.18, 0.05)
        block("lit", 0.3, 0.24, 0.03, x, 7.18, 0.16)


run("light_mast", light_mast, "kit-works")
