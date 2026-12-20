"""Generate the six-pin L9110S dual motor driver with manifold3d 4.0.0."""
from collections import defaultdict
import json

from manifold3d import CrossSection, Manifold as Solid

from pcb import ROOT, box, cyl, export, legend

ID = 'electronics_l9110s'
NAME = 'L9110S · Dual H-bridge motor driver'
SOURCE = 'https://docs.sunfounder.com/projects/3in1-kit-r4/en/latest/components/component_l9110s.html'
W, D, TOP = 23, 29.2, 1.6
# Looking down with the wire openings toward the viewer (-Y).
HEADER = [(name, round((i-2.5)*2.54, 2), 13.1) for i, name in enumerate(
    ('A-1B', 'A-1A', 'VCC', 'GND', 'B-1B', 'B-1A'))]
HOLES = [(x, y) for y in (-4.65, 8.75) for x in (-9.1, 9.1)]
COLORS = dict(pcb='184581', edge='c8c8b8', chip='22232a', header='191b21',
              terminal='16b369', ink='f5f5ec', marking='a3a6a6', metal='c4c9cf',
              clamp='8d8774', ceramic='bc8967', led='fff4c2')


def label(g, text, x, y, height, z=TOP, color='ink', angle=-90):
    strokes = defaultdict(list)
    legend(strokes, text, 0, 0, z, height, color)
    g[color].extend(s.rotate((0, 0, angle)).translate((x, y, 0)) for s in strokes[color])


def board(g):
    bores = [cyl(x, y, -1, 1.55, TOP+2) for x, y in HOLES]
    for name, x, y in HEADER:
        bores.append(cyl(x, y, -1, .5, TOP+2))
        collar = CrossSection.circle(1.34, quality=8).rotate(22.5).extrude(2.5)
        g['header'].append(collar.translate((x, y, TOP))-box(x, y, TOP-.1, .64, .64, 2.7))
        post = box(x, y, -1.5, .64, .64, TOP+9.75)
        tip = box(x, y, TOP+8.45, .32, .32, .05)
        g['metal'].append(Solid.batch_hull([post, tip]))
        g['metal'].append(cyl(x, y, -.4, .87, .4)-box(x, y, -.5, .64, .64, .6))
        label(g, name, x, 11.02, .65, angle=90)
    for x in (-5.45, 5.45):
        for dx in (-2.54, 2.54):
            bores.append(cyl(x+dx, -10.6, -1, .75, TOP+2))
    for z, h, color in [(0, .06, 'pcb'), (.06, TOP-.12, 'edge'), (TOP-.06, .06, 'pcb')]:
        slab = box(0, 0, z, W, D, h)
        for bore in bores:
            slab -= bore
        g[color].append(slab)
    rim = box(0, 13.1, TOP, 15.7, 2.9, .025)-box(0, 13.1, TOP-.1, 15.4, 2.6, .2)
    g['ink'].append(rim)


def terminal(g, center):
    # Sloped front and rear shoulders, with a separate clamp for each lead.
    shell = box(0, 0, TOP, 10.16, 7.6, 6.8)
    roof = box(0, 0, TOP+9.9, 10.16, 5.2, .1)
    body = Solid.batch_hull([shell, roof]).translate((center, -10.6, 0))
    body -= box(center, -10.6, TOP+8.9, .55, 4.5, 1.3)
    for x in (center-2.54, center+2.54):
        body -= cyl(x, -10.6, TOP+7.5, 1.72, 2.7)
        body -= box(x, -12.5, TOP+.65, 3.9, 4.1, 4.84)
        screw = cyl(0, 0, TOP+7.5, 1.54, 1.52)-box(0, 0, TOP+8.41, .47, 3.3, .7)
        g['metal'].append(screw.rotate((0, 0, 32)).translate((x, -10.6, 0)))
        sleeve = box(x, -12.24, TOP+.84, 3.62, 3.48, 4.48)
        g['clamp'].append(sleeve-box(x, -12.24, TOP+1.15, 3.06, 3.7, 2.54))
        g['metal'].append(cyl(x, -10.6, -.55, 1.26, .55)+box(x, -10.6, -2.3, .94, .94, TOP+2.3))
    g['terminal'].append(body)


def bridge(g, x):
    # SOP-8 body with four gull-wing leads on either side.
    body = box(x, 0, TOP+.16, 4.92, 3.9, 1.26)
    lid = box(x, 0, TOP+1.65, 4.44, 3.42, .05)
    g['chip'].append(Solid.batch_hull([body, lid])-cyl(x-1.82, -1.27, TOP+1.58, .22, .2))
    label(g, 'L9110S', x, .22, .66, TOP+1.7, 'marking')
    for side in (-1, 1):
        for i in range(4):
            px = x+(i-1.5)*1.27
            foot = box(px, side*2.88, TOP, .44, .85, .2)
            knee = box(px, side*2.5, TOP+.1, .44, .22, .78)
            lead = box(px, side*2.2, TOP+.68, .44, .5, .2)
            g['metal'].append(foot+knee+lead)


def component(g, x, y, color, code=None, vertical=False):
    angle = 90 if vertical else 0
    for dx in (-1.24, 1.24):
        pad = box(dx, 0, TOP, .62, 1.52, .72)
        g['metal'].append(pad.rotate((0, 0, angle)).translate((x, y, 0)))
    part = box(0, 0, TOP, 1.86, 1.48, .7)
    g[color].append(part.rotate((0, 0, angle)).translate((x, y, 0)))
    if code:
        label(g, code, x, y, .58, TOP+.7, angle=angle-90)


def generate():
    g = defaultdict(list)
    board(g)
    for side, channel in [(-1, 'A'), (1, 'B')]:
        terminal(g, side*5.45)
        bridge(g, side*8.34)
        label(g, channel, side*6.28, -5, 1.36)
        for y in (5.33, 8.39):
            x = side*3.46
            component(g, x, y, 'chip', '103')
            g['ink'].append(box(x, y, TOP, 4.65, 2.31, .025)-box(x, y, TOP-.1, 4.33, 1.99, .2))
    for i, (color, ref) in enumerate([('ceramic', 'C1'), ('ceramic', 'C2'), ('led', 'D1'), ('chip', 'R1')]):
        x = (i-1.5)*2.58
        component(g, x, .12, color, '102' if ref == 'R1' else None, vertical=True)
        label(g, ref, x, 2.72, .85)
    text, (cx, cy, cz) = export(NAME, g, COLORS)
    (ROOT/(ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='motor', facetName='Servos, Motors & Drivers',
        spec='29.2 × 23 mm PCB · 6 pins',
        description='Two L9110S chips drive two brushed DC motors independently. Connect motor A to the left screw block and B to the right with the wire openings facing you.',
        previewRotation=[0, 0, 4], source=SOURCE,
        credit='Deck2000 · Original geometry based on the supplied photo and SunFounder module dimensions',
        license='Mesh notes', changes='Estimated hole centers and connector heights. Check your board before designing a mount.',
        placement=dict(kind='pcb', bottom=round(-cz, 5), diameter=3.1, fastener='unthreaded',
                       holes=[[round(x-cx, 5), round(y-cy, 5)] for x, y in HOLES],
                       pins=[dict(name=name, x=round(x-cx, 5), y=round(y-cy, 5)) for name, x, y in HEADER],
                       pinHoleDiameter=1, pitch=2.54))
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
