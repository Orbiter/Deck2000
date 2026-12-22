"""Lift-off hardware and reliefs for the RAT-01. Coordinates in mm."""
from collections import defaultdict
from math import sqrt

from manifold3d import CrossSection, Manifold as Solid
from pcb import box, cyl
from variant_mesh import DOCS, blank, save_stl

CAP = 'retainer_m3_030_010_005'
GUARD = 'plate_end_060_080_008'
HANDLE = 'handle_bridge_020_084_032'
MASK = 'plate_sonar_080_050_007'
TAIL = 'plate_switch_080_050_006'
STROKE = 3.65
DARK, GUN, ARMOR = '151c29', '303c50', '4c5c71'
RED, ICE, BONE, GOLD = 'ff4819', '3ef4e4', 'edf1e8', 'ffbd20'
FEET = [(-83, -19), (-83, 19), (84, -19), (84, 19)]


def prism(points, z, h):
    # Mirrored outlines reverse their winding. Manifold fills positive paths.
    if sum(x*v - y*u for (x,y),(u,v) in zip(points, points[1:]+points[:1])) < 0:
        points = points[::-1]
    return CrossSection([points]).extrude(h).translate((0, 0, z))


def chamfer(x, y, z, w, d, h, cut):
    a, b = w/2, d/2
    return prism([(-a+cut,-b),(a-cut,-b),(a,-b+cut),(a,b-cut),(a-cut,b),
                  (-a+cut,b),(-a,b-cut),(-a,-b+cut)], z, h).translate((x,y,0))


def hexagon(x, y, z, flats, h):
    return Solid.cylinder(h, flats/sqrt(3), quality=6).translate((x,y,z))


def finish(path, solid, note, planes, background=DARK, *, raised=None):
    """Keep one indexed, watertight mesh. Name face groups for the paint mask."""
    if solid.is_empty() or len(solid.decompose()) != 1:
        raise ValueError(f'Invalid mesh {path}: {solid.status()}')
    mesh = solid.to_mesh()
    groups = defaultdict(list)
    for face in mesh.tri_verts:
        levels = mesh.vert_properties[face,2]
        color = background
        if levels.max()-levels.min() < .0001:
            color = planes.get(round(float(levels[0]), 3), background)
        if raised and levels.max() > raised[0] + .0001:
            color = raised[1]
        groups[color].append('f %d %d %d' % tuple(face+1))
    with path.open('w') as stream:
        print('#', note, file=stream)
        for xyz in mesh.vert_properties:
            print('v %.6f %.6f %.6f' % tuple(xyz), file=stream)
        for color, faces in groups.items():
            print('g finish_'+color, file=stream)
            stream.write('\n'.join(faces)+'\n')


def cap():
    """Both side ears are 2 mm thick. The center screw is loaded from the back."""
    part = chamfer(0,0,0,30,10,5,2)
    for x in (-10,10):
        part -= cyl(x,0,-1,1.8,7)
        part -= cyl(x,0,2,3.3,4)
        part -= chamfer(x,0,4.7,9,9,1,1.8)
    part -= cyl(0,0,-1,3.3,4.65)
    part -= cyl(0,0,3,1.95,3)     # key passes, head cannot
    for s in (-1,1):
        part -= box(4.05*s,0,4.4,1.2,5,1)
    return part, {4.7:ARMOR,4.4:ICE,5:GOLD}


def station(wall,x,y):
    # Local +Z points outwards. A small compression spring lives entirely
    # inside the central counterbore when tight. 1.55 mm of web remains.
    wall += chamfer(x,y,0,30,10,6,2)
    wall -= cyl(x,y,3,3.3,4)
    wall -= cyl(x,y,1.55,2.25,3)
    wall -= cyl(x,y,-1,1.8,4)
    for dx in (-10,10):
        wall -= cyl(x+dx,y,1,1.9,6)
    return wall


def receiver(lid,x,z):
    # Give the heat-set insert solid backing even on perforated rack rims.
    for sign in (-1,1):
        lid += chamfer(x,70*sign,z-5,14,9,10,1.5)
        lid -= cyl(0,0,-1,1.9,6).rotate((90*sign,0,0)).translate((x,74.5*sign,z))
    return lid


def latch(add,joints,key,cover,x,sign,z,plate,row):
    """Sign is the outward Y direction. All six fasteners use the same pair of SKUs."""
    rot = (90*sign,0,0)
    add(key+'-cap',CAP,(x,83.5*sign,z),(90,0,180 if sign>0 else 0),'#'+GOLD)
    add(key+'-lock','screw_m3_06',(x,76.5*sign,z),rot,'#a6b1bc')
    add(cover+'-'+key+'-socket','insert_m3_5p7',(x,71.65*sign,z),rot,'#da9a42')
    for side in ('a','b'):
        joints.append(dict(id=key+'-cap-'+side,kind='insertScrew',
                           through=dict(instance=key+'-cap',port=side),
                           seat=dict(instance=plate,port=row+side),
                           insert='insert_m3_5p7',screw='screw_m3_06'))


