"""Works kit: one unit of climbing formwork (web/src/headquarters.js hqWorks), original design.

A unit 3 m wide (x) and 6 m high against a rising core's face at z = 0, origin at its foot on that
face; units side by side ring the core. The screen panel of plywood on two steel soldiers, brackets
out from the face carrying two working decks (at the foot and halfway) with a guard rail along each.
Slots: frame (soldiers, brackets, decks, rails), panel (the screen).
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from detail import beam, block, run  # noqa: E402


def formwork():
    W, H, out = 3.0, 6.0, 1.6
    block("panel", W - 0.05, H, 0.08, 0, H / 2, 0.06)
    for x in (-1.1, 1.1):
        block("frame", 0.12, H, 0.2, x, H / 2, 0.2)
        for y in (0.0, H / 2):
            beam("frame", (x, y + 0.1, 0.3), (x, y + 0.1, out + 0.1), 0.12)  # bracket
            beam("frame", (x, y - 0.9, 0.3), (x, y + 0.1, out), 0.08)  # its strut
    for y in (0.0, H / 2):
        block("frame", W, 0.06, out - 0.2, 0, y + 0.2, 0.3 + (out - 0.2) / 2)  # deck
        for x in (-1.45, 0, 1.45):
            block("frame", 0.05, 1.1, 0.05, x, y + 0.75, out)  # rail posts
        for h in (0.65, 1.25):
            beam("frame", (-W / 2, y + h, out), (W / 2, y + h, out), 0.04)


run("formwork", formwork, "kit-works")
