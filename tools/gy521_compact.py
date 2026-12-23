"""Generate the 20.2 × 15.4 mm GY-521, ASIN B0CLS2JY43, without headers."""
from collections import defaultdict
import json

from manifold3d import Manifold as Solid
from chick_layout import register as register_chick
from duo_layout import register as register_duo
from pcb import ROOT, box, cyl, export, legend, rounded

ID = 'electronics_mpu6050_gy521_compact'
NAME = 'GY-521 MPU-6050 Gyroscope'
SOURCE = 'https://www.amazon.de/dp/B0CLS2JY43'
PINS = ['VCC', 'GND', 'SCL', 'SDA', 'XDA', 'XCL', 'AD0', 'INT']
TOP = 1.55
HOLES = [(x, -5.15) for x in (-7.62, 7.62)]
COLORS = dict(pcb='103c74', trace='1166a4', ink='f5f8ee', chip='303238', mark='898b86',
              metal='c4c6bf', gold='efc553', ceramic='bea474', led='d9f5ae', via='132640')


def label(g, text, x, y, angle, height, z=TOP+.018, color='ink', back=False):
    strokes = defaultdict(list)
    legend(strokes, text, 0, 0, 0, height, color)
    for s in strokes[color]:
        s = s.rotate((0, 0, angle))
        if back:
            s = s.rotate((0, 180, 0))
        g[color].append(s.translate((x, y, -.018 if back else z)))


def tracks(g):
    def trace(points, back=False):
        nodes = [box(x, y, -.014 if back else TOP, .25, .25, .014) for x, y in points]
        for a,b in zip(nodes, nodes[1:]):
            g['trace'].append(Solid.batch_hull([a,b]))
    for x, end in [(-6.35, -5.18), (-3.81, -2.13), (1.27, 2.85), (3.81, 5.13)]:
        trace([(x, 5.94), (end, 5.94-end+x), (end, 1.76)])
    trace([(-8.89, 5.94), (-8.89, .78), (-7.5, -.61)])
    trace([(-6.87, .75), (-5.18, -.94), (-5.18, -3.58)])
    trace([(-5.18, -3.58), (-5.18, -4.01), (-4.2, -4.99), (-1.71, -4.99)])
    trace([(7.44, 2.87), (7.44, 4), (8.89, 5.45), (8.89, 5.94)])
    for sign in (-1, 1):
        trace([(sign*2.35, -.7), (sign*3.1, -1.45), (sign*4.32, -1.45)])
        trace([(sign*1.27, 5.94), (sign*1.27, 1.2), (sign*2.3, .17), (sign*2.3, -1.6)], True)
        trace([(sign*3.81, 5.94), (sign*3.81, 3.25), (sign*4.84, 2.22)], True)
        trace([(sign*8.89, 5.94), (sign*8.89, -2.21), (sign*6.83, -2.21),
               (sign*5.81, -3.23), (sign*5.81, -5.11), (sign*4.8, -6.12)], True)
    for x,y in [(-5.18, 3.8), (-3, 3.67), (-7.5, -.61), (-4.84, 2.22), (-2.3, -1.6),
                (-2.3, -2.64), (2.3, -1.6), (2.12, 2.85), (5.13, 3.8), (6.34, -.08),
                (4.84, 2.22), (7.44, 5.18), (6.34, -1.36), (8.65, -1.16), (4.8, -6.12)]:
        for z in (TOP, -.035):
            g['metal'].append(cyl(x, y, z, .24, .035)-cyl(x, y, z-.01, .17, .06))
            g['via'].append(cyl(x, y, z, .17, .035))


