"""Generate the adjustable MT3608 and LM2596S modules with manifold3d 4.0.0."""
from collections import defaultdict
import json

from pcb import ROOT, box, cyl, export, legend

TOP = 1.6
COLORS = dict(pcb='0b5487', trace='124471', ink='f4f6ef', metal='c4cbd0',
              tin='909aa3', brass='d5a249', blue='1e83d6', black='242932',
              core='494e57', ferrite='85868a', ceramic='bc955e')
BASE = 'https://protosupplies.com/product/'


def label(g, text, x, y, z, height, color='ink'):
    strokes = defaultdict(list)
    legend(strokes, text, 0, 0, z, height, color)
    g[color].extend(s.rotate((0, 0, -90)).translate((x, y, 0)) for s in strokes[color])


def board(g, size, pins, holes):
    pcb = box(0, 0, 0, *size, TOP)
    for pin in pins:
        x, y = pin['x'], pin['y']
        bore = cyl(x, y, -.1, .75, TOP+.2)
        pcb -= bore
        w, d = (3, 3) if holes else (4.6, 2.6)
        for z in (-.04, TOP):
            g['metal'].append(box(x, y, z, w, d, .04)-bore)
    for x, y in holes:
        bore = cyl(x, y, -.1, 1.6, TOP+.2)
        pcb -= bore
        g['metal'].append(cyl(x, y, TOP, 2.35, .04)-bore)
    g['pcb'].append(pcb)


def inductor(g, x, y, width, height, marking):
    for sign in (-1, 1):
        g['tin'].append(box(x+sign*(width/2-.4), y, TOP, 1.7, 4.2, .4))
    body = box(x, y, TOP+.4, width, width, height-.4)
    for a in (-1, 1):
        for b in (-1, 1):
            corner = box(0, 0, TOP, 2.6, 2.6, height+1).rotate((0, 0, 45))
            body -= corner.translate((x+a*width/2, y+b*width/2, 0))
    z = TOP+height
    g['core'].append(body-cyl(x, y, z-.35, width*.426, .5))
    g['ferrite'].append(cyl(x, y, z-.35, width*.389, .35))
    label(g, marking, x, y, z, width*.19, 'black')


def adjuster(g, x, y, flat):
    # The short MT3608 has a side screw. The LM2596S adjusts from above.
    if flat:
        g['blue'].append(box(x, y, TOP, 10, 10, 4.875))
        screw = cyl(0, 0, 0, .94, 1.55)-box(0, 0, 1.15, 2.2, .36, .6)
        g['brass'].append(screw.rotate((90, 0, 0)).translate((x-3.85, y-5, TOP+2.55)))
        label(g, '3296', x, y, TOP+4.875, 1.45, 'trace')
        for dx, dy in [(-2.54, 2.54), (0, 0), (2.54, -2.54)]:
            g['tin'].append(cyl(x+dx, y+dy, -.5, .82, .5))
    else:
        g['blue'].append(box(x, y, TOP, 10, 4.8, 9.25))
        g['brass'].append(cyl(x-3.5, y, TOP+9.25, 1.18, 1.6)
                          - box(x-3.5, y, TOP+10.3, 2.5, .42, .65))
        label(g, '103', x+1.55, y, TOP+9.25, 1.35, 'trace')
        for dx in (-2.54, 0, 2.54):
            g['tin'].append(cyl(x+dx, y, -.55, .94, .55))


def smd(g, x, y, width, depth, material):
    g[material].append(box(x, y, TOP, width-.9, depth, .95))
    for sign in (-1, 1):
        g['metal'].append(box(x+sign*(width/2-.225), y, TOP, .45, depth, .95))


