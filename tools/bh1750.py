"""Generate a GY-302 light sensor without a fitted header (manifold3d 4.0.0)."""
from collections import defaultdict
import json

from pcb import ROOT, box, cyl, export, legend

ID = 'electronics_bh1750_gy302'
NAME = 'BH1750 · GY-302 ambient light sensor'
SOURCE = 'https://www.berrybase.de/en/bh1750-digitaler-lichtsensor?c=88'
TOP = 1.2
HOLES = [(7, 4.5), (7, -4.5)]
PINS = ['VCC', 'GND', 'SCL', 'SDA', 'ADDR']
SENSOR_X = 1.5
COLORS = dict(pcb='1056aa', gold='e1ad4f', ink='f5f9ff', metal='b8c5d3',
              chip='242936', ceramic='c8a576', trace='1d67b8', glass='96c9d2', die='344354')


def label(g, text, x, y, height):
    letters = defaultdict(list)
    legend(letters, text, 0, 0, TOP, height, 'ink')
    g['ink'].extend(s.rotate((0, 0, -90)).translate((x, y, 0)) for s in letters['ink'])


def generate():
    g = defaultdict(list)
    pcb = box(0, 0, 0, 18.5, 13.5, TOP)
    pins = []
    for i, name in enumerate(PINS):
        x, y = -7.8, (2-i)*2.54
        pins.append(dict(name=name, x=x, y=y))
        bore = cyl(x, y, -.1, .5, TOP+.2)
        pcb -= bore
        for z in (-.03, TOP):
            pad = box(x, y, z, 1.8, 1.8, .03) if i == 0 else cyl(x, y, z, .9, .03)
            g['gold'].append(pad-bore)
        label(g, name, -5.05, y, .83)
        g['trace'].append(box(-5.1, y, -.015, 3.6, .18, .015))
        g['gold'].append(cyl(-3.3, y, -.02, .2, .02))
    for x, y in HOLES:
        bore = cyl(x, y, -.1, 1.4, TOP+.2)
        pcb -= bore
        for z in (-.03, TOP):
            g['gold'].append(cyl(x, y, z, 1.83, .03)-bore)
    g['pcb'].append(pcb)
    label(g, 'GY-302', 1.1, 5.38, 1.06)
    label(g, 'BH1750', 1.1, -5.38, 1.02)

    # Six-pad optical package. Keep the exposed window facing local +Z.
    x = SENSOR_X
    g['chip'].append(box(x, 0, TOP, 3, 1.6, .55))
    for side in (-1, 1):
        for dx in (-1, 0, 1):
            g['metal'].append(box(x+dx, side*.96, TOP, .46, .32, .17))
    g['glass'].append(box(x, 0, TOP+.55, 2.92, 1.52, .12))
    g['die'].append(box(x, 0, TOP+.67, 1.84, 1.08, .02))
    g['gold'].append(cyl(x-1.19, .49, TOP+.67, .1, .02))
    for i in range(4):
        g['glass'].append(box(x+(i-1.5)*.4, 0, TOP+.69, .31, .75, .01))
    # Regulator and its three leads.
    g['chip'].append(box(-1.7, 0, TOP, 1.35, 2.92, 1.07))
    for dx, y in [(-1, -.95), (-1, .95), (1, 0)]:
        g['metal'].append(box(-1.7+dx, y, TOP, .65, .42, .24))
    for x, y, body in [(-1.6, 3, 'ceramic'), (-1.6, -3, 'ceramic'),
                       (1.45, 3, 'chip'), (1.45, -3, 'chip'), (6.7, 0, 'chip')]:
        g[body].append(box(x, y, TOP, 1.04, .84, .48))
        for dx in (-.71, .71):
            g['metal'].append(box(x+dx, y, TOP, .38, .86, .5))

    text, (_, _, cz) = export(NAME, g, COLORS)
    (ROOT / (ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT / 'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facetName='Sensors', spec='18.5 × 13.5 × 2.3 mm · I²C · lux',
        description='Measures ambient light in lux. Face the optical window toward the light and keep it clear of shadows from the enclosure. Allow space for a five-pin header.',
        previewRotation=[-10, 0, 0], source=SOURCE,
        credit='Deck2000 · Original geometry based on the BerryBase GY-302 with ROHM BH1750FVI',
        license='Mesh notes', changes='Header omitted. Hole centers, pin bores, PCB thickness and component positions are estimates. Check fit on your board.',
        placement=dict(kind='pcb', bottom=round(-cz, 5), diameter=2.8, fastener='unthreaded',
                       holes=HOLES, pins=pins, pitch=2.54, pinHoleDiameter=1,
                       opticalCenter=[SENSOR_X, 0, round(TOP+.7-cz, 5)]))
    path.write_text(json.dumps(entries, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
