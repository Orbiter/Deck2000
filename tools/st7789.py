"""Generate the seven-pin ZJY-IPS130-V2.0 display with manifold3d."""
from collections import defaultdict
import json
from math import cos, pi

from manifold3d import CrossSection, Manifold as Solid
from pcb import ROOT, box, cyl, export, header_pin, legend, rounded

ID = 'display_st7789_130'
NAME = '1.3 inch IPS HD TFT ST7789 Drive IC 240 * 240 Full Color LCD Display'
SOURCE = 'https://www.amazon.de/dp/B07QGPKWJ2'
TOP = 1.2
HOLES = [(x, y) for y in (-17.145, 17.145) for x in (-11.43, 11.43)]
PINS = ['GND', 'VCC', 'SCL', 'SDA', 'RES', 'DC', 'BLK']
COLORS = dict(pcb='06618d', trace='084973', gold='dbc17c', metal='c4c6bf', ink='edf4ef',
              header='1c1e22', flex='bb6214', copper='fbb23a', ceramic='bc9968',
              glass='141b24', seal='2a2a2c', rim='e2ded1')


def label(g, text, x, y, height, back=False):
    strokes = defaultdict(list)
    legend(strokes, text, 0, 0, 0, height, 'ink')
    for s in strokes['ink']:
        s = s.rotate((0, 0, -90))
        if back:
            s = s.rotate((0, 180, 0))
        g['ink'].append(s.translate((x, y, -.02 if back else TOP)))


def panel(g):
    g['seal'].append(rounded(0, .35, TOP, 26.92, 29.7, .45, .32))
    g['rim'].append(rounded(0, .35, TOP+.45, 26.9, 29.7, 1.15, .29))
    g['glass'].append(rounded(0, .44, TOP+1.6, 26.48, 29.06, .43, .23))
    g['seal'].append(box(0, -12.64, TOP+2.03, 26.28, 2.71, .05))
    # Original RGB sample artwork in contiguous curved strips. One uniform
    # color per OBJ group keeps it visible in the offline canvas renderer.
    bands = [
        (-1, '164fbb'), (-.83, '082554'), (-.77, '041023'), (-.75, '34eeca'),
        (-.71, '00cffe'), (-.57, '0064a5'), (-.4, '050c1f'), (-.22, '005077'),
        (.01, '009bd5'), (.09, '7decff'), (.12, 'fff7ff'), (.17, 'fe88cd'),
        (.31, 'ea0079'), (.41, 'ff4098'), (.55, 'ffb2da'), (.69, 'ffe7ed'),
        (.83, 'dbf1ff'), (1, '89dcff')]
    def curve(t):
        points = []
        for i in range(25):
            u = i/24
            sweep = .49*cos(pi*(u*1.35+.14))*(1-t*t)
            points.append((23.4*(u-.5), 1.16+11.7*(t+sweep)))
        return points
    for i, ((lo, a), (hi, b)) in enumerate(zip(bands, bands[1:])):
        for j in range(3):
            key = f'rgb_{i:02}_{j}'
            COLORS[key] = bytes(round(x+(y-x)*j/3) for x, y in
                                zip(bytes.fromhex(a), bytes.fromhex(b))).hex()
            lower = curve(lo+(hi-lo)*j/3)
            upper = curve(lo+(hi-lo)*(j+1)/3)
            g[key].append(CrossSection(lower+upper[::-1]).extrude(.035).translate((0, 0, TOP+2.03)))


