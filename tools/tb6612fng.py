"""Generate the 16-pin TB6612FNG dual 12 V H-bridge motor driver breakout and edge mount."""
from collections import defaultdict
import json

from manifold3d import CrossSection, Manifold as Solid, OpType

from pcb import ROOT, box, cyl, export, legend, rounded
from variant_mesh import DOCS, save_obj, save_stl

ID = 'electronics_tb6612fng'
MOUNT = 'mount_tb6612fng_030_040_005'
NAME = 'TB6612FNG · Dual 12 V motor driver'
SOURCE = 'https://www.sparkfun.com/sparkfun-motor-driver-dual-tb6612fng-1a.html'
LAYOUT = ('https://github.com/sparkfun/Motor_Driver-Dual_TB6612FNG/blob/master/Hardware/'
          'SparkFun_Motor_Driver-TB6612FNG_v11.brd')
DATASHEET = 'https://toshiba.semicon-storage.com/info/TB6612FNG_datasheet_en_20141001.pdf?did=10660&prodName=TB6612FNG'
W, D, TOP = 20.32, 20.32, 1.6
PITCH, SPACING, BORE = 2.54, 15.24, 1.1176
ROWS = ('VM VCC GND AO1 AO2 BO2 BO1 GND', 'PWMA AIN2 AIN1 STBY BIN1 BIN2 PWMB GND')
PINS = [(name, side * SPACING / 2, round((3.5 - i) * PITCH, 2))
        for side, row in zip((-1, 1), ROWS) for i, name in enumerate(row.split())]
COLORS = dict(pcb='bc1c2a', edge='b3a17c', trace='d93638', via='861727',
              gold='f1c766', barrel='a66c28', ink='fff9ed', metal='e4e6e8',
              stripe='713b19', tin='9ca4af', print='b5bbc0',
              body='28292e', ceramic='be986e', tantalum='e69b36', dot='747a84')
SEAT_Y, PLATE, SEAT_Z, HEIGHT = 4.5, 3.0, 3.5, 5.0
CLAMPS = [(0.0, SEAT_Y + s * 12.6) for s in (-1, 1)]


def rounded_xy(w, d, r):
    return CrossSection.square((w - 2 * r, d - 2 * r), center=True).offset(r, quality=24)


def label(g, text, x, y, height, z=TOP + .015, color='ink', angle=-90, back=False):
    chars = defaultdict(list)
    legend(chars, text, 0, 0, z, height, color)
    for glyph in chars[color]:
        glyph = glyph.rotate((0, 0, angle))
        if back:
            glyph = glyph.rotate((0, 180, 0))
        g[color].append(glyph.translate((x, y, 0)))


def tracks(g):
    # Simplified solder-mask relief. Keep the wide paired outputs distinct from logic.
    def route(points, width=.25, back=False):
        pads = [box(x, y, -.015 if back else TOP, width, width, .015) for x, y in points]
        g['trace'].append(Solid.batch_boolean(
            [Solid.batch_hull([a, b]) for a, b in zip(pads, pads[1:])], OpType.Add))

    for y, bend, end in [(1.27, -5.59, 1.98), (-1.27, -6.35, -.61),
                         (-3.81, -6.60, -1.93), (-6.35, -5.80, -4.52)]:
        route([(-6.52, y), (bend, y), (bend+end-y, end), (-3.65, end)], .91)
    route([(-6.52, 8.89), (-6.35, 8.89), (-3.81, 6.35), (-1.4, 6.35),
           (.51, 4.44), (.51, 2.3), (3.65, 2.3)], .91)
    route([(6.85, 8.89), (6.15, 8.89), (4.8, 7.54), (4.8, 2), (4.45, 1.65), (3.65, 1.65)])
    route([(6.85, 6.35), (6.35, 6.35), (5.33, 5.33), (5.33, 1.65), (4.68, 1), (3.65, 1)])
    route([(6.85, 1.27), (5.84, 1.27), (5.08, .51), (5.08, -.38), (4.51, -.95), (3.65, -.95)])
    route([(6.85, -1.27), (5.72, -1.27), (4.74, -2.25), (3.65, -2.25)])
    route([(6.85, -3.81), (6.35, -3.81), (5.44, -2.90), (3.65, -2.90)])
    route([(6.85, -6.35), (6.2, -6.35), (5.14, -5.29), (5.14, -4.28), (4.4, -3.54), (3.65, -3.54)])
    route([(-6.85, 6.35), (-6.29, 6.35), (-5.08, 5.14), (-4.56, 4.62), (-.81, 4.62), (-.81, 3.81)])
    route([(-5.08, 5.14), (-3.7, 5.14), (2.08, -.64)], back=True)
    route([(6.85, 3.81), (3.81, 3.81), (2.11, 2.11), (2.11, .99)], back=True)