def components(g):
    # 4 mm QFN-24, six contacts per edge at 0.5 mm pitch.
    body = rounded(0, 0, TOP+.09, 4, 4, .81, .1)
    g['chip'].append(body-cyl(1.59, 1.59, TOP+.85, .17, .1))
    label(g, 'MPU-6050', 0, 0, 180, .39, TOP+.9, 'mark')
    for sign in (-1, 1):
        for i in range(6):
            t = (i-2.5)*.5
            g['metal'].extend([box(t, sign*2.08, TOP, .24, .59, .15),
                               box(sign*2.08, t, TOP, .59, .24, .15)])
    g['chip'].append(rounded(8.43, 1.1, TOP+.08, 2.95, 1.6, 1.02, .08))
    for sign in (-1, 1):
        for x in ([-.95,0,.95] if sign>0 else [-.95,.95]):
            g['metal'].append(box(8.43+x, 1.1+sign*1.13, TOP, .37, .88, .37))
    for x,y,code in [(-6.85, 1.76, 'LED'), (-5.18, 1.76, '472'), (-3.8, 1.76, ''),
                     (-5.18, -1.86, '102'), (-3.8, -1.86, ''), (3.78, 1.76, '222'),
                     (5.13, 1.76, '222'), (6.49, 1.76, ''), (3.78, -1.86, ''),
                     (5.13, -1.86, ''), (8.52, -2.32, '')]:
        def part(dy, w, d, h):
            if x>8:
                return box(x+dy, y, TOP, d, w, h)
            return box(x, y+dy, TOP, w, d, h)
        g['led' if code=='LED' else 'chip' if code else 'ceramic'].append(part(0,.87,1.22,.58))
        for sign in (-1,1):
            g['metal'].extend([part(sign*.82,.92,.44,.61),part(sign*.9,1,.65,.1)])
        if code and code!='LED':
            legend(g, code, x, y, TOP+.58, .36, 'ink')
    g['chip'].append(rounded(0, -4.94, TOP, 3.34, 1.57, 1.55, .12))
    for dx in (-1.87, 1.87):
        g['metal'].append(box(dx, -4.94, TOP, .65, 1.56, .74))
    g['ink'].append(box(-1.22, -4.94, TOP+1.55, .27, 1.12, .025))
    label(g, 'A106', .21, -4.94, -90, .56, TOP+1.55)
    label(g, 'GY-521', 0, -6.76, -90, .98)
    label(g, 'MPU-6050', 0, -2.1, -90, 1.25, back=True)
    # Printed axis indicators in the component-side view.
    for angle, x, y, name in [(0, -8.67, .81, 'X'), (90, -8.67, -2.04, 'Y')]:
        for a,b in [((0,1.26),(0,-1.15)), ((-.43,-.72),(0,-1.15)), ((.43,-.72),(0,-1.15))]:
            stroke = Solid.batch_hull([cyl(u,v,TOP+.018,.11,.025) for u,v in [a,b]])
            g['ink'].append(stroke.rotate((0,0,angle)).translate((x,y,0)))
        label(g, name, x-.79 if angle==0 else x+1.37, y-1.42 if angle==0 else y-.64, -90, .64)


def generate():
    g = defaultdict(list)
    pcb = box(0, 0, 0, 20.2, 15.4, TOP)
    pins = []
    # The long edge faces +Y, VCC at the right, matching the dimensioned view.
    for i, name in enumerate(PINS):
        x, y = round((3.5-i)*2.54, 2), 6.72
        pins.append(dict(name=name, x=x, y=y))
        bore = cyl(x, y, -.1, .53, TOP+.2)
        pcb -= cyl(x, y, -.1, .58, TOP+.2)
        g['gold'].append(cyl(x, y, 0, .58, TOP)-bore)
        for z in (-.03, TOP):
            g['gold'].append(cyl(x, y, z, .89, .03)-bore)
        label(g, name, x, 4.41, 180, .85)
        label(g, name, x, 4.41, 180, .85, back=True)
    for x, y in HOLES:
        pcb -= cyl(x, y, -.1, 1.6, TOP+.2)
    g['pcb'].append(pcb)
    tracks(g)
    components(g)
    text, (_, _, cz) = export(NAME, g, COLORS)
    (ROOT / (ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT / 'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facetName='Sensors', spec='20.2 × 15.4 mm PCB · I²C · 0x68 / 0x69',
        description='Compact GY-521 with an MPU6050 three-axis gyroscope and three-axis accelerometer. Eight bare solder pads on 2.54 mm pitch. Two mounting holes on 15.24 mm centers.',
        previewRotation=[8, 0, 20], source=SOURCE,
        credit='Deck2000 · Original geometry based on the supplied B0CLS2JY43 photographs',
        license='Mesh notes', changes='Board outline from the dimensioned photo. Hole centers, bores, stack height and component positions are estimates. No header fitted.',
        placement=dict(kind='pcb', bottom=round(-cz, 5), diameter=3.2, fastener='unthreaded',
                       holes=HOLES, pins=pins, pitch=2.54, pinHoleDiameter=1.06))
    register_chick(ID, entries[ID]['placement'])
    register_duo(ID, entries[ID]['placement'])
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
