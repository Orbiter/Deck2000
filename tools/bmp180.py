"""Generate the five-pad GY-68 barometer without its loose header (manifold3d 4.0.0)."""
from collections import defaultdict
import json

from manifold3d import CrossSection
from pcb import ROOT, box, cyl, export, legend

ID = 'electronics_bmp180_gy68'
NAME = 'BMP180 · GY-68 barometric pressure sensor'
SOURCE = 'https://www.addicore.com/products/bmp180-digital-barometric-pressure-temperature-altitude-sensor'
TOP = 1.5
HOLES = [(-4.5, -5), (4.5, -5)]
PINS = ['VCC', 'GND', 'SCL', 'SDA', '3.3']
COLORS = dict(pcb='064572', trace='135989', tin='bfccd4', ink='f4f6ef',
              chip='22232a', ceramic='bc9461', rim='e3ddd1', lid='817771', port='141820')


def rounded(x, y, z, w, d, h, r):
    section = CrossSection.square((w-2*r, d-2*r), center=True).offset(r, quality=24)
    return section.extrude(h).translate((x, y, z))


def label(g, text, x, y, z, height, color='ink'):
    letters = defaultdict(list)
    legend(letters, text, 0, 0, z, height, color)
    g[color].extend(s.rotate((0, 0, -90)).translate((x, y, 0)) for s in letters[color])


def outline(g, x, y, w, d):
    g['ink'].append(box(x, y, TOP, w, d, .025)-box(x, y, TOP-.01, w-.26, d-.26, .05))


def generate():
    g = defaultdict(list)
    pcb = rounded(0, 0, 0, 13.5, 15, TOP, .25)
    pins = []
    # Component side of the reference board, five solder pads on the +Y edge.
    outline(g, 0, 5.86, 13.04, 2.82)
    for i, name in enumerate(PINS):
        x, y = (i-2)*2.54, 5.86
        pins.append(dict(name=name, x=x, y=y))
        bore = cyl(x, y, -.1, .55, TOP+.2)
        pcb -= bore
        for z in (-.03, TOP):
            g['tin'].append(cyl(x, y, z, .86, .03)-bore)
        if name == '3.3':
            for dy in (-.77, .77):
                legend(g, '3', x, 3.08+dy, TOP, .94, 'ink')
            g['ink'].append(cyl(x+.42, 3.08, TOP, .105, .025))
        else:
            legend(g, name, x, 3.08, TOP, .84, 'ink')
        g['trace'].append(box(x, 3.34, -.015, .18, 3.36, .015))
        g['tin'].append(cyl(x, 1.66, -.02, .19, .02))
    for x, y in HOLES:
        bore = cyl(x, y, -.1, 1.7, TOP+.2)
        pcb -= bore
        for z in (-.03, TOP):
            g['tin'].append(cyl(x, y, z, 1.84, .03)-bore)
    g['pcb'].append(pcb)

    # Regulator with three leads on the left and two on the right.
    g['chip'].append(box(-2.66, .05, TOP, 1.62, 2.98, 1.07))
    for side in (-1, 1):
        for y in (-.95, 0, .95):
            if side == 1 and y == 0:
                continue
            g['tin'].append(box(-2.66+side*1.21, y+.05, TOP, .8, .4, .26))
    g['tin'].append(cyl(-3.17, .99, TOP+1.07, .11, .018))
    # Three capacitors and the two 4.7 kΩ bus pull-ups.
    for x, ref in [(-5.4, 'C1'), (.36, 'C2'), (2.03, 'C3'), (3.7, 'R2'), (5.37, 'R1')]:
        resistor = ref.startswith('R')
        outline(g, x, .05, 1.66, 3.14)
        g['chip' if resistor else 'ceramic'].append(box(x, .05, TOP, .94, 1.38, .62))
        for dy in (-.98, .98):
            g['tin'].append(box(x, dy+.05, TOP, .98, .58, .64))
        if resistor:
            legend(g, '472', x, .05, TOP+.62, .45, 'ink')
        if ref != 'C1':
            label(g, ref, x, -1.99, TOP, .59)

    # Metal sensor package. Rotate the port location to match the supplied photo.
    y = -5
    outline(g, 0, y, 4.54, 4.48)
    g['chip'].append(rounded(0, y, TOP, 3.6, 3.8, .24, .26))
    port = cyl(.95, y-.7, TOP+.23, .25, .92)
    g['rim'].append(rounded(0, y, TOP+.24, 3.6, 3.8, .55, .4)-port)
    g['lid'].append(rounded(0, y, TOP+.79, 3.12, 3.32, .14, .44)-port)
    g['port'].append(cyl(.95, y-.7, TOP+.24, .25, .6))
    label(g, '1244', -.15, y+.89, TOP+.93, .57, 'rim')
    label(g, 'U429', -.15, y+.06, TOP+.93, .57, 'rim')
    label(g, '020', -.46, y-.79, TOP+.93, .57, 'rim')

    text, (_, _, cz) = export(NAME, g, COLORS)
    (ROOT / (ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT / 'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facetName='Sensors', spec='13.5 × 15 × 2.6 mm · I²C · 300–1100 hPa',
        description='Measures atmospheric pressure and temperature. Leave the small vent in the metal cap open to the surrounding air. Keep it away from heat and direct airflow.',
        previewRotation=[-10, 0, 0], source=SOURCE,
        credit='Deck2000 · Original geometry based on a GY-68 reference photo and Addicore BMP180 dimensions',
        license='Mesh notes', changes='Loose header omitted. Mounting hole size and spacing, pin bores, board thickness and component locations are estimates. Check fit on your board.',
        placement=dict(kind='pcb', bottom=round(-cz, 5), diameter=3.4, fastener='unthreaded',
                       holes=HOLES, pins=pins, pitch=2.54, pinHoleDiameter=1.1))
    path.write_text(json.dumps(entries, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
