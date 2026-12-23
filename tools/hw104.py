"""Generate the bare HW-104 stereo amplifier as a colored layout reference."""
from collections import defaultdict
import json

from manifold3d import Manifold as Solid
from pcb import ROOT, box, cyl, export, legend, rounded

ID = 'electronics_hw104_pam8403'
NAME = 'HW-104 2x3W mini audio amplifier PAM8403'
SOURCE = 'https://electronicsforyou.com/product/hw-104-2x3w-mini-audio-amplifier-pam8403/'
TOP = 1.6
COLORS = dict(pcb='157955', trace='309568', ink='f5f5e9', tin='ccd0cd',
              chip='28272b', mark='90908c', ceramic='998967', via='b69551')
# Component side, with the speaker pads on the left.
PADS = [(-9.35, [('R−', 3), ('R+', 2), ('L+', -2), ('L−', -3)]),
        (9.35, [('5V−', 3), ('5V+', 2), ('R', -1), ('G', -2), ('L', -3)])]


def horizontal(g, text, x, y, z, height, color):
    letters = defaultdict(list)
    legend(letters, text, 0, 0, z, height, color)
    g[color].extend(s.rotate((0, 0, -90)).translate((x, y, 0)) for s in letters[color])


def passive(g, x, y, resistor=False, vertical=False):
    def part(dx, z, w, d, h):
        if vertical:
            return box(x, y+dx, TOP+z, d, w, h)
        return box(x+dx, y, TOP+z, w, d, h)
    span = 1.12 if resistor else .70
    g['ink'].append(part(0, .02, 2*span+1.22, 1.65, .025)
                    - part(0, 0, 2*span+.94, 1.37, .1))
    for sign in (-1, 1):
        g['tin'].append(part(sign*span, 0, .78, 1.12, .09))
        g['tin'].append(part(sign*(span-.12), .09, .38, .92, .54))
    g['chip' if resistor else 'ceramic'].append(part(0, .09, 2*span-.62, .9, .53))
    if resistor:
        horizontal(g, '103', x, y, TOP+.62, .46, 'ink')


def amplifier(g):
    # Tapered SOP-16 package with a recessed pin-one dot and gull-wing leads.
    cx = -.75
    body = Solid.batch_hull([rounded(cx, 0, TOP+.13, 9.72, 3.74, .03, .14),
                             rounded(cx, 0, TOP+.79, 9.96, 3.98, .16, .14),
                             rounded(cx, 0, TOP+1.72, 9.64, 3.66, .03, .14)])
    g['chip'].append(body-cyl(cx-4, -.95, TOP+1.67, .39, .2))
    horizontal(g, 'PAM8403', cx, .57, TOP+1.75, .83, 'mark')
    horizontal(g, '24DNY', cx, -.62, TOP+1.75, .68, 'mark')
    for sign in (-1, 1):
        for i in range(8):
            x = cx+(i-3.5)*1.27
            g['tin'].append(box(x, sign*2.88, TOP, .62, 1.12, .1))
            bends = [box(x, sign*y, TOP+z, .42, .16, .16)
                     for y, z in [(1.89, .78), (2.31, .78), (2.61, .1), (3.08, .1)]]
            for a, b in zip(bends, bends[1:]):
                g['tin'].append(Solid.batch_hull([a, b]))


def generate():
    g = defaultdict(list)
    pcb = rounded(0, 0, 0, 21, 18, TOP, .21)
    for x, pads in PADS:
        for name, row in pads:
            y = row*2.54
            bore = cyl(x, y, -.1, .49, TOP+.2)
            barrel = cyl(x, y, 0, .55, TOP)
            pcb -= barrel
            g['tin'].append(barrel-bore)
            for z in (-.03, TOP):
                g['tin'].append(box(x, y, z, 1.68, 1.68, .03)-bore)
            legend(g, name[-1].replace('−', '-'), x*.812, y, TOP+.02, 1.04, 'ink')
    g['pcb'].append(pcb)
    legend(g, 'L OUT R', -9.32, 0, TOP+.02, 1.1, 'ink')
    legend(g, '5V', 9.29, 2.67, TOP+.02, 1.21, 'ink')
    legend(g, 'HW-104', 5.23, 0, TOP+.02, 1.08, 'ink')
    g['tin'].append(cyl(7.7, .07, TOP, .5, .04))
    for sign in (-1, 1):
        passive(g, -4.46, sign*7.64)
        passive(g, -4.46, sign*5.31)
        passive(g, .72, sign*7.64)
        passive(g, .72, sign*5.15, resistor=True)
        passive(g, 5.3, sign*6.02, vertical=True)
        # Short solder-mask traces. The pattern is illustrative.
        for points in [
                [(-8.57, 5.08), (-7.23, 5.08), (-7.23, 3.78), (-6.22, 2.77), (-5.25, 2.77)],
                [(-8.57, 7.62), (-6.63, 7.62), (-6.63, 5.31), (-5.15, 5.31)],
                [(-5.16, 7.62), (-5.16, 5.31)], [(-3.76, 5.31), (-.4, 5.31)],
                [(1.84, 5.15), (3.7, 5.15), (3.7, 2.8)],
                [(5.3, 5.32), (6.59, 5.32), (6.59, 2.54), (8.57, 2.54)]]:
            nodes = [box(x, sign*y, TOP, .29, .29, .015) for x, y in points]
            for a, b in zip(nodes, nodes[1:]):
                g['trace'].append(Solid.batch_hull([a, b]))
    for x, y in [(-5.98, 6.35), (-2.23, 4.26), (6.51, 2.5), (4.38, .45),
                 (-5.22, -6.59), (-2.25, -5.23), (3.33, -7.65), (7.02, -3.64)]:
        g['via'].append(cyl(x, y, TOP+.015, .27, .02))
        g['chip'].append(cyl(x, y, TOP+.035, .14, .01))
    amplifier(g)
    text, _ = export(NAME, g, COLORS)
    (ROOT / (ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT / 'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='emitter', facetName='Emitter',
        spec='5 V · 2 × 3 W · Class D · approx. 21 × 18 × 3.4 mm',
        description='Stereo amplifier with analog L/G/R inputs and two independent speaker outputs. Rated at 3 W per channel into 4 Ω at 5 V and 10% THD.',
        previewRotation=[-18, 3, 28], source=SOURCE,
        credit='Deck2000 · Original geometry based on the supplied HW-104 photo',
        license='Mesh notes', changes='Estimated outline, pad positions and height. Check fit and polarity on your board. Nine solder pads, no mounting holes.',
        placement=dict(kind='manual'))
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
