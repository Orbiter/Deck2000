"""Generate the L76K multi-constellation GNSS module reference and reusable mount."""
from collections import defaultdict
import json

from manifold3d import CrossSection, Manifold as Solid, OpType

from pcb import ROOT, box, cyl, export, legend, rounded
from variant_mesh import DOCS, save_obj, save_stl

ID = 'electronics_l76k_gnss'
MOUNT = 'mount_l76k_040_030_006'
NAME = 'L76K · Multi-constellation GNSS'
SOURCE = 'https://resource.heltec.cn/download/Heltec%20Capsule%20Sensor%20V3/Quectel_L76K_V1.1-1.pdf'
PATCH = 'https://www.taoglas.com/datasheets/CGGBP.18.4.A.02.pdf'
# Breakout PCB 26 x 22 x 1.6 mm with 18 x 18 x 4 mm ceramic patch antenna on top.
W, D, TOP = 26.0, 22.0, 1.6
HOLES = [(-10.5, -8.5), (-10.5, 8.5), (10.5, -8.5), (10.5, 8.5)]
BORE_MOUNT = 2.6
PITCH = 2.54
PINS = [('VCC', -3.81, -9.2), ('GND', -1.27, -9.2), ('TX', 1.27, -9.2), ('RX', 3.81, -9.2)]
COLORS = dict(pcb='0b5544', core='ae9661', trace='15765b', gold='efbd53', brass='ae782b',
              ink='f4f4e3', bond='554e45', ceramic='caa575', rim='946535', face='eeeade',
              metal='8f989e', tin='cdd1d1', lens='fff9e4', print='655043', chip='242732',
              red='f24439', via='183328', module='204938')
PLATE, SEAT_Z, HEIGHT = 3.0, 6.0, 6.0


def rounded_xy(w, d, r):
    return CrossSection.square((w - 2 * r, d - 2 * r), center=True).offset(r, quality=24)


def label(g, text, x, y, height, z, color='ink', angle=-90):
    chars = defaultdict(list)
    legend(chars, text, 0, 0, z, height, color)
    g[color].extend(s.rotate((0, 0, angle)).translate((x, y, 0)) for s in chars[color])


def track(g, points, z, width=.19):
    pads = [box(x, y, z, width, width, .014) for x, y in points]
    g['trace'].extend(Solid.batch_hull([a,b]) for a,b in zip(pads,pads[1:]))


def carrier(g):
    outline = rounded_xy(W, D, 1.5)
    for x, y in HOLES + [(x,y) for _,x,y in PINS]:
        fixing = (x,y) in HOLES
        r = BORE_MOUNT/2 if fixing else .5
        outline -= CrossSection.circle(r+.05, quality=32).translate((x,y))
        # A thin plated barrel and two annular lands around each drilled hole.
        hole = cyl(x,y,-.1,r,TOP+.2)
        g['brass'].append(cyl(x,y,0,r+.05,TOP)-hole)
        for z in (-.02,TOP):
            pad = cyl(x,y,z,2 if fixing else .85,.02)
            if x == PINS[0][1] and not fixing:
                pad = rounded(x,y,z,1.7,1.7,.02,.16)
            g['gold'].append(pad-hole)
    g['core'].append(outline.extrude(TOP-.16).translate((0,0,.08)))
    for z in (0,TOP-.08):
        g['pcb'].append(outline.extrude(.08).translate((0,0,z)))

    for s in (-1,1):
        for i in range(3):
            x = s*(9.6+i*.85)
            track(g,[(x,-5.7),(x,-4+i*.45),(x+.42*s,-3.58+i*.45),(x+.42*s,4.7)],TOP)
        for y in (-5.85,-2.65,2.65,5.85):
            x = s*12.23
            g['brass'].append(cyl(x,y,TOP,.23,.022))
            g['via'].append(cyl(x,y,TOP+.022,.13,.01))
        g['ink'].append(box(s*6.51,-9.93,TOP,2.6,.1,.02))
    label(g,'L76K',10.7,0,1.05,TOP+.015,angle=0)
    label(g,'FIX',-11.24,-1.03,.62,TOP+.015)
    label(g,'3V3',-6.46,-9.16,.83,TOP)
    label(g,'UART',6.46,-9.16,.73,TOP)
    for name,x,y in PINS:
        label(g,name,x,-10.51,.59,TOP)
    # The indicator and resistor must clear the antenna footprint.
    for y,body in [(-2.61,'lens'),(-4.42,'chip')]:
        g['ink'].append(rounded(-10.8,y,TOP+.015,2.72,1.41,.024,.15) -
                        rounded(-10.8,y,TOP,2.5,1.19,.06,.12))
        for x in (-11.6,-10):
            g['tin'].append(box(x,y,TOP+.014,.55,.97,.32))
        g[body].append(rounded(-10.8,y,TOP+.1,1.25,.9,.51,.09))
    g['red'].append(rounded(-10.8,-2.61,TOP+.61,.72,.69,.05,.1))
    label(g,'102',-10.8,-4.42,.34,TOP+.61)
    for y in (1,3):
        for x in (-11.55,-10.05):
            g['tin'].append(box(x,y,TOP+.014,.45,.9,.44))
        g['ceramic'].append(box(-10.8,y,TOP+.014,1.06,.82,.52))


