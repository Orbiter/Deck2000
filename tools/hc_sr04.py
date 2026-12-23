"""Generate the four-pin HC-SR04 layout reference with manifold3d 4.0.0."""
from collections import defaultdict
import json
from math import sqrt

from manifold3d import CrossSection, Manifold as Solid

from pcb import ROOT, box, cyl, export, legend

ID = 'electronics_hc_sr04'
NAME = 'HC-SR04 · Ultrasonic distance sensor'
SOURCE = 'https://joy-it.net/files/files/Produkte/SEN-US01/SEN-US01_Datasheet_2023-08-25.pdf'
W, D, TOP = 45.5, 20.3, 1.6
PITCH, PIN_Y = 2.54, -8.65
PINS = [(name, round((i-1.5)*PITCH, 2)) for i, name in enumerate(('VCC', 'TRIG', 'ECHO', 'GND'))]
# Estimated from the SEN-US01 photo, referenced to the center of the PCB.
HOLES = [(x, y) for y in (-8.9, 8.9) for x in (-21.5, 21.5)]
COLORS = dict(pcb='12467c', trace='0b315d', ink='f8f8ed', metal='b9c3cf', rim='e3e7ed',
              mesh='252a33', cone='515964', cavity='10131a', chip='21242c', ceramic='b4996a')


def label(g, text, x, y, height):
    letters = defaultdict(list)
    legend(letters, text, 0, 0, TOP, height, 'ink')
    g['ink'].extend(s.rotate((0, 0, -90)).translate((x, y, 0)) for s in letters['ink'])


def carrier(g):
    pcb = box(0, 0, 0, W, D, TOP)
    for x, y in HOLES:
        bore = cyl(x, y, -.1, .8, TOP+.2)
        pcb -= bore
        for z in (-.03, TOP):
            g['metal'].append(cyl(x, y, z, 1.08, .03)-bore)
    for name, x in PINS:
        pcb -= cyl(x, PIN_Y, -.1, .5, TOP+.2)
        legend(g, name, x, -5.25, TOP, .91, 'ink')
        # Right-angle pins leave the bottom edge of the board toward -Y.
        pin = box(x, PIN_Y, -1.65, .6, .6, 4.15) + box(x, -12.3, -1.65, .6, 7.3, .6)
        g['metal'].append(pin + Solid.cylinder(.65, .86, .47, quality=24).translate((x, PIN_Y, TOP)))
        g['chip'].append(box(x, -9.45, -1.9, PITCH, 1.4, 1.9)-pin)
    g['pcb'].append(pcb)
    label(g, 'HC-SR04', 0, 3.35, 1.12)
    label(g, 'T', -18.9, -8.4, 1.8)
    label(g, 'R', 18.9, -8.4, 1.8)
    # Metal crystal package between the two transducers.
    for width, depth, z, height, color in [(11, 4.5, TOP, .36, 'rim'), (10.4, 3.9, TOP+.36, 3.2, 'metal')]:
        outline = CrossSection.square((width-depth+.1, .1), center=True).offset(depth/2-.05, quality=32)
        g[color].append(outline.extrude(height).translate((0, 7.35, z)))
    for x in (-1.6, 0, 1.6):
        g['trace'].append(box(x, -.68, TOP, .23, 5.1, .02))


def transducer(g, x):
    def disc(z, r, h):
        return Solid.cylinder(h, r, quality=64).translate((x, 0, TOP+z))

    g['metal'].append(disc(0, 8.2, 11.6)-disc(5, 7.3, 7))
    g['rim'].append(disc(11.6, 8.1, .4)-disc(11.5, 6.85, .7))
    g['cavity'].append(disc(5, 7.3, 6.4)-disc(5.2, 6.9, 6.4))
    g['cone'].append(Solid.cylinder(4.5, 2.1, 6.35, quality=64).translate((x, 0, TOP+5.2))
                     - Solid.cylinder(4.5, 1.8, 6.25, quality=64).translate((x, 0, TOP+5.5)))
    # Recessed grille. Separate layers keep crossing wires from intersecting.
    for i in range(-10, 11):
        offset = i*.65
        length = 2*sqrt(7.15**2-offset**2)
        g['mesh'].extend([box(x+offset, 0, TOP+11.41, .12, length, .09),
                          box(x, offset, TOP+11.5, length, .12, .09)])


def underside(g):
    # Representative ICs, passives and transducer terminals for clearance.
    for x, y, pins in [(-12, 0, 7), (0, 0, 7), (12, 0, 4)]:
        g['chip'].append(box(x, y, -1.65, 3.95, pins*1.27, 1.65))
        for side in (-1, 1):
            for i in range(pins):
                g['metal'].append(box(x+side*2.52, y+(i-(pins-1)/2)*1.27, -.55, 1.09, .43, .55))
    for side in (-1, 1):
        for y in (-5.5, 5.5):
            g['metal'].append(cyl(side*13.25, y, -1.2, .88, 1.2))
        for i in range(5):
            x, y = side*6, (i-2)*1.65
            g['ceramic'].append(box(x, y, -.7, 1.4, .95, .7))
            for dx in (-.9, .9):
                g['metal'].append(box(x+dx, y, -.72, .4, .98, .72))


def generate():
    groups = defaultdict(list)
    carrier(groups)
    for x in (-13.25, 13.25):
        transducer(groups, x)
    underside(groups)
    text, (cx, cy, cz) = export(NAME, groups, COLORS)
    (ROOT / (ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT / 'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facetName='Sensors', spec='PCB 45.5 × 20.3 mm · 40 kHz',
        previewRotation=[8, 0, 10],
        description='Joy-IT SEN-US01 with two ultrasonic transducers and a four-pin right-angle header. '
                    'Pin order is VCC, TRIG, ECHO, GND.',
        credit='Deck2000 · Original geometry based on the Joy-IT SEN-US01 datasheet',
        source=SOURCE, license='Mesh notes',
        changes='Estimated hole pattern, transducer spacing, rear components and header dimensions. Check your module before printing.',
        placement=dict(kind='pcb', bottom=round(-cz, 5), diameter=1.6, fastener='unthreaded',
                       holes=[[round(x-cx, 5), round(y-cy, 5)] for x, y in HOLES],
                       pins=[dict(name=name, x=round(x-cx, 5), y=round(PIN_Y-cy, 5)) for name, x in PINS],
                       pitch=PITCH, pinHoleDiameter=1,
                       mountModels=['rat01','rat01-pack','rat01-sprint','rat01-mini'],
                       relatedParts={'plate_sonar_080_050_008':'80 mm sonar mask',
                                     'plate_inlay_sonar_065_099_08':'Sonar and two accessory bays'}))
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
