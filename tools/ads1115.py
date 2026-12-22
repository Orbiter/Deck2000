"""Generate the ten-pad ADS1115-M reference module with manifold3d."""
from collections import defaultdict
import json

from manifold3d import Manifold as Solid
from pcb import ROOT, box, cyl, export, legend, rounded

ID = 'electronics_ads1115'
NAME = 'ADS1115 ADC ultra-compact 16-precision ADC module'
SOURCE = 'https://www.hestore.eu/en/prod_getfile.php?id=16090#page=2'
TOP = 1.55
PINS = ['VDD', 'GND', 'SCL', 'SDA', 'ADDR', 'ALRT', 'A0', 'A1', 'A2', 'A3']
HOLES = [(-11.43, 6), (11.43, 6)]
COLORS = dict(pcb='054769', trace='126189', ink='eff5ef', tin='c0c6c8',
              chip='292d35', ferrite='464f56', ceramic='c5a77f', mark='85888a')


def label(g, text, x, y, height, z=TOP+.015, color='ink'):
    letters = defaultdict(list)
    legend(letters, text, 0, 0, z, height, color)
    g[color].extend(s.rotate((0, 0, -90)).translate((x, y, 0)) for s in letters[color])


def passive(g, x, y, body):
    horizontal = body == 'ceramic'
    def rect(dx, dy, z, w, d, h):
        if horizontal:
            return box(x+dy, y+dx, z, d, w, h)
        return box(x+dx, y+dy, z, w, d, h)
    g['ink'].append(rect(0, 0, TOP+.015, 2.04, 3.92, .025)
                    - rect(0, 0, TOP, 1.77, 3.62, .06))
    for sign in (-1, 1):
        g['tin'].append(rect(0, sign*1.14, TOP, 1.38, 1.05, .09))
        g['tin'].append(rect(0, sign*.98, TOP+.09, 1.22, .52, .56))
    g[body].append(rect(0, 0, TOP+.09, 1.2, 1.44, .54))
    if body == 'chip':
        legend(g, '103', x, y, TOP+.63, .45, 'ink')


def generate():
    g = defaultdict(list)
    pcb = rounded(0, 0, 0, 27.5, 17, TOP, 2.15)
    pins = []
    for i, name in enumerate(PINS):
        x, y = round((i-4.5)*2.54, 2), -6.7
        pins.append(dict(name=name, x=x, y=y))
        bore = cyl(x, y, -.1, .55, TOP+.2)
        pcb -= cyl(x, y, -.1, .60, TOP+.2)
        g['tin'].append(cyl(x, y, 0, .60, TOP)-bore)
        for z in (-.03, TOP):
            g['tin'].append(cyl(x, y, z, .97, .03)-bore)
        legend(g, name, x, -5.57+len(name)*.47, TOP+.015, .94, 'ink')
        # Muted solder-mask tracks and vias on both sides.
        end = [2.4, 2.4, 1.8, 1.8, -1.32, 1.8, .15, .55, .28, .10][i]
        g['trace'].append(box(x, (end-5.73)/2, TOP, .18, end+5.73, .015))
        g['trace'].append(box(x, -3.1, -.015, .19, 5.32, .015))
        g['tin'].append(cyl(x, -.44, -.02, .19, .02))
    for x, y in HOLES:
        bore = cyl(x, y, -.1, 1.5, TOP+.2)
        pcb -= bore
        for z in (-.03, TOP):
            g['ink'].append(cyl(x, y, z, 1.92, .03)-cyl(x, y, -.1, 1.68, TOP+.2))
    g['pcb'].append(pcb)
    label(g, '16BIT I2C ADC+PGA', 0, 7.12, 1.08)
    label(g, 'ADS1115', -2.13, 5.27, 1.12)
    for i, pin in enumerate(pins[:6]):
        passive(g, pin['x'], 1.68, 'ferrite' if i < 2 else 'chip')
    passive(g, -10.16, -1.35, 'ceramic')
    passive(g, 7.1, 3.89, 'ceramic')

    # VSSOP-10 body, molded pin-one dimple and bent leads at 0.5 mm pitch.
    x, y = 7.1, .92
    body = Solid.batch_hull([rounded(x, y, TOP+.09, 2.92, 3, .46, .10),
                             rounded(x, y, TOP+.865, 2.72, 2.80, .03, .11)])
    g['chip'].append(body-cyl(x-1, y+1, TOP+.83, .17, .1))
    for sign in (-1, 1):
        for i in range(-2, 3):
            v = y+i*.5
            g['tin'].append(box(x+sign*2.15, v, TOP, .85, .27, .11))
            g['tin'].append(box(x+sign*1.94, v, TOP+.10, .15, .22, .35))
            g['tin'].append(box(x+sign*1.69, v, TOP+.38, .58, .22, .14))
    label(g, 'TI', x, y+.55, .47, TOP+.895, 'mark')
    label(g, '1115', x, y-.34, .52, TOP+.895, 'mark')
    for u, v in [(-8.1, 4.12), (-1.27, 4.12), (-1.27, -1.32), (3.45, 3.18),
                 (11.4, 2.62), (11.4, 1.4), (12.6, -2.6), (-13, 3.2)]:
        g['trace'].append(cyl(u, v, TOP, .35, .018))
        g['pcb'].append(cyl(u, v, TOP+.018, .15, .01))

    text, (_, _, cz) = export(NAME, g, COLORS)
    (ROOT / (ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT / 'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facetName='Sensors', spec='16-bit · 4 channels · I²C · 8–860 SPS · 27.5 × 17 × 2.5 mm',
        description='ADS1115 analog-to-digital converter with programmable gain. Read four single-ended inputs or two differential pairs over I²C.',
        previewRotation=[-10, 0, 34], source=SOURCE,
        credit='Deck2000 · Original geometry based on the supplied photo and HESTORE ADS1115-M drawing',
        license='Mesh notes', changes='Bare pads as pictured. Pad bores, traces, component details and silkscreen are approximate. Check spacing on your revision.',
        placement=dict(kind='pcb', bottom=round(-cz, 5), diameter=3, fastener='unthreaded',
                       holes=HOLES, pins=pins, pitch=2.54, pinHoleDiameter=1.1))
    path.write_text(json.dumps(entries, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
