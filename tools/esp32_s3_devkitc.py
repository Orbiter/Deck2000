"""Generate the Espressif ESP32-S3-DevKitC-1 v1.1 reference with manifold3d 4.0.0."""
from collections import defaultdict
import json

from manifold3d import CrossSection, Manifold as Solid, OpType

from pcb import ROOT, box, cyl, export, legend

ID = 'electronics_esp32_s3_devkitc_1'
NAME = 'ESP32-S3-DevKitC-1'
SOURCE = 'https://dl.espressif.com/dl/schematics/esp_idf/DXF_ESP32-S3-DevKitC-1_V1.1_20220429.pdf'
# Board runs from X=0 to LENGTH, with USB at +X and J1 at -Y.
LENGTH, WIDTH, TOP = 62.74, 25.4, 1.6
PITCH, SPACING, BORE = 2.54, 22.86, 1.0
ROWS = ('3V3 3V3 RST 4 5 6 7 15 16 17 18 8 3 46 9 10 11 12 13 14 5V G',
        'G TX RX 1 2 42 41 40 39 38 37 36 35 0 45 48 47 21 20 19 G G')
# The last pin is dimensioned 8 mm from the USB edge.
PINS = [(name, LENGTH-8-(21-i)*PITCH, side*SPACING/2)
        for side, row in zip((-1, 1), ROWS) for i, name in enumerate(row.split())]
COLORS = dict(pcb='1e2531', module='313341', ink='edf1f4', metal='b8c2c9', shield='a5a9ac',
              mark='494e57', gold='e1b758', chip='15171b', ceramic='ae8762', red='ce3235',
              white='eeeada', lens='a9e3ed')


def rounded(x, y, z, w, d, h, r):
    section = CrossSection.square((w-2*r, d-2*r), center=True).offset(r, quality=24)
    return section.extrude(h).translate((x, y, z))


def headers(g):
    pcb = rounded(LENGTH/2, 0, 0, LENGTH, WIDTH, TOP, .5)
    bores = []
    for name, x, y in PINS:
        bore = cyl(x, y, -1, BORE/2, TOP+2)
        bores.append(bore)
        # Chamfered plastic spacers and square posts projecting below the PCB.
        spacer = CrossSection.square((1.84, 1.84), center=True).offset(.35, quality=8)
        post = box(x, y, -8.54, .64, .64, 8.54+TOP+1.1)
        g['chip'].append(spacer.extrude(2.54).translate((x, y, -2.54)) - post)
        g['gold'].append(post)
        solder = Solid.cylinder(.76, .86, .48, quality=16).translate((x, y, TOP))
        g['metal'].append(solder - post)
        legend(g, name, x+PITCH/2, y, TOP, .59, 'ink')
    g['pcb'].append(Solid.batch_boolean([pcb, *bores], OpType.Subtract))


def module(g):
    # WROOM-1 with integrated PCB antenna extending beyond the carrier.
    base = TOP+.1
    g['module'].append(box(6.45, 0, base, 25.5, 18, .8))
    for side in (-1, 1):
        for i in range(14):
            g['gold'].append(box(1.2+i*1.27, side*8.9, TOP, .85, 1.3, .1))
            g['metal'].append(box(1.2+i*1.27, side*9.18, base, .68, .36, .72))
    for i in range(12):
        y = (i-5.5)*1.27
        g['gold'].append(box(19, y, TOP, 1.3, .85, .1))
        g['metal'].append(box(19.38, y, base, .36, .68, .72))
    z = base+.8
    g['metal'].append(rounded(9.5, 0, z, 18.8, 16.8, .25, .6))
    g['shield'].append(rounded(9.5, 0, z+.25, 18.4, 16.4, 2.05, .5))
    legend(g, 'ESP32-S3', 7.7, 0, z+2.3, 1.45, 'mark')
    legend(g, 'WROOM-1', 10.1, 0, z+2.3, 1.08, 'mark')
    for y in (-7.8, 7.8):
        g['gold'].append(cyl(-.77, y, z, .24, .03))