def antenna(g):
    # Clipped orientation corner, fired ceramic bevel and printed top electrode.
    y = 1.2
    profile = CrossSection([(-9,-8.5),(-8.5,-9),(8.5,-9),(9,-8.5),(9,7),
                            (7,9),(-8.5,9),(-9,8.5)])
    def layer(inset,z,h):
        return profile.offset(-inset).extrude(h).translate((0,y,TOP+z))
    g['bond'].append(layer(1.1,0,.14))
    g['rim'].append(layer(.15,.14,.12))
    g['ceramic'].append(Solid.batch_hull([layer(.4,.26,.02),layer(0,.55,2.99),layer(.45,3.98,.02)]))
    g['rim'].append(layer(1.08,4,.023))
    electrode = layer(1.2,4.023,.022)
    for s in (-1,1):
        electrode -= box(s*7.7,y+s*3.1,TOP+4,.91,.44,.1)
    g['face'].append(electrode)
    z = TOP+4.045
    g['rim'].append(cyl(0,y,z,1.24,.025))
    g['metal'].append(Solid.cylinder(.12,1.11,.88,quality=40).translate((0,y,z+.025)))
    g['tin'].append(cyl(0,y,z+.145,.87,.03))
    g['brass'].append(cyl(0,y,z+.175,.36,.01))
    label(g,'GNSS',0,y+4.08,1.95,z,'print')
    label(g,'L1',0,y-3.52,1.23,z,'print')
    label(g,'18-4',0,y-5.58,.81,z,'print')
    for s in (-1,1):
        g['print'].append(box(3.21*s,y-3.52,z,2.69,.105,.023))


def receiver(g):
    # L76K Hardware Design, figures 13–15. Two rows of nine LCC contacts.
    substrate = rounded(0,0,.08,9.7,10.1,.6,.13)
    for s in (-1,1):
        for i in range(9):
            x, y = 4.85*s, 4-i
            bore = cyl(x,y,0,.225,.8)
            substrate -= bore
            g['gold'].append(box(4.53*s,y,.68,.64,.65,.025)-bore)
            g['tin'].append(rounded(4.99*s,y,.015,1.5,.65,.1,.11))
            g['tin'].append(Solid.cylinder(.47,.35,.2,quality=16).translate((x,y,.11)))
    g['module'].append(substrate)
    g['metal'].append(rounded(0,0,.68,8.8,9.35,1.17,.29))
    g['tin'].append(Solid.batch_hull([rounded(0,0,1.85,8.8,9.35,.025,.29),
                                      rounded(0,0,2.03,8.46,9.01,.05,.32)]))
    g['lens'].append(rounded(0,0,2.08,7.88,8.29,.025,.24))
    label(g,'QUECTEL',0,2.97,.83,2.105,'print')
    label(g,'L76K',0,.91,1.46,2.105,'chip')
    g['print'].append(box(0,-.36,2.105,6.6,.085,.025))
    label(g,'GNSS',1.45,-1.61,.77,2.105,'print')
    label(g,'LCC-18',1.45,-2.94,.57,2.105,'print')
    g['gold'].append(cyl(-3.55,4.47,.68,.22,.04))
    # Simplified laser matrix mark, with no encoded product serial number.
    for i,bits in enumerate((511,257,381,325,381,257,511,164,437)):
        for j in range(9):
            if bits & (1<<j):
                g['chip'].append(box(-3.26+j*.26,-3.39+i*.26,2.105,.255,.255,.02))


