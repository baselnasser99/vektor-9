"""Street cars: four original types in one design language, placed by web/src/life.js traffic
(moving and parked, web/src/vehicles.js fleet). Rounded bodies lofted through soft-cornered
sections, flush dark glass, light bars front and rear (white ahead, red behind).

All four on the old car's 1.9 x 4.4 m footprint (lanes, gaps and the traffic numbers do not move;
a type may be taller, never longer), origin on the road under the car's middle, +z ahead:
taxi (a lit roof sign), private (low and long-roofed), van (a tall rounded cargo box behind a
short nose), compact (a tall bubble cabin, a short hood). Each has a far version (<name>_far).
Slots: body (tinted per car by the renderer), glass, trim, tyre, head (white light), tail (red
light), sign (the taxi's light). Run from the repo root with the pinned build:
    "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --factory-startup
        --python tools/blender/vehicles.py
It writes web/assets/models/kit-vehicles/<part>.gltf + .bin through tools/blender/detail.py run().
Two runs give byte-identical files; copy the printed hashes into the folder's manifest.json.
"""

import math
import os
import sys

import bmesh

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit  # noqa: E402
from detail import block, run  # noqa: E402

for slot, like in {
    "body": "panel",
    "tyre": "dark",
    "head": "white",
    "tail": "red",
    "sign": "amber",
}.items():
    kit.ROLES.setdefault(slot, kit.ROLES[like])  # preview only


def section(hw, y0, y1, n, sq=4.0, x0=0.0):
    """n points round a soft-cornered section (a superellipse of power sq), hw half wide, y0 to
    y1 high, centred on x0; the first point straight out to +x, going up."""
    cy, hh = (y0 + y1) / 2, (y1 - y0) / 2
    pts = []
    for k in range(n):
        t = 2 * math.pi * (k + 0.5) / n
        c, s = math.cos(t), math.sin(t)
        pts.append(
            (
                x0 + hw * math.copysign(abs(c) ** (2 / sq), c),
                cy + hh * math.copysign(abs(s) ** (2 / sq), s),
            )
        )
    return pts


