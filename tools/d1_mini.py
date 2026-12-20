"""Generate the headerless BerryBase D1-MINI-C layout helper with manifold3d 4.0.0."""
import json
from collections import defaultdict

from manifold3d import CrossSection, Manifold as Solid, OpType

from pcb import ROOT, box, cyl, export, legend

ID = 'electronics_d1_mini_esp8266_usb_c'
NAME = 'D1 Mini ESP8266 USB-C'
SOURCE = 'https://www.berrybase.de/d1-mini-esp8266-entwicklungsboard-usb-c'
# Estimated from the underside photo against the 2.54 mm header pitch.
# The antenna is at X=0. USB faces +X and the reset switch faces -Y.
LENGTH, WIDTH, TOP = 34, 25, 1.2
PITCH, SPACING, BORE = 2.54, 22.86, 1.0
ROWS = ('RST A0 D0 D5 D6 D7 D8 3V3', 'TX RX D1 D2 D3 D4 GND 5V')
PINS = [(label, 7.75+i*PITCH, WIDTH/2+side*SPACING/2)
        for side, row in zip((-1, 1), ROWS) for i, label in enumerate(row.split())]
COLORS = dict(pcb='0c509c', trace='103571', module='211d32', gold='edc665',
              metal='c4cbd2', shield='a9a9a2', ink='ffffff', chip='252632',
              socket='181824', plastic='f3eee1', ceramic='be995b', mark='4a4b50')


def rounded(x, y, z, w, d, h, r):
    return Solid.batch_hull([cyl(x+sx*(w/2-r), y+sy*(d/2-r), z, r, h)
                             for sx in (-1, 1) for sy in (-1, 1)])


def carrier(groups):
    outline = CrossSection([(0, 2.3), (2.3, 0), (26.8, 0), (26.8, 1.1),
                            (27.5, 1.8), (LENGTH, 1.8), (LENGTH, WIDTH),
                            (2.3, WIDTH), (0, WIDTH-2.3)]).extrude(TOP)
    cuts = []
    for _, x, y in PINS:
        tool = cyl(x, y, -1, BORE/2, TOP+2)
        cuts.append(tool)
        for z in (-.03, TOP):
            groups['metal'].append(cyl(x, y, z, .84, .03)-tool)
    # Locating holes for the side switch and the USB receptacle.
    for x, y in [(30.5, 2.45), (32.2, 2.45), (28.2, 10.36), (28.2, 16.14)]:
        cuts.append(cyl(x, y, -1, .34, TOP+2))
    groups['pcb'].append(Solid.batch_boolean([outline, *cuts], OpType.Subtract))
    for y in (9, 17.5):
        for x in (28, 31.7):
            groups['gold'].append(rounded(x, y, TOP, 1.5, .65, .04, .31))
    for side in (-1, 1):
        for i in range(2):
            x, y = 25.95-i*.65, 13.25+side*(4.8+i*.75)
            groups['trace'].append(box(x, y, TOP, .17, 3.4, .02) +
                                   box(x+2, y+1.62*side, TOP, 4, .16, .02))


def radio(groups):
    # ESP module with castellated contacts, a meander antenna and a shield can.
    base = TOP+.15
    board = box(12, 12.5, base, 24, 16, .85)
    notches = []
    for side in (-1, 1):
        for i in range(8):
            x, y = 8+2*i, 12.5+8*side
            notches.append(cyl(x, y, TOP, .37, 1.2))
            groups['metal'].append(box(x, y, TOP, 1.05, 1.15, .15))
            groups['metal'].append(box(x, y+side*.24, base, .68, .48, .55))
    for i in range(6):
        y = 7.5+2*i
        notches.append(cyl(24, y, TOP, .37, 1.2))
        groups['metal'].append(box(24, y, TOP, 1.05, 1.05, .15))
        groups['metal'].append(box(24.23, y, base, .46, .68, .55))
    groups['module'].append(Solid.batch_boolean([board, *notches], OpType.Subtract))
    z = base+.85
    copper = []
    path = [(5.9, 5.2), (.7, 5.2), (.7, 7.4), (3.3, 7.4), (3.3, 9.5),
            (.7, 9.5), (.7, 11.6), (3.3, 11.6), (3.3, 13.7), (.7, 13.7),
            (.7, 15.8), (3.3, 15.8), (3.3, 17.9), (.7, 17.9), (.7, 19.8), (5.9, 19.8)]
    for (a, b), (x, y) in zip(path, path[1:]):
        copper.append(box((a+x)/2, (b+y)/2, z, abs(x-a)+.46, abs(y-b)+.46, .045))
    copper.append(box(3.35, 7.4, z, 5.76, .46, .045))
    groups['gold'].append(Solid.batch_boolean(copper, OpType.Add))
    groups['metal'].append(rounded(14.55, 12.5, z, 16.4, 14.4, .24, .45))
    groups['shield'].append(rounded(14.55, 12.5, z+.24, 16, 14, 1.86, .4))
    return z+2.1


