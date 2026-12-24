"""Rebuild both N20 references and their shared mounts with manifold3d 4.0.0."""
from collections import defaultdict
import json
from chick_layout import register as register_chick
from math import cos, sin, tau

from manifold3d import CrossSection, Manifold as Solid

from pcb import box, cyl, export
from variant_mesh import DOCS, save_obj, save_stl

MOTOR = 'motor_n20'
ENCODER = 'motor_n20_encoder'
MOUNT = 'mount_n20_030_030_03'
CORNER = 'mount_n20_corner_043_040_023'
ANGLE = 'mount_n20_angle_030_025_030'
ENCODER_SOURCE = 'https://www.pololu.com/file/0J949/micro-metal-gearmotors-dimensions.pdf#page=2'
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


def motor(encoder=False):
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
        if encoder:
            continue
        tab = box(0,3.45*sign,24,1.5,.22,1.6)
        hole = cyl(0,0,-.5,.46,1).rotate((90,0,0)).translate((0,3.45*sign,24.85))
        groups['tabs'].append(tab-hole)
    groups['can'].append(can)
    groups['cap'].append(cap + cyl(0,0,24,2.5,1.2))
    if encoder:
        add_encoder(groups)
    return groups


def add_encoder(g):
    # Pololu side-entry 12 CPR version. The six-pin socket opens along +X.
    # This asymmetry moves the center of the OBJ away from the shaft axis.
    def cover(width, z, depth):
        shape = CrossSection.square((6, width-4), center=True).offset(2, quality=32)
        return shape.extrude(depth).translate((0, 0, z))

    base = cover(13.6, 24, 4.3)
    rear = cover(12.5, 28.3, 3.7)
    cavity = box(1, 0, 25.5, 10.4, 10.4, 5.85)
    opening = box(5, 0, 25.5, 4, 10.4, 6.6)
    g['cap'].append((base+rear)-cavity-opening-cyl(0,0,23.9,2.6,1.6))
    # Sensor PCB, rear shaft and magnetic disc under the cover.
    pcb = box(2.8, 0, 25.6, 12.4, 9.6, .8)-cyl(0, 0, 25.5, 1, 1.1)
    pcb -= cyl(8.35, 0, 25.5, .85, 1.1)
    pcb -= box(9, 0, 25.5, 1.3, 1.7, 1.1)
    g['pcb'].append(pcb)
    g['shaft'].append(cyl(0, 0, 25.2, .5, 5.65))
    g['magnet'].append(cyl(0, 0, 27.5, 3.55, 3.35)-cyl(0, 0, 27.4, .5, 3.6))
    for sign in SIGNS:
        g['steel'].append(box(0, 3.6*sign, 24, 1, .32, 1.6))
        g['chip'].append(box(0, 3.6*sign, 26.4, 2.2, 1.35, .8))
    # Connector shell and recessed contacts. Cable and plug are not installed.
    socket = box(6.6, 0, 26.4, 4.1, 8.1, 2.9)-box(7.5, 0, 26.82, 4.1, 7.24, 2.06)
    g['socket'].append(socket)
    for i in range(6):
        y = i-2.5
        g['tabs'].extend([box(6.77, y, 27.65, 2.64, .25, .28),
                          box(4.25, y, 26.4, .6, .35, .38)])


def face_bores(plate, y):
    for sign in SIGNS:
        plate -= cyl(0, y+sign*PITCH/2, -1, 1, PLATE+2)
    return plate - cyl(0, y, -1, 2.3, PLATE+2)


def mount():
    foot = CrossSection.square((26,6),center=True).translate((0,-10))
    tongue = CrossSection.square((12,20),center=True).translate((0,3))
    flare = CrossSection([(-11,-9),(11,-9),(6,-3),(-6,-3)])
    plate = (foot+tongue+flare).offset(2,quality=32).extrude(PLATE)
    for x in (-10,0,10):
        plate -= cyl(x,-10,-1,1.8,PLATE+2)
    return face_bores(plate, SEAT_Y)


def corner_mount():
    """Reversible 3 mm shell. Print shaft face down with the return upright."""
    # The origin is the axle. The 20 mm return starts 25 mm from it.
    outline = [(-15,.5),(-14.5,0),(26,0),(28,2),(28,22.5),
               (27.5,23),(25,23),(25,3),(-15,3)]
    shell = CrossSection([outline]).extrude(40).translate((0,0,-20)).rotate((90,0,0))
    for y in (-15,15):
        for x in (-10,0):
            shell -= cyl(x,y,-1,1.8,5)
    return face_bores(shell,0)


def angle_mount():
    # Print on the outer face (Z=0). In use, -Y is the underside of the foot.
    # Shaft center 15 mm above the rail. Keep the rear and plug side open.
    foot = box(0, -13.5, 0, 30, PLATE, 30)
    face = CrossSection([(-15,-15),(15,-15),(15,-6),(8,10),(-8,10),(-15,-6)])
    bracket = foot + face.extrude(PLATE)
    for sign in SIGNS:
        # Buttresses finish before the first row of screw heads.
        x = sign*7.5
        rib = Solid.batch_hull([box(x, -5, 2, 3, 15, 1), box(x, -12, 2, 3, 1, 9)])
        bracket += rib
    for z in (15, 25):
        for x in (-10, 0, 10):
            bracket -= cyl(0, 0, -1, 1.8, PLATE+2).rotate((90,0,0)).translate((x,-12,z))
    return face_bores(bracket, 0)