def shell(slot, stations, n, sq=4.0, smooth=50, x0=0.0):
    """A closed rounded solid along z through stations [(z, hw, y0, y1), ...], back to front,
    centred on x0."""
    bm = bmesh.new()
    rings = [
        [bm.verts.new((x, y, z)) for x, y in section(hw, y0, y1, n, sq, x0)]
        for z, hw, y0, y1 in stations
    ]
    for lo, hi in zip(rings, rings[1:], strict=False):
        for j in range(n):
            bm.faces.new((lo[j], lo[(j + 1) % n], hi[(j + 1) % n], hi[j]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return kit.add(bm, slot, None, smooth_angle=smooth)


def tyre_point(x, z, r, k, seg):
    t = 2 * math.pi * k / seg
    return (x, r + r * math.sin(t), z + r * math.cos(t))


def wheels(xs, zs, r, w, seg=6):
    """Tyres along x: a short drum, capped only on its outer face (the inner one is never seen)."""
    for x in xs:
        bm = bmesh.new()
        out = math.copysign(1, x)
        for z in zs:
            a, b = (
                [tyre_point(x + dx, z, r, k, seg) for k in range(seg)]
                for dx in (-w / 2 * out, w / 2 * out)
            )
            a, b = [bm.verts.new(p) for p in a], [bm.verts.new(p) for p in b]
            for k in range(seg):
                bm.faces.new((a[k], a[(k + 1) % seg], b[(k + 1) % seg], b[k]))
            bm.faces.new(b)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        kit.add(bm, "tyre", None, smooth_angle=50)


def bars(front, back, y, w_head, w_tail, h=0.07):
    """The light bars: white across the nose at z=front, red across the tail at z=back."""
    block("head", w_head, h, 0.06, 0, y, front)
    block("tail", w_tail, h, 0.06, 0, y + 0.04, back)


# Street cars: 1.9 x 4.4 m (z from -2.2 to 2.2), wheels 0.34 m at z +-1.45.
WHEEL = dict(xs=(-0.82, 0.82), zs=(-1.45, 1.45), r=0.34, w=0.26)


def car(body, glass, roof, light_y=0.6):
    shell("body", body, 10)
    shell("glass", glass, 8, sq=3.0)
    shell("body", roof, 8, sq=6.0)
    wheels(**WHEEL)
    bars(2.17, -2.17, light_y, 1.5, 1.7)


def car_far(top, light_y=0.6):
    shell(
        "body",
        [(-2.2, 0.9, 0.22, top - 0.25), (0.6, 0.95, 0.2, top), (2.2, 0.85, 0.25, 0.65)],
        4,
        sq=2.0,
    )
    bars(2.16, -2.16, light_y, 1.4, 1.6, h=0.1)


# a low sweeping body shared by the taxi and the private car (z, half wide, bottom, top)
LOW = [
    (-2.2, 0.78, 0.36, 0.78),
    (-2.02, 0.93, 0.24, 0.9),
    (-1.1, 0.95, 0.2, 0.93),
    (0.7, 0.95, 0.2, 0.88),
    (1.6, 0.93, 0.22, 0.76),
    (2.08, 0.85, 0.27, 0.62),
    (2.2, 0.7, 0.34, 0.52),
]


def taxi():
    car(
        LOW,
        [
            (-1.75, 0.76, 0.84, 1.12),
            (-1.05, 0.82, 0.84, 1.36),
            (0.35, 0.82, 0.84, 1.38),
            (1.2, 0.74, 0.8, 0.98),
        ],
        [(-1.2, 0.66, 1.3, 1.4), (-0.4, 0.72, 1.32, 1.43), (0.4, 0.68, 1.3, 1.41)],
    )
    block("sign", 0.62, 0.17, 0.26, 0, 1.49, -0.35)  # the roof sign, lit, standing on the roof


def taxi_far():
    car_far(1.36)
    block("sign", 0.7, 0.2, 0.3, 0, 1.45, -0.35)


def private():
    body = [(z, hw, y0, y1 - 0.05) for z, hw, y0, y1 in LOW]
    car(
        body,
        [
            (-2.0, 0.74, 0.8, 0.96),
            (-1.2, 0.8, 0.8, 1.2),
            (0.2, 0.8, 0.8, 1.22),
            (1.3, 0.72, 0.76, 0.86),
        ],
        [(-1.4, 0.64, 1.14, 1.23), (-0.5, 0.7, 1.16, 1.26), (0.3, 0.66, 1.14, 1.24)],
        light_y=0.56,
    )
    block("trim", 1.84, 0.05, 3.6, 0, 0.27, 0)  # a dark sill between the wheels


def private_far():
    car_far(1.2, light_y=0.56)


def van():
    shell(
        "body",
        [
            (-2.2, 0.9, 0.28, 2.0),
            (-2.05, 0.95, 0.22, 2.08),
            (0.45, 0.95, 0.22, 2.08),
            (0.75, 0.93, 0.22, 2.0),
            (1.15, 0.93, 0.23, 1.6),
            (1.5, 0.93, 0.24, 1.15),
            (2.05, 0.86, 0.28, 0.82),
            (2.2, 0.72, 0.34, 0.62),
        ],
        10,
        sq=5.0,
    )
    shell(
        "glass",
        [(0.5, 0.9, 1.15, 1.85), (0.95, 0.88, 1.05, 1.6), (1.45, 0.82, 0.95, 1.18)],
        10,
        sq=3.0,
    )  # the wraparound screen
    block("trim", 1.9, 0.06, 2.5, 0, 1.25, -0.8)  # a rubbing strip along the cargo box
    wheels(**WHEEL)
    bars(2.17, -2.17, 0.62, 1.5, 1.8)


def van_far():
    shell(
        "body", [(-2.2, 0.92, 0.25, 2.05), (0.9, 0.95, 0.22, 2.05), (2.2, 0.8, 0.3, 0.8)], 4, sq=2.0
    )
    bars(2.23, -2.16, 0.55, 1.2, 1.7, h=0.1)  # the head bar just proud of the blunt nose


def compact():
    car(
        [
            (-2.2, 0.84, 0.32, 0.92),
            (-2.05, 0.94, 0.22, 1.0),
            (-1.0, 0.95, 0.2, 1.0),
            (0.9, 0.95, 0.2, 0.95),
            (1.7, 0.93, 0.22, 0.82),
            (2.1, 0.85, 0.27, 0.66),
            (2.2, 0.72, 0.34, 0.55),
        ],
        [
            (-2.0, 0.8, 0.9, 1.4),
            (-1.3, 0.86, 0.9, 1.6),
            (0.5, 0.86, 0.9, 1.62),
            (1.4, 0.78, 0.86, 1.05),
        ],
        [(-1.7, 0.72, 1.5, 1.6), (-0.6, 0.78, 1.55, 1.66), (0.5, 0.74, 1.52, 1.62)],
        light_y=0.66,
    )


def compact_far():
    car_far(1.6, light_y=0.66)


STREET = ("taxi", "private", "van", "compact")
if __name__ == "__main__":
    builds = dict(globals())
    for name in STREET:
        run(name, builds[name], "kit-vehicles")
        run(f"{name}_far", builds[f"{name}_far"], "kit-vehicles")
