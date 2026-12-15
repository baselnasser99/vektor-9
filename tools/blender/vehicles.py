"""Vehicles, one design language: the street cars (web/src/life.js traffic, moving and parked),
the flying cars (vehicles.js airTraffic), the HQ's executive car (aircars.js) and the airship
(atmosphere.js). Rounded bodies lofted through soft-cornered sections, flush dark glass, light
bars front and rear (white ahead, red behind).

Street cars, all on the old car's 1.9 x 4.4 m footprint (lanes, gaps and the traffic numbers do
not move; a type may be taller, never longer), origin on the road under the car's middle, +z
ahead: taxi (a lit roof sign), private (a low fastback), van (a tall rounded cargo box behind
a short nose), compact (a short upright hatch), crossover (raised roof rails).
Flying cars, origin under the middle at the bottom, +z ahead: air_taxi (a roof sign, four hover
pods), flyer (a low private wedge with two tail fins), hauler (a 5.5 m cargo flyer: cab, rounded
pod, four ducted fans, 3.6 m across them), exec (the HQ's executive car, 2.4 x 5 m, so
aircars.js's docks fit).
airship: an 80 m envelope (4 to 1, blunt nose) along +x in panelled sections, an inverted-Y tail
with red tips, two engine pods on short arms, a gondola with a lit window band, belly lights and
a screen on each flank (UVs 0..1, for the ad).
Every model has a far version (<name>_far). Slots: body (tinted per vehicle), glass, trim, tyre,
head (white light), tail (red light), sign (taxi light), hover (lift glow), screen, window. Run
from the repo root with the pinned build:
    "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --factory-startup
        --python tools/blender/vehicles.py
It writes web/assets/models/kit-vehicles/<part>.glb through tools/blender/detail.py run().
Two runs give byte-identical files; copy the printed hashes into the folder's manifest.json.
"""

import math
import os
import sys

import bmesh
from mathutils import Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kit  # noqa: E402
from detail import block, cylinder, run  # noqa: E402

