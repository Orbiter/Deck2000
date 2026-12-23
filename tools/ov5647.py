"""Denash wide-angle camera, strut plate and SG90 pan bracket. Requires manifold3d 4.0.0."""
from collections import defaultdict
import json
from chick_layout import register as register_chick
from duo_layout import register as register_duo
from stride_layout import register as register_stride

from manifold3d import CrossSection, Manifold as Solid

from pcb import ROOT, box, cyl, export, legend
from variant_mesh import DOCS, save_obj, save_stl

CAMERA = 'electronics_ov5647_wide'
HORN = 'moving-parts_sg90_double_horn'
FIXED = 'mount_ov5647_strut_040_050_06'
PAN = 'mount_ov5647_sg90_040_040_22'
NAME = 'Denash OV5647 · 5 MP wide-angle camera'
ARM = 'SG90 · Double servo horn'
# The photo gives the envelope only. Measure the actual PCB and horn before printing.
PITCH = 28
HOLES = [(x,y) for y in (-PITCH/2,PITCH/2) for x in (-PITCH/2,PITCH/2)]
ARM_RADII = [7,9,11,13,15]
PAD, TOP = .03, 1.63
COLORS = dict(pcb='187853', gold='d9ac60', trace='0b5538', shell='25272a', black='101216',
              rim='39393e', metal='c4c6c5', ceramic='bfa47b', latch='ebe8df', tape='227bc9',
              glass='202a36', coat='483244', iris='17515a', pupil='09101b')


def rounded(w,d,r):
    return CrossSection.square((w-2*r,d-2*r),center=True).offset(r,quality=32)


def camera():
    g = defaultdict(list)
    pcb = rounded(32,32,1).extrude(TOP-PAD).translate((0,0,PAD))
    for x,y in HOLES:
        bore = cyl(x,y,-1,1.1,4)
        sleeve = cyl(x,y,PAD,1.16,TOP-PAD)
        pcb -= sleeve
        g['gold'].append(sleeve-bore)
        for z in [0,TOP]:
            g['gold'].append(cyl(x,y,z,1.84,PAD)-bore)
    g['pcb'].append(pcb)

    # Fifteen contacts and a short blue stiffener inside the side-entry CSI latch.
    g['shell'].append(box(-13.5,0,TOP,4.6,21.8,2.4)-box(-15,0,TOP+.8,4,17.2,.69))
    g['latch'].append(box(-12.9,0,TOP+2.4,3.2,20.7,.45))
    g['tape'].append(box(-14.5,0,TOP+.92,3,16,.33))
    for i in range(-7,8):
        g['metal'].append(box(-10.56,i,TOP,1.28,.45,.32))
    for sign in (-1,1):
        for i in range(3):
            y = sign*(12.5+.56*i)
            g['trace'].append(box(0,y,TOP,17+i,.2,.018))
        for x in (-9.1,-6.8,-4.5,4.5,6.8,9.1):
            y = sign*10.9
            g['ceramic' if x in (-9.1,4.5,9.1) else 'shell'].append(box(x,y,TOP,1.35,1.26,.9))
            for dy in (-.88,.88):
                g['metal'].append(box(x,y+dy,TOP,1.4,.5,.92))
        g['shell'].append(box(12,sign*6,TOP,2.6,3.6,1.15))
        for i in range(3):
            g['metal'].append(box(13.71,sign*(5+i),TOP,.82,.39,.45))
    g['metal'].append(box(11.9,0,TOP,2.2,4.5,.9))

    base = rounded(17.6,17.6,.6).extrude(7).translate((0,0,TOP))
    for y in (-10,10):
        base += cyl(0,y,TOP,2,7) + box(0,y*.9,TOP,4,2,7)
        base -= cyl(0,y,TOP+3,.72,4.2)
    g['shell'].append(base)
    # Turned barrel and front retaining rings. Radii are estimated from the photo.
    def turn(color, profile):
        g[color].append(Solid.revolve(CrossSection(profile),quality=72))
    turn('black',[(0,8.63),(7.7,8.63),(7.7,9.3),(7.35,9.5),(7.35,17.7),
                  (9.5,18.3),(9.5,19),(0,19)])
    turn('shell',[(0,19),(10.2,19),(10.6,19.4),(10.6,21.4),(10.3,21.7),(0,21.7)])
    # Tangential lettering on the wide retaining ring.
    for i,letter in enumerate('IR 1.7MM 5MP'):
        ink = defaultdict(list)
        if letter == '.':
            ink['latch'].append(cyl(.55,0,0,.12,.025))
        else:
            legend(ink,letter,0,0,0,1.14,'latch')
        for stroke in ink['latch']:
            raised = stroke.rotate((0,0,-90)).rotate((90,0,0)).translate((0,-10.61,20.4))
            g['latch'].append(raised.rotate((0,0,(i-5.5)*6.1)))
    turn('black',[(0,21.7),(9,21.7),(9.15,21.95),(9.15,22.95),(0,22.95)])
    turn('rim',[(7.5,22.95),(9.15,22.95),(8.88,23.22),(7.5,23.22)])
    # Concentric coated areas follow the same convex surface, without textures.
    def height(r):
        return 25-2.05*(r/7.5)**2
    for inner,outer,color in [(0,2.4,'pupil'),(2.4,3.25,'iris'),(3.25,4.6,'black'),
                              (4.6,5,'shell'),(5,6.8,'glass'),(6.8,7.5,'coat')]:
        curve = [(r,height(r)) for r in [outer,(inner+outer)/2,inner]]
        turn(color,[(inner,22.95),(outer,22.95)]+curve)
    return g


