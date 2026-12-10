"""Works kit: a tower crane in two parts (web/src/parts.js towerCrane), original design.

crane_mast: one 6 m lattice mast section, 1.6 m square, origin at its foot's centre; stacked (and
stretched a little) to any height. Four corner chords, a tie round each end, one diagonal per face.
crane_head: everything above the mast, origin at the top of the mast (the slewing ring), the jib
reaching 30 m toward -x, the counter-jib 10 m toward +x; the builder turns it. A slewing unit, the
cab on the front (+z) side, a triangular lattice jib with its trolley and hook, the counter-jib's
deck with three ballast slabs, an A-frame apex with ties to both, warning lamps at the jib's tip and
the apex. Slots: frame (all steel, the cab), ballast, lit (the warning lamps).
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from detail import beam, block, run  # noqa: E402


def mast():
    h, a = 6.0, 0.8  # section height, half its width
    corners = [(-a, -a), (a, -a), (a, a), (-a, a)]
    for x, z in corners:
        block("frame", 0.16, h, 0.16, x, h / 2, z)
    for k in range(4):
        (x0, z0), (x1, z1) = corners[k], corners[(k + 1) % 4]
        for y in (0.05, h - 0.05):
            beam("frame", (x0, y, z0), (x1, y, z1), 0.1)
        beam("frame", (x0, 0.1, z0), (x1, h - 0.1, z1), 0.08)  # one diagonal per face


def head():
    block("frame", 2.2, 1.2, 2.2, 0, 0.6, 0)  # slewing unit
    block("frame", 1.6, 2.0, 1.8, 0.4, 1.6, 1.9, bevel=0.06)  # the cab, on the front
    # The jib: a triangular lattice toward -x, two bottom chords and a top chord, a bay every 3 m.
    y0, y1, w, tip = 1.2, 2.6, 0.6, -30.0
    for z in (-w, w):
        beam("frame", (-1.0, y0, z), (tip, y0, z), 0.14)
    beam("frame", (-1.0, y1, 0), (tip + 1.5, y0 + 0.4, 0), 0.14)
    for k in range(10):
        x = -1.0 - 3.0 * k
        top = y1 + (y0 + 0.4 - y1) * (k / 10)
        for z in (-w, w):
            beam("frame", (x, y0, z), (x - 1.5, top, 0), 0.07)
            beam("frame", (x - 1.5, top, 0), (x - 3.0, y0, z), 0.07)
        beam("frame", (x, y0, -w), (x, y0, w), 0.06)
    # The trolley and the hook on its line.
    block("frame", 1.2, 0.5, 1.4, -18.0, y0 - 0.35, 0)
    beam("frame", (-18.0, y0 - 0.6, 0), (-18.0, y0 - 9.0, 0), 0.04)
    block("frame", 0.5, 0.7, 0.4, -18.0, y0 - 9.35, 0, bevel=0.05)
    # The counter-jib's deck toward +x, its ballast at the end.
    for z in (-0.7, 0.7):
        beam("frame", (1.0, y0, z), (10.0, y0, z), 0.16)
    block("frame", 9.0, 0.1, 1.5, 5.5, y0 + 0.12, 0)
    for k in range(3):
        block("ballast", 0.6, 2.2, 1.9, 7.6 + k * 0.7, y0 - 0.9, 0, bevel=0.04)
    # The A-frame apex and its ties to the jib and the counter-jib.
    apex = 8.0
    for z in (-0.6, 0.6):
        beam("frame", (-0.6, 1.2, z), (0, apex, 0), 0.14)
        beam("frame", (0.6, 1.2, z), (0, apex, 0), 0.14)
    beam("frame", (0, apex, 0), (-20.0, y1 - 0.8, 0), 0.05)
    beam("frame", (0, apex, 0), (9.5, y0 + 0.2, 0), 0.05)
    for x, y in ((tip - 0.3, y0 + 0.3), (0, apex + 0.3)):
        block("lit", 0.4, 0.4, 0.4, x, y, 0)


run("crane_mast", mast, "kit-works")
run("crane_head", head, "kit-works")