for slot, like in {
    "body": "panel",
    "tyre": "dark",
    "head": "white",
    "tail": "red",
    "sign": "amber",
    "hover": "cyan",
    "screen": "ad",
    "window": "amber",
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
    t = math.tau * k / seg - math.pi / 2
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


# Street kit. Profiles run from tail to nose. The first and last 6 cm are
# reserved for lamps. The wheel faces and arch lips stay inside x = +/-0.95.
def coach(slot, stations, far=False, cabin=False):
    """Loft an eight-sided belt with a hard shoulder, or its four-corner LOD."""
    bm = bmesh.new()
    rings = []
    for z, w, low, high in stations:
        inset = 0.13 if cabin else 0.055
        h = high - low
        side = [
            (w - 0.055, low),
            (w, low + h * 0.22),
            (w - (0.07 if cabin else 0), high - h * 0.19),
            (w - inset, high),
        ]
        if far:
            side = [(w, low), (w - inset, high)]
        ring = side + [(-x, y) for x, y in reversed(side)]
        rings.append([bm.verts.new((x, y, z)) for x, y in ring])
    for a, b in zip(rings, rings[1:], strict=False):
        for i in range(len(a)):
            bm.faces.new((a[i - 1], a[i], b[i], b[i - 1]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    kit.add(bm, slot, smooth_angle=32)


def panel(slot, points, outward):
    """One outward face for flush lenses, wheel inserts and panel reveals."""
    bm = bmesh.new()
    face = bm.faces.new([bm.verts.new(p) for p in points])
    face.normal_update()
    if face.normal.dot(outward) < 0:
        face.normal_flip()
    kit.add(bm, slot)


def lens(slot, x, y, width, height, z):
    dx, dy = width / 2, height / 2
    panel(
        slot,
        [(x - dx, y - dy, z), (x + dx, y - dy, z), (x + dx, y + dy, z), (x - dx, y + dy, z)],
        (0, 0, z),
    )


def running_gear(axle, radius):
    # Exposed tyre, dished satin wheel with a hexagonal centre and a dark arch.
    wheels((-0.812, 0.812), (-axle, axle), radius, 0.24, seg=10)
    for sign in (-1, 1):
        for z in (-axle, axle):

            def arc(x, r, k, n, sign=sign, z=z):
                a = math.tau * k / n
                return (sign * x, radius + r * math.sin(a), z + r * math.cos(a))

            for slot, x, r, n in (("trim", 0.935, 0.68, 10), ("body", 0.938, 0.38, 6)):
                panel(slot, [arc(x, r * radius, k, n) for k in range(n)], (sign, 0, 0))
            for k in range(5):
                panel(
                    "trim",
                    [
                        arc(0.948, radius + 0.014, k, 10),
                        arc(0.948, radius + 0.014, k + 1, 10),
                        arc(0.89, radius + 0.077, k + 1, 10),
                        arc(0.89, radius + 0.077, k, 10),
                    ],
                    (sign, 0, 0),
                )


# Tail height, waist height, nose height, axle offset, wheel radius. The
# compact uses a shorter floor and wheelbase within the common lane envelope.
CHASSIS = {
    "taxi": (0.92, 0.96, 0.73, 1.43, 0.33),
    "private": (0.81, 0.85, 0.62, 1.49, 0.32),
    "compact": (1.01, 1.02, 0.76, 1.19, 0.32),
    "van": (1.09, 1.08, 0.93, 1.46, 0.35),
    "crossover": (1.05, 1.12, 0.84, 1.45, 0.38),
}
# Glass stations define the rake, roof span and overhang independently.
CABINS = {
    "taxi": [
        (-1.71, 0.8, 0.88, 1.02),
        (-1.02, 0.84, 0.90, 1.51),
        (0.57, 0.84, 0.90, 1.51),
        (1.43, 0.76, 0.8, 0.93),
    ],
    "private": [
        (-1.97, 0.72, 0.76, 0.87),
        (-0.64, 0.8, 0.79, 1.26),
        (0.07, 0.8, 0.79, 1.27),
        (1.32, 0.72, 0.7, 0.81),
    ],
    "compact": [
        (-1.76, 0.78, 0.94, 1.4),
        (-1.39, 0.84, 0.96, 1.63),
        (0.47, 0.84, 0.96, 1.66),
        (1.36, 0.77, 0.85, 1.02),
    ],
    "van": [
        (0.32, 0.85, 1.01, 1.94),
        (0.54, 0.86, 1.01, 1.94),
        (1.05, 0.86, 1.01, 1.89),
        (1.95, 0.76, 0.88, 1.04),
    ],
    "crossover": [
        (-1.98, 0.81, 1.01, 1.36),
        (-1.48, 0.86, 1.05, 1.68),
        (0.42, 0.86, 1.05, 1.65),
        (1.48, 0.79, 0.93, 1.04),
    ],
}


def lamps(name, end, front, rear, far):
    # Each type keeps its light signature through the LOD change.
    h = 0.105 if far else 0.065
    if name == "taxi":
        lens("head", 0, front, 1.49, h, end)
        lens("tail", 0, rear, 1.52, h, -end)
        block("sign", 0.76, 0.17, 0.25, 0, 1.59 if far else 1.68, -0.15)
    else:
        for s in (-1, 1):
            lens("head", s * 0.565, front, 0.43, h, end)
            if name in ("compact", "van"):
                lens("tail", s * 0.718, rear, 0.102, 0.39, -end)
            else:
                lens("tail", s * 0.49, rear, 0.61, h, -end)
    if far:
        return
    for z, y in ((end, front), (-end, rear)):
        height = 0.42 if z < 0 and name in ("compact", "van") else 0.16
        block("trim", 1.59, height, 0.065, 0, y, z - math.copysign(0.04, z))
    for s in (-1, 1):
        block("tail", 0.06, 0.075, 0.26, s * 0.816, rear, -end + 0.14)
        if name in ("van", "crossover"):
            lens("head", s * 0.59, front - 0.1, 0.32, 0.032, end)
        if name == "private":
            lens("tail", s * 0.56, rear - 0.085, 0.47, 0.025, -end)


def street(name, far=False):
    tail, waist, nose, axle, r = CHASSIS[name]
    end = 1.91 if name == "compact" else 2.19
    floor = 0.25 if name in ("van", "crossover") else 0.18
    body = [
        (-end + 0.055, 0.81, 0.32, tail),
        (-end + 0.29, 0.904, floor, waist),
        (-0.87, 0.921, floor, waist),
        (0.81, 0.921, floor, waist),
        (end - 0.38, 0.91, floor, nose + 0.11),
        (end - 0.055, 0.8, 0.29, nose),
    ]
    glass = CABINS[name]
    front = nose - 0.113
    rear = tail - (0.24 if name in ("compact", "van") else 0.13)
    cargo = [
        (-2.14, 0.89, 0.99, 1.97),
        (-1.98, 0.93, 0.99, 2.09),
        (0.34, 0.93, 0.99, 2.09),
        (0.46, 0.86, 1, 1.98),
    ]
    if far:
        simple = [body[0], body[3], body[-1]]
        coach("body", simple, far=True)
        if name == "van":
            coach("body", [cargo[0], cargo[-1]], far=True)
            coach("glass", [glass[0], glass[2], glass[3]], far=True)
        else:
            coach("glass", glass, far=True)
        block("tyre", 1.68, 0.32, 2 * axle + 0.36, 0, 0.16, 0)
        lamps(name, end, front, rear, True)
        return

    coach("body", body)
    coach("glass", glass, cabin=True)
    # A painted cap over the inset canopy, long on the hatch and short on the coupe.
    roof = [(z, w - 0.075, top - 0.055, top + 0.054) for z, w, _, top in glass[1:3]]
    coach("body", roof)
    running_gear(axle, r)
    lamps(name, end, front, rear, False)
    block("trim", 1.31, 0.108, 0.065, 0, 0.399, end - 0.055)
    block("trim", 1.36, 0.12, 0.085, 0, 0.39, -end + 0.072)
    for side in (-1, 1):
        block("trim", 0.055, 0.09, 2 * (axle - r), 0.912 * side, floor + 0.086, 0)
        if name != "van":
            block("trim", 0.16, 0.081, 0.18, side * 0.864, waist + 0.076, glass[2][0] + 0.15)
            # A sloping B pillar over the belt and a short flush handle.
            z, w, b, t = glass[1]
            mid = (z + glass[2][0]) / 2
            panel(
                "trim",
                [
                    (side * (w + 0.01), b, mid),
                    (side * (w + 0.01), b, mid + 0.11),
                    (side * (w - 0.066), t, mid - 0.04),
                    (side * (w - 0.066), t, mid - 0.16),
                ],
                (side, 0, 0),
            )
            block("trim", 0.02, 0.038, 0.18, side * 0.922, waist - 0.165, mid + 0.25)
        if name == "crossover":
            block("trim", 0.064, 0.073, 1.79, side * 0.617, 1.735, -0.56)
    if name == "van":
        coach("body", cargo)
        for s in (-1, 1):
            block("trim", 0.034, 0.084, 2.36, s * 0.929, 1.23, -0.87)
            lens("trim", 0.407 * s, 1.47, 0.78, 0.83, -2.145)
            lens("body", 0.407 * s, 1.47, 0.712, 0.758, -2.15)
            lens("tail", 0.72 * s, 1.81, 0.11, 0.055, -2.16)
    elif name == "taxi":
        block("trim", 0.9, 0.06, 0.35, 0, 1.574, -0.15)
        for s in (-1, 1):
            block("trim", 0.025, 0.08, 1.92, s * 0.923, 0.68, 0)
    elif name == "private":
        # A dark louvred backlight, following the fastback's rake.
        for j in range(3):
            block("trim", 1.23, 0.035, 0.118, 0, 1.0 + j * 0.065, -1.59 + j * 0.22)
    else:
        block("trim", 1.56, 0.067, 0.325, 0, glass[1][3] + 0.019, glass[1][0] - 0.135)
        block("tail", 0.52, 0.039, 0.049, 0, glass[1][3] + 0.01, glass[1][0] - 0.3)


# Flying cars: origin under the middle at the bottom, +z ahead; hover pods glow underneath.
def pods(xs, zs, r, y=0.12, seg=8):
    for x in xs:
        for z in zs:
            cylinder("trim", r, 0.24, x, y + 0.12, z, seg=seg)
            kit.add(
                pad(r * 0.78, seg), "hover", Matrix.Translation((x, y - 0.005, z)), smooth_angle=10
            )


def pad(r, seg):
    """A flat lit disc facing down."""
    bm = bmesh.new()
    bm.faces.new(
        [
            bm.verts.new(
                (r * math.cos(-2 * math.pi * k / seg), 0, r * math.sin(-2 * math.pi * k / seg))
            )
            for k in range(seg)
        ][::-1]
    )
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    f = bm.faces[0]
    f.normal_update()
    if f.normal.y > 0:
        f.normal_flip()
    return bm


def air_taxi():
    shell(
        "body",
        [
            (-2.3, 0.55, 0.45, 0.95),
            (-2.0, 0.95, 0.32, 1.1),
            (-0.8, 1.1, 0.28, 1.15),
            (0.9, 1.1, 0.28, 1.08),
            (1.8, 0.95, 0.34, 0.9),
            (2.25, 0.62, 0.42, 0.72),
            (2.35, 0.4, 0.5, 0.64),
        ],
        10,
    )
    shell(
        "glass",
        [
            (-1.4, 0.8, 1.0, 1.3),
            (-0.6, 0.88, 1.0, 1.62),
            (0.6, 0.86, 1.0, 1.58),
            (1.5, 0.7, 0.92, 1.1),
        ],
        10,
        sq=2.6,
    )
    shell(
        "body",
        [(-1.0, 0.7, 1.52, 1.62), (-0.2, 0.74, 1.55, 1.66), (0.5, 0.7, 1.52, 1.62)],
        6,
        sq=6.0,
    )
    block("sign", 0.7, 0.18, 0.28, 0, 1.75, -0.25)
    for s in (-1, 1):
        shell(
            "trim", [(-1.6, 0.12, 0.4, 0.62), (1.4, 0.12, 0.4, 0.62)], 4, sq=2.0, x0=s * 1.08
        )  # side rails
        block("tail", 0.05, 0.05, 2.6, s * 1.11, 0.82, -0.1)  # side strips, steady red
    pods((-0.95, 0.95), (-1.5, 1.5), 0.36)
    bars(2.3, -2.28, 0.66, 1.3, 1.6)


def flyer():
    shell(
        "body",
        [
            (-2.4, 0.6, 0.4, 0.78),
            (-2.1, 0.92, 0.3, 0.95),
            (-0.6, 1.0, 0.26, 0.98),
            (1.0, 0.95, 0.26, 0.82),
            (1.9, 0.75, 0.3, 0.62),
            (2.35, 0.42, 0.36, 0.5),
            (2.4, 0.2, 0.4, 0.46),
        ],
        10,
        sq=3.5,
    )
    shell(
        "glass",
        [
            (-1.2, 0.62, 0.85, 1.05),
            (-0.4, 0.7, 0.85, 1.3),
            (0.5, 0.66, 0.82, 1.22),
            (1.3, 0.5, 0.74, 0.86),
        ],
        10,
        sq=2.4,
    )
    for s in (-1, 1):  # two canted tail fins, red-tipped
        x = s * 0.62
        bm_fin(x, s)
        block("tail", 0.05, 0.05, 0.5, x + s * 0.32, 1.48, -2.0)
    pods((-0.8, 0.8), (-1.6, 1.4), 0.32)
    bars(2.38, -2.38, 0.55, 0.9, 1.5)


def bm_fin(x, s):
    """A tail fin raked back and canted out, a thin tapered slab."""
    bm = bmesh.new()
    pts = [(0, 0.85, -1.2), (0, 0.85, -2.3), (s * 0.35, 1.5, -2.45), (s * 0.3, 1.5, -1.95)]
    lo = [bm.verts.new((x + px - 0.03, py, pz)) for px, py, pz in pts]
    hi = [bm.verts.new((x + px + 0.03, py, pz)) for px, py, pz in pts]
    bm.faces.new(lo[::-1])
    bm.faces.new(hi)
    for j in range(4):
        bm.faces.new((lo[j], lo[(j + 1) % 4], hi[(j + 1) % 4], hi[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    kit.add(bm, "trim", None, smooth_angle=20)


def duct(x, y, z, r, h=0.32, seg=8):
    """A ducted fan: a short ring wall (outer face, top lip, inner face) with a glowing ring inside
    its foot."""
    bm = bmesh.new()
    pts = [
        (r + 0.1, y - h / 2),
        (r + 0.1, y + h / 2),
        (r, y + h / 2),
        (r, y - h / 2),
    ]  # outer foot, outer top, inner top, inner foot
    rings = [
        [
            bm.verts.new(
                (
                    x + rr * math.cos(2 * math.pi * k / seg),
                    yy,
                    z + rr * math.sin(2 * math.pi * k / seg),
                )
            )
            for k in range(seg)
        ]
        for rr, yy in pts
    ]
    for a, b in zip(rings, rings[1:], strict=False):
        for k in range(seg):
            j = (k + 1) % seg
            bm.faces.new((a[k], b[k], b[j], a[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    kit.add(bm, "trim", None, smooth_angle=50)
    bm = bmesh.new()
    lo = [
        bm.verts.new(
            (
                x + r * math.cos(2 * math.pi * k / seg),
                y - h / 2 + 0.02,
                z + r * math.sin(2 * math.pi * k / seg),
            )
        )
        for k in range(seg)
    ]
    hi = [
        bm.verts.new(
            (
                x + r * 0.7 * math.cos(2 * math.pi * k / seg),
                y - h / 2 + 0.02,
                z + r * 0.7 * math.sin(2 * math.pi * k / seg),
            )
        )
        for k in range(seg)
    ]
    for k in range(seg):
        j = (k + 1) % seg
        bm.faces.new((lo[k], lo[j], hi[j], hi[k]))
    for f in bm.faces:
        f.normal_update()
        if f.normal.y > 0:
            f.normal_flip()
    kit.add(bm, "hover", None, smooth_angle=10)


def hauler():
    """A small cargo flyer, 5.5 x 3.6 m over its fans and 2.0 m high: a rounded cargo pod with a
    band, side and rear door seams and a red strip, a tapered cab with a wraparound screen and side
    windows, four fans in ducts on two cross beams. The company mark is the renderer's
    (vehicles.js MARK)."""
    z = 0.885  # drawn at 6.2 m, built at 5.5: every length along it scaled

    def st(stations):
        return [(a * z, b, c, d) for a, b, c, d in stations]

    shell(
        "body",
        st(
            [
                (-3.1, 0.9, 0.42, 1.78),
                (-2.95, 1.0, 0.36, 1.9),
                (0.5, 1.0, 0.36, 1.9),
                (0.75, 0.96, 0.38, 1.82),
            ]
        ),
        8,
        sq=4.5,
    )  # the pod
    shell(
        "trim", st([(-1.35, 1.025, 0.34, 1.93), (-1.2, 1.025, 0.34, 1.93)]), 8, sq=4.5
    )  # a panel band round it
    shell(
        "body",
        st(
            [
                (0.7, 0.92, 0.38, 1.66),
                (1.7, 0.9, 0.4, 1.5),
                (2.55, 0.72, 0.48, 1.12),
                (3.1, 0.42, 0.58, 0.86),
            ]
        ),
        8,
        sq=3.5,
    )  # the cab
    shell(
        "glass",
        st([(1.25, 0.9, 1.0, 1.56), (1.95, 0.86, 0.94, 1.44), (2.65, 0.64, 0.82, 1.06)]),
        8,
        sq=2.5,
    )  # screen and side windows
    for s in (-1, 1):
        block("trim", 0.03, 1.0, 0.04, s * 1.005, 1.1, -0.2 * z)  # the side door's seams
        block("trim", 0.03, 1.0, 0.04, s * 1.005, 1.1, -1.0 * z)
        block("tail", 0.04, 0.06, 3.2 * z, s * 1.01, 0.6, -1.25 * z)  # the red strip
    block("trim", 1.2, 1.1, 0.03, 0, 1.1, -3.11 * z)  # the rear doors' panel
    for zc in (-2.0 * z, 1.4 * z):  # two cross beams carry the fans
        block("trim", 3.0, 0.14, 0.34, 0, 0.62, zc)
        for x in (-1.3, 1.3):
            duct(x, 0.62, zc, 0.4)
    bars(3.1 * z, -3.12 * z, 0.72, 0.7, 1.6, h=0.08)


def exec_car():
    """IKARO's executive car: a long low armoured wedge, a dark canopy set back, a tail wing on two
    struts, side skirts, a hover pad at each corner and a glow strip underneath."""
    shell(
        "body",
        [
            (-2.5, 1.0, 0.32, 0.86),
            (-2.3, 1.18, 0.24, 0.96),
            (-0.8, 1.2, 0.22, 0.98),
            (1.1, 1.18, 0.22, 0.86),
            (2.1, 1.05, 0.25, 0.66),
            (2.45, 0.85, 0.3, 0.5),
            (2.5, 0.6, 0.34, 0.44),
        ],
        10,
        sq=5.0,
    )
    shell(
        "glass",
        [
            (-1.3, 0.66, 0.9, 1.08),
            (-0.6, 0.74, 0.9, 1.22),
            (0.4, 0.72, 0.86, 1.16),
            (1.2, 0.5, 0.8, 0.88),
        ],
        10,
        sq=2.5,
    )
    for s in (-1, 1):
        block("trim", 0.14, 0.26, 4.2, s * 1.2, 0.34, 0)  # the skirt
        block("tail", 0.04, 0.04, 3.6, s * 1.21, 0.66, 0.1)  # the side strip
        block("trim", 0.08, 0.32, 0.18, s * 0.8, 1.08, -2.15)  # the wing's strut
    block("trim", 2.5, 0.08, 0.6, 0, 1.26, -2.2, bevel=0.03)  # the tail wing
    pods((-0.8, 0.8), (-1.7, 1.7), 0.3, y=0.0)
    block("hover", 1.4, 0.03, 3.2, 0, 0.215, 0)  # the belly strip
    bars(2.46, -2.49, 0.6, 1.8, 2.2, h=0.06)


def flyer_far_of(length, hw, top, light_y, w_head, w_tail):
    h = length / 2
    shell(
        "body",
        [(-h, hw * 0.8, 0.3, top * 0.8), (0, hw, 0.25, top), (h, hw * 0.6, 0.35, top * 0.5)],
        4,
        sq=2.0,
    )
    block("hover", hw * 1.2, 0.03, length * 0.6, 0, 0.22, 0)
    bars(h - 0.02, -h + 0.02, light_y, w_head, w_tail, h=0.12)


def air_taxi_far():
    flyer_far_of(4.7, 1.1, 1.6, 0.66, 1.2, 1.5)
    block("sign", 0.8, 0.22, 0.32, 0, 1.68, -0.25)


def flyer_far():
    flyer_far_of(4.8, 1.0, 1.2, 0.55, 0.9, 1.4)


def hauler_far():
    shell(
        "body",
        [(-2.75, 1.0, 0.36, 1.9), (0.6, 1.0, 0.36, 1.85), (2.74, 0.45, 0.55, 0.9)],
        4,
        sq=2.0,
    )
    block("hover", 3.2, 0.03, 3.5, 0, 0.48, -0.25)
    bars(2.73, -2.76, 0.72, 0.7, 1.5, h=0.12)


def exec_far():
    flyer_far_of(5.0, 1.2, 1.2, 0.6, 1.6, 2.0)


# The airship: along x, nose +x, the hull's axis 0 m up (the renderer flies it 240 to 320 m up).
# 80 m long and 20 m across (4 to 1), a blunt rounded nose and a longer taper aft.
HULL = [
    (-40.0, 0.8), (-38.6, 3.4), (-35.5, 6.0), (-30.0, 8.2), (-22.0, 9.5), (-12.0, 10.0),
    (0.0, 10.1), (12.0, 10.0), (22.0, 9.6), (29.0, 8.8), (33.5, 7.6), (36.6, 5.9), (38.6, 4.0),
    (39.7, 2.0), (40.0, 0.5),
]  # fmt: skip


def hull_r(x):
    for (x0, r0), (x1, r1) in zip(HULL, HULL[1:], strict=False):
        if x0 <= x <= x1:
            return r0 + (r1 - r0) * (x - x0) / (x1 - x0)
    return 0.0


def hull(slot, profile, seg, grow=0.0):
    """A body of revolution about the x axis through [(x, r), ...], closed at both ends, UVs in
    metres round and along (for the cladding's seams)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    rings = []
    for x, r in profile:
        a = [2 * math.pi * k / seg for k in range(seg)]
        rings.append(
            [bm.verts.new((x, (r + grow) * math.sin(t), (r + grow) * math.cos(t))) for t in a]
        )
    rmax = max(r for _, r in profile) + grow
    along = [0.0]
    for (x0, r0), (x1, r1) in zip(profile, profile[1:], strict=False):
        along.append(along[-1] + math.hypot(x1 - x0, r1 - r0))
    for i in range(len(profile) - 1):
        for k in range(seg):
            j = (k + 1) % seg
            f = bm.faces.new((rings[i][k], rings[i + 1][k], rings[i + 1][j], rings[i][j]))
            for loop, (ii, kk) in zip(
                f.loops, ((i, k), (i + 1, k), (i + 1, k + 1), (i, k + 1)), strict=True
            ):
                loop[uv].uv = (
                    along[ii] / kit.REPEAT,
                    1 - kk / seg * 2 * math.pi * rmax / kit.REPEAT,
                )
    for ring, flip in ((rings[0], True), (rings[-1], False)):
        f = bm.faces.new(ring[::-1] if flip else ring)
        for loop in f.loops:
            loop[uv].uv = (0, 0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return kit.add(bm, slot, None, smooth_angle=50, project=False)


def flank_screen(side, x0, x1, a0, a1, nx=12, ny=3, lift=0.25):
    """A screen curved to the hull on one flank (side +1: +z), from x0 to x1 and from angle a0 to a1
    above the side's horizontal, UVs 0..1 across it (u along +x seen from outside)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    grid = []
    for i in range(nx + 1):
        x = x0 + (x1 - x0) * i / nx
        r = hull_r(x) + lift
        grid.append(
            [
                bm.verts.new(
                    (
                        x,
                        r * math.sin(a0 + (a1 - a0) * j / ny),
                        side * r * math.cos(a0 + (a1 - a0) * j / ny),
                    )
                )
                for j in range(ny + 1)
            ]
        )
    for i in range(nx):
        for j in range(ny):
            quad = (grid[i][j], grid[i + 1][j], grid[i + 1][j + 1], grid[i][j + 1])
            corners = ((i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1))
            if side < 0:
                quad, corners = quad[::-1], corners[::-1]
            f = bm.faces.new(quad)
            for loop, (ii, jj) in zip(f.loops, corners, strict=True):
                u = (
                    ii / nx if side > 0 else 1 - ii / nx
                )  # reads left to right from outside on both flanks
                loop[uv].uv = (u, 1 - jj / ny)  # glTF export flips v
    return kit.add(bm, "screen", None, smooth_angle=60, project=False)


def band(x, w=1.2, seg=24, proud=0.18):
    """A trim band round the hull at x: a short raised collar between two sections."""
    lo, hi = x - w / 2, x + w / 2
    top = hull_r(x) + proud
    hull(
        "trim",
        [(lo, hull_r(lo) - 0.05), (lo + 0.15, top), (hi - 0.15, top), (hi, hull_r(hi) - 0.05)],
        seg,
    )


def fin(angle, slot="body", span=8.0):
    """A tail fin at angle round the axis (0: straight up), swept back from the hull, a tapered
    slab, a red light at its tip."""
    ca, sa = math.cos(angle), math.sin(angle)
    root = [
        (-22.0, 0.0),
        (-37.5, 0.0),
        (-39.5, span),
        (-31.5, span),
    ]  # (x, out from the hull's skin)
    bm = bmesh.new()
    vs = []
    for t in (-0.22, 0.22):
        layer = []
        for x, out in root:
            r = hull_r(x) * 0.92 + out
            layer.append(bm.verts.new((x, r * ca - t * sa, r * sa + t * ca)))
        vs.append(layer)
    lo, hi = vs
    bm.faces.new(lo[::-1])
    bm.faces.new(hi)
    for j in range(4):
        bm.faces.new((lo[j], lo[(j + 1) % 4], hi[(j + 1) % 4], hi[j]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    kit.add(bm, slot, None, smooth_angle=20)
    tip = hull_r(-35.5) * 0.92 + span
    m = Matrix.Translation((-35.5, tip * ca, tip * sa)) @ Matrix.Rotation(angle, 4, "X")
    kit.add(bmesh_box(1.4, 0.5, 0.5), "tail", m, smooth_angle=30)


def bmesh_box(w, h, d):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(w, h, d), verts=bm.verts)
    return bm


def disc(r, x, seg):
    """A flat disc facing -x at x."""
    bm = bmesh.new()
    vs = [
        bm.verts.new((x, r * math.sin(2 * math.pi * k / seg), r * math.cos(2 * math.pi * k / seg)))
        for k in range(seg)
    ]
    bm.faces.new(vs)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    f = bm.faces[0]
    f.normal_update()
    if f.normal.x > 0:
        f.normal_flip()
    return bm


def airship():
    hull("body", HULL, 32)
    for x in (-18.0, 0.0, 18.0):
        band(x)
    for k in range(3):  # an inverted Y: one fin up, two angled down
        fin(k * 2 * math.pi / 3)
    for z in (11.8, -11.8):  # an engine pod each side, on a short arm
        pod_at(-6.0, -5.0, z)
    # the gondola, slung under the middle: a lit window band down both sides and across its front
    shell_x(
        "trim",
        [
            (-11.0, 1.6, -13.0, -9.2),
            (-9.0, 2.5, -14.2, -9.0),
            (7.0, 2.5, -14.2, -9.0),
            (10.0, 1.8, -13.4, -9.2),
            (11.0, 1.1, -12.6, -9.4),
        ],
        10,
    )
    for s in (-1, 1):
        block("window", 15.0, 0.9, 0.06, -1.0, -11.9, s * 2.52)
        flank_screen(s, -14.0, 14.0, -0.05, 0.62)
    block("window", 0.06, 0.8, 2.8, 9.62, -11.9, 0)  # the forward window
    # a row of small steady lights along the belly, past the gondola, and on its keel
    for x in (-30.0, -25.0, -20.0, -15.0, 15.0, 20.0, 25.0, 30.0):
        block("tail", 0.35, 0.35, 0.35, x, -hull_r(x) - 0.12, 0)
    for x in (-6.0, -2.0, 2.0, 6.0):
        block("tail", 0.3, 0.3, 0.3, x, -14.3, 0)
    block("head", 0.8, 0.8, 0.8, 40.1, 0, 0)  # nose light, steady white


def pod_at(x, y, z):
    sx = z  # the pod's own centre
    bm = bmesh.new()
    prof = [(x - 3.2, 0.95), (x - 2.8, 1.5), (x + 1.8, 1.5), (x + 3.0, 0.8)]
    seg = 12
    rings = [
        [
            bm.verts.new(
                (
                    px,
                    y + r * math.sin(2 * math.pi * k / seg),
                    sx + r * math.cos(2 * math.pi * k / seg),
                )
            )
            for k in range(seg)
        ]
        for px, r in prof
    ]
    for lo, hi in zip(rings, rings[1:], strict=False):
        for k in range(seg):
            j = (k + 1) % seg
            bm.faces.new((lo[k], hi[k], hi[j], lo[j]))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    kit.add(bm, "trim", None, smooth_angle=50)
    kit.add(disc(0.95, x - 3.18, seg), "hover", Matrix.Translation((0, y, sx)), smooth_angle=10)
    # the pylon back to the hull
    reach = abs(z) - 1.2
    block("body", 2.6, 0.45, reach, x - 0.4, y + 0.9, math.copysign(abs(z) - reach / 2 - 1.2, z))


def shell_x(slot, stations, n):
    """shell() along x: stations [(x, half wide in z, y0, y1), ...]."""
    bm = bmesh.new()
    rings = [
        [bm.verts.new((x, py, pz)) for pz, py in section(hw, y0, y1, n, 4.0)]
        for x, hw, y0, y1 in stations
    ]
    for lo, hi in zip(rings, rings[1:], strict=False):
        for j in range(n):
            bm.faces.new((lo[j], hi[j], hi[(j + 1) % n], lo[(j + 1) % n]))
    bm.faces.new(rings[0])
    bm.faces.new(rings[-1][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return kit.add(bm, slot, None, smooth_angle=50)


def airship_far():
    # every other station, both ends kept
    hull("body", HULL[::2] + ([] if len(HULL) % 2 else [HULL[-1]]), 10)
    for s in (-1, 1):
        flank_screen(s, -14.0, 14.0, -0.05, 0.62, nx=4, ny=1, lift=0.4)
    for k in range(3):
        fin(k * 2 * math.pi / 3)
    shell_x("trim", [(-10.0, 2.4, -14.0, -9.2), (10.0, 2.0, -13.6, -9.2)], 4)
    for s in (-1, 1):
        block("window", 14.0, 1.0, 0.06, -1.0, -11.9, s * 2.48)
    block("head", 1.0, 1.0, 1.0, 40.1, 0, 0)


STREET = ("taxi", "private", "van", "compact", "crossover")
AIR = ("air_taxi", "flyer", "hauler", "exec", "airship")
if __name__ == "__main__":
    builds = dict(globals())
    for name in STREET:
        run(name, lambda name=name: street(name), "kit-vehicles")
        run(f"{name}_far", lambda name=name: street(name, far=True), "kit-vehicles")
    for name in AIR:
        run(name, builds["exec_car" if name == "exec" else name], "kit-vehicles")
        run(f"{name}_far", builds[f"{name}_far"], "kit-vehicles")