def breakout(g):
    # SparkFun v11, origin at board centre. JP1 and JP2 have offset lands
    # extending toward the edges, with the drills on a regular 0.1 inch grid.
    outline = CrossSection.square((W, D), center=True)
    vias = [(2.16, -2.64), (3.30, 4.95), (-.10, -4.70), (3.30, 7.57),
            (2.08, -.64), (-5.08, 5.14), (2.11, .99)]
    for name, x, y in PINS + [('', x, y) for x, y in vias]:
        radius = BORE / 2 if name else .254
        outline -= CrossSection.circle(radius + .05, quality=32).translate((x, y))
        drill = cyl(x, y, -.1, radius, TOP + .2)
        g['barrel'].append(cyl(x, y, 0, radius + .05, TOP) - drill)
        for z in (-.04, TOP):
            pad = cyl(x, y, z, .9398 if name else .4, .04)
            if name:
                pad = Solid.batch_hull([pad, pad.translate((.9398 if x > 0 else -.9398, 0, 0))])
            g['gold' if name else 'via'].append(pad - drill)
    g['edge'].append(outline.extrude(TOP-.16).translate((0, 0, .08)))
    for z in (0, TOP-.08):
        g['pcb'].append(outline.extrude(.08).translate((0, 0, z)))
    tracks(g)
    for x, y in [(-4.14, 9.32), (5.08, -7.62)]:
        for z in (-.04, TOP):
            g['gold'].append(cyl(x, y, z, .25, .04))

    for name, x, y in PINS:
        side = 1 if x > 0 else -1
        short = name.replace('IN', 'I').replace('O', '0')
        if name == 'STBY':
            label(g, 'ST', 5.54, y+.45, .68)
            label(g, 'BY', 5.54, y-.45, .68)
        else:
            h = .78 if len(short) != 3 else .68
            label(g, short, side * (6.26 - (len(short)-.3)*h/2), y, h)
        label(g, name, side * (6.26 - (len(name)-.3)*.39), y, .78, .015, back=True)
    label(g, 'MOTOR', 0, -7.10, 1.05)
    label(g, 'DRIVER', 0, -8.65, 1.05)
    label(g, 'TB6612FNG', .94, 0, 1.22, .015, angle=0, back=True)
    label(g, 'MOTOR DRIVER', -1.14, 0, 1.02, .015, angle=0, back=True)
    label(g, 'V11', 0, 8.85, .78, .015, back=True)


def driver(g):
    # Toshiba SSOP24-P-300-0.65A, rotated with pin 1 at the upper left.
    y0 = -1.27
    body = Solid.batch_hull([rounded(0, y0, TOP+z, w, d, h, .12)
                             for z, w, d, h in [(.15, 5.32, 7.52, .03),
                                                (.58, 5.6, 7.8, .26),
                                                (1.32, 5.26, 7.46, .03)]])
    g['body'].append(body - cyl(-2, 1.76, TOP+1.26, .32, .2))
    g['dot'].append(cyl(-2, 1.76, TOP+1.26, .31, .01))
    label(g, 'TOSHIBA', -.96, y0, .63, TOP+1.35, 'print', 0)
    label(g, 'TB6612FNG', .35, y0, .73, TOP+1.35, 'print', 0)
    # Folded leads, 7.6 mm tip to tip, on individual tinned pads.
    section = [(2.8,.61), (3,.61), (3.14,.16), (3.24,.07), (3.8,.07),
               (3.8,.23), (3.33,.23), (3.19,.67), (3.08,.77), (2.8,.77)]
    lead = CrossSection([section]).extrude(.22).rotate((90, 0, 0))
    for side in (-1, 1):
        wing = lead if side > 0 else lead.mirror((1, 0, 0))
        for i in range(12):
            y = y0 + (5.5-i)*.65
            g['tin'].append(box(side*3.656, y, TOP+.015, 1.397, .348, .055))
            g['metal'].append(wing.translate((0, y+.11, TOP)))


def capacitors(g):
    for side in (-1, 1):
        # C1 and C2, two 0402 ceramics.
        x = side*1.27
        g['ceramic'].append(rounded(x, 3.81, TOP+.09, .64, .5, .45, .05))
        for dx in (-1, 1):
            g['tin'].append(box(x+dx*.58, 3.81, TOP+.015, .85, .9, .07))
            g['metal'].append(box(x+dx*.34, 3.81, TOP+.085, .32, .51, .47))
        g['tin'].append(box(side*1.65, 6.35, TOP+.015, 1.2, 2.5, .09))
        g['metal'].append(rounded(side*1.58, 6.35, TOP+.105, .52, 2.04, .67, .1))
    # C3, EIA3528. The anode faces VM on the left.
    g['tantalum'].append(Solid.batch_hull([
        rounded(0, 6.35, TOP+.22, 3.5, 2.8, 1.15, .16),
        rounded(0, 6.35, TOP+1.63, 3.15, 2.45, .05, .13)]))
    g['stripe'].append(box(-1.04, 6.35, TOP+1.68, .47, 2.43, .025))
    label(g, '106', .36, 6.35, .67, TOP+1.68, 'stripe')
    label(g, '+', -2.8, 6.35, .77)


