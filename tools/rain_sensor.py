"""Generate the MH-RD plate, LM393 interface and 20° cradle (manifold3d 4)."""
from collections import defaultdict
import json

from manifold3d import CrossSection, Manifold as Solid, OpType

from pcb import ROOT, box, cyl, export, legend, rounded
from variant_mesh import DOCS, save_obj, save_stl

ID = 'electronics_rain_sensor_yl83'
MOUNT = 'mount_rain_yl83_050_060_022'
NAME = 'YL-83 / MH-RD · Raindrop sensor'
SOURCE = 'https://www.handsontec.com/dataspecs/sensor/Raindrop%20sensor.pdf'
PHOTOS = 'https://scccltd.com/products/raindrops-detection-sensor-module-for-arduino'
CIRCUIT = 'https://components101.com/sensors/rain-drop-sensor-module'
# Plate origin at the centre of its back face. Hole centres and lead dress
# are estimates. Both PCBs face up, with the two probe headers toward -Y.
W, D, TOP = 40.0, 54.0, 1.6
HOLES = [(x, y) for y in (-23, 23) for x in (-16, 16)]
BORE = 3.2
CX, CY = 35, -9.5
PROBE = (-1.27, 1.27)
PINS = [(name, (i-1.5)*2.54) for i, name in enumerate(('AO','DO','GND','VCC'))]
PIN_Y = 14.15
TILT_DEG, SEAT_Z = 20.0, 13.0
COLORS = dict(mask='171a21', core='94896a', nickel='c6ced1', tin='e0e1dc',
              blue='104c98', trace='1f73b9', trim='1084e0', ink='f5f4e9',
              chip='272a30', ceramic='c6ab78', gold='e1ad4a', header='151720',
              red='ef4946', green='5ede84', yellow='ffc336', orange='eb6027')


def rounded_xy(w, d, r):
    return CrossSection.square((w - 2 * r, d - 2 * r), center=True).offset(r, quality=24)


def mark(g, text, x, y, height, z=TOP, color='ink', angle=-90):
    chars = defaultdict(list)
    legend(chars, text, 0, 0, 0, height, color)
    g[color].extend(s.rotate((0, 0, angle)).translate((x, y, z)) for s in chars[color])


def board(g, w, d, mask, holes, pads):
    outline = rounded_xy(w, d, .9)
    for x, y, r in holes + [(x, y, .5) for x, y in pads]:
        outline -= CrossSection.circle(r, quality=32).translate((x, y))
    g['core'].append(outline.extrude(TOP-.16).translate((0, 0, .08)))
    for z in (0, TOP-.08):
        g[mask].append(outline.extrude(.08).translate((0, 0, z)))


def header(g, xs, y, direction):
    """Right-angle header, including the solder tails and separate insulators."""
    for x in xs:
        g['tin'].append(Solid.cylinder(.58, .48, .92, quality=20).translate((x, y, -.58)))
        g['tin'].append(cyl(x, y, TOP, .91, .08))
        g['gold'].append(box(x, y, -.85, .64, .64, TOP+2.42) +
                         box(x, y+direction*4.85, TOP+.93, .64, 9.7, .64))
        insulator = rounded_xy(2.52, 2.50, .32).extrude(2.5).rotate((90, 0, 0))
        g['header'].append(insulator.translate((x, y+direction*2.85+1.25, TOP+1.25)))


def plate(g):
    y_pad = -25.5
    board(g, W, D, 'mask', [(x,y,BORE/2) for x,y in HOLES], [(x,y_pad) for x in PROBE])
    header(g, PROBE, y_pad, -1)
    for x,y in HOLES:
        g['nickel'].append(cyl(x,y,TOP,1.93,.035) - cyl(x,y,TOP-.1,BORE/2,.3))

    # Two independent combs. Each finger has a rounded tip and joins only
    # its own bus. Route each bus diagonally around the mounting hole.
    combs = []
    for sign in (-1, 1):
        bus = [(sign*18,18.3), (sign*18,-19.9), (sign*13,-19.9),
               (sign*8,-23.3), (sign*3.47,-23.3), (sign*1.27,y_pad)]
        nodes = [CrossSection.circle(.72, quality=20).translate(p) for p in bus]
        copper = [CrossSection.batch_hull([a,b]) for a,b in zip(nodes,nodes[1:])]
        for i in range(10):
            y = (2*i-9.5+(sign>0))*1.91
            copper.append(rounded_xy(34.85, 1.12, .55).translate((sign*.65,y)))
        comb = CrossSection.batch_boolean(copper, OpType.Add)
        comb -= CrossSection.circle(.5, quality=32).translate((sign*1.27,y_pad))
        combs.append(comb.extrude(.055).translate((0,0,TOP)))
    if any(len(comb.decompose()) != 1 for comb in combs) or len((combs[0]+combs[1]).decompose()) != 2:
        raise ValueError('The two electrode combs must each be continuous and remain isolated')
    g['nickel'].extend(combs)
    mark(g, 'RAINDROPS MODULE', 0, 22.9, 1.56)
    mark(g, 'MH-RD', 0, -20.95, 1.72)