def guard():
    wall = chamfer(0,40,0,60,80,2,3)
    for x in (-25,25):
        for y in (5,15,65):
            wall -= cyl(x,y,-1,1.8,4)
        wall += chamfer(x,40,1.8,6,36,6.2,2)
        for y in (28,33,38):
            wall -= box(x,y,7,8,2,2)
    wall += chamfer(0,34,1,41,61,4,6)
    # A reversible tile. Use the hole toward the corner to secure the free
    # end of the horizontal strut. Recess the head to the 2 mm skin.
    for x in (-15,15):
        wall -= cyl(x,65,2,3.3,5)
        wall -= cyl(x,65,-1,1.8,5)
    return station(wall,0,75), {}


def bulkhead(front):
    """One pair of 80 × 50 plates for both 100 mm rail chassis."""
    wall = chamfer(0,25,0,80,50,2,2)
    for s in (-1,1):
        wall = station(wall,20*s,45)
        for y in (5,25,35):
            wall -= cyl(35*s,y,-1,1.8,4)
        wall += chamfer(33*s,15,1.8,11,11,5.2 if front else 4.2,2)
    if front:
        wall += chamfer(0,26,1.8,53,24,2.2,6)
        for s in (-1,1):
            wall -= cyl(s*13.25,26.35,-1,8.85,8)
            wall -= cyl(s*21.5,26.35+8.9*s,-1,.85,8)
        wall += chamfer(0,9,1.8,40,12,3.2,3)
    else:
        wall -= box(0,22,-1,19.2,13.2,6)
        for s in (-1,1):
            wall -= box(10.5*s,22,-1,4.2,9,1.6)
            wall += chamfer(22*s,21,1.8,14,32,2.2,3)
    return wall, {}


def grip():
    # Extrude a bridge in Y/Z, with independent insert seats above and below.
    side = [(-42,0),(-13,0),(-13,15),(-8,20),(8,20),(13,15),(13,0),
            (42,0),(42,8),(29,32),(-29,32),(-42,8)]
    part = prism(side,-10,20).rotate((90,0,90))
    for sign in (-1,1):
        for z in (-1,26):
            part -= cyl(0,sign*19,z,1.9,7)
        part -= chamfer(0,sign*31,-1,12,11,11,2)
        for y in (-7,-2,3):
            part -= box(10*sign,y,23,3,2,6)
    part -= box(0,0,30,22,26.6,3)
    return part, {}


def fit_sample():
    """Lay out one retainer, a wall section and the actual rim seat for a trial print."""
    wall = station(box(0,0,0,30,10,2),0,0)
    seat = receiver(Solid(),0,5) ^ box(0,70,-1,16,10,12)
    sample = wall + cap()[0].translate((0,14,0)) + seat.translate((0,-84,0))
    assert len(sample.decompose()) == 3
    save_stl(DOCS/'models/rat01/lock-fit.stl',sample,'RAT-01 / lid, panel and screw keeper / fit sample / mm')


def publish():
    fit_sample()
    for key, make, note in [
        (CAP,cap,'Captive M3 screw cover. Two recessed M3 screws on 20 mm centers. Load the center screw and return spring before fitting the cover.'),
        (GUARD,guard,'60 mm end tile. Fit one M3 retainer to the upper row. The pad takes two 40 × 20 grilles and a 30 × 10 strip.'),
        (MASK,lambda: bulkhead(True),'HC-SR04 end plate. Fit two M3 retainers, two diagonal 4 mm sensor spacers and a 30 × 10 strip under the sonar.'),
        (TAIL,lambda: bulkhead(False),'KCD1 end plate. Snap the switch into the relieved opening. Fit two M3 retainers and two vertical 30 × 10 strips.'),
        (HANDLE,grip,'Lift bridge with paired M3 insert seats on 38 mm centers. The top pair accepts a slotted Deck 9 tray.')]:
        part, planes = make()
        finish(DOCS/'parts'/(key+'.obj'),part,note,planes)
        save_stl(DOCS/'parts'/(key+'.stl'),part,key)