def usb(g, y):
    # Micro-B shell with an open, chamfered mouth facing +X.
    def shell(w, h, length):
        half = w/2
        section = CrossSection([(-half+.8, 0), (half-.8, 0), (half, .8),
                                (half, h), (-half, h), (-half, .8)])
        return section.extrude(length).rotate((90, 0, 90))
    port = shell(7.6, 2.65, 5.85) - shell(7.1, 2.15, 5.4).translate((.5, 0, .25))
    g['metal'].append(port.translate((57.8, y, TOP)))
    g['chip'].append(box(60.7, y, TOP+1.35, 4.8, 4.6, .54))
    for i in range(-2, 3):
        g['gold'].append(box(61, y+i*.65, TOP+1.28, 4.2, .28, .07))
        g['metal'].append(box(57.15, y+i*.65, TOP, 1.3, .32, .25))


def components(g):
    for side, label, port in [(-1, 'BOOT', 'UART'), (1, 'RESET', 'USB')]:
        y = side*5.2
        usb(g, side*6.7)
        g['chip'].append(box(48.85, y, TOP, 3.2, 4, 1.35))
        g['metal'].append(box(48.85, y, TOP+1.35, 3.2, 4, .25))
        g['chip'].append(cyl(48.85, y, TOP+1.6, 1.13, .92))
        legend(g, label, 46, y, TOP, .8, 'ink')
        legend(g, port, 55.65, side*6.7, TOP, .85, 'ink')
        # Bridge IC leads and the two transistors.
        for i in range(-3, 4):
            g['metal'].append(box(42.7+side*2.35, .9+i*.5, TOP, .7, .23, .25))
            g['metal'].append(box(42.7+i*.5, .9+side*2.35, TOP, .23, .7, .25))
        ty = 2.45 + side*2.6
        g['chip'].append(box(33.7, ty, TOP, 1.5, 3, 1.1))
        for dx, dy in [(-1.25, 0), (1.25, -.95), (1.25, .95)]:
            g['metal'].append(box(33.7+dx, ty+dy, TOP, 1, .53, .42))
    g['chip'].append(box(42.7, .9, TOP, 4, 4, .9))
    g['mark'].append(cyl(41.2, 2.4, TOP+.9, .19, .03))
    g['chip'].append(box(26.4, .15, TOP, 6.5, 3.6, 1.8))
    g['metal'].append(box(26.4, 3.03, TOP, 3.6, 2.16, .45))
    for x in (24.1, 26.4, 28.7):
        g['metal'].append(box(x, -2.57, TOP, .86, 1.84, .45))
    g['white'].append(box(33.6, -5.2, TOP, 3.5, 3.5, 1.05))
    g['lens'].append(cyl(33.6, -5.2, TOP+1.05, 1.23, .14))
    g['red'].append(box(27.5, 6.4, TOP, 1.6, .9, .7))
    for x, y, count, dx, dy in [(23.7, -5.5, 5, 1.5, 0), (37, -4, 6, 0, 1.8),
                                (40.4, -5.5, 4, 1.5, 0), (42, 6, 2, 1.5, 0),
                                (48, 0, 2, 1.5, 0), (53.7, -2, 3, 1.5, 0)]:
        for i in range(count):
            px, py = x+i*dx, y+i*dy
            g['ceramic' if i%2 else 'chip'].append(box(px, py, TOP, .8, 1.05, .61))
            for offset in (-.7, .7):
                g['metal'].append(box(px, py+offset, TOP, .84, .35, .64))


def generate():
    groups = defaultdict(list)
    headers(groups)
    module(groups)
    components(groups)
    text, (cx, cy, cz) = export(NAME, groups, COLORS)
    (ROOT / (ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT / 'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='controllers', facetName='Controllers & Computers',
        spec='PCB 62.74 × 25.4 mm · 2 × 22 pins',
        description='Espressif v1.1 with ESP32-S3-WROOM-1, PCB antenna and two Micro-USB ports. '
                    'Header rows 22.86 mm apart on 2.54 mm pitch.',
        credit='Deck2000 · Original geometry based on Espressif Systems drawings',
        source=SOURCE, license='Mesh notes',
        changes='Estimated USB overhang, heights and component outlines. Allow space for plugs and the antenna.',
        placement=dict(kind='pcb', bottom=round(-cz, 5), holes=[], pins=[
            dict(name=label, x=round(x-cx, 5), y=round(y-cy, 5)) for label, x, y in PINS
        ], pitch=PITCH, rowSpacing=SPACING, pinHoleDiameter=BORE))
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