def comparator(g):
    board(g, 14.2, 31, 'blue', [(0, 7.25, 1.6)],
          [(x, PIN_Y) for _,x in PINS]+[(x,-14.15) for x in PROBE])
    header(g, PROBE, -14.15, -1)
    header(g, [x for _,x in PINS], PIN_Y, 1)
    g['tin'].append(cyl(0,7.25,TOP,2,.04)-cyl(0,7.25,TOP-.1,1.6,.25))
    for name,x in PINS:
        mark(g, name, x, 11.5, .82, TOP+.025, angle=0)
        side = 1 if x>0 else -1
        rail = x+side*2.4
        for z in (TOP,-.018):
            points = [(x,PIN_Y),(x,10.4),(rail,8),(rail,-7.2),(rail-side*1.5,-8.7)]
            nodes = [box(u,v,z,.24,.24,.018) for u,v in points]
            g['trace'].extend(Solid.batch_hull([a,b]) for a,b in zip(nodes,nodes[1:]))
    mark(g, 'YL-38', 0, -11.85, 1.08)
    for x in PROBE:
        mark(g, '-' if x<0 else '+', x*2.65, -14, .92)
    # SOIC-8 package with bent leads and a pin-one dimple.
    body = rounded(0,1.85,TOP+.23,3.98,4.92,1.42,.15)
    g['chip'].append(body-cyl(-1.35,3.64,TOP+1.53,.28,.2))
    mark(g,'LM393',0,1.85,.78,TOP+1.65,'nickel',0)
    for s in (-1,1):
        for i in range(4):
            y = 1.85+(i-1.5)*1.27
            g['tin'].append(box(2.84*s,y,TOP,.98,.53,.18) +
                            box(2.46*s,y,TOP+.12,.24,.4,.82) +
                            box(2.16*s,y,TOP+.74,.79,.4,.24))
        for y in (1, 3.2, -10):
            g['chip' if y!=-10 else 'ceramic'].append(box(5*s,y,TOP+.02,1.52,.92,.54))
            for u in (-1,1):
                g['tin'].append(box(5*s+u*.88,y,TOP,.4,.98,.58))
            if y>0:
                mark(g, '102', 5*s, y, .38, TOP+.56)
        # Separate power and threshold LEDs.
        x = s*5.36
        g['ink'].append(box(x,7.3,TOP+.02,1.55,2.82,.48))
        for v in (-1,1):
            g['tin'].append(box(x,7.3+v*1.42,TOP,1.58,.5,.5))
        g['red' if s>0 else 'green'].append(rounded(x,7.3,TOP+.5,1.34,2,.44,.28))
        mark(g, 'PWR' if s>0 else 'DO', x, 5, .69, TOP+.025)
    # Recessed cross drive, index ticks and a contrasting adjustment well.
    y = -5.69
    g['trim'].append(rounded(0,y,TOP,7.1,7.05,4.95,.36)-cyl(0,y,TOP+3.75,2,1.3))
    g['header'].append(cyl(0,y,TOP+3.75,1.99,.23))
    screw = cyl(0,0,TOP+3.98,1.72,.92)
    for a,b in [(3.55,.55),(.55,2.58)]:
        screw -= box(0,0,TOP+4.34,a,b,.6)
    g['tin'].append(screw.rotate((0,0,28)).translate((0,y,0)))
    for i in range(-5,6):
        tick = box(0,2.53,TOP+4.95,.16,.68 if i%2 else .41,.03)
        g['blue'].append(tick.rotate((0,0,i*27)).translate((0,y,0)))
    mark(g,'103',0,y-2.71,.69,TOP+4.95,'blue')


def sensor():
    g, sub = defaultdict(list), defaultdict(list)
    plate(g)
    comparator(sub)
    for color, solids in sub.items():
        g[color].extend(p.translate((CX,CY,0)) for p in solids)

    # A short U-shaped pair of jumpers, with concentric quarter-circle bends.
    for x, color in zip(PROBE, ('orange','yellow')):
        z, r = TOP+1.25, 7-x
        for u, y in [(x,-25.5),(CX-x,CY-14.15)]:
            start = y-4.1
            g['header'].append(rounded(u,start-4.6,z-1.23,2.5,9.2,2.46,.22))
            g['tin'].append(box(u,start-6.5,z+1.23,1.12,1.75,.04))
            g[color].append(cyl(0,0,0,.68,start-9.2+40).rotate((90,0,0)).translate((u,start-9.2,z)))
        bend = CrossSection.circle(.68, quality=12).translate((r,0)).revolve(quality=64, revolve_degrees=90)
        for u,angle in [(7,180),(CX-7,270)]:
            g[color].append(bend.rotate((0,0,angle)).translate((u,-40,z)))
        g[color].append(cyl(0,0,0,.68,CX-14).rotate((0,90,0)).translate((7,-40-r,z)))
    return g