def underside(g):
    # Work in the component-side view. Flip the complete assembly once at export.
    for name,x,y in PINS:
        track(g,[(-x,y),(-x,-7.64),(-x*1.52,-7.64+abs(x)*.52),(-x*1.52,-3.34)],0)
        label(g,name,-x,-10.51,.59,0)
    for s in (-1,1):
        for i in range(3):
            y = 3.84-i*1.3
            track(g,[(5.32*s,y),(6.18*s,y),(6.84*s,y-.66),(9.8*s,y-.66)],0)
    module = defaultdict(list)
    receiver(module)
    for k,solids in module.items():
        g[k].extend(s.translate((0,1,0)) for s in solids)
    # Eight-way side-entry socket along the free edge, clear of the UART pads.
    socket = rounded(10.43,0,.04,4.64,10.74,2.36,.16)
    socket -= box(11.42,0,.39,3.72,10.02,1.61)
    for i in range(8):
        socket -= box(9.26,(i-3.5)*1.25,2.1,1.52,.62,.4)
    for y in (-4.2,4.2):
        socket -= box(12.21,y,1.95,1.55,1.03,.6)
    g['lens'].append(socket)
    g['bond'].append(box(9.58,0,.4,.04,9.99,1.59))
    for i in range(8):
        y = (i-3.5)*1.25
        g['gold'].extend([box(10.76,y,1.1,2.4,.31,.29), box(9.26,y,2.1,1.48,.57,.04)])
        g['tin'].append(box(7.78,y,.014,1.18,.49,.21))
    for s in (-1,1):
        g['metal'].append(box(9.81,s*5.32,.015,2.24,.26,.63))

    # Button cell with crimped rim, gasket and spot-welded tab.
    x,y = -8.97,1.35
    for key,r,z,h in [('bond',2.55,0,.18),('metal',2.4,.18,1.17),
                      ('tin',2.39,1.35,.13),('chip',2.15,1.48,.08),('tin',1.94,1.56,.14)]:
        g[key].append(cyl(x,y,z,r,h))
    g['metal'].append(box(x,y+1.12,1.7,.96,2.94,.09))
    for v in (.18,.82):
        g['tin'].append(cyl(x,y+v,1.79,.16,.03))
    label(g,'+',x,y-1.11,.89,1.7,'print')
    label(g,'BCKP',x,-1.93,.77,.015)
    label(g,'GNSS',0,8.72,1.04,0)
    for x,y,kind in [(-10.62,-3.44,'ceramic'),(-7.93,-3.44,'chip'),(-10.62,-5.16,'chip'),
                     (-7.93,-5.16,'ceramic'),(-3.2,7.24,'ceramic'),(3.2,7.24,'chip'),
                     (-3.2,-5.26,'chip'),(0,-5.26,'ceramic'),(3.2,-5.26,'ceramic')]:
        g[kind].append(box(x,y,.06,1.14,.91,.55))
        for s in (-1,1):
            g['tin'].append(box(x+s*.82,y,.015,.51,.97,.61))
    for x in (-6.36,6.36):
        for y in (-5.41,-1.79,1.22,5.08,8.44):
            g['gold'].append(cyl(x,y,.014,.235,.026))
            g['via'].append(cyl(x,y,.04,.131,.015))


