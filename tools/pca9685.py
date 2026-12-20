"""Generate an assembled Adafruit #815 rev C servo driver with manifold3d 4.0.0."""
from collections import defaultdict
import json

from manifold3d import CrossSection, Manifold as Solid, OpType

from pcb import ROOT, box, cyl, export, legend

ID = 'electronics_pca9685'
NAME = 'PCA9685 · 16-channel servo driver'
SOURCE = 'https://learn.adafruit.com/16-channel-pwm-servo-driver/downloads'
W, D, TOP = 62.23, 25.4, 1.6
PITCH = 2.54
HOLES = [(x, y) for y in (-9.525, 9.525) for x in (-27.94, 27.94)]
# Four banks of four outputs. The two middle banks have a wider gap.
CHANNELS = [round(mid+(i-1.5)*PITCH, 2) for mid in (-20.32, -7.62, 7.62, 20.32)
            for i in range(4)]
OUTPUTS = [(f'{i} {name}', x, y) for i, x in enumerate(CHANNELS)
           for name, y in [('PWM', -6.223), ('V+', -8.763), ('GND', -11.303)]]
BUS = [(name, x, round(6.477-i*PITCH, 3)) for x in (-29.21, 29.21)
       for i, name in enumerate(('GND', 'OE', 'SCL', 'SDA', 'VCC', 'V+'))]
COLORS = dict(pcb='25328d', ink='f5f6ef', gold='dfb450', steel='b7bdc8', chip='202127',
              plastic='15161c', terminal='404551', contact='a99c77', led='75c675', ceramic='af8550')


def label(g, text, x, y, size):
    letters = defaultdict(list)
    legend(letters, text, 0, 0, TOP, size, 'ink')
    g['ink'].extend(s.rotate((0, 0, -90)).translate((x, y, 0)) for s in letters['ink'])


def carrier(g):
    r = 3.175
    outline = CrossSection.square((W-2*r, D-2*r), center=True).offset(r, quality=48)
    cuts = []

    def pad(x, y, diameter, radius):
        cut = cyl(x, y, -1, diameter/2, TOP+2)
        cuts.append(cut)
        for z in (-.03, TOP):
            g['gold'].append(cyl(x, y, z, radius, .03)-cut)

    for x, y in HOLES:
        pad(x, y, 2.5, 1.6)
    for name, x, y in BUS:
        pad(x, y, 1.016, .889)
        label(g, name, 26.75 if x > 0 else -26.75, y, .83)
    for x in (-1.8, 1.7):
        pad(x, 8.89, 1, 1.08)
        g['steel'].append(box(x, 8.89, -1.6, .65, .65, TOP+1.63))
    # Unpopulated capacitor footprint.
    for x in (-21.054, -17.554):
        pad(x, 8.51, 1, .9)
    g['ink'].append(cyl(-19.304, 8.51, TOP, 4, .025)-cyl(-19.304, 8.51, TOP, 3.86, .025))
    label(g, 'C2', -19.304, 6.25, 1)
    for _, x, y in OUTPUTS:
        pad(x, y, 1, .889)
    g['pcb'].append(Solid.batch_boolean([outline.extrude(TOP), *cuts], OpType.Subtract))


def headers(g):
    corner = CrossSection.square((1.76, 1.76), center=True).offset(.39, quality=8)
    for _, x, y in OUTPUTS:
        post = box(x, y, -1.6, .64, .64, 1.6+TOP+8.5)
        tip = Solid.batch_hull([box(x, y, TOP+8.49, .64, .64, .01),
                                box(x, y, TOP+8.88, .3, .3, .01)])
        g['gold'].append(post+tip)
        spacer = corner.extrude(2.54).translate((x, y, TOP+.03))
        g['plastic'].append(spacer-post)
    for channel, x in enumerate(CHANNELS):
        label(g, str(channel), x, -4.18, .92)
    for text, y in [('PWM', -6.223), ('V+', -8.763), ('GND', -11.303)]:
        label(g, text, 0, y, 1.05)


