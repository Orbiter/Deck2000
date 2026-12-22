"""Generate the HC-SR501 PIR board with a segmented lens (manifold3d and NumPy)."""
from collections import defaultdict
import json
from math import cos, radians, sin, tau

import numpy as np
from manifold3d import Manifold as Solid
from pcb import ROOT, box, cyl, export, header_pin, legend, rounded

ID = 'electronics_hc_sr501'
NAME = 'HC-SR501 PIR Sensor Motion Detection'
SOURCE = 'https://www.rasppishop.de/PIR-Infrarot-Bewegungssensor-PIR-Sensor-HC-SR501'
TOP = 1.5
HOLES = [(-14, 0), (14, 0)]
COLORS = dict(pcb='117548', trace='21885b', ink='f6f5e4', black='24272b', sleeve='353a43', tin='c0c7ca',
              metal='bcc3c5', gold='d1ac58', header='20232a', ceramic='bc995f',
              trim='f08b28', slot='a34919', jumper='eec23a', base='e5eeea', rim='c2d4d7',
              seam='a4b9bf', ice='d6e4e6', frost='e3ebeb', pearl='dce7e7')


def label(g, text, x, y, h, z=0, color='ink'):
    letters = defaultdict(list)
    legend(letters, text, 0, 0, z, h, color)
    g[color].extend(s.rotate((0, 0, -90)).translate((x, y, 0)) for s in letters[color])


def lens(g):
    g['base'].append(rounded(0, 0, TOP, 23.8, 23.65, 1.12, .96)
                     - box(0, -9.98, TOP, 7.3, 2.1, .88))
    g['rim'].append(rounded(0, 0, TOP+1.12, 23.36, 23.36, .34, 1.08))
    g['base'].append(rounded(0, 0, TOP+1.46, 23.48, 23.48, .54, 1.26))
    center = (0, 0, TOP+2.66)
    g['base'].append(cyl(0, 0, TOP+2, 11.5, .66))
    g['seam'].append(Solid.sphere(11.25, quality=80).trim_by_plane((0, 0, 1), 0).translate(center))

    # Bisect neighboring lens axes on the hemisphere. Each cell has a shallow
    # convex face and bevel, with a narrow strip of the diffuser between cells.
    axes = []
    for angle, count, offset in [(0, 1, 0), (24, 6, 0), (48, 12, .5), (72, 16, 0), (94, 18, .5)]:
        t = radians(angle)
        for i in range(count):
            a = tau*(i+offset)/count
            axes.append(np.array([sin(t)*cos(a), sin(t)*sin(a), cos(t)]))
    for index, n in enumerate(axes):
        u = np.cross(n, [1, 0, 0])
        u /= np.linalg.norm(u)
        v = np.cross(n, u)
        poly = [n+sx*u+sy*v for sx, sy in [(-1,-1), (1,-1), (1,1), (-1,1)]]
        for other in axes:
            if other is n or n@other < .65:
                continue
            normal = n-other
            clipped = []
            for p, q in zip(poly, poly[1:]+poly[:1]):
                a, b = p@normal, q@normal
                if a >= 0:
                    clipped.append(p)
                if (a >= 0) != (b >= 0):
                    clipped.append(p+(q-p)*a/(a-b))
            poly = clipped
        points = [11.5*n]
        for p, q in zip(poly, poly[1:]+poly[:1]):
            for edge in (p, (p+q)/2):
                for f, r in [(.98, 11.14), (.98, 11.36), (.93, 11.42), (.60, 11.46)]:
                    a = n+f*(edge-n)
                    points.append(a*(r/np.linalg.norm(a)))
        facet = Solid.hull_points(np.array(points)).trim_by_plane((0, 0, 1), 0)
        g[('pearl', 'ice', 'frost')[index % 3]].append(facet.translate(center))


def trimmer(g, x, name):
    y = 8.44
    for dx, dy in [(-2, 1.5), (2, 1.5), (0, -2.35)]:
        g['tin'].append(box(x+dx, y+dy, 0, .68, 1.44, 1.59))
    g['base'].append(rounded(x, y, 1.32, 6.7, 5.94, 2.26, .4))
    g['tin'].append(cyl(x, y, 3.58, 2.72, .24))
    cross = box(x, y, 4.65, .71, 3.85, 1.4)+box(x, y, 4.65, 3.85, .71, 1.4)
    g['slot'].append(cyl(x, y, 3.82, 2.24, .83))
    g['trim'].append(cyl(x, y, 3.82, 2.8, 2.06)-cross)
    label(g, name, x, 4.57, .96)


