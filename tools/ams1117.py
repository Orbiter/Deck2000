"""Three-pin fixed AMS1117 regulator in mm, label side up, header toward -Y."""
from collections import defaultdict
import json

from manifold3d import Manifold
from pcb import ROOT, box, cyl, export, legend, rounded

ID = 'electronics_ams1117'
NAME = 'AMS1117 · Fixed linear voltage regulator'
SOURCE = 'https://openelab.com/products/voltage-regulator-module'
W, L, T = 8.6, 12.33, 1.2
PINS = ['VIN', 'OUT', 'GND']
ROW = -L/2+1.35
COLORS = dict(board='086283', edge='c2c8a9', mask='0b455d', silk='f3f5f0', pad='c4c9c6',
              tin='969ea6', chip='25282e', mark='b5bbc0', cap='bfa176', led='ebf5d6', header='20232a')


def label(g, text, x, y, z, height, reverse=False):
    strokes = defaultdict(list)
    legend(strokes, text, 0, 0, 0, height, 'ink')
    for s in strokes['ink']:
        s = s.rotate((0, 0, -90))
        if reverse:
            s = s.rotate((0, 180, 0))
        g['mark' if reverse else 'silk'].append(s.translate((x, y, z)))


def generate():
    g = defaultdict(list)
    pads = [((i-1)*2.54, name) for i, name in enumerate(PINS)]
    for z, h, color in [(0, .05, 'board'), (.05, T-.1, 'edge'), (T-.05, .05, 'board')]:
        slab = box(0, 0, z, W, L, h)
        for x, _ in pads:
            slab -= cyl(x, ROW, -.1, .52, T+.2)
        g[color].append(slab)

    # Plated row and right-angle male header on the printed face.
    for x, name in pads:
        bore = cyl(x, ROW, -.1, .52, T+.2)
        land = (box(x, ROW, -.04, 1.66, 2.19, .04) if name=='VIN'
                else rounded(x, ROW, -.04, 1.66, 2.19, .04, .78))
        g['pad'].extend([land-bore, cyl(x, ROW, T, .91, .04)-bore])
        g['tin'].append(Manifold.batch_hull([cyl(x, ROW, -.07, .78, .04),
                                             cyl(x, ROW, -.56, .42, .05)]))
        g['pad'].append(box(x, ROW, -.75, .64, .64, T+2.35))
        g['header'].append(rounded(x, ROW-.33, T+.04, 2.51, 2.4, 2.52, .26))
        end = -L/2-6.3
        g['pad'].append(box(x, (ROW+end)/2, T+1, .64, ROW-end, .64))
        g['tin'].append(Manifold.batch_hull([box(x, end, T+1, .64, .02, .64),
                                             box(x, end-.35, T+1.17, .30, .02, .30)]))
        label(g, name, x, -2.94, T, .73)
    # Reverse side has the SOT-223 body, its output tab and the three gull-wing leads.
    g['pad'].extend([box(0, 4.1, -.08, 3.65, 2.64, .08), box(0, 3.94, -.41, 3.12, 2.62, .33)])
    for x in (-2.3, 0, 2.3):
        g['pad'].append(box(x, -1.7, -.16, 1.12, 2.42, .16))
        g['tin'].append(Manifold.batch_hull([box(x, -1.81, -.38, .79, 1.2, .22),
                                            box(x, -.42, -1.08, .79, .76, .23)]))
    g['chip'].append(rounded(0, 1.32, -1.84, 6.52, 3.58, 1.77, .23))
    label(g, 'AMS1117', 0, 1.99, -1.84, .74, True)
    label(g, '33', .04, .66, -1.84, .78, True)
    label(g, 'U1', 3.03, 4.91, 0, .8, True)
    g['silk'].append(cyl(3.66, -2.19, -.03, .19, .03))
    # Front face with four capacitors and the indicator circuit.
    for i, x in enumerate((-2.94, -.98, .98, 2.94)):
        g['silk'].append(box(x, -.91, T, 1.45, 2.17, .025))
        g['tin'].append(box(x, -.91, T+.025, 1.01, 1.9, .56))
        g['cap'].append(box(x, -.91, T+.025, 1.04, 1.08, .59))
        legend(g, 'C'+str(4-i), x, 1.36, T, .83, 'silk')
    for x, color, ref in [(-2.51, 'chip', 'R1'), (1.14, 'led', 'D1')]:
        g['silk'].append(box(x, 4.64, T, 3.14, 1.93, .025))
        g['pad'].append(box(x, 4.64, T+.025, 2.7, 1.28, .55))
        g[color].append(box(x, 4.64, T+.025, 1.59, 1.3, .6))
        label(g, ref, -3.49 if x<0 else 3.45, 3.01 if x<0 else 5.26, T, .58)
    label(g, '102', -2.51, 4.64, T+.63, .42)
    for x,y in [(3.4, 3.74), (3.4, 2.98), (-.18, 3.1)]:
        g['mask'].append(cyl(x, y, T, .16, .025))

    text, (cx, cy, cz) = export(NAME, g, COLORS)
    (ROOT/(ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='power', facetName='Power', spec='Approx. 8.6 × 12.3 mm PCB · 2.54 mm pitch',
        description='A miniature three-pin low-dropout (LDO) regulator. Each board has one fixed output. The example marked 33 supplies 3.3 V. With the LED and capacitors facing you and pins down, read VIN, OUT, GND from left to right. The order reverses on the chip side. Check the actual markings before use.',
        previewRotation=[32, 8, 7], source=SOURCE,
        credit='Deck2000 · Original two-sided geometry based on the supplied photo. OpenELAB lists the fixed versions.',
        license='Mesh notes', changes='Estimated outline, component positions, right-angle header and solder heights. Check the actual board and pin spacing before designing a mount.',
        placement=dict(kind='pcb', bottom=round(-cz, 5), holes=[], pitch=2.54, pinHoleDiameter=1.04,
                       pins=[dict(name=name, x=round(x-cx, 5), y=round(ROW-cy, 5)) for x,name in pads]))
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
