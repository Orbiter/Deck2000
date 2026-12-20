"""Rebuild the N20 layout reference and flat face mount with manifold3d 4.0.0."""
from collections import defaultdict
import json
from math import cos, sin, tau

from manifold3d import CrossSection, Manifold as Solid

from pcb import box, cyl, export
from variant_mesh import DOCS, save_obj, save_stl

MOTOR = 'motor_n20'
MOUNT = 'mount_n20_030_030_03'
SOURCE = 'https://www.pololu.com/file/0J1487/pololu-micro-metal-gearmotors-rev-6-1.pdf#page=8'
COLORS = dict(brass='deb251', bearings='bd8536', shaft='d5dce3', gears='878c97',
              pinion='b6bfca', can='c9cfd6', cap='242732', steel='a5acb4', tabs='d9b677')
# The gearbox mounting face is at Z=0, with the output pointing toward -Z.
PITCH = 9
SEAT_Y = 5
PLATE = 3
SIGNS = (-1, 1)


def gear(x, y, z, radius, teeth, height, bore):
    # Stylized teeth for the layout view. No specific gear ratio is implied.
    contour = []
    for tooth in range(teeth):
        for fraction, r in [(0,radius-.16),(.23,radius),(.58,radius),(.81,radius-.16)]:
            a = tau*(tooth+fraction)/teeth
            contour.append((r*cos(a),r*sin(a)))
    disk = CrossSection(contour).extrude(height).translate((x,y,z))
    return disk - cyl(x,y,z-.1,bore,height+.2)


def motor():
    groups = defaultdict(list)
    outline = CrossSection.square((8.4,10.4),center=True).offset(.8,quality=32)
    face = outline.extrude(.8)
    for sign in SIGNS:
        face -= cyl(0,sign*PITCH/2,-.1,.8,1)
        x,y = 2.8*sign,3.8*sign
        # Recessed cross-head screws in the two brass spacers.
        face -= cyl(x,y,-.1,1.21,.61)
        head = cyl(x,y,.06,1.1,.45)
        for w,d in [(.33,1.73),(1.73,.33)]:
            head -= box(x,y,0,w,d,.31)
        groups['steel'].append(head)
        for z,h in [(.8,4.2),(5.8,2.4)]:
            groups['brass'].append(cyl(x,y,z,1.37,h))
    # Two compound stages turn on a common pin, one on the middle plate.
    a,b = (2,-1.5),(-1.4,1.05)
    face -= cyl(*a,-.1,.42,1)
    groups['brass'].append(face - cyl(0,0,-1,1.55,2))
    groups['bearings'].append(cyl(0,0,-.7,2,.7)-cyl(0,0,-1,1.55,2))
    groups['shaft'].append(cyl(0,0,-10,1.5,11.85) - box(2,0,-10.1,2,4,9.3))

    middle = outline.extrude(.8).translate((0,0,5))
    for sign in SIGNS:
        middle -= cyl(5*sign,-5*sign,4.9,3.8,1)
    groups['brass'].extend([middle-cyl(*a,4.9,.55,1),outline.extrude(.8).translate((0,0,8.2))])
    groups['steel'].extend([cyl(*a,.06,.42,8.14),cyl(*b,2,.42,3),cyl(0,0,6.1,.3,2.1)])
    groups['gears'].extend([gear(0,0,.85,1.82,32,1,1.5),
                            gear(*a,2,2.84,42,1,.42),
                            gear(*b,3.1,3.03,46,1.45,.42),
                            gear(*a,6,1.93,32,1.55,.42)])
    groups['pinion'].extend([gear(*a,.9,.68,12,1.1,.42),
                             gear(*b,2.05,1.41,21,1.05,.42),
                             gear(*a,3.1,1.22,18,1.5,.42),
                             gear(0,0,6.1,.57,10,1.45,.3)])
    groups['bearings'].append(cyl(*a,4.6,.53,1.4)-cyl(*a,4.5,.42,2))

    # Round can clipped to two flats and stamped with shallow ventilation slots.
    def shell(z,h):
        return Solid.cylinder(h,6,quality=64).translate((0,0,z)) ^ box(0,0,z,10,13,h)

    can = shell(9,14)
    cap = shell(23,1)
    for sign in SIGNS:
        for y in (-1.9,1.9):
            slot = Solid.batch_hull([cyl(0,y,-.5,.28,1).rotate((0,90,0)).translate((5*sign,0,z))
                                     for z in (12.6,17.4)])
            can -= slot
        can -= box(5*sign,0,21.6,1,1.65,2)
        cap += box(4.75*sign,0,21.6,.5,1.6,1.4)
        tab = box(0,3.45*sign,24,1.5,.22,1.6)
        hole = cyl(0,0,-.5,.46,1).rotate((90,0,0)).translate((0,3.45*sign,24.85))
        groups['tabs'].append(tab-hole)
    groups['can'].append(can)
    groups['cap'].append(cap + cyl(0,0,24,2.5,1.2))
    return groups


def mount():
    foot = CrossSection.square((26,6),center=True).translate((0,-10))
    tongue = CrossSection.square((12,20),center=True).translate((0,3))
    flare = CrossSection([(-11,-9),(11,-9),(6,-3),(-6,-3)])
    plate = (foot+tongue+flare).offset(2,quality=32).extrude(PLATE)
    for x in (-10,0,10):
        plate -= cyl(x,-10,-1,1.8,PLATE+2)
    for sign in SIGNS:
        plate -= cyl(0,SEAT_Y+sign*PITCH/2,-1,1,PLATE+2)
    return plate - cyl(0,SEAT_Y,-1,2.3,PLATE+2)


def generate():
    helpers = DOCS/'helpers'
    text, (_, _, cz) = export('N20 micro metal gearmotor', motor(), COLORS)
    (helpers/(MOTOR+'.obj')).write_text(text, encoding='utf-8')
    path = helpers/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[MOTOR] = dict(
        name='N20 · Micro metal gearmotor', facetName='Motors',
        spec='10 × 12 × 35.6 mm · Ø3 mm D-shaft', previewRotation=[-115, -29, -8],
        description='9 mm gearbox without encoder. Two M1.6 face threads on 9 mm centers. Use the N20 face mount.',
        credit='Deck2000 · Original mesh based on the Pololu micro metal gearmotor drawing, page 8, and reference photo',
        source=SOURCE, license='Mesh notes',
        changes='Illustrative gears, posts, can and terminals. Check the gearbox length and screw depth on your motor.',
        placement=dict(kind='motor', drive='n20-d-3x2.5', shaftEnds=[[0,0,round(-10-cz,5)]],
                       thread='M1.6', diameter=1.6, pitch=PITCH, seat=[0,0,round(-cz,5)],
                       mount=MOUNT, mountSeat=[0,SEAT_Y,PLATE/2]))
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    plate = mount()
    save_obj(DOCS/'parts'/(MOUNT+'.obj'), plate,
             '30 x 30 x 3 mm N20 face mount. Use two M1.6 screws on 9 mm centers and two M3 screws on the 10 mm strut grid.')
    save_stl(DOCS/'parts'/(MOUNT+'.stl'), plate, 'Deck2000 N20 face mount in mm')


if __name__ == '__main__':
    generate()
