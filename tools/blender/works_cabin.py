"""Works kit: a site cabin (web/src/tiles.js construction, web/src/headquarters.js hqWorks),
original design.

cabin: 6 m long (x), 2.6 m high and 2.5 m deep, its door side to +z, origin at its foot's centre;
cabins stack (the roof is flat, the corner posts carry the next). Corrugated walls (ribs on the long
sides), corner posts and roof edge, a door with a two-step entrance, a lit window. Slots: body, lit.
cabin_stair: the outside stair to a stacked cabin's door, rising along -x to a landing 2.6 m up in
front of the door side, origin at its foot. Slot: frame.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from detail import beam, block, run  # noqa: E402


def cabin():
    L, H, D = 6.0, 2.6, 2.5
    block("body", L - 0.2, H - 0.2, D - 0.2, 0, H / 2, 0)
    for x in (-L / 2 + 0.08, L / 2 - 0.08):
        for z in (-D / 2 + 0.08, D / 2 - 0.08):
            block("body", 0.16, H, 0.16, x, H / 2, z)  # corner posts
    for z in (-D / 2 + 0.05, D / 2 - 0.05):
        block("body", L, 0.12, 0.12, 0, H - 0.06, z)  # roof edge
        block("body", L, 0.12, 0.12, 0, 0.06, z)  # floor frame
    for k in range(9):  # ribs on the long sides, the door and window bays left plain on the front
        x = -L / 2 + 0.45 + k * 0.64
        block("body", 0.08, H - 0.4, 0.04, x, H / 2, -D / 2 + 0.08)
        if not -1.6 < x < 1.9:
            block("body", 0.08, H - 0.4, 0.04, x, H / 2, D / 2 - 0.08)
    block("body", 0.95, 2.05, 0.06, 1.2, 1.1, D / 2 - 0.06)  # the door
    for k, (y, z) in enumerate(((0.12, D / 2 + 0.35), (0.3, D / 2 + 0.12))):
        block("body", 1.1, 0.06 + 0.12 * (1 - k), 0.3, 1.2, y, z)  # its two steps
    block("lit", 1.4, 0.9, 0.06, -0.9, 1.5, D / 2 - 0.05)  # the window


def stair():
    rise, run_, w = 2.6, 3.6, 0.9
    for z in (-w / 2, w / 2):
        beam("frame", (0, 0.05, z), (-run_, rise - 0.05, z), 0.06)  # stringers
        beam("frame", (0, 1.0, z), (-run_, rise + 1.0, z), 0.04)  # handrails
        block("frame", 0.05, 1.0, 0.05, 0, 0.5, z)
    for k in range(1, 12):
        t = k / 12
        block("frame", 0.28, 0.04, w, -run_ * t, rise * t, 0)
    block("frame", 1.2, 0.06, w + 0.1, -run_ - 0.6, rise, 0)  # landing
    for x in (-run_ - 1.15, -run_ - 0.05):
        for z in (-w / 2, w / 2):
            block("frame", 0.06, rise, 0.06, x, rise / 2, z)


run("cabin", cabin, "kit-works")
run("cabin_stair", stair, "kit-works")
