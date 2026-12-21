"""Generate the Addicore GY-521 without headers. Requires manifold3d 4.0.0."""
from collections import defaultdict
import json
from chick_layout import register as register_chick

from pcb import ROOT, box, cyl, export, legend

ID = 'electronics_mpu6050_gy521'
NAME = 'MPU6050 · GY-521 motion sensor'
SOURCE = 'https://www.addicore.com/collections/all-products/products/gy-521-mpu6050-3-axis-gyroscope-and-accelerometer-imu'
W, D, TOP = 16.4, 21.2, 1.6
PINS = ['VCC', 'GND', 'SCL', 'SDA', 'XDA', 'XCL', 'AD0', 'INT']
HOLES = [(6.1, y) for y in (-8.4, 8.4)]
COLORS = dict(pcb='0b428d', gold='daab59', ink='fbfbef', metal='b9c3cf', chip='22252c',
              ceramic='b99b6d', led='ffe579', trace='175399')


def label(g, text, x, y, height, z=TOP):
    letters = defaultdict(list)
    legend(letters, text, 0, 0, z, height, 'ink')
    g['ink'].extend(s.rotate((0, 0, -90)).translate((x, y, 0)) for s in letters['ink'])


def generate():
    g = defaultdict(list)
    pcb = box(0, 0, 0, W, D, TOP)
    pins = []
    for i, name in enumerate(PINS):
        x, y = -6.9, round((3.5-i)*2.54, 2)
        pins.append(dict(name=name, x=x, y=y))
        bore = cyl(x, y, -.1, .5, TOP+.2)
        pcb -= bore
        for z in (-.03, TOP):
            pad = box(x, y, z, 1.85, 1.85, .03) if i == 0 else cyl(x, y, z, .92, .03)
            g['gold'].append(pad-bore)
        label(g, name, -4.55, y, .90)
    for x, y in HOLES:
        bore = cyl(x, y, -.1, 1.6, TOP+.2)
        pcb -= bore
        for z in (-.03, TOP):
            g['gold'].append(cyl(x, y, z, 1.91, .03)-bore)
    g['pcb'].append(pcb)
    legend(g, 'GY-521', 7.24, 0, TOP, 1.08, 'ink')
    # MPU-6050, orientation dot and regulator.
    g['chip'].append(box(1, 0, TOP, 4, 4, .9))
    g['metal'].append(cyl(-.62, 1.62, TOP+.9, .16, .025))
    label(g, 'MPU', 1, .56, .69, TOP+.9)
    label(g, '6050', 1, -.56, .69, TOP+.9)
    g['chip'].append(box(.14, 8.27, TOP, 1.62, 2.98, 1.2))
    for sign in (-1, 1):
        for i in range(-1, 2):
            g['metal'].append(box(.14+sign*1.14, 8.27+i*.95, TOP, .66, .42, .24))
        for i in range(6):
            offset = (i-2.5)*.5
            g['metal'].extend([box(1+offset, sign*2.15, TOP, .25, .3, .1),
                               box(1+sign*2.15, offset, TOP, .3, .25, .1)])
    for x, y, material in [(-1.42, 5.86, 'chip'), (-1.42, 3.55, 'chip'), (2.18, 5.86, 'ceramic'),
                           (2.18, 3.55, 'ceramic'), (-1.4, -3.68, 'ceramic'), (2.4, -3.68, 'ceramic'),
                           (-1.4, -6.08, 'chip'), (2.4, -6.08, 'chip'), (-1.4, -8.65, 'led')]:
        g[material].append(box(x, y, TOP, 1.22, 1, .72))
        for dx in (-.83, .83):
            g['metal'].append(box(x+dx, y, TOP, .44, 1.04, .74))
    g['led'].append(box(5.1, 0, TOP, 1.75, 2.65, 1.67))
    for dy in (-1.67, 1.67):
        g['metal'].append(box(5.1, dy, TOP, 1.75, .69, .65))
    for y in (-3.81, -1.27, 1.27, 3.81):
        g['trace'].append(box(-3.7, y, -.015, 4.5, .2, .015))
    label(g, 'X', 3.8, -9.28, .82)
    label(g, 'Y', 2.8, -7.71, .82)
    g['ink'].extend([box(1.94, -9.28, TOP, 2.36, .12, .025), box(2.81, -9, TOP, .12, .67, .025)])
    text, (_, _, cz) = export(NAME, g, COLORS)
    (ROOT / (ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT / 'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facetName='Electronics', spec='21.2 × 16.4 × 3.3 mm · I²C',
        description='Measures acceleration and rotation on three axes each. Fix the board rigidly to the chassis to track tilt and turns. Leave space for an eight-pin header.',
        previewRotation=[8, 0, 6], source=SOURCE, credit='Deck2000 · Original geometry based on the Addicore GY-521',
        license='Mesh notes', changes='Estimated hole centers, bore sizes and component positions. Check your board before printing.',
        placement=dict(kind='pcb', bottom=round(-cz, 5), diameter=3.2, fastener='unthreaded',
                       holes=HOLES, pins=pins, pitch=2.54, pinHoleDiameter=1))
    register_chick(ID, entries[ID]['placement'])
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
