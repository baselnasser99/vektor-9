"""Plant kit: the power plant's large parts, original designs, placed and tinted by web/src/plant.js
(ADR-0023).

Each large part comes in two files: `<part>` (the silhouette, drawn at every distance) and
`<part>_near` (rails, ribs, ladders and other thin members, which plant.js puts in the plant's
"detail" group, drawn only near the camera). Run from the repo root with the pinned build:
    "C:/Program Files/Blender Foundation/Blender 5.2/blender.exe" -b --factory-startup
        --python tools/blender/plant_kit.py
It writes web/assets/models/kit-plant/<part>.gltf + .bin through tools/blender/detail.py run():
slot names only, three.js coordinates (y up, front +z), origin at the part's foot on its axis.
Two runs give byte-identical files; copy the printed hashes into the folder's manifest.json.

Slots (plant.js plantRoles fills each from palette.js): shell (dark cladding), wall (the hall's
cladding), roof, trim (pipes and insulators), frame (painted steel: members, rails, bands), base
(concrete), fill (the cells' and the hall's louvres), dark, mech, hazard, window (dark glass), and
the lit slots amber (the hall's light, small lamps), ice (indicators), throat (a tower's inner
glow, at its waist and behind the inlet columns), rim (red light lines: the tower's rim, the
containment's rings and springing line) and red (warning lamps), each dark in a blackout. Every
face has UVs in metres (round parts: round at each point's own radius, and up), for kit.cladding's
panels.
Thin members are open four-sided rods and rails are two-sided ribbons, to keep the triangles low.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
import kit  # noqa: E402
from detail import ID, annulus, block, cylinder, run, strip  # noqa: E402
from mathutils import Vector  # noqa: E402

TAU = 2 * math.pi
kit.REPEAT = 1.0  # UVs in metres
for slot, like in {
    "shell": "shell", "wall": "panel", "roof": "steel", "trim": "titanium", "frame": "graphite",
    "base": "concrete", "fill": "dark", "window": "glass", "throat": "lamp", "rim": "lamp",
}.items():  # fmt: skip
    kit.ROLES.setdefault(slot, kit.ROLES[like])


def clad(role, profile, seg, center=None):
    """A lathe whose UVs are metres round (at each point's own radius) and up, for kit.cladding."""
    obj = kit.lathe(role, profile, seg, smooth_angle=60, center=center)
    rmax, cx, cz = max(r for r, _ in profile), *(center or (0, 0))
    uv = obj.data.uv_layers.active.data  # lathe u: the fraction round times 2 pi rmax / REPEAT
    for loop in obj.data.loops:
        co = obj.data.vertices[loop.vertex_index].co  # Blender (x, -z, y)
        u = uv[loop.index].uv[0] * kit.REPEAT / (TAU * rmax)
        uv[loop.index].uv = (u * TAU * math.hypot(co.x - cx, co.y + cz), 1 - co.z)
    return obj


def rod(slot, a, b, w, d=None):
    """A square member from a to b, w by d across, its ends open (too thin to show)."""
    a, b = Vector(a), Vector(b)
    axis = (b - a).normalized()
    side = axis.cross(Vector((0, 1, 0)) if abs(axis.y) < 0.9 else Vector((1, 0, 0))).normalized()
    up = side.cross(axis).normalized()
    hw, hd = w / 2, (d or w) / 2
    corners = [side * hw + up * hd, -side * hw + up * hd, -side * hw - up * hd, side * hw - up * hd]
    bm = bmesh.new()
    lo = [bm.verts.new(a + c) for c in corners]
    hi = [bm.verts.new(b + c) for c in corners]
    for j in range(4):
        bm.faces.new((lo[j], lo[(j + 1) % 4], hi[(j + 1) % 4], hi[j]))
    bm.normal_update()
    for f in bm.faces:  # outward
        mid = sum((v.co for v in f.verts), Vector()) / 4
        rel = mid - a
        if f.normal.dot(rel - axis * rel.dot(axis)) < 0:
            f.normal_flip()
    return kit.add(bm, slot, ID, smooth_angle=30)


def ribbon(slot, r, y0, y1, seg, a0=0.0, a1=TAU, center=(0, 0)):
    """A thin vertical band round an axis (a rail, a hoop, a band on a shell), both faces."""
    whole = abs(a1 - a0 - TAU) < 1e-9
    n = seg if whole else seg + 1
    bm = bmesh.new()
    pts = [
        (
            center[0] + r * math.cos(a0 + (a1 - a0) * k / seg),
            center[1] + r * math.sin(a0 + (a1 - a0) * k / seg),
        )
        for k in range(n)
    ]
    for back in (False, True):  # a face each way, each on its own vertices
        lo = [bm.verts.new((x, y0, z)) for x, z in pts]
        hi = [bm.verts.new((x, y1, z)) for x, z in pts]
        for k in range(seg):
            j = (k + 1) % n
            quad = (lo[k], hi[k], hi[j], lo[j])
            bm.faces.new(quad[::-1] if back else quad)
    bm.normal_update()
    return kit.add(bm, slot, ID, smooth_angle=0)


def lamps(role, r, y, n, a0=0.0, s=0.3):
    for k in range(n):
        a = a0 + k * TAU / n
        block(role, s, s, s, r * math.cos(a), y, r * math.sin(a))


def railing(r, y, posts, seg=12):
    """A round guard rail at radius r on a deck at height y: a top rail and posts."""
    ribbon("frame", r, y + 1.0, y + 1.08, seg)
    for k in range(posts):
        a = k * TAU / posts
        rod(
            "frame",
            (r * math.cos(a), y, r * math.sin(a)),
            (r * math.cos(a), y + 1.04, r * math.sin(a)),
            0.05,
        )


def ladder(x, z, y0, y1, out, cage=True):
    """A ladder on a vertical face at (x, z), facing out along angle `out`: two stiles,
    and above 2.4 m a cage of hoops every 2.5 m on two straps."""
    c, s = math.cos(out), math.sin(out)
    side = (-s * 0.22, c * 0.22)
    for k in (-1, 1):
        rod(
            "frame",
            (x + k * side[0], y0, z + k * side[1]),
            (x + k * side[0], y1, z + k * side[1]),
            0.045,
        )
    if cage and y1 - y0 > 3.2:
        cx, cz = x + c * 0.4, z + s * 0.4
        y = y0 + 2.4
        while y < y1 - 0.3:
            ribbon("frame", 0.38, y, y + 0.05, 3, out - 2.2, out + 2.2, center=(cx, cz))
            y += 2.5
        for a in (out - 1.2, out + 1.2):
            p = (cx + 0.38 * math.cos(a), cz + 0.38 * math.sin(a))
            rod("frame", (p[0], y0 + 2.4, p[1]), (p[0], y1, p[1]), 0.035)


# Cooling tower: a hyperboloid shell 22 m tall on a 2 m air inlet (plant.js scales it to each
# tower): 3.5 m at the foot, its waist 0.58 of that two thirds up, flaring to 0.69 at the rim.
R, H, Y0 = 3.5, 22.0, 2.0
YT, RT = 0.68 * H, 0.58 * R
C = YT / math.sqrt((R / RT) ** 2 - 1)
PROFILE = [
    (RT * math.sqrt(1 + ((y - YT) / C) ** 2), y + Y0) for y in (0, 2.5, 5, 8, 11, 14, 17, 19.5, H)
]
TOP = PROFILE[-1][0]


def cooling_tower():
    clad("shell", PROFILE, 20)
    kit.lathe(
        "dark", [(r - 0.2, y) for r, y in reversed(PROFILE)], 12, smooth_angle=60
    )  # inner face
    ribbon("frame", TOP + 0.03, H + Y0 - 0.35, H + Y0, 20)  # a thin steel lip
    ribbon("rim", TOP + 0.06, H + Y0 - 0.3, H + Y0 - 0.18, 20)  # its red light line
    for k in range(10):  # the air inlet: crossed diagonal columns
        a, b = k * TAU / 10, (k + 1) * TAU / 10
        for p, q in ((a, b), (b, a)):
            rod(
                "frame",
                (R * math.cos(p), 0.3, R * math.sin(p)),
                ((R - 0.1) * math.cos(q), Y0, (R - 0.1) * math.sin(q)),
                0.18,
            )
    kit.lathe(
        "throat", [(R - 0.6, 0.35), (R - 0.6, Y0 - 0.05)], 16, smooth_angle=60
    )  # the lit fill behind the columns
    annulus("base", R - 0.3, R + 0.45, 0, 0.35, 12)  # the basin's kerb
    kit.lathe("throat", [(RT - 0.3, 0.5 * H + Y0), (0, 0.5 * H + Y0)], 16)
    annulus("dark", TOP - 0.25, TOP + 0.75, H + Y0 - 0.12, H + Y0, 16)  # the rim walkway
    lamps("red", TOP + 0.6, H + Y0 + 0.2, 4, 0.4)


def cooling_tower_near():
    pts = [p for i, p in enumerate(PROFILE) if i in (0, 3, 5, 7, 8)]
    for k in range(8):  # vertical ribs up the shell
        a = (k + 0.5) * TAU / 8
        for (r0, y0), (r1, y1) in zip(pts, pts[1:], strict=False):
            rod(
                "frame",
                ((r0 + 0.04) * math.cos(a), y0, (r0 + 0.04) * math.sin(a)),
                ((r1 + 0.04) * math.cos(a), y1, (r1 + 0.04) * math.sin(a)),
                0.12,
                0.12,
            )
    railing(TOP + 0.7, H + Y0, 8, 16)
    ladder(R * 0.96, 0, 0.35, Y0 + 0.4, 0, cage=False)


# Mechanical-draft cooling cells: a bank of two 2.6 m cells, casing 3.2 m, fan stacks on the deck.
CELL, CH = 2.6, 3.2


def cooling_cells():
    block(
        "wall", 2 * CELL, CH - 1.2, CELL, 0, 1.2 + (CH - 1.2) / 2, 0
    )  # casing over the louvred inlet
    block("fill", 2 * CELL - 0.3, 1.0, CELL - 0.3, 0, 0.7, 0)  # the louvres, set back
    for x in (-CELL, 0, CELL):  # corner and middle columns
        for z in (-CELL / 2, CELL / 2):
            block("frame", 0.18, 1.2, 0.18, x, 0.6, z)
    block("dark", 2 * CELL + 0.2, 0.12, CELL + 0.2, 0, CH + 0.06, 0)
    for x in (-CELL / 2, CELL / 2):
        clad(
            "shell",
            [
                (1.05, CH + 0.12),
                (0.98, CH + 0.8),
                (1.0, CH + 1.5),
                (1.12, CH + 1.9),
                (1.0, CH + 1.9),
            ],
            12,
            center=(x, 0),
        )  # the fan stack
        kit.lathe(
            "dark", [(1.0, CH + 0.9), (0, CH + 0.9)], 12, center=(x, 0)
        )  # the fan, deep in it
    block("base", 2 * CELL + 0.6, 0.2, CELL + 0.6, 0, 0.1, 0)


def cooling_cells_near():
    for x in (-CELL / 2, CELL / 2):
        for k in range(2):  # fan blades
            a = k * math.pi / 2 + 0.3
            rod(
                "frame",
                (x - 0.9 * math.cos(a), CH + 0.95, -0.9 * math.sin(a)),
                (x + 0.9 * math.cos(a), CH + 0.95, 0.9 * math.sin(a)),
                0.22,
                0.03,
            )
    for z in (-CELL / 2 - 0.08, CELL / 2 + 0.08):  # the deck's rail
        rod("frame", (-CELL - 0.08, CH + 1.12, z), (CELL + 0.08, CH + 1.12, z), 0.05)
    for x in (-CELL - 0.08, CELL + 0.08):
        rod("frame", (x, CH + 1.12, -CELL / 2 - 0.08), (x, CH + 1.12, CELL / 2 + 0.08), 0.05)
        for z in (-CELL / 2 - 0.08, CELL / 2 + 0.08):
            rod("frame", (x, CH + 0.12, z), (x, CH + 1.14, z), 0.05)
    ladder(CELL + 0.05, 0, 0.2, CH + 1.1, 0)


# Flanged stack: 30 m, 0.75 m at the foot, 0.55 m at the head, flanges every 7.5 m.
SH, SR0, SR1 = 30.0, 0.75, 0.55


def sr(y):
    return SR0 + (SR1 - SR0) * y / SH


def stack_flanged():
    prof = []
    for k in range(4):
        y0, y1 = k * 7.5, (k + 1) * 7.5
        prof += (
            [
                (sr(y0), y0),
                (sr(y1) - 0.001, y1 - 0.25),
                (sr(y1) + 0.07, y1 - 0.25),
                (sr(y1) + 0.07, y1),
            ]
            if k < 3
            else [(sr(y0), y0), (sr(y1), y1)]
        )
    clad("shell", [*prof, (SR1 - 0.08, SH)], 12)
    kit.lathe("dark", [(SR1 - 0.08, SH), (0, SH - 0.6)], 12)  # the flue's mouth
    ribbon("trim", sr(SH - 1.2) + 0.03, SH - 1.2, SH - 0.1, 12)  # the head band
    ribbon("hazard", sr(0.7 * SH) + 0.03, 0.7 * SH, 0.7 * SH + 0.8, 12)
    for f in (0.45, 0.86):  # two platforms
        y = round(f * SH)
        annulus("dark", sr(y), sr(y) + 0.95, y - 0.1, y, 12)
    lamps("red", sr(SH - 1.8) + 0.25, SH - 1.8, 3, 0.5, 0.28)
    lamps(
        "amber", sr(0.86 * SH) + 0.8, round(0.86 * SH) + 0.15, 2, 2.2, 0.18
    )  # work lamps on the top platform
    cylinder("base", SR0 + 0.45, 0.6, 0, 0.3, 0, seg=12)  # the plinth


def stack_flanged_near():
    for f in (0.45, 0.86):
        y = round(f * SH)
        railing(sr(y) + 0.92, y, 6)
        for k in range(4):  # brackets under the deck
            a = (k + 0.5) * TAU / 4
            rod(
                "frame",
                ((sr(y) + 0.85) * math.cos(a), y - 0.1, (sr(y) + 0.85) * math.sin(a)),
                ((sr(y - 1) + 0.02) * math.cos(a), y - 1.0, (sr(y - 1) + 0.02) * math.sin(a)),
                0.06,
            )
    ladder(0, -(SR0 + 0.25), 0.6, SH - 2.5, -math.pi / 2)


# Twin-flue stack in a lattice frame: two 0.45 m flues 1.4 m apart, 26 m, the frame 2.6 x 1.3 m.
TH, FW, FD = 26.0, 1.3, 0.65


def stack_twin():
    for x in (-0.7, 0.7):
        clad(
            "shell",
            [(0.45, 0), (0.45, TH - 0.6), (0.5, TH - 0.6), (0.5, TH + 0.6), (0.42, TH + 0.6)],
            10,
            center=(x, 0),
        )
        kit.lathe("dark", [(0.42, TH + 0.6), (0, TH)], 10, center=(x, 0))
    for x in (-FW, FW):  # corner legs
        for z in (-FD, FD):
            rod("frame", (x, 0, z), (x, TH - 1, z), 0.16)
    y = 0.0
    while y < TH - 2:  # a bay every 5 m: ties round, braces on the long faces
        y1 = min(y + 5, TH - 1)
        for z in (-FD, FD):
            rod("frame", (-FW, y1, z), (FW, y1, z), 0.1)
            rod("frame", (-FW, y, z), (FW, y1, z), 0.07)
            rod("frame", (FW, y, z), (-FW, y1, z), 0.07)
        for x in (-FW, FW):
            rod("frame", (x, y1, -FD), (x, y1, FD), 0.1)
        y = y1
    block("dark", 2 * FW + 0.5, 0.12, 2 * FD + 0.5, 0, TH - 1, 0)  # the top deck
    for z in (FD + 0.27, -FD - 0.27):
        block("frame", 2 * FW + 0.5, 0.25, 0.05, 0, TH - 0.85, z)
    for x in (-FW - 0.2, FW + 0.2):
        block("red", 0.3, 0.3, 0.3, x, TH - 0.6, 0)
    block("base", 2 * FW + 0.8, 0.5, 2 * FD + 0.8, 0, 0.25, 0)


def stack_twin_near():
    for z in (-FD - 0.25, FD + 0.25):
        rod("frame", (-FW - 0.25, TH, z), (FW + 0.25, TH, z), 0.05)
    for x in (-FW - 0.25, FW + 0.25):
        rod("frame", (x, TH, -FD - 0.25), (x, TH, FD + 0.25), 0.05)
        for z in (-FD - 0.25, FD + 0.25):
            rod("frame", (x, TH - 1, z), (x, TH, z), 0.05)
    for x in (-FW, FW):  # end braces
        y = 0.0
        while y < TH - 2:
            y1 = min(y + 5, TH - 1)
            rod("frame", (x, y, -FD), (x, y1, FD), 0.06)
            y = y1
    ladder(FW + 0.05, 0, 0.5, TH - 1, 0)


# Turbine hall: 8 x 5 m. The hall proper, 5.5 m wide with 7 m walls under a low barrel roof with
# a louvred monitor, a lit strip of high windows along its front, a recessed window band on its
# back with the crane rail behind dark glass, a sliding door in its end; and a lower annex, 2.5 m
# wide and 4.2 m tall, with a flat roof carrying two fans and its own door. plant.js centres the
# operator's sign on the hall proper (MAIN_X, MAIN_W).
HW, HD, HH = 8.0, 5.0, 7.0
X0, X1, AH = -4.0, 1.5, 4.2  # the hall proper from X0 to X1; the annex from X1 to 4, AH tall
MAIN_X, MAIN_W = (X0 + X1) / 2, X1 - X0


def gable(slot, x, arc):
    """The end of the barrel roof at x: the arc over the wall top, both faces."""
    bm = bmesh.new()
    bm.faces.new([bm.verts.new((x, y, z)) for y, z in arc])
    bm.faces.new([bm.verts.new((x, y, z)) for y, z in reversed(arc)])
    return kit.add(bm, slot, ID, smooth_angle=30)


def turbine_hall():
    zb, yb0, yb1 = -HD / 2, HH - 2.1, HH - 0.75  # the back's window band, recessed 1 m
    mx, mw = MAIN_X, MAIN_W
    block("wall", mw, HH, HD - 1.0, mx, HH / 2, 0.5)
    block("wall", mw, yb0, 1.0, mx, yb0 / 2, zb + 0.5)
    block("wall", mw, HH - yb1, 1.0, mx, (HH + yb1) / 2, zb + 0.5)
    for x in (X0 + 0.15, X1 - 0.15):
        block("wall", 0.3, yb1 - yb0, 1.0, x, (yb0 + yb1) / 2, zb + 0.5)
    block("amber", mw - 0.6, yb1 - yb0, 0.04, mx, (yb0 + yb1) / 2, zb + 0.98)  # the lit hall inside
    block("dark", mw - 0.6, 0.35, 0.3, mx, yb0 + 0.3, zb + 0.55)  # the crane rail girder
    block("frame", 0.3, 0.3, 0.9, mx - 1.0, yb0 + 0.65, zb + 0.55)  # the crane's bridge, parked
    block("window", mw - 0.6, yb1 - yb0, 0.04, mx, (yb0 + yb1) / 2, zb + 0.04)
    block(
        "amber", mw - 0.8, 0.45, 0.04, mx, HH - 0.72, HD / 2 + 0.02
    )  # the front's lit strip of high windows
    for x in [X0 + 0.5 + k * (mw - 1.0) / 3 for k in range(4)]:  # pilasters on the long faces
        for z in (-HD / 2 - 0.08, HD / 2 + 0.08):
            block("frame", 0.25, HH - 1.3, 0.16, x, (HH - 1.3) / 2 + 0.3, z)
    rise = 1.1  # the barrel roof: an arc over the depth, swept along x
    arc = [
        (HH + rise * math.sin(math.pi * k / 8), -HD / 2 - 0.25 + (HD + 0.5) * k / 8)
        for k in range(9)
    ]
    strip("roof", arc, X0 - 0.25, X1 + 0.1)
    for x in (X0 - 0.25, X1 + 0.1):
        gable("wall", x, arc)
    block("roof", mw * 0.7, 0.7, 1.2, mx, HH + rise + 0.3, 0)  # the monitor along the ridge
    block("fill", mw * 0.7 - 0.2, 0.45, 1.25, mx, HH + rise + 0.27, 0)  # its louvres
    # The annex, lower, flat roofed, its two fans on top.
    ax, aw = (X1 + HW / 2) / 2, HW / 2 - X1
    block("wall", aw, AH, HD - 0.4, ax, AH / 2, 0.2)
    block("roof", aw + 0.2, 0.2, HD, ax, AH + 0.1, 0.2)
    block("frame", aw + 0.2, 0.35, 0.08, ax, AH + 0.35, HD / 2 + 0.74)  # the fascia
    for z in (-0.9, 0.9):
        cylinder("mech", 0.5, 0.5, ax, AH + 0.45, z, seg=10)
        cylinder("dark", 0.4, 0.04, ax, AH + 0.72, z, seg=10)
    # The ends: the hall's tall sliding door under a high window, the annex's smaller door.
    block("mech", 0.06, 4.2, 2.8, X0 - 0.02, 2.1, 0)
    block("hazard", 0.08, 0.2, 3.0, X0 - 0.02, 4.3, 0)
    block("window", 0.04, 1.0, 3.0, X0 - 0.02, HH - 1.4, 0)
    block("mech", 0.06, 2.8, 2.2, HW / 2 + 0.02, 1.4, 0.2)
    block("window", 0.04, 0.6, 2.0, X1 + 0.12, HH - 1.1, 0)  # the hall's end over the annex roof
    block("base", HW + 0.6, 0.3, HD + 0.6, 0, 0.15, 0)


def turbine_hall_near():
    for z in (-0.7, 0, 0.7):  # door panel seams
        block("frame", 0.04, 4.1, 0.05, X0 - 0.03, 2.1, z)
    for x in [X0 + 0.7 + k * (MAIN_W - 1.4) / 5 for k in range(6)]:  # mullions, front and back
        block("frame", 0.06, 1.35, 0.06, x, HH - 1.425, -HD / 2 + 0.01)
        block("frame", 0.06, 0.45, 0.06, x, HH - 0.72, HD / 2 + 0.04)
    ladder(HW / 2 + 0.05, -HD / 2 + 0.8, 0.3, AH + 0.2, 0, cage=False)


# Yard parts: a switchgear bay, a pipe rack section, a tank.
def switchgear():
    for x in (-1.2, 1.2):  # an H frame each end
        for z in (-0.55, 0.55):
            rod("frame", (x, 0.2, z), (x, 3.6, z), 0.14)
        rod("frame", (x, 3.6, -0.7), (x, 3.6, 0.7), 0.16)
    for z in (-0.55, 0.55):
        rod("frame", (-1.35, 3.6, z), (1.35, 3.6, z), 0.14)
    for x in (-0.8, 0, 0.8):  # three breakers on a plinth, an insulator on each
        block("mech", 0.55, 1.2, 0.7, x, 0.9, 0)
        cylinder("trim", 0.09, 1.0, x, 2.0, 0, seg=6)
        cylinder("trim", 0.16, 0.06, x, 1.9, 0, seg=6)
        block("ice", 0.1, 0.1, 0.03, x + 0.15, 1.2, 0.37)
    block("base", 2.9, 0.3, 1.6, 0, 0.15, 0)


def pipe_rack():
    """4 m of rack along x: one bent, three pipes; laid end to end by the renderer."""
    for z in (-0.6, 0.6):
        rod("frame", (0, 0, z), (0, 4.2, z), 0.16)
    rod("frame", (0, 4.2, -0.75), (0, 4.2, 0.75), 0.18)
    rod("frame", (0, 3.2, -0.75), (0, 3.2, 0.75), 0.12)
    cylinder("trim", 0.22, 4.0, 0, 4.52, -0.32, seg=8, axis="X")
    cylinder("mech", 0.3, 4.0, 0, 4.6, 0.3, seg=8, axis="X")
    cylinder("trim", 0.14, 4.0, 0, 3.42, 0.1, seg=6, axis="X")


def storage_tank():
    clad("shell", [(1.1, 0.3), (1.1, 3.2), (0.8, 3.65), (0, 3.8)], 14)
    for y in (1.2, 2.3):
        ribbon("frame", 1.13, y, y + 0.12, 14)
    cylinder("base", 1.35, 0.3, 0, 0.15, 0, seg=14)


def storage_tank_near():
    ladder(0, 1.12, 0.3, 3.4, math.pi / 2)


# Containment: a 3.2 m drum 12 m tall under a shallow dome, two service rings, external pipes,
# an equipment hatch.
DR, DH = 3.2, 12.0


def containment():
    dome = [
        (DR * math.cos(t), DH + 2.6 * math.sin(t)) for t in (k * math.pi / 2 / 5 for k in range(6))
    ]
    clad("shell", [(DR, 0)] + dome, 20)
    for f in (0.38, 0.72):  # the service rings
        y = round(f * DH, 1)
        annulus("dark", DR, DR + 0.9, y - 0.12, y, 16)
        ribbon("frame", DR + 0.9, y - 0.3, y, 16)
        ribbon("rim", DR + 0.93, y - 0.2, y - 0.12, 16)  # its red light line
    ribbon("rim", DR + 0.03, DH - 0.25, DH, 20)  # a red band where the dome springs
    annulus("base", DR, DR + 0.6, 0, 0.5, 16)
    for k in range(3):  # external pipes from the ground into the wall, each with a valve box
        a = math.pi * 0.6 + k * 0.45
        c, s = math.cos(a), math.sin(a)
        cylinder("mech", 0.22, 8.0, (DR + 0.45) * c, 4.3, (DR + 0.45) * s, seg=8)
        rod(
            "mech",
            ((DR + 0.45) * c, 8.3, (DR + 0.45) * s),
            ((DR - 0.2) * c, 8.3, (DR - 0.2) * s),
            0.44,
        )
        block("mech", 0.5, 0.7, 0.5, (DR + 0.45) * c, 1.6, (DR + 0.45) * s)
    block("mech", 2.0, 3.0, 1.6, 0, 1.5 + 0.3, DR + 0.5)  # the equipment hatch, toward the front
    block("dark", 1.4, 2.2, 0.05, 0, 1.4, DR + 1.32)
    block("ice", 0.15, 0.15, 0.04, 0.85, 2.9, DR + 1.32)
    lamps("amber", DR + 0.75, round(0.72 * DH, 1) + 0.15, 4, 0.8, 0.16)
    lamps("red", 0.6, DH + 2.65, 1, 0, 0.3)


def containment_near():
    for f in (0.38, 0.72):
        y = round(f * DH, 1)
        railing(DR + 0.88, y, 8, 16)
    ladder(DR + 0.02, 0, 0.5, round(0.72 * DH, 1), 0)


for name, build in (
    ("cooling_tower", cooling_tower), ("cooling_tower_near", cooling_tower_near),
    ("cooling_cells", cooling_cells), ("cooling_cells_near", cooling_cells_near),
    ("stack_flanged", stack_flanged), ("stack_flanged_near", stack_flanged_near),
    ("stack_twin", stack_twin), ("stack_twin_near", stack_twin_near),
    ("turbine_hall", turbine_hall), ("turbine_hall_near", turbine_hall_near),
    ("switchgear", switchgear), ("pipe_rack", pipe_rack),
    ("storage_tank", storage_tank), ("storage_tank_near", storage_tank_near),
    ("containment", containment), ("containment_near", containment_near),
):  # fmt: skip
    run(name, build, "kit-plant")
