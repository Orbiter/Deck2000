"""Generate the Joy-IT SBC-OLED01 display helper with manifold3d 4.0.0."""
from collections import defaultdict
import json

from manifold3d import Manifold as Solid, OpType

from pcb import ROOT, box, cyl, export, legend

ID = 'display_ssd1306_096'
NAME = 'SSD1306 OLED · 0.96″'
SOURCE = 'https://www.joy-it.net/files/files/Produkte/SBC-OLED01/SBC-OLED01_Datasheet_2022-01-06.pdf'
# Drawing dimensions take precedence over the rounded product table.
# The left column is 2 mm in from the left edge. Center the rows vertically.
HOLES = [(x, y) for y in (-11.85, 11.85) for x in (-11.7, 12)]
PINS = [('GND', -3.81), ('VCC', -1.27), ('SCL', 1.27), ('SDA', 3.81)]
TOP, PIN_Y = 1.2, 12.35
COLORS = dict(pcb='12558c', silver='c4cbd0', ink='f1f3eb', header='20222b',
              gold='e1b354', frame='596374', glass='12141b', screen='081928',
              pixel='15cfff', flex='df851a', ceramic='af876b')


def carrier(g):
    pcb = box(0, 0, 0, 27.4, 27.8, TOP) - box(0, -13.9, -1, 17.2, 4.4, 4)
    for x, y in HOLES:
        bore = cyl(x, y, -1, .95, 4)
        pcb -= bore
        for z in (-.03, TOP):
            g['silver'].append(cyl(x, y, z, 1.55, .03) - bore)
    for name, x in PINS:
        pcb -= cyl(x, PIN_Y, -1, .5, 4)
        g['header'].append(box(x, PIN_Y, -2.5, 2.54, 2.54, 2.5) -
                           box(x, PIN_Y, -3, .64, .64, 4))
        g['gold'].append(box(x, PIN_Y, -8, .64, .64, 10.1))
        joint = Solid.cylinder(.65, .83, .5, quality=24).translate((x, PIN_Y, TOP))
        g['silver'].append(joint - box(x, PIN_Y, 0, .64, .64, 3))
        letters = defaultdict(list)
        legend(letters, name, 0, 0, TOP, .7, 'ink')
        g['ink'].extend(s.rotate((0, 0, -90)).translate((x, 11.02, 0)) for s in letters['ink'])
    g['pcb'].append(pcb)
    # Representative surface-mount passives on the back of the carrier.
    for i, x in enumerate((-8, -5.7, -3.4, -1.1, 1.2, 3.5, 5.8, 8.1)):
        g['ceramic' if i < 5 else 'header'].append(box(x, 5, -.6, 1, 1.3, .6))
        for y in (4.15, 5.85):
            g['silver'].append(box(x, y, -.63, 1.04, .4, .63))


def panel(g):
    g['frame'].append(box(0, -.1, TOP, 25.8, 20, .5))
    g['glass'].append(box(0, -.1, 1.7, 25.6, 20, .6))
    g['glass'].append(box(0, 2.4, 2.3, 25.6, 15, .8))
    g['screen'].append(box(0, 2.4, 3.1, 21.74, 10.86, .075))
    # Return the ribbon through the recess to the underside.
    g['flex'].append(box(0, -9.5, 2.3, 13, 7.6, .18) +
                     box(0, -13.21, -.18, 13, .18, 2.48) +
                     box(0, -11.15, -.18, 13, 3.94, .18))
    g['header'].append(box(0, -9.3, 2.48, 11.8, 7.2, .14))
    for i in range(24):
        g['gold'].append(box((i-11.5)*.5, -8.7, -.21, .29, 1.7, .03))

    # Original monochrome sample screen, drawn as shallow geometry.
    z = 3.175
    for i in range(4):
        h = .5 + i*.45
        g['pixel'].append(box(-9+i*.95, 4.6+h/2, z, .6, h, .025))
    battery = box(7.2, 5.6, z, 4.2, 2, .025) - box(7.2, 5.6, 3, 3.6, 1.4, .4)
    g['pixel'].extend([battery, box(9.55, 5.6, z, .5, .9, .025),
                       box(6.75, 5.6, z, 2.3, .9, .025)])
    curve = [(-9.5, .3), (-6, .3), (-4.8, 1.6), (-3.5, .3), (-2, .3), (-1, -1.4),
             (.3, 4.4), (1.7, -1.6), (3, .3), (4.6, .3), (6.2, 1.8), (7.8, .3), (9.5, .3)]
    segments = [Solid.batch_hull([cyl(*p, z, .21, .025) for p in (a, b)])
                for a, b in zip(curve, curve[1:])]
    g['pixel'].append(Solid.batch_boolean(segments, OpType.Add))


def generate():
    groups = defaultdict(list)
    carrier(groups)
    panel(groups)
    text, (cx, cy, cz) = export(NAME, groups, COLORS)
    assert abs(cx)+abs(cy) < 1e-6
    (ROOT / (ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT / 'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='displays', facetName='Displays', previewRotation=[16, 0, 12],
        spec='27.4 × 27.8 × 11.2 mm · 128 × 64 px',
        description='Joy-IT SBC-OLED01 with a four-pin I²C header on 2.54 mm pitch. '
                    'Four Ø1.9 mm holes on a 23.7 mm square.',
        credit='Deck2000 · Original geometry based on the Joy-IT SBC-OLED01 datasheet',
        source=SOURCE, license='Mesh notes',
        changes='Estimated screen window, header height and component positions. Check the board revision and pin order.',
        placement=dict(kind='pcb', bottom=round(-cz, 5), holes=HOLES, diameter=1.9, fastener='unthreaded',
                       pins=[dict(name=name, x=x, y=PIN_Y) for name, x in PINS],
                       pitch=2.54, pinHoleDiameter=1,
                       mount='mount_ssd1306_044_034_020', seat=[0,0,2.35], mountSeat=[0,0,-.65],
                       relatedParts={'bezel_ssd1306_030_029_004':'Protective bezel',
                                     'plate_blank_044_034_006':'Blank plate'},
                       mountTilt=30, mountModels=['rat01','rat01-pack','rat01-deck','rat01-sprint','rat01-mini']))
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