def underside(groups):
    def part(group, x, y, w, d, h):
        groups[group].append(box(x, y, -h, w, d, h))

    # Rounded Type-C opening. Build its section in XY and turn the bore toward +X.
    def shell(w, h, depth, offset):
        return rounded(0, 0, 0, h, w, depth, h/2-.01).rotate((0, 90, 0)).translate((offset, 13.25, -1.6))
    groups['metal'].append(shell(9, 3.2, 7.4, 27) - shell(8.5, 2.7, 7.1, 27.6))
    groups['socket'].append(box(30.65, 13.25, -1.95, 6.1, 6.8, .7))
    for i in range(12):
        for z in (-2.02, -1.25):
            groups['gold'].append(box(32, 13.25+(i-5.5)*.5, z, 2.7, .23, .07))
        part('metal', 26.4, 13.25+(i-5.5)*.58, 1.2, .28, .23)
    part('plastic', 30.7, 2.85, 5.1, 2.1, 1.8)
    groups['chip'].append(box(30.7, 1.25, -1.55, 1.9, 1.1, 1.1))
    # CH340G and its two rows of leads, crystal, regulator and passives.
    part('chip', 20.8, 11.1, 3.9, 9.9, 1.6)
    for i in range(8):
        for s in (-1, 1):
            part('metal', 20.8+s*2.83, 11.1+(i-3.5)*1.27, 1.76, .52, .45)
    part('metal', 13.6, 18.85, 3.3, 2.55, .85)
    part('chip', 28.1, 20.85, 1.5, 3, 1.15)
    for x in (8.5, 15.1):
        part('chip', x, 12.5, 1.45, 2.95, 1.05)
    for x, y in [(7.9, 6.4), (10.1, 6.4), (12.4, 6.4), (10.6, 12.5),
                 (12.6, 12.5), (7.9, 19), (10.35, 19), (16.8, 19), (18.7, 19),
                 (20.6, 19), (25.8, 6.4), (27.9, 6.4), (31.2, 20.9), (33, 20.9)]:
        part('ceramic', x, y, .97, 1.6, .64)
        for s in (-1, 1):
            part('metal', x, y+s, .97, .4, .64)


def board():
    groups = defaultdict(list)
    carrier(groups)
    shield_top = radio(groups)
    underside(groups)
    legend(groups, 'D1 MINI-C', 13.3, 12.5, shield_top, 1.42, 'mark')
    legend(groups, 'ESP8266', 16.3, 12.5, shield_top, 1.1, 'mark')
    for label, x, y in PINS:
        legend(groups, label, x, 3.02 if y < WIDTH/2 else WIDTH-3.02, TOP,
               .59 if len(label) == 3 else .77, 'ink')
    return groups


def generate():
    text, (cx, cy, cz) = export(NAME, board(), COLORS)
    (ROOT/(ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='controllers', facetName='Controllers & Computers',
        spec='PCB ≈ 34 × 25 mm · 2 × 8 pins',
        description='D1-MINI-C with ESP8266, PCB antenna and underside USB-C. Two bare rows on 2.54 mm pitch, 22.86 mm apart. No mounting holes.',
        credit='Deck2000 · Original layout mesh based on BerryBase D1-MINI-C photos',
        source=SOURCE, license='Mesh notes',
        changes='Estimated outline, heights and port positions. Check the physical board before machining.',
        placement=dict(kind='pcb', bottom=round(-cz, 5), holes=[], pins=[
            dict(name=label, x=round(x-cx, 5), y=round(y-cy, 5)) for label, x, y in PINS
        ], pitch=PITCH, rowSpacing=SPACING, pinHoleDiameter=BORE))
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