def power(g):
    # Two-position terminal with wire entries facing the +Y edge.
    z = TOP+.03
    body = box(-.05, 8.89, z, 7, 7, 8.5)
    for x in (-1.8, 1.7):
        body -= cyl(x, 8.89, z+6.6, 1.44, 2.3)
        body -= box(x, 11.6, z+1.4, 2.45, 4, 3.1)
        g['contact'].append(box(x, 9.7, z+1.4, 2.3, .2, 2.9))
        screw = cyl(x, 8.89, z+6.6, 1.28, 1.37)
        g['steel'].append(screw-box(x, 8.89, z+7.58, .38, 3, .6))
    g['terminal'].append(body)
    label(g, '+', -4.45, 8.9, 1.45)
    label(g, '-', 4.45, 8.9, 1.45)
    g['steel'].append(box(-10.65, 8.95, TOP, 6.35, 5.85, .3))
    g['chip'].append(box(-10.65, 8.95, TOP+.3, 5.95, 6.2, 1.95))
    for y in (6.7, 11.2):
        g['steel'].append(box(-14.65, y, TOP, 2.05, .86, .63))


def logic(g):
    g['chip'].append(box(0, .254, TOP, 4.4, 9.7, 1.1))
    g['terminal'].append(cyl(-1.48, -3.76, TOP+1.1, .29, .025))
    for sign in (-1, 1):
        for i in range(14):
            g['steel'].append(box(sign*2.85, .254+(i-6.5)*.65, TOP, 1.3, .27, .33))
    label(g, 'PCA9685', -13.1, 2.5, 1.4)
    for i in range(6):
        x = 22.479-i*PITCH
        for y in (9.5, 11.2):
            g['gold'].append(box(x, y, TOP, 1.72, 1.35, .04))
        label(g, 'A'+str(i), x, 7.9, .8)
    for x, y in [(-19.685, -1.905), (-13.335, -1.905), (14.351, -2.032),
                 (21.971, -2.032), (12.954, 5.461), (19.939, 5.461)]:
        g['chip'].append(box(x, y, TOP, 3.2, 1.4, .57))
        for i in range(4):
            for dy in (-.85, .85):
                g['steel'].append(box(x+(i-1.5)*.8, y+dy, TOP, .4, .3, .46))
    for x, y, color in [(6.22, 10.29, 'led'), (6.22, 6.1, 'chip'),
                        (-22.43, 1.71, 'ceramic'), (-24.26, 8.06, 'chip')]:
        g[color].append(box(x, y, TOP, 1.2, 1.6, .75))
        for dy in (-1, 1):
            g['steel'].append(box(x, y+dy, TOP, 1.22, .4, .8))


def generate():
    g = defaultdict(list)
    carrier(g)
    headers(g)
    power(g)
    logic(g)
    text, (cx, cy, cz) = export(NAME, g, COLORS)
    assert abs(cx)+abs(cy) < 1e-6
    (ROOT / (ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT / 'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='motor', facetName='Servos, Motors & Drivers',
        spec='PCB 62.23 × 25.4 mm · 16 × 3 pins',
        description='Adafruit #815 rev C. I²C servo driver with four banks of PWM outputs. '
                    'Four Ø2.5 mm holes on a 55.88 × 19.05 mm pattern.',
        credit='Deck2000 · Original geometry based on Adafruit Industries board dimensions',
        source=SOURCE, license='Mesh notes',
        changes='Estimated component heights, terminal block and header shapes. Allow space for servo plugs and wiring.',
        placement=dict(kind='pcb', bottom=round(-cz, 5), holes=HOLES, diameter=2.5,
                       fastener='unthreaded', pitch=PITCH, pinHoleDiameter=1,
                       pins=[dict(name=n, x=x, y=y) for n, x, y in OUTPUTS+BUS]))
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