def board():
    g = defaultdict(list)
    breakout(g)
    driver(g)
    capacitors(g)
    return g


def mount():
    plate = rounded_xy(30, 40, 2.5).extrude(PLATE)
    for sign in (-1, 1):
        for x in (-4.2, 4.2):
            plate += box(x, SEAT_Y + sign * 8.0, PLATE, 2.0, 3.0, SEAT_Z - PLATE)
        plate += box(sign * 11.4, SEAT_Y, PLATE, 2.2, 14.0, HEIGHT - PLATE)
        plate += box(0, SEAT_Y + sign * 12.6, PLATE, 10.8, 4.8, HEIGHT - PLATE)
        slot = rounded_xy(3.8, 21.0, 0.65).extrude(PLATE + 2)
        # Existing reliefs extend from 6.99 to 10.79 mm and clear the v11 drills.
        plate -= slot.translate((sign * 8.89, SEAT_Y, -1))
    plate -= rounded_xy(9.0, 9.0, 1.5).extrude(PLATE + 2).translate((0, SEAT_Y, -1))
    for x, y in CLAMPS:
        plate -= cyl(x, y, -1, 1.7, HEIGHT + 2)
    for x in (-10, 0, 10):
        plate -= cyl(x, -15, -1, 1.8, PLATE + 2)
    return plate


def generate():
    groups = board()
    text, (_, _, cz) = export(NAME, groups, COLORS)
    bottom = round(min(s.bounding_box()[2] for solids in groups.values() for s in solids) - cz, 5)
    (ROOT / (ID + '.obj')).write_text(text, encoding='utf-8')
    (ROOT / (ID + '.LICENSE.txt')).write_text(
        'Deck2000 TB6612FNG dual H-bridge motor driver reference\n\n'
        'SparkFun Electronics, Motor Driver Dual TB6612FNG, ROB-14451, v11.\n'
        f'{SOURCE}\n{LAYOUT}\n'
        'Hardware and this adapted board illustration licensed under CC BY-SA 4.0.\n'
        'https://creativecommons.org/licenses/by-sa/4.0/\n'
        f'Toshiba TB6612FNG package and pin functions\n{DATASHEET}\n\n'
        'Deck2000 procedural redraw by tools/tb6612fng.py. Simplified tracks,\n'
        'markings and solder joints, estimated passive heights, no headers.\n'
        f'PCB {W} × {D} × {TOP} mm. Two 8-pin rows, {PITCH} mm pitch, {SPACING} mm\n'
        f'between rows, Ø{BORE} mm nominal drills. For placement and identification.\n',
        encoding='utf-8',
    )
    path = ROOT / 'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='motor', facetName='Servos, Motors & Drivers',
        spec='20.32 × 20.32 mm · 2 × 8 pins · 2.54 mm pitch · 15.24 mm row spacing',
        description='SparkFun ROB-14451 v11 dual H-bridge for two brushed DC motors with independent '
                    'PWM and direction inputs. The dot on the SSOP-24 marks pin 1. Clamp the bare board by its edges.',
        credit='SparkFun Electronics · ROB-14451 v11 · Deck2000 procedural redraw',
        source=SOURCE, license='CC BY-SA 4.0',
        changes='Simplified traces, markings and solder joints. Passive heights estimated. Headers omitted.',
        placement=dict(
            kind='pcb', bottom=bottom, holes=[], pitch=PITCH, rowSpacing=SPACING,
            pins=[dict(name=n, x=x, y=y) for n, x, y in PINS], pinHoleDiameter=BORE,
            seat=[0, 0, bottom], mount=MOUNT, mountSeat=[0, SEAT_Y, SEAT_Z - HEIGHT / 2],
            mountBolts=[dict(name='M3 edge clamp', position=[x, y, HEIGHT / 2]) for x, y in CLAMPS],
        ),
    )
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    carrier = mount()
    save_obj(DOCS / 'parts' / (MOUNT + '.obj'), carrier,
             '30 x 40 x 5 mm TB6612FNG holder. Clamp the bare PCB edges with two M3 bolts and '
             '7 mm OD washers. Use three M3 holes on the 10 mm strut grid.')
    save_stl(DOCS / 'parts' / (MOUNT + '.stl'), carrier, 'Deck2000 TB6612FNG edge mount in mm')


if __name__ == '__main__':
    generate()
