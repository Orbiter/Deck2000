"""Generate half-size and full-size breadboard references with manifold3d 4.0.0."""
from collections import defaultdict
import json
from duo_layout import HEADER, MODEL, register as register_duo

from manifold3d import CrossSection, Manifold as Solid, OpType

from pcb import ROOT, box, export, legend

ID = 'electronics_mb102_breadboard'
NAME = 'MB-102 mini breadboard · 30 rows'
SOURCE = 'https://www.nznelectronics.co.nz/products/solderless-breadboard-400-point'
PITCH = 2.54
FULL = 'electronics_breadboard_830'
FULL_NAME = '830-point full-size breadboard · 63 rows'
COLORS = dict(backing='dedbd2', plastic='faf9f2', sockets='2e3036',
              ink='343b49', positive='e43650', negative='128bd0')


def label(g, text, x, y, height, color='ink'):
    strokes = defaultdict(list)
    legend(strokes, text, 0, 0, 8.975, height, color)
    g[color].extend(s.rotate((0, 0, -90)).translate((x, y, 0)) for s in strokes[color])


def headers(entries):
    # The socket interiors are solid in this reference. End each contact
    # just inside its socket mouth so the mated models can be checked.
    source = 'https://www.adafruit.com/product/392'
    for n in (8,20):
        key = f'electronics_header_1x{n}'
        name = f'1 × {n} straight pin header · 2.54 mm'
        g = defaultdict(list)
        for i in range(n):
            x = (i-(n-1)/2)*PITCH
            g['insulator'].append(box(x,0,0,2.5,2.5,HEADER)-box(x,0,-1,.64,.64,5))
            g['pin'].append(box(x,0,-.5,.64,.64,HEADER+3))
        text, _ = export(name,g,dict(insulator='272e39',pin='e6b452'))
        (ROOT/(key+'.obj')).write_text(text)
        entries[key] = dict(name=name,facet='connector',facetName='Connector',
            spec=f'{n} independent pins · 0.1 inch pitch',
            description='Straight breakaway strip for a breadboard. Solder the short ends to the PCB. Insert the long ends into separate numbered rows.',
            source=source,credit='Deck2000 · Original seated header geometry',
            licenseId='pin_header',license='Mesh notes',
            changes='Seated view with a 2.54 mm insulating body. Hidden tails stop inside the socket mouths. Check actual pin length and fit.',
            placement=dict(mountModels=[MODEL]))


def board(key, name, full=False):
    length, width, count = (165.1, 54.29, 63) if full else (82, 54, 30)
    extra = .68 if full else 0
    g = defaultdict(list)
    g['backing'].append(box(0, 0, -extra, width-.5, length-.5, .8+extra))
    # Each section has a dark recessed floor under the square socket mouths.
    mouth = Solid.batch_hull([box(0, 0, 8.52, .94, .94, .04),
                              box(0, 0, 8.975, 1.48, 1.48, .1)])
    punch = box(0, 0, 8, .94, .94, .55) + mouth
    points = set()

    def strip(x, width, holes, trench=False):
        profile = CrossSection.square((width-.9, length-.9), center=True).offset(.45, quality=12)
        body = profile.extrude(7.325).translate((x, 0, .8))
        cover = profile.extrude(.85).translate((x, 0, 8.125))
        if trench:
            groove = box(0, 0, 6, 2.35, length+1, 4)
            body -= groove
            cover -= groove
        g['plastic'].append(body)
        g['plastic'].append(cover - Solid.batch_boolean(
            [punch.translate((u, v, 0)) for u, v in holes], OpType.Add))
        g['sockets'].extend(box(u, v, 8.125, .98, .98, .02) for u, v in holes)
        points.update(holes)

    # E and F are three pitches apart across the center divider.
    columns = [(i-5.5)*PITCH for i in range(12) if i not in (5, 6)]
    rows = [((count-1)/2-i)*PITCH for i in range(count)]
    strip(0, 34.8, [(x, y) for x in columns for y in rows], trench=True)
    for x, letter in zip(columns, 'ABCDEFGHIJ'):
        for sign in (-1, 1):
            label(g, letter, x, sign*(length/2-1.65), 1.35)
    for x in (-16.12, 16.12):
        for number, y in enumerate(rows, 1):
            label(g, str(number), x, y, 1.07)

    # Each 25-hole rail segment has five clusters of five sockets.
    rail_rows = [(14-i)*PITCH for i in range(29) if i%6 != 5]
    centers = [-16*PITCH, 16*PITCH] if full else [0]
    for side in (-1, 1):
        cx = side*22.25
        strip(cx, width-44.5, [(cx+d, center+y) for d in (-PITCH/2, PITCH/2)
                              for center in centers for y in rail_rows])
        for sign, color, mark in [(-1, 'positive', '+'), (1, 'negative', '-')]:
            for center in centers:
                g[color].append(box(cx+sign*3.47, center, 8.975, .32, 72.5, .025))
            for end in (-1, 1):
                label(g, mark, cx+sign*2.35, end*(length/2-2.25), 2.25, color)

    assert len(points) == (830 if full else 400)
    obj, _ = export(name, g, COLORS)
    (ROOT/(key+'.obj')).write_text(obj, encoding='utf-8')


def generate():
    board(ID, NAME)
    board(FULL, FULL_NAME, full=True)
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='connector', facetName='Connector', spec='54 × 82 × 9 mm · 400 points',
        description='Half-size solderless breadboard with 30 numbered rows, 300 terminal holes and 100 power rail holes. The center channel separates the two banks for DIP chips.',
        previewRotation=[8, 0, 0], source=SOURCE,
        credit='Deck2000 · Original model of the 400-point MB-102 layout',
        license='Mesh notes',
        changes='Nominal 54 × 82 × 9 mm body. Check the actual board and any edge tabs before sizing a mount. Internal spring clips and interlocking tabs are omitted.')
    register_duo(ID, entries[ID].setdefault('placement', {}))
    entries[FULL] = dict(
        name=FULL_NAME, facet='connector', facetName='Connector',
        spec='54.29 × 165.1 × 9.68 mm · 830 points · 2.54 mm pitch',
        description='Full-size solderless breadboard with 63 numbered columns, 630 terminal sockets and 200 rail sockets. Each column has separate A–E and F–J clips. The four power rails split at the center. Check continuity on your board before use.',
        previewRotation=[8, 0, 0], source='https://www.sparkfun.com/breadboard-full-size-bare.html',
        credit='Deck2000 · Original geometry based on the full-size 830-point layout',
        license='Mesh notes',
        changes='Nominal body dimensions. Rail offsets and markings are illustrative. Side tabs, backing plate and internal spring contacts are omitted.',
        placement=dict(kind='pcb', bottom=-4.84, seat=[0, 0, -4.84], holes=[]))
    headers(entries)
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