def underside(g):
    # Flex folds through the board slot to the twelve rear solder fingers.
    g['seal'].append(box(0, -14.97, -.3, 21.22, .45, TOP+2.28))
    g['seal'].append(box(0, -14.47, TOP+1.68, 21.22, 1.15, .3))
    tail = rounded(0, -11.48, -.21, 14.8, 7.24, .21, .53)
    for x in [-6.31, 6.31]:
        tail -= cyl(x, -9.32, -.3, .46, .42)
    g['flex'].append(tail)
    for i in range(12):
        x = i-5.5
        g['metal'].append(box(x, -8.13, -.33, .61, 2.64, .33))
        a = box(x, -9.38, -.24, .18, .18, .03)
        b = box(x*.77, -11.6, -.24, .18, .18, .03)
        g['copper'].extend([Solid.batch_hull([a,b]), box(x*.77, -13.27, -.24, .18, 3.34, .03)])
    for i, text in enumerate(['ZJY-IPS130-V2 0', 'PIXEL 240X240', 'DRIVER ST7789', 'INTERFACE SPI']):
        label(g, text, -4.4, 10.1-i*1.6, .94, True)
    g['ink'].append(cyl(-10.04, 9.69, -.045, .12, .025))
    for x, y, name in [(3.1, 1, 'R3'), (5.18, 1, 'C1'), (7.26, 1, 'R1'), (12.27, 1, 'R2')]:
        label(g, name, x, 3.36, .78, True)
        g['ink'].append(box(x, y, -.03, 1.66, 3.03, .03)-box(x, y, -.04, 1.39, 2.75, .06))
        g['ceramic' if name=='C1' else 'header'].append(box(x, y, -.59, .93, 1.35, .59))
        for sign in (-1, 1):
            g['metal'].append(box(x, y+sign*.94, -.61, 1.05, .56, .61))
    g['header'].append(rounded(9.78, 1, -1.05, 2.82, 1.47, 1.05, .12))
    for dx, dy in [(0, 1), (-.95, -1), (.95, -1)]:
        g['metal'].append(box(9.78+dx, 1+dy, -.49, .45, .84, .49))
    label(g, 'U2', 9.78, 3.36, .78, True)
    for i in range(5):
        x = (i-2)*2.54
        g['trace'].append(Solid.batch_hull([box(x, 17, -.016, .21, .21, .016),
                                            box(x*.61, -7, -.016, .21, .21, .016)]))


def generate():
    g = defaultdict(list)
    pcb = rounded(0, 0, 0, 27.78, 39.22, TOP, .52)
    pcb -= box(0, -14.97, -.1, 21.58, .62, TOP+.2)
    for x, y in HOLES:
        bore = cyl(x, y, -.1, 1.05, TOP+.2)
        pcb -= cyl(x, y, -.1, 1.1, TOP+.2)
        g['metal'].append(cyl(x, y, 0, 1.1, TOP)-bore)
        for z in (-.03, TOP):
            g['gold'].append(cyl(x, y, z, 1.55, .03)-bore)
    pins = []
    for i, name in enumerate(PINS):
        x, y = round((i-3)*2.54, 2), 18.06
        pins.append(dict(name=name, x=x, y=y))
        pcb -= cyl(x, y, -.1, .5, TOP+.2)
        header_pin(g, x, y, TOP)
        if i==0:
            g['metal'].append(box(x, y, TOP, 1.78, 1.78, .06))
        label(g, name, x, 16.25, .79)
    g['pcb'].append(pcb)
    label(g, 'IPS 240X240', 0, -17.32, 1.19)
    panel(g)
    underside(g)
    text, (_, _, cz) = export(NAME, g, COLORS)
    (ROOT / (ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT / 'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='displays', facetName='Displays',
        spec='1.3″ IPS · 240 × 240 px · SPI · 3.3 V · 27.78 × 39.22 mm PCB',
        description='ZJY-IPS130-V2.0 color LCD with an ST7789 controller, a seven-pin header and four corner holes. The display has no exposed chip-select pin. Allow 8.5 mm behind the board for the pins.',
        previewRotation=[28, -3, 20], source=SOURCE,
        credit='Deck2000 · Original geometry based on the supplied photos and the seven-pin IPS module drawing',
        license='Mesh notes', changes='Illustrative screen graphic. Hole diameter and spacing, header length, panel depth, flex and component positions are estimates. Check fit on your board.',
        placement=dict(kind='pcb', bottom=round(-cz, 5), diameter=2.1, fastener='unthreaded',
                       holes=HOLES, pins=pins, pitch=2.54, pinHoleDiameter=1))
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
