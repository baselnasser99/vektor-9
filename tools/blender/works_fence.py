"""Works kit: a mesh site fence (building sites, the city's outskirts), original design.

fence: one panel 3.5 m long (x) and 2 m high, origin at its foot's centre; panels in a row clip
together. A tube frame with a mid rail round a wire mesh (one sheet, both sides), on two concrete
feet. fence_gate: a gate of two 2 m leaves in the same style, each with a diagonal brace, on three
feet. Slots: frame (tubes and feet), mesh.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from detail import beam, block, run, strip  # noqa: E402


def panel(x0, x1, brace=False):
    for x in (x0, x1):
        block("frame", 0.05, 2.0, 0.05, x, 1.05, 0)
    for y in (0.1, 1.0, 2.0):
        beam("frame", (x0, y, 0), (x1, y, 0), 0.04)
    if brace:
        beam("frame", (x0, 0.12, 0), (x1, 1.95, 0), 0.04)
    strip("mesh", [(0.12, 0), (1.98, 0)], x0 + 0.03, x1 - 0.03)


def foot(x):
    block("frame", 0.25, 0.14, 0.6, x, 0.07, 0, bevel=0.03)


def fence():
    panel(-1.75, 1.75)
    for x in (-1.75, 1.75):
        foot(x)


def gate():
    panel(-2.0, -0.02, brace=True)
    panel(0.02, 2.0, brace=True)
    for x in (-2.0, 0.0, 2.0):
        foot(x)


run("fence", fence, "kit-works")
run("fence_gate", gate, "kit-works")