def board():
    g, back = defaultdict(list), defaultdict(list)
    carrier(g)
    antenna(g)
    underside(back)
    for k,solids in back.items():
        g[k].extend(s.rotate((0,180,0)) for s in solids)
    return g


def mount():
    # Reusable 40 x 30 x 6 mm carrier with underside clearance pocket and 10x10 M3 grid.
    base = rounded_xy(40, 30, 2.5).extrude(PLATE)
    for x, y in HOLES:
        base += cyl(x, y, PLATE, 2.8, SEAT_Z - PLATE)
        base -= cyl(x, y, -1, 1.15, SEAT_Z + 2)  # M2.5 self-tap / pilot bore
    # Center relief window for underside L76K shield.
    base -= rounded_xy(15.0, 18.0, 1.5).extrude(PLATE + 2).translate((0, 0, -1))
    # Four M3 rail clearance bores on 30 x 20 mm grid (stations +-15, +-10).
    for x in (-15, 15):
        for y in (-10, 10):
            base -= cyl(x, y, -1, 1.8, PLATE + 2)
    return base


def generate():
    text, (_, _, cz) = export(NAME, board(), COLORS)
    (ROOT / (ID + '.obj')).write_text(text, encoding='utf-8')
    (ROOT / (ID + '.LICENSE.txt')).write_text(f"""Deck2000 L76K multi-constellation GNSS breakout reference

Original procedural mesh generated by tools/l76k_gnss.py. No vendor CAD
or artwork is embedded. Refer to the project terms for reuse.

Quectel L76K Hardware Design v1.1, sections 5.2 and 6
{SOURCE}
Taoglas CGGBP.18.4.A.02 ceramic patch, mechanical drawing pp. 13–14
{PATCH}

The 9.7 × 10.1 × 2 mm L76K package has 18 castellated contacts.
The 18 × 18 × 4 mm ceramic antenna uses a clipped corner and a central
feed. The face markings and shield label are illustrative.

The 26 × 22 × 1.6 mm board is a Deck2000 layout example. Four Ø2.6 mm
holes on 21 × 17 mm centres match the existing carrier. The four UART
pads, side-entry 8-pin socket, cell, indicator and routing are estimated.
Check the clearances and pin order on your breakout before fabrication.
The wiring guide uses only the four labelled pads.
""", encoding='utf-8')
    path = ROOT / 'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='electronics', facetName='Sensors',
        spec='26 × 22 mm PCB · 18 mm patch · GPS/BDS · UART',
        description='Face the ceramic antenna toward open sky. Turn the board over to see the shielded '
                    'Quectel L76K, backup cell and eight-pin socket. The wiring guide uses the four UART pads.',
        credit='Deck2000 · Original geometry based on Quectel L76K and Taoglas patch antenna drawings.',
        source=SOURCE, license='Mesh notes',
        changes='Reference breakout with a 21 × 17 mm mounting pattern. Check the connector location and '
                'pad order on your board before building.',
        placement=dict(
            kind='pcb', bottom=round(-cz - 0.02, 5), holes=HOLES, diameter=BORE_MOUNT,
            fastener='M2.5', pitch=PITCH,
            pins=[dict(name=n, x=x, y=y) for n, x, y in PINS],
            pinHoleDiameter=1.0,
            seat=[0, 0, round(-cz - 0.02, 5)],
            mount=MOUNT,
            mountSeat=[0, 0, SEAT_Z - HEIGHT / 2],
        ),
    )
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    carrier = mount()
    save_obj(DOCS / 'parts' / (MOUNT + '.obj'), carrier,
             '40 x 30 x 6 mm L76K GNSS carrier. Four 3 mm standoffs lift the underside module clear; '
             'four corner M3 holes sit on a 30 x 20 mm grid.')
    save_stl(DOCS / 'parts' / (MOUNT + '.stl'), carrier, 'Deck2000 L76K GNSS carrier in mm')


if __name__ == '__main__':
    generate()