def roof(stock):
    # Half a millimeter running clearance on all four vertical faces.
    lid = blank(stock).translate((-110,-75,0)) ^ box(0,0,-1,219,149,16)
    for s in (-1,1):
        lid = receiver(lid,80*s,5)
    for x,y in FEET:
        lid -= cyl(x,y,-1,1.8,5)
    lid += chamfer(0,0,2.9,138,59,1.6,10)
    lid += chamfer(0,0,4.4,134,55,1.6,9)
    # Flat glue lands. Leave the pod, lift bridges and latch seats mechanical.
    for s in (-1,1):
        lid += chamfer(0,47*s,2.8,140,31,2.2,7)
        for x in (-81,81):
            lid += chamfer(x,52*s,2.8,16,16,2.2,3)
    return lid, {}


def nose_markings(wall):
    # The angular grille is blind. Keep the 2 mm face intact around all seats.
    for s in (-1,1):
        for i in range(3):
            x = 7+4*i
            wall -= prism([(s*x,28),(s*(x+2.5),28),(s*(x+5),32),(s*(x+2.5),32)],1.6,1)
        for i in range(4):
            x = 1.5+3.6*i
            wall -= prism([(s*x,-10),(s*(x+2),-9),(s*(x+2),-21+i*1.6),
                           (s*x,-23+i*1.6)],1.45,1)
    wall -= box(0,-29,1.6,22,2,1)
    return wall, {2:GUN,2.6:ARMOR,1.45:DARK,1.6:RED}



def drill_template():
    """Top view with edge-drilling stations indicated separately."""
    drawing = ['''<svg xmlns="http://www.w3.org/2000/svg" width="297mm" height="210mm" viewBox="0 0 297 210">
<title>RAT-01 lift-off lid · A4 landscape · top view</title>
<style>text{font:3.5px sans-serif;fill:#16202e}.title{font:bold 4.5px sans-serif}</style>
<text x="39" y="12" class="title">RAT-01   /   LIFT-OFF LID    ·    1:1    ·    mm</text>
<text x="39" y="19">A4 landscape at 100%   /   Check the 50 mm line before marking</text>
<path d="M208 11h50 M208 9v4 M258 9v4" stroke="black" stroke-width=".25"/>
<text x="226" y="18">50 mm</text>
<text x="148.5" y="27" text-anchor="middle" class="title">REAR</text>
<g transform="translate(148.5 105) scale(1 -1)" fill="none" stroke="#1b2b36" stroke-width=".2">
<rect x="-110" y="-75" width="220" height="150" stroke-dasharray="1 1"/>
<rect x="-109.5" y="-74.5" width="219" height="149"/>
<path d="M0 -70V70 M-102 0H102" stroke="#7793a3" stroke-dasharray="2 2"/>''']
    # Keep the instrument footprint and cable exit aligned with the printed lid.
    from rat_display import FRONT
    drawing.append(f'<g transform="translate(0 {FRONT})" stroke="#14628a">'
                   '<rect x="-22" y="-17" width="44" height="34" stroke-dasharray="2 1"/>'
                   '<path d="M-6 8H6L8 10V14L6 16H-6L-8 14V10Z"/>'
                   '<circle cx="-18" r="1.8"/><circle cx="18" r="1.8"/>'
                   '<path d="M-21 0h6M-18 -3v6M15 0h6M18 -3v6"/></g>')
    for x,y in FEET:
        drawing.append(f'<g transform="translate({x} {y})" stroke="#c73b00">'
                       '<circle r="1.8"/><path d="M-3 0H3 M0 -3V3"/></g>')
    for f in (-1,1):
        for s in (-1,1):
            x = 80*s
            drawing.append(f'<g transform="translate({x} {-74.5*f}) scale(1 {f})">'
                           '<path d="M0 -6V5 M-1.4 -3L0 0L1.4 -3" stroke="#007676" stroke-width=".45"/></g>')
            drawing.append(f'<text transform="translate({x} {-65*f}) scale(1 -1)" text-anchor="middle">X {x:+}</text>')
    drawing += ['''</g>
<g text-anchor="middle">
<text x="148.5" y="79" class="title">4 × Ø3.6   /   DRILL THROUGH THE TOP</text>
<text x="148.5" y="86">Orange crosshairs   ·   X −83 and +84    /    Y ±19</text>
<text x="148.5" y="122" class="title">4 × Ø3.8   /   DRILL INTO THE EDGES ONLY</text>
<text x="148.5" y="129">Teal arrows   ·   5 mm above underside   ·   5 mm deep from finished edge</text>
<text x="148.5" y="51">Blue · 2 × Ø3.6 at X ±18, Y −47 · cable slot 16 × 8 at Y −35</text>
<text x="148.5" y="188" class="title">FRONT    /    SENSORS</text>
<text x="148.5" y="198">Trim 0.5 mm off each edge. Finished outline 219 × 149. All openings are included in the model.</text>
</g></svg>''']
    (DOCS/'models/rat01/lid-drilling.svg').write_text('\n'.join(drawing)+'\n')

