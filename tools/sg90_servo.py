"""Rebuild the SG90 layout reference and flat mount with manifold3d 4.0.0."""
from collections import defaultdict
import json
from chick_layout import register as register_chick
from duo_layout import register as register_duo
from stride_layout import register as register_stride
from math import cos, sin, tau

from manifold3d import CrossSection, Manifold as Solid

from pcb import box, cyl, export
from variant_mesh import DOCS, save_obj, save_stl

SERVO = 'motor_sg90'
MOUNT = 'mount_sg90_030_040_03'
SOURCE = 'https://www.sigmaelectronica.net/manuals/SG90.pdf'
COLORS = dict(case='1755c4', lid='307fe4', trim='143482', label='191f2c',
              gold='ffe6a1', output='f6f7fc', steel='acb6c5',
              ground='663325', power='ee3531', signal='ff982e')
# Servo coordinates run from the bottom cover toward the bare output (+Z).
PITCH = 27.5
FLANGE = 16
AXIS_Y = 5.2
TIP = 29
LEAD_X = -4.15
SEAT_X = 4
PLATE = 3


def rounded(w, d, r):
    return CrossSection.square((w-2*r,d-2*r),center=True).offset(r,quality=32)


def badge(groups):
    # Recessed black and gold identification panel, on the +X side.
    groups['label'].append(box(5.62,0,4, .14,17,11))
    groups['gold'].append(box(5.73,0,4.4,.08,16.2,10.2) - box(5.73,0,4.6,.2,15.8,9.8))
    groups['gold'].append(box(5.74,0,7.2,.1,15.8,4.6))
    # SG90 in the face plane.
    letters = [('1111','1000','1111','0001','1111'),
               ('1111','1000','1011','1001','1111'),
               ('1111','1001','1111','0001','1111'),
               ('1111','1001','1001','1001','1111')]
    for k,rows in enumerate(letters):
        for i,row in enumerate(rows):
            for j,bit in enumerate(row):
                if bit == '1':
                    groups['label'].append(box(5.87,(5*k+j-9)*.58,10.37-i*.58,.06,.58,.58))


def servo():
    groups = defaultdict(list)
    outline = rounded(11.8,22.2,1.05)
    boot = box(LEAD_X,11,1.58,3.3,1.2,1.44)
    groups['trim'].append(outline.extrude(3.2) + boot)
    groups['case'].append(outline.offset(-.25).extrude(.22).translate((0,0,3.2)))
    body = outline.extrude(FLANGE-3.42).translate((0,0,3.42))
    groups['case'].append(body - box(5.9,0,4,.7,17,11))
    badge(groups)

    # Open slots at the outer edges of the two mounting ears.
    flange = rounded(11.8,32.2,.7).extrude(2).translate((0,0,FLANGE))
    for sign in (-1,1):
        flange -= cyl(0,sign*PITCH/2,FLANGE-1,1,4)
        flange -= box(0,sign*15.3,FLANGE-1,1,3,4)
    groups['lid'].append(flange)
    groups['trim'].append(outline.extrude(.36).translate((0,0,18)))
    lid = outline.extrude(4.14).translate((0,0,18.36))
    for x in (-4.65,4.65):
        for y in (-9.8,9.8):
            lid -= cyl(x,y,21.95,.76,1)
            head = cyl(x,y,21.95,.64,.41)
            head -= box(x,y,22.18,1,.21,.4) + box(x,y,22.18,.21,1,.4)
            groups['steel'].append(head)
    groups['lid'].append(lid)
    tower = cyl(0,AXIS_Y,22.5,5.75,3.7) + cyl(0,-.4,22.5,2.55,3.7)
    groups['lid'].append(tower)
    groups['trim'].append(cyl(0,AXIS_Y,26.2,5.45,.3))
    # Illustrated spline and central horn screw pilot, not a mating tooth profile.
    teeth = [(r*cos(i*tau/42),r*sin(i*tau/42)) for i in range(42)
             for r in [2.4 if i%2 else 2.19]]
    shaft = CrossSection(teeth).extrude(TIP-26.5).translate((0,AXIS_Y,26.5))
    groups['output'].append(shaft-cyl(0,AXIS_Y,26.7,.78,3))

    # Show the wire exit and bend, without fixing a long flexible harness in space.
    for i,wire in enumerate(('ground','power','signal')):
        x = LEAD_X+(i-1)*.92
        lead = cyl(0,0,0,.43,.75).rotate((-90,0,0)).translate((x,11.6,2.3))
        bend = CrossSection.circle(.43,quality=32).translate((1.5,0))
        elbow = Solid.revolve(bend,quality=48,revolve_degrees=90).rotate((90,0,90))
        lead += elbow.translate((x,12.35,.8))
        groups[wire].append(lead + cyl(x,13.85,0,.43,.8))
    return groups


