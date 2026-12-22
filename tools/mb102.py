"""Generate the 30-row MB-102 breadboard reference with manifold3d 4.0.0."""
from collections import defaultdict
import json

from manifold3d import CrossSection, Manifold as Solid, OpType

from pcb import ROOT, box, export, legend

ID = 'electronics_mb102_breadboard'
NAME = 'MB-102 mini breadboard · 30 rows'
SOURCE = 'https://www.nznelectronics.co.nz/products/solderless-breadboard-400-point'
PITCH = 2.54
COLORS = dict(backing='dedbd2', plastic='faf9f2', sockets='2e3036',
              ink='343b49', positive='e43650', negative='128bd0')


def label(g, text, x, y, height, color='ink'):
    strokes = defaultdict(list)
    legend(strokes, text, 0, 0, 8.975, height, color)
    g[color].extend(s.rotate((0, 0, -90)).translate((x, y, 0)) for s in strokes[color])


def generate():
    g = defaultdict(list)
    g['backing'].append(box(0, 0, 0, 53.5, 81.5, .8))
    # Each section has a dark recessed floor under the square socket mouths.
    mouth = Solid.batch_hull([box(0, 0, 8.52, .94, .94, .04),
                              box(0, 0, 8.975, 1.48, 1.48, .1)])
    punch = box(0, 0, 8, .94, .94, .55) + mouth
    points = set()

    def strip(x, width, holes, trench=False):
        profile = CrossSection.square((width-.9, 81.1), center=True).offset(.45, quality=12)
        body = profile.extrude(7.325).translate((x, 0, .8))
        cover = profile.extrude(.85).translate((x, 0, 8.125))
        if trench:
            groove = box(0, 0, 6, 2.35, 83, 4)
            body -= groove
            cover -= groove
        g['plastic'].append(body)
        g['plastic'].append(cover - Solid.batch_boolean(
            [punch.translate((u, v, 0)) for u, v in holes], OpType.Add))
        g['sockets'].extend(box(u, v, 8.125, .98, .98, .02) for u, v in holes)
        points.update(holes)

    # E and F are three pitches apart across the center divider.
    columns = [(i-5.5)*PITCH for i in range(12) if i not in (5, 6)]
    rows = [(14.5-i)*PITCH for i in range(30)]
    strip(0, 34.8, [(x, y) for x in columns for y in rows], trench=True)
    for x, letter in zip(columns, 'ABCDEFGHIJ'):
        for sign in (-1, 1):
            label(g, letter, x, sign*39.35, 1.35)
    for x in (-16.12, 16.12):
        for number, y in enumerate(rows, 1):
            label(g, str(number), x, y, 1.07)

    # Four columns of five clusters, with one skipped position between clusters.
    rail_rows = [(14-i)*PITCH for i in range(29) if i%6 != 5]
    for side in (-1, 1):
        cx = side*22.25
        strip(cx, 9.5, [(cx+d, y) for d in (-PITCH/2, PITCH/2) for y in rail_rows])
        for sign, color, mark in [(-1, 'positive', '+'), (1, 'negative', '-')]:
            g[color].append(box(cx+sign*3.47, 0, 8.975, .32, 72.5, .025))
            for end in (-1, 1):
                label(g, mark, cx+sign*2.35, end*38.75, 2.25, color)

    assert len(points) == 400
    obj, _ = export(NAME, g, COLORS)
    (ROOT/(ID+'.obj')).write_text(obj, encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='connector', facetName='Connector', spec='54 × 82 × 9 mm · 400 points',
        description='Half-size solderless breadboard with 30 numbered rows, 300 terminal holes and 100 power rail holes. The center channel separates the two banks for DIP chips.',
        previewRotation=[8, 0, 0], source=SOURCE,
        credit='Deck2000 · Original model of the 400-point MB-102 layout',
        license='Mesh notes',
        changes='Nominal 54 × 82 × 9 mm body. Check the actual board and any edge tabs before sizing a mount. Internal spring clips and interlocking tabs are omitted.')
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