def horn():
    # The hub slips over the existing servo helper's shaft. Its tip seats 2.2 mm in.
    hub = cyl(0,0,0,4.2,4.2) - cyl(0,0,-1,2.5,3.2) - cyl(0,0,2,1.1,3)
    for sign in (-1,1):
        wing = Solid.batch_hull([cyl(0,0,2.2,3.5,2),cyl(sign*15.3,0,2.2,2.2,2)])
        hub += wing - cyl(0,0,2,1.1,3)
        for r in ARM_RADII:
            hub -= cyl(sign*r,0,2,.65,3)
    return hub


def backing(cy, height):
    plate = rounded(40,height,3).extrude(3)
    # A diamond opening keeps the pan bracket printable standing on its foot.
    window = rounded(15,15,1.4).rotate(45).extrude(5).translate((0,cy,-1))
    return plate-window


def seats(plate,cy,pan=False):
    for x,y in HOLES:
        post = cyl(x,y+cy,3,2.8,3)
        if pan:
            # Slope the underside of each forward-facing pad toward the upright.
            post = Solid.batch_hull([post,cyl(x,y+cy-3,3,2.8,.01)])
        plate += post
        plate -= cyl(x,y+cy,-1,1.4,8)
    return plate


def strut_mount():
    plate = seats(backing(5,50),5)
    for x in (-10,0,10):
        plate -= cyl(x,-20,-1,1.8,5)
    return plate


def pan_mount():
    # Model in camera axes. The foot spans Z = -16..6, with a pivot at Z = -9.
    foot = rounded(40,22,2).extrude(3).rotate((-90,0,0)).translate((0,-20,-5))
    foot -= cyl(0,0,0,3.2,5).rotate((-90,0,0)).translate((0,-21,-9))
    upright = backing(0,40)
    for side in (-1,1):
        slot = Solid.batch_hull([cyl(side*r,0,0,1.2,5) for r in (6.5,15.5)])
        foot -= slot.rotate((-90,0,0)).translate((0,-21,-9))
        # Leave space for the PCB nuts and a driver above each horn slot.
        rib = CrossSection([(-17,-14),(-3,0),(-17,0)]).extrude(2.6)
        upright += rib.rotate((90,0,90)).translate((18.4*side-1.3,0,0))
    return seats(upright+foot,0,True)