def mount():
    plate = rounded(30,40,2.5).extrude(PLATE)
    opening = rounded(12.8,23.2,.7).translate((SEAT_X,0))
    relief = rounded(3.8,4.7,.65).translate((SEAT_X+LEAD_X,12.8))
    plate -= (opening+relief).extrude(PLATE+2).translate((0,0,-1))
    for sign in (-1,1):
        plate -= cyl(SEAT_X,sign*PITCH/2,-1,1.25,PLATE+2)
    for y in (-10,0,10):
        plate -= cyl(-10,y,-1,1.8,PLATE+2)
    return plate


def generate():
    components = DOCS/'components'
    text, (_, _, cz) = export('SG90 9 g micro servo',servo(),COLORS)
    (components/(SERVO+'.obj')).write_text(text,encoding='utf-8')
    path = components/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[SERVO] = dict(
        name='SG90 · 9 g micro servo', facetName='Servos, Motors & Drivers',
        spec='22.2 × 11.8 mm case · 32.2 mm across tabs',
        previewRotation=[-16,-32,-40],
        description='Micro servo with a bare output spline and two mounting tabs on 27.5 mm centers. Route the leads through the relief in the chosen bracket.',
        credit='Deck2000 · Original mesh based on the SG90 dimension drawing and reference photo',
        source=SOURCE, license='Mesh notes',
        changes='Approximate bare shaft, cover and lead exit. Horn, plug and flexible cable run omitted. Check tab spacing on your servo.',
        placement=dict(kind='motor', drive='sg90-spline', shaftEnds=[[0,AXIS_Y,TIP-cz]],
                       diameter=2,pitch=PITCH,seat=[0,0,FLANGE-cz],
                       mountModels=['robot-pan-tilt','robot-twin-gripper'],
                       relatedParts={'mount_sg90_pan_090_040_03':'Pan-tilt platform mount via double horn'},
                       mounts=[dict(mount=MOUNT,mountSeat=[SEAT_X,0,PLATE/2],label='Single rail plate'),
                               dict(mount='mount_sg90_double_040_040_03',mountSeat=[0,0,1.5],label='Double-sided plate'),
                               dict(mount='mount_sg90_tilt_040_049_015',mountSeat=[0,4.3,-4.5],label='Pan-tilt servo mount'),
                               dict(mount='mount_sg90_twin_090_040_03',mountSeats=[[-25,0,1.5],[25,0,1.5]],label='Twin bracket')]))
    register_chick(SERVO, entries[SERVO]['placement'])
    register_stride(SERVO, entries[SERVO]['placement'])
    register_duo(SERVO, entries[SERVO]['placement'])
    path.write_text(json.dumps(dict(sorted(entries.items())),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    plate = mount()
    save_obj(DOCS/'parts'/(MOUNT+'.obj'),plate,
             '30 x 40 x 3 mm SG90 servo mount. Feed the cable through the relief. Use two M2 bolts at 27.5 mm pitch and two M3 screws on the 10 mm strut grid.')
    save_stl(DOCS/'parts'/(MOUNT+'.stl'),plate,'Deck2000 SG90 servo mount in mm')


if __name__ == '__main__':
    generate()