def mt3608(g):
    pins = [dict(name=name+polarity, x=x, y=y)
            for name, x in [('VIN', 15.7), ('OUT', -15.7)] for polarity, y in [('+', 3.4), ('-', -3.4)]]
    board(g, (37, 17), pins, [])
    for pin in pins:
        label(g, pin['name'], pin['x'], pin['y']*1.83, TOP, 1.3)
    adjuster(g, -6.7, -1.6, True)
    inductor(g, 5.3, 3.0, 10.2, 4.75, '220')
    smd(g, -5.2, 5.9, 6, 2.55, 'black')
    g['tin'].append(box(-6.9, 5.9, TOP+.95, .47, 2.55, .03))
    smd(g, -10.7, 5.9, 2.4, 1.6, 'ceramic')
    smd(g, 10.9, -5.4, 2.4, 1.6, 'ceramic')
    smd(g, .45, -5.4, 2, 1.2, 'black')
    g['black'].append(box(5.2, -5.4, TOP, 1.65, 3, 1.2))
    for sign in (-1, 1):
        for y in (-6.35, -5.4, -4.45):
            g['metal'].append(box(5.2+sign*1.22, y, TOP, .79, .43, .28))
    return dict(name='MT3608 · Adjustable step-up converter', spec='37 × 17 × 7 mm · Boost',
                previewRotation=[8, 0, 6], source=BASE+'mt3608-mini-adjustable-dc-dc-boost-module/',
                description='Solder-pad module with VIN on the right and OUT on the left. Support the board by its edges and leave the side screw accessible.',
                placement=dict(holes=[], pins=pins))


def capacitor(g, x, rating):
    g['black'].append(box(x, 0, TOP, 8.1, 8.1, .8))
    g['metal'].append(cyl(x, 0, TOP+.8, 4, 9.5))
    z = TOP+10.3
    g['tin'].append(cyl(x, 0, z, 4, .04) ^ box(x, -3.2, z, 8, 1.6, .04))
    label(g, rating, x, .5, z, 1.55, 'black')
    for y in (-1.6, 1.6):
        g['tin'].append(cyl(x, y, -.5, .9, .5))


def lm2596(g):
    pins = [dict(name=name+polarity, x=x, y=y)
            for name, x in [('IN', -19.8), ('OUT', 19.8)] for polarity, y in [('+', 8.75), ('-', -8.75)]]
    holes = [(-14.6, 7.8), (15, -7.65)]
    board(g, (43, 21), pins, holes)
    for pin in pins:
        x = 19.1 if pin['x'] > 0 else -19.1
        label(g, pin['name'], x, 5.85 if pin['y'] > 0 else -5.85, TOP, .97)
    capacitor(g, -17.25, '100')
    capacitor(g, 17.25, '220')
    adjuster(g, 9.15, 6.98, False)
    inductor(g, 6.35, -3.4, 12.4, 5.9, '470')
    # Five-lead regulator and exposed heat tab.
    g['tin'].append(box(-7, 3.8, TOP, 10, 10.7, .58))
    g['black'].append(box(-7, 2.76, TOP+.58, 10, 8.6, 3.65))
    label(g, 'LM2596S', -7, 3.65, TOP+4.23, 1.11, 'tin')
    label(g, 'ADJ', -7, 1.5, TOP+4.23, 1.05, 'tin')
    for i in range(-2, 3):
        x = -7+i*1.7
        g['metal'].append(box(x, -2.25, TOP+2.1, .84, 1.42, .44)
                          + box(x, -2.74, TOP, .84, .44, 2.1)
                          + box(x, -4.22, TOP, .84, 2.52, .44))
    smd(g, -8.1, -8.8, 5.65, 2.5, 'black')
    smd(g, -13.1, -7.4, 2.3, 1.35, 'ceramic')
    smd(g, 1, 8.45, 3.9, 1.8, 'black')
    smd(g, 1, 5, 2.5, 1.45, 'ceramic')
    return dict(name='LM2596S · Adjustable step-down converter', spec='43 × 21 × 13 mm · Buck',
                previewRotation=[24, 6, 8], source=BASE+'lm2596s-adjustable-dc-dc-step-down-module/',
                description='LM2596S-ADJ module with IN on the left and OUT on the right. Two diagonal mounting holes. Leave room above the trimmer for a screwdriver.',
                placement=dict(holes=holes, diameter=3.2, fastener='unthreaded', pins=pins))


def generate():
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    for key, build in [('electronics_mt3608', mt3608), ('electronics_lm2596', lm2596)]:
        groups = defaultdict(list)
        entry = build(groups)
        text, (_, _, cz) = export(entry['name'], groups, COLORS)
        (ROOT/(key+'.obj')).write_text(text, encoding='utf-8')
        entry['placement'].update(kind='pcb', bottom=round(-cz, 5), pinHoleDiameter=1.5)
        entry.update(facet='power', facetName='Power', license='Mesh notes',
                     credit='Deck2000 · Original geometry based on the ProtoSupplies module',
                     changes='Estimated pad and bore locations, hole diameters and component outlines. Check your revision before printing.')
        entries[key] = entry
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
