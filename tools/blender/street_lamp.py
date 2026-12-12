"""Street lamps: two original variants, placed by web/src/parts.js streetLamp (by place).

lamp_blade: a slim tapered pole on a plinth with an access panel, a straight arm and a thin
blade head with an LED strip under it. lamp_ring: the same pole with a short arm ending in a
ring head, its inner face an LED ring over a lit disc. Origin at the pole's foot; both heads
sit about 1.7 m out along +x and 6.5 m up, where the city's lamp light and pool are. Slots:
graphite (body), lamp (the LED). Run from the repo root with the pinned build:
    "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --factory-startup
        --python tools/blender/street_lamp.py
It writes web/assets/models/kit-lamps/<lamp>.gltf + .bin through tools/blender/detail.py run().
Two runs give byte-identical files; copy the printed hashes into the folder's manifest.json.
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from detail import annulus, beam, block, cylinder, run  # noqa: E402


def pole(top):
    cylinder("graphite", 0.2, 0.5, 0, 0.25, 0, seg=8)
    block("graphite", 0.16, 0.3, 0.02, 0, 0.32, 0.2)  # the access panel
    cylinder("graphite", 0.11, top - 0.5, 0, 0.5 + (top - 0.5) / 2, 0, seg=8, r2=0.065)
    cylinder("graphite", 0.075, 0.12, 0, top + 0.06, 0, seg=8)


def blade():
    pole(6.9)
    beam("graphite", (0.0, 6.85, 0), (1.95, 6.72, 0), 0.07, 0.07)
    block("graphite", 1.0, 0.07, 0.24, 1.6, 6.66, 0, bevel=0.02)
    block("lamp", 0.86, 0.025, 0.14, 1.6, 6.615, 0)


def ring():
    pole(6.8)
    beam("graphite", (0.0, 6.6, 0), (1.32, 6.6, 0), 0.06, 0.06)
    annulus("graphite", 0.3, 0.4, 6.53, 6.67, 16, center=(1.7, 0))
    annulus("lamp", 0.26, 0.3, 6.55, 6.65, 16, center=(1.7, 0))
    cylinder("lamp", 0.27, 0.02, 1.7, 6.56, 0, seg=12)  # lit disc, seen from below


run("lamp_blade", blade, "kit-lamps")
run("lamp_ring", ring, "kit-lamps")