def underside(g):
    # Viewed from the rear with the header along the bottom edge.
    for x, name in [(-6.48, 'T'), (2.12, 'S')]:
        trimmer(g, x, name)
    for i, name in enumerate(['VCC', 'OUT', 'GND']):
        label(g, name, (i-1)*3.23, -7.52, .72)
    for i in range(3):
        y = 5.34+i*2.54
        g['header'].append(box(9.33, y, 0, 2.54, 2.5, 2.36))
        g['gold'].append(box(9.33, y, 2.36, .64, .64, 5.82))
    cover = rounded(9.33, 9.15, 2.36, 2.73, 5.15, 6.02, .25)
    for y in (7.88, 10.42):
        cover -= box(9.33, y, 2.4, 1.27, 1.27, 6.2)
    g['jumper'].append(cover)
    for y, name in [(10.42, 'H'), (5.34, 'L')]:
        label(g, name, 7.07, y, .97)

    # BISS0001 package and sixteen gull-wing leads.
    x, y = 6.36, -1.42
    for side in (-1, 1):
        for i in range(8):
            v = y+(i-3.5)*1.27
            g['tin'].append(box(x+side*2.83, v, 0, .97, .44, .17))
            g['tin'].append(box(x+side*2.45, v, .12, .19, .40, .78))
            g['tin'].append(box(x+side*2.17, v, .79, .64, .4, .18))
    g['black'].append(rounded(x, y, .20, 3.95, 9.93, 1.43, .23))
    g['tin'].append(cyl(x-1.37, y+4.4, 1.63, .19, .023))
    legend(g, 'BISS0001', x, y, 1.63, .88, 'tin')
    for x, y in [(-13.42, 8.95), (-13.42, -8.95), (13.42, -8.95), (13.42, 8.95)]:
        for dy in (-.96, .96):
            g['tin'].append(cyl(x, y+dy, 0, .33, .71))
        g['black'].append(cyl(x, y, .68, 2.03, 1.03))
        g['black'].append(cyl(x, y, 1.71, 1.88, .37))
        g['sleeve'].append(cyl(x, y, 2.08, 2.03, 6.86))
        g['tin'].append(cyl(x, y, 8.94, 1.78, .035))
        for angle in (-45, 45):
            g['black'].append(box(0, 0, 8.975, .12, 2.58, .025).rotate((0, 0, angle)).translate((x, y, 0)))
    for i, x in enumerate([-10.9, -7.68, -4.46, -1.24, 1.14, 11.35]):
        for j in range(6):
            if (i == 4 and j % 2) or (i == 5 and j == 5):
                continue
            y = 3.17-j*1.83
            g['tin'].append(box(x, y, 0, 2.13, .94, .36))
            g['ceramic' if (i+j)%3 == 0 else 'black'].append(box(x, y, .27, 1.25, .92, .32))
    label(g, 'HC-SR501', -8.66, -8.17, .76)
    for x in (-7.68, -4.46, -1.24):
        g['trace'].append(box(x, -.75, 0, .18, 11.8, .014))


def generate():
    g, rear = defaultdict(list), defaultdict(list)
    pcb = box(0, 0, 0, 32.34, 24.03, TOP)
    for x, y in HOLES:
        drill = cyl(x, y, -.1, 1, TOP+.2)
        pcb -= drill
        for z in (-.026, TOP):
            g['tin'].append(cyl(x, y, z, 1.24, .026)-drill)
    pins = []
    for i, name in enumerate(['VCC', 'OUT', 'GND']):
        x, y = (1-i)*2.54, -9.98
        pcb -= cyl(x, y, -.1, .52, TOP+.2)
        header_pin(g, x, y, TOP)
        pins.append(dict(name=name, x=x, y=y))
    for x in (-13.42, 13.42):
        for y in (-8.95, 8.95):
            for dy in (-.96, .96):
                g['tin'].append(Solid.sphere(.68, quality=16).scale((1,1,.74)).translate((x,y+dy,TOP)))
    g['pcb'].append(pcb)
    lens(g)
    underside(rear)
    for key, parts in rear.items():
        g[key].extend(s.rotate((0, 180, 0)) for s in parts)
    text, (_, _, cz) = export(NAME, g, COLORS)
    (ROOT / (ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT / 'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facetName='Sensors', spec='PIR · 3.3 V OUT · Ø23 mm lens · 32.34 × 24.03 × 24.66 mm',
        description='Passive infrared motion sensor. Keep the faceted lens exposed and leave clearance behind the PCB for the header, delay and sensitivity controls.',
        previewRotation=[-21, 0, -12], source=SOURCE,
        credit='Deck2000 · Original procedural geometry based on the supplied photo and RasppiShop dimensions',
        license='Mesh notes', changes='Lens facets, underside layout, PCB thickness and header position are illustrative. Verify fit and polarity on your revision.',
        placement=dict(kind='pcb', bottom=round(-cz, 5), diameter=2, fastener='unthreaded',
                       holes=HOLES, pins=pins, pitch=2.54))
    path.write_text(json.dumps(entries, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