def placement(center):
    # The side socket shifts the OBJ center off the shaft axis.
    x, y, z = (round(-v, 5) or 0 for v in center)
    return dict(kind='motor', drive='n20-d-3x2.5', thread='M1.6', diameter=1.6, pitch=PITCH,
                shaftEnds=[[x, y, round(z-10, 5)]], seat=[x, y, z],
                relatedParts={'wheel_n20_038_038_014':'38 mm D-shaft wheel',
                              'tire_sport_048_048_014':'48 mm tire'},
                mounts=[dict(mount=MOUNT, label='Flat face mount', mountSeat=[0, SEAT_Y, PLATE/2]),
                        dict(mount=CORNER, label='Reversible corner mount', mountSeat=[-6.5,0,-8.5]),
                        dict(mount=ANGLE, label='Right-angle mount', mountSeat=[0, 2.5, -12])])


def generate():
    components = DOCS/'components'
    plate, bracket, corner = mount(), angle_mount(), corner_mount()
    plain, encoded = motor(), motor(encoder=True)
    for groups in (plain, encoded):
        for part, y in ((plate, SEAT_Y), (bracket, 0), (corner, 0)):
            for solids in groups.values():
                for solid in solids:
                    if (part ^ solid.translate((0, y, PLATE))).volume() > 1e-6:
                        raise ValueError('N20 intersects mount')
    text, center = export('N20 micro metal gearmotor', plain, COLORS)
    (components/(MOTOR+'.obj')).write_text(text, encoding='utf-8')
    path = components/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[MOTOR] = dict(
        name='N20 gearmotor · Without encoder', facetName='Servos, Motors & Drivers',
        spec='10 × 12 × 35.6 mm · Ø3 mm D-shaft', previewRotation=[-115, -29, -8],
        description='Micro metal gearmotor with a 9 mm gearbox. Fits all three N20 mounts using two M1.6 face screws on 9 mm centers.',
        credit='Deck2000 · Original mesh based on the Pololu micro metal gearmotor drawing, page 8, and reference photo',
        source=SOURCE, license='Mesh notes',
        changes='Illustrative gears, posts, can and terminals. Check the gearbox length and screw depth on your motor.',
        placement=dict(placement(center),mountModels=['rat01-mini']))
    colors = dict(COLORS, pcb='294b46', socket='faf0db', magnet='39383b', chip='191c22')
    text, center = export('N20 micro metal gearmotor with 12 CPR encoder', encoded, colors)
    (components/(ENCODER+'.obj')).write_text(text, encoding='utf-8')
    entries[ENCODER] = dict(
        name='N20 gearmotor · With encoder', facetName='Servos, Motors & Drivers',
        spec='14 × 13.6 × 42 mm · Ø3 mm D-shaft', previewRotation=[-115, -29, -8],
        description='Pololu #5133, 30:1 MP 6 V gearmotor. 12 CPR quadrature encoder with a six-pin side socket. Fits all three N20 mounts.',
        credit='Deck2000 · Original geometry based on Pololu motor dimensions',
        source=ENCODER_SOURCE, license='Mesh notes',
        changes='Allow 32.5 mm behind the face and extra space for the side plug. Encoder internals and socket details are approximate.',
        placement=placement(center))
    register_chick(MOTOR, entries[MOTOR]['placement'])
    path.write_text(json.dumps(entries, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    save_obj(DOCS/'parts'/(MOUNT+'.obj'), plate,
             '30 x 30 x 3 mm N20 face mount for both motor versions. Use two M1.6 screws on 9 mm centers and two M3 screws on the 10 mm strut grid. Check screw depth.')
    save_stl(DOCS/'parts'/(MOUNT+'.stl'), plate, 'Deck2000 N20 face mount in mm')

    save_obj(DOCS/'parts'/(CORNER+'.obj'),corner,
             'Reversible N20 corner mount with a 20 mm return. Print shaft face down. Two M1.6 screws on 9 mm centers. Use either pair of M3 holes on 10 mm centers. Axle 20 mm above the base and 25 mm from the inside of the return.')
    save_stl(DOCS/'parts'/(CORNER+'.stl'),corner.translate((15,20,0)),CORNER)

    save_obj(DOCS/'parts'/(ANGLE+'.obj'), bracket,
             'N20 right-angle mount, with or without encoder. Axle 15 mm above base. Print on the shaft face. Fit M3 rail screws on the 10 mm grid first, then two M1.6 face screws at 9 mm pitch. Check screw depth.')
    save_stl(DOCS/'parts'/(ANGLE+'.stl'), bracket, 'Deck2000 N20 right-angle mount in mm')


if __name__ == '__main__':
    generate()