def generate():
    groups = camera()
    text,center = export(NAME,groups,COLORS)
    assert center == [0,0,12.5]
    (ROOT/(CAMERA+'.obj')).write_text(text,encoding='utf-8')
    arm = horn()
    arm_text,_ = export(ARM,{'arm':[arm]},dict(arm='eeeae1'))
    (ROOT/(HORN+'.obj')).write_text(arm_text,encoding='utf-8')
    fixed,pan = strut_mount(),pan_mount()
    # In bracket coordinates the top of the horn rests on the -Y face.
    installed = arm.rotate((-90,0,0)).translate((0,-24.2,-9))
    if (pan ^ installed).volume()>1e-6:
        raise ValueError('Horn intersects the bracket')
    for part,body,offset,description in [
        (FIXED,fixed,5,'40 x 50 x 6 mm OV5647 strut mount. Fit four M2 bolts on 28 mm centers. Use two M3 screws in the 10 mm rail row.'),
        (PAN,pan,0,'40 x 40 x 22 mm OV5647 pan bracket. Fit four M2 bolts on 28 mm centers. Fasten the slotted foot to an SG90 double horn. Print with the foot down.')]:
        for solids in groups.values():
            for s in solids:
                if (body ^ s.translate((0,offset,6))).volume()>1e-6:
                    raise ValueError(f'Camera intersects {part}')
        save_obj(DOCS/'parts'/(part+'.obj'),body,description)
        save_stl(DOCS/'parts'/(part+'.stl'),body,'Deck2000 '+part+' in mm')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[CAMERA] = dict(
        name=NAME, facetName='Sensors', spec='32 × 32 × 25 mm · 1.7 mm lens · CSI',
        previewRotation=[-22,15,12],
        description='5 MP wide-angle Raspberry Pi camera. Lens faces +Z. Route the CSI ribbon toward −X and leave slack for panning.',
        credit='Deck2000 · Original mesh based on the supplied Denash photo. Related 32 mm camera linked for comparison.',
        source='https://www.waveshare.com/product/raspberry-pi/cameras/rpi-camera-i.htm', license='Mesh notes',
        changes='Estimated 28 × 28 mm hole pattern, Ø2.2 mm bores, lens profile and connector. Check your board before printing.',
        placement=dict(kind='pcb',bottom=PAD-12.5,holes=HOLES,diameter=2.2,fastener='M2',
                       seat=[0,0,-12.5],opticalCenter=[0,0,12.5],
                       mountModel='robot-pan-tilt',
                       mounts=[dict(mount=FIXED,label='Strut mount',mountSeat=[0,5,3]),
                               dict(mount='mount_ov5647_yoke_040_053_018',label='Tilt U-bracket',
                                    mountSeat=[0,-1.5,-3],adapter=HORN,socket=[0,-26.5,0],
                                    socketNormal=[0,-1,0]),
                               dict(mount=PAN,label='Servo mount',mountSeat=[0,0,11],adapter=HORN,
                                    socket=[0,-20,-4],socketNormal=[0,-1,0])]))
    entries[HORN] = dict(
        name=ARM,facetName='Moving Parts',spec='35 × 8.4 × 4.2 mm · 2 arms',
        description='Double arm for a 9 g SG90 servo. Seat the hub on the output spline and attach the pan bracket to the flat face.',
        credit='Deck2000 · Original SG90 accessory mesh based on a typical double horn',
        source='https://www.nznelectronics.co.nz/apps/nzn/doc/sg90-micro-servo-9g/46760462090336#page=2',
        license='Mesh notes',changes='Illustrative socket, thickness and Ø1.3 mm linkage holes. Verify screw fit and clearance on your horn.',
        placement=dict(kind='horn',drive='sg90-spline',socket=[0,0,.1],face=[0,0,2.1],radii=ARM_RADII,
                       mountModels=['robot-pan-tilt','robot-twin-gripper'],
                       mounts=[dict(mount='mount_sg90_pan_090_040_03',label='Pan-tilt platform mount',mountSeat=[0,0,-1.5]),
                               dict(mount='mount_sg90_claw_030_084_05',label='Gripper finger',
                                    mountSeat=[-10,-22,-2.5],reversible=True,slotAxis=1)]))
    register_chick(HORN, entries[HORN]['placement'])
    register_stride(HORN, entries[HORN]['placement'])
    register_duo(HORN, entries[HORN]['placement'])
    path.write_text(json.dumps(dict(sorted(entries.items())),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    generate()