def mount():
    # Cut both rails and the end bridges with the same plane as the sensor seat.
    base = rounded_xy(50.0, 60.0, 3.0).extrude(3.0)
    rails = box(0, 0, 2.5, 44, 52, 19.5) - box(0, 0, 2, 36, 39, 21)
    # Leave the two probe leads accessible at the high end.
    rails -= box(0, -24, 2, 16, 12, 21)
    rails -= box(0, 0, 0, 60, 80, 30).rotate((-TILT_DEG, 0, 0)).translate((0, 0, SEAT_Z))
    body = base + rails
    # Retain the single centre bore for older plates. The MH-RD sits on the rails.
    bore = cyl(0, 23, -12, 1.8, 15) + cyl(0, 23, -0.1, 2.7, 1)
    body -= bore.rotate((-TILT_DEG, 0, 0)).translate((0, 0, SEAT_Z))
    # Central wire pass-through window in floor (X=-12..+12, Y=-14..+14).
    body -= rounded_xy(24.0, 26.0, 3.0).extrude(6.0).translate((0, 0, -1.0))
    # Four M3 rail/deck mounting clearance holes on exact 40 x 50 mm Deck2000 grid (X=+-20, Y=+-25)!
    # Cut flat counterbore access pockets at Z=3..24 above corners so Z=0..3 is a clean 3.0 mm pass-m3 land.
    for x in (-20.0, 20.0):
        for y in (-25.0, 25.0):
            body -= cyl(x, y, 3.0, 4.6, 22.0)
            body -= cyl(x, y, -1.0, 1.8, 5.0)
    return body


def generate():
    text, (cx, cy, cz) = export(NAME, sensor(), COLORS)
    (ROOT / (ID + '.obj')).write_text(text, encoding='utf-8')
    (ROOT / (ID + '.LICENSE.txt')).write_text(f"""Deck2000 YL-83 / MH-RD raindrop sensor

Original Deck2000 geometry generated by tools/rain_sensor.py in millimeters.
No vendor images, artwork or CAD are embedded.

References
HandsOn Technology SSR1031, product photograph and mechanical drawing (pp. 1–2)
{SOURCE}
Sun Cheong Computer, MH-RD product gallery and dimensions
{PHOTOS}
Components101, interface pinout and LM393 circuit
{CIRCUIT}

The drawing and product gallery show the 54 × 40 mm version with a separate
31 × 14.2 mm comparator PCB. Kits also ship with shorter plates. The 1.6 mm
board thickness, Ø3.2 holes on 32 × 46 mm centres, component positions and
jumper routing are estimates. Check your board before making a screw fixture.

The two boards are shown side by side to expose the controls. The 20° cradle
supports the back of the plate only. Bond the edges to the rails and leave
the sensing face bare. Its four corner bolts attach the base to the deck.
Keep the comparator and connections sheltered and route the cable downhill
before it enters the enclosure so runoff drips clear.
""", encoding='utf-8')
    path = ROOT / 'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    # Centre the placement on the plate, independent of the illustrated cable.
    seat = [round(-v,5) for v in (cx,cy,cz)]
    mount_seat = [0, 0, SEAT_Z-11]
    entries[ID] = dict(
        name=NAME, facet='electronics', facetName='Sensors',
        spec='54 × 40 mm plate · LM393 · 3.3–5 V · DO + AO',
        description='Drops bridge two sets of nickel tracks on the MH-RD plate. The separate LM393 board '
                    'switches DO low at the threshold set by the blue trimmer. AO falls as the plate gets wetter.',
        credit='Deck2000 · Original geometry based on the HandsOn Technology SSR1031 drawing and MH-RD product photos.',
        source=SOURCE, license='Mesh notes',
        changes='Bond the back edges of the plate to the 20° cradle. Its centre hole does not match the four '
                'plate holes. Keep the comparator dry and mount it separately. Hole spacing and cable routing are estimates.',
        placement=dict(
            kind='pcb', bottom=seat[2], seat=seat,
            holes=[[round(x-cx,5), round(y-cy,5)] for x,y in HOLES], diameter=BORE, fastener='M3',
            pitch=2.54, pinHoleDiameter=1.0,
            pins=[dict(name=n, x=round(CX+x-cx,5), y=round(CY+PIN_Y-cy,5)) for n,x in PINS],
            mount=MOUNT, mountSeat=mount_seat, mountTilt=-TILT_DEG,
            # The PCB holes have no matching screw locations on this cradle.
            mounts=[dict(mount=MOUNT, mountSeat=mount_seat, label='20° cradle · adhesive mounting', holes=[])],
        ),
    )
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    cradle = mount()
    save_obj(DOCS / 'parts' / (MOUNT + '.obj'), cradle,
             '50 × 60 × 22 mm rain sensor cradle. Bond the MH-RD plate to the 20° rails. Mount the comparator separately. '
             'Four M3 holes attach the base to the 40 × 50 mm deck grid.')
    save_stl(DOCS / 'parts' / (MOUNT + '.stl'), cradle, 'Deck2000 YL-83 rain sensor cradle in mm')


if __name__ == '__main__':
    generate()
