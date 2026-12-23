"""Lift-off hardware and reliefs for the RAT-01. Coordinates in mm."""
from collections import defaultdict
from math import sqrt

from manifold3d import CrossSection, Manifold as Solid
from pcb import box, cyl
from variant_mesh import DOCS, blank, save_stl

CAP = 'retainer_m3_030_010_005'
GUARD = 'plate_end_050_080_008'
WIDE_GUARD = 'plate_end_060_080_008'
HANDLE = 'handle_bridge_020_084_032'
MASK = 'plate_sonar_080_050_008'
TAIL = 'plate_switch_080_050_008'
STROKE = 3.65
DARK, GUN, ARMOR = '151c29', '303c50', '4c5c71'
RED, ICE, BONE, GOLD = 'ff4819', '3ef4e4', 'edf1e8', 'ffbd20'
FEET = [(x,y) for x in (-83,84) for y in (-20,20)]
PAD_HEIGHT = 8
INSERT_DEPTH = 6.8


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
    # The thicker wall pads move the cover out. Keep the captive screw's
    # stop at its original depth so the spring and release stroke still fit.
    stop = 6 + STROKE - PAD_HEIGHT
    part -= cyl(0,0,-1,3.3,stop+1)
    part -= cyl(0,0,stop-.1,1.95,6)     # key passes, head cannot
    for s in (-1,1):
        part -= box(4.05*s,0,4.4,1.2,5,1)
    return part, {4.7:ARMOR,4.4:ICE,5:GOLD}


def station(wall,x,y):
    # Local +Z points outwards. A small compression spring lives entirely
    # inside the central counterbore when tight. 1.55 mm of web remains.
    wall += chamfer(x,y,0,30,10,PAD_HEIGHT,2)
    wall -= cyl(x,y,3,3.3,PAD_HEIGHT)
    wall -= cyl(x,y,1.55,2.25,3)
    wall -= cyl(x,y,-1,1.8,4)
    for dx in (-10,10):
        wall -= cyl(x+dx,y,PAD_HEIGHT-INSERT_DEPTH,2,INSERT_DEPTH+1)
    return wall


def latch(add,joints,key,cover,x,sign,z,plate,row,rim=75):
    """Sign is the outward Y direction. All six fasteners use the same pair of SKUs."""
    rot = (90*sign,0,0)
    add(key+'-cap',CAP,(x,(75+PAD_HEIGHT+2.5)*sign,z),(90,0,180 if sign>0 else 0),'#'+GOLD)
    add(key+'-lock','screw_m3_06',(x,76.5*sign,z),rot,'#a6b1bc')
    add(cover+'-'+key+'-socket','insert_m3_5p7',(x,(rim-2.85)*sign,z),rot,'#da9a42')
    for side in ('a','b'):
        joints.append(dict(id=key+'-cap-'+side,kind='insertScrew',
                           through=dict(instance=key+'-cap',port=side),
                           seat=dict(instance=plate,port=row+side),
                           insert='insert_m3_5p7',screw='screw_m3_06'))


def end_tile():
    """50 mm reversible end with a central keeper and two trim lands."""
    wall = chamfer(0,40,0,50,80,2,2)
    wall += chamfer(0,39.5,1.8,43,43,3.2,1.5)
    wall += chamfer(0,11,1.8,32,12,3.2,1)
    for x in (-20,20):
        for y in (5,15,65):
            wall -= cyl(x,y,-1,1.8,7)
    for x in (-10,0,10):
        wall -= cyl(x,65,-1,1.8,5)
    # The upper trim land also takes a through-bolted 20 mm sensor carrier.
    # Keep the entire outer rim for the adhesive on the standard grille.
    for x in (-10,10):
        wall -= cyl(x,50,-1,1.5,7)
    wall -= chamfer(0,46,-1,15,4,7,.6)
    return station(wall,0,75), {}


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
    """One pair of 80 × 50 plates for the 80 and 120 mm frames."""
    wall = chamfer(0,25,0,80,50,2,2)
    for s in (-1,1):
        wall = station(wall,15*s,45)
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
        for z in (-1,32-INSERT_DEPTH):
            part -= cyl(0,sign*20,z,2,INSERT_DEPTH+1)
        part -= chamfer(0,sign*31,-1,12,11,11,2)
        for y in (-7,-2,3):
            part -= box(10*sign,y,23,3,2,6)
    part -= box(0,0,30,22,26.6,3)
    return part, {}


def fit_sample():
    """Lay out one retainer, a wall section and the actual rim seat for a trial print."""
    wall = station(box(0,0,0,30,10,2),0,0)
    frame = blank('frame-c_holes-a_080_150_10').translate((-55,-75,0))
    seat = frame ^ box(0,70,-1,10,10,12)
    sample = wall + cap()[0].translate((0,14,0)) + seat.translate((0,-84,0))
    assert len(sample.decompose()) == 3
    save_stl(DOCS/'models/rat01/lock-fit.stl',sample,'RAT-01 / lid, panel and screw keeper / fit sample / mm')


def publish():
    fit_sample()
    for key, make, note in [
        (CAP,cap,'Captive M3 screw cover for the 8 mm pad with two screws on 20 mm centers. Load the center screw and spring before fitting the cover.'),
        (GUARD,end_tile,'50 mm reversible latch plate. Two 40 × 20 trim lands and one 30 × 10 strip. The upper grille swaps for a sensor tile on 20 mm centers.'),
        (WIDE_GUARD,guard,'60 mm end tile. Fit one M3 retainer to the upper row. The pad takes two 40 × 20 grilles and a 30 × 10 strip.'),
        (MASK,lambda: bulkhead(True),'HC-SR04 end plate. Fit two M3 retainers, two diagonal 4 mm sensor spacers and a 30 × 10 strip under the sonar.'),
        (TAIL,lambda: bulkhead(False),'KCD1 end plate. Snap the switch into the relieved opening. Fit two M3 retainers and two vertical 30 × 10 strips.'),
        (HANDLE,grip,'Lift bridge with Ø4 × 6.8 mm insert seats on 40 mm centers at both faces. The top pair accepts a slotted tray.')]:
        if key in (GUARD,WIDE_GUARD,MASK,TAIL):
            note += ' Each 8 mm retainer pad has two Ø4 × 6.8 mm seats on 20 mm centers.'
        part, planes = make()
        finish(DOCS/'parts'/(key+'.obj'),part,note,planes)
        save_stl(DOCS/'parts'/(key+'.stl'),part,key)
