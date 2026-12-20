"""Generate Adafruit #904, STEMMA QT version, with manifold3d 4.0.0."""
from collections import defaultdict
import json

from manifold3d import CrossSection

from pcb import ROOT, box, cyl, export, legend, screw_terminal, stemma_qt

ID = 'electronics_ina219'
NAME = 'INA219 · DC current and power monitor'
SOURCE = 'https://learn.adafruit.com/adafruit-ina219-current-sensor-breakout'
W, D, TOP = 25.4, 20.32, 1.6
# Origin at the PCB's lower left, with the terminal openings facing +Y.
HOLES = [(x, y) for y in (2.54, 17.78) for x in (2.54, 22.86)]
HEADER = [(name, 6.35+i*2.54, 2.54) for i, name in enumerate(
    ('VCC', 'GND', 'SCL', 'SDA', 'VIN-', 'VIN+'))]
TERMINALS = [('VIN- terminal', 10.9, 16.51), ('VIN+ terminal', 14.4, 16.51)]
COLORS = dict(pcb='21222b', chip='15171e', gold='d5a052', metal='bec5cb',
              terminal='3ba96c', ink='f8f6ee', led='b8e471', ceramic='c5a479')


def label(g, text, x, y, height, z=TOP):
    strokes = defaultdict(list)
    legend(strokes, text, 0, 0, z, height, 'ink')
    g['ink'].extend(s.rotate((0, 0, -90)).translate((x, y, 0)) for s in strokes['ink'])


def board(g):
    r = 2.54
    outline = CrossSection.square((W-2*r, D-2*r)).offset(r, quality=48)
    pcb = outline.extrude(TOP).translate((r, r, 0))
    pads = [(x, y, 1.25, 1.82) for x, y in HOLES]
    pads += [(x, y, .5, .89) for _, x, y in HEADER+TERMINALS]
    for x, y, radius, pad in pads:
        bore = cyl(x, y, -.1, radius, TOP+.2)
        pcb -= bore
        for z in (-.03, TOP):
            g['gold'].append(cyl(x, y, z, pad, .03)-bore)
    g['pcb'].append(pcb)
    for i, (name, x, _) in enumerate(HEADER):
        label(g, name, x, 4.35 if i%2 else .82, .94)
    label(g, 'VIN-', 6.65, 18.39, .99)
    label(g, 'VIN+', 18.73, 18.39, .99)
    legend(g, 'INA219', 7.07, 12.02, TOP, 1.14, 'ink')
    # Mirror the underside lettering about Y to read from the back.
    rear = defaultdict(list)
    label(rear, 'INA219', W/2, 13.31, 1.65, 0)
    label(rear, '0X40', W/2, 9.91, 1.35, 0)
    for jumper, y in [('A0', 5.715), ('A1', 7.874)]:
        label(rear, jumper, 7.36, y, 1.02, 0)
        for x in (20.365, 21.545):
            g['gold'].append(box(x, y, -.03, 1, 1.44, .03))
    g['ink'].extend(s.rotate((0, 180, 0)).translate((W, 0, 0)) for s in rear['ink'])


def components(g):
    # R100 shunt between the sense terminals.
    g['chip'].append(box(12.7, 11.176, TOP, 4.75, 3.2, .73))
    for x in (9.91, 15.49):
        g['metal'].append(box(x, 11.176, TOP, .83, 3.2, .76))
    label(g, 'R100', 12.7, 11.176, 1.02, TOP+.73)
    for x, w, d, pitch in [(12.7, 3, 1.7, .65), (16.51, 1.62, 3.15, .8)]:
        g['chip'].append(box(x, 6.985, TOP, w, d, .93))
        for i in range(4):
            for side in (-1, 1):
                if x == 12.7:
                    lead = box(x+(i-1.5)*pitch, 6.985+side*1.23, TOP, .31, .76, .37)
                else:
                    lead = box(x+side*1.08, 6.985+(i-1.5)*pitch, TOP, .54, .38, .32)
                g['metal'].append(lead)
    for x, y, color in [(8.38, 7.11, 'ceramic'), (10.16, 7.11, 'ceramic'),
                        (3.56, 14.55, 'led'), (5.59, 13.72, 'chip')]:
        g[color].append(box(x, y, TOP, .88, 1.03, .57))
        for side in (-1, 1):
            g['metal'].append(box(x, y+side*.69, TOP, .9, .35, .59))


def generate():
    g = defaultdict(list)
    board(g)
    components(g)
    stemma_qt(g, 2.1, D/2, TOP)
    stemma_qt(g, W-2.1, D/2, TOP, direction=1)
    screw_terminal(g, TERMINALS, TOP, direction=1)
    text, (cx, cy, cz) = export(NAME, g, COLORS)
    (ROOT/(ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='power', facetName='Power', spec='PCB 25.4 × 20.32 mm · I²C',
        description='Adafruit #904 with two STEMMA QT sockets, a six-pin solder row and an installed screw terminal. Four Ø2.5 mm mounting holes on 20.32 × 15.24 mm centers.',
        previewRotation=[17, 6, 12], source=SOURCE, credit='Deck2000 · Original geometry based on Adafruit #904',
        license='Mesh notes', changes='STEMMA QT revision. Connector bodies and heights are approximate. Allow clearance for wires above the terminal block.',
        placement=dict(kind='pcb', bottom=round(-cz, 5), diameter=2.5, fastener='unthreaded',
                       holes=[[round(x-cx, 5), round(y-cy, 5)] for x, y in HOLES],
                       pins=[dict(name=name, x=round(x-cx, 5), y=round(y-cy, 5)) for name, x, y in HEADER+TERMINALS],
                       pinHoleDiameter=1, pitch=2.54))
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
