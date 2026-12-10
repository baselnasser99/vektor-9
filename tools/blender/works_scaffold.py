"""Works kit: scaffold (web/src/tiles.js construction, web/src/headquarters.js hqWorks), original
design.

scaffold_bay: one bay 2.5 m along (x), 2 m high and 1 m out from the wall (+z), origin at its foot
against the wall; it tiles along x and up y (each bay carries the deck at its top). Four standards,
front and back ledgers and two transoms at the top, three boards and a toe board on the deck, one
diagonal brace on the front face. Slots: tube, board.
scaffold_net: the debris netting over one bay's outer face (both sides). Slot: net.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from detail import beam, block, run  # noqa: E402


def bay():
    L, H, D = 2.5, 2.0, 1.0
    for x in (-L / 2, L / 2):
        for z in (0.05, D):
            block("tube", 0.06, H, 0.06, x, H / 2, z)
        beam("tube", (x, H - 0.05, 0.05), (x, H - 0.05, D), 0.05)  # transom
    for z in (0.05, D):
        beam("tube", (-L / 2, H - 0.05, z), (L / 2, H - 0.05, z), 0.05)  # ledgers
    beam("tube", (-L / 2, 0.1, D), (L / 2, H - 0.1, D), 0.05)  # the brace on the front face
    for k in range(3):
        block("board", L - 0.05, 0.04, 0.28, 0, H - 0.08, 0.2 + k * 0.3)
    block("board", L - 0.05, 0.15, 0.03, 0, H - 0.02, D - 0.03)  # toe board


def net():
    from detail import strip

    strip("net", [(0.05, 1.04), (1.95, 1.04)], -1.25, 1.25)


run("scaffold_bay", bay, "kit-works")
run("scaffold_net", net, "kit-works")
