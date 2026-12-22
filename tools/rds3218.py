"""Original RDS3218 kit layout, printable grid adapters and example (manifold3d 4)."""
from collections import defaultdict
import json
from math import cos, radians, sin

from manifold3d import CrossSection, Manifold as Solid
from pcb import box, cyl, export, legend
from variant_mesh import DOCS, save_obj, save_stl

SERVO = 'motor_rds3218'
YOKE = 'moving-parts_rds3218_yoke'
FLAT = 'mount_rds3218_040_030_03'
ANGLE = 'mount_rds3218_angle_050_030_025'
MODEL = 'rds3218'
SOURCE = 'https://aifitlab.com/products/dsservo-rds3218-servo-motor'
COLORS = dict(case='252934', band='c42727', edge='891b24', silver='c4cbd0',
              steel='606977', brass='e7ab3b', ink='fff3e1', red='e32d27',
              brown='693224', orange='ff801f', fork='8c99aa')
# The axis runs along Y at Z=10. The kit's two mounting faces have slightly
# different lateral centers. Keep these offsets when rotating the moving end.
BASE_Y, ARM_Y = -.1, .8
PIVOT_Z = 10
CROSS = [(7,0),(-7,0),(0,7),(0,-7)]
DIAGONAL = [(x,y) for x in (-7.425,7.425) for y in (-7.425,7.425)]


def axle(x, y, z, r, length):
    return cyl(0,0,0,r,length).rotate((-90,0,0)).translate((x,y,z))


def bridge(y, span, z, moving):
    # Short and long aluminum channels both have a central 9.9 mm square.
    web = box(0,y,z,20,span,2) - cyl(0,y,z-1,3,4)
    for dx in (-4.95,4.95):
        for dy in ([-14.85,-4.95,4.95,14.85] if moving else [-4.95,4.95]):
            web -= cyl(dx,y+dy,z-1,1.5,4)
    return web


def moving_yoke():
    fork = bridge(ARM_Y,55.6,35,True)
    for y in (-27,26.6):
        cheek = box(0,y+1,10,20,2,26) + axle(0,y,10,10,2)
        cheek -= axle(0,y-1,10,4,4)
        for x,z in CROSS + [(-4.95,4.95),(4.95,4.95)]:
            cheek -= axle(x,y-1,10+z,1.5,4)
        fork += cheek
    return fork


def motor():
    g = defaultdict(list)
    # Molded end covers and the red aluminum center band.
    for y,depth,color in [(-20.2,10.2,'case'),(-10,1,'edge'),(-9,16,'band'),
                          (7,1,'edge'),(8,12,'case')]:
        section = CrossSection.square((17,37),center=True).offset(1.5,quality=24)
        shell = section.extrude(depth).rotate((-90,0,0)).translate((0,y,0))
        if color == 'case':
            rear = y < 0
            for x,z in DIAGONAL if rear else CROSS:
                shell -= axle(x,-21 if rear else 16,-10+z,.85,6)
            for x in (-7.5,7.5):
                seat = -20.2 if rear else 19.2
                shell -= axle(x,seat,17.5,1.85,1)
                head = axle(x,seat+.1,17.5,1.67,.68)
                for w,h in ((2.3,.44),(.44,2.3)):
                    head -= box(x,seat+(.15 if rear else .66),17.5-h/2,w,.34,h)
                g['steel'].append(head)
        g[color].append(shell)

    # Body label on each broad face. No external texture or logo.
    for sign in (-1,1):
        art = defaultdict(list)
        legend(art,'RDS3218',-1,0,10,3.8,'ink')
        for line in art['ink']:
            g['ink'].append(line.rotate((0,90,90)).rotate((0,0,90*sign)))
    g['case'].append(box(0,-12,20,6,3,2))
    for x,col in [(-1.6,'brown'),(0,'red'),(1.6,'orange')]:
        g[col].append(cyl(x,-12,22,.72,3))

    fixed = bridge(BASE_Y,44.2,-27,False)
    for y,rear in [(-22.2,True),(20,False)]:
        cheek = box(0,y+1,-26,20,2,26) - axle(0,y-1,-10,4,4)
        for x,z in DIAGONAL if rear else CROSS:
            cheek -= axle(x,y-1,-10+z,1.1,4)
        fixed += cheek
    g['silver'].append(fixed)

    # Separate output and follower discs. No second power transmission implied.
    for rear in (False,True):
        y = -25 if rear else 24.6
        g['case'].append(axle(0,-21.8 if rear else 20,10,6.1,1.6))
        g['steel' if rear else 'brass'].append(axle(0,-23 if rear else 21.6,10,3,1.2 if rear else 3))
        disc = axle(0,y,10,10,2) - axle(0,y-1,10,1.7,4)
        for x,z in CROSS:
            disc -= axle(x,y-1,10+z,1.25,4)
        g['silver'].append(disc)
        g['steel'].append(axle(0,-25.65 if rear else 26.6,10,2.5,.65))
    return g


def adapter(angle):
    width = 50 if angle else 40
    edge = CrossSection.square((width-5,25),center=True).offset(2.5,quality=32)
    base = edge.extrude(3) - cyl(0,0,-1,3.4,5)
    for x in (-5,5):
        for y in (-5,5):
            base -= cyl(x,y,-1,1.7,5)
    for x in (-15,15):
        for y in (-10,0,10):
            base -= cyl(x,y,-1,1.8,5)
    if angle:
        flange = box(-23.5,0,0,3,30,25)
        for y in (-10,0,10):
            for z in (10,20):
                flange -= cyl(0,0,0,1.8,5).rotate((0,90,0)).translate((-26,y,z))
        base += flange
    return base


def pose(radius,angle):
    return [round(radius*sin(radians(angle)),6),ARM_Y,round(PIVOT_Z+radius*cos(radians(angle)),6)]


def assembly(center):
    angle = 30
    rotation = [180,angle,0]
    items = [
        dict(id='servo',helper=SERVO,position=center,rotation=[0,0,0]),
        dict(id='fork',helper=YOKE,position=pose(8.5,angle),rotation=rotation),
        dict(id='foot',part=FLAT,position=[0,BASE_Y,-28.5],rotation=[0,0,0],color='#ff671c'),
        dict(id='link',part=FLAT,position=pose(28.5,angle),rotation=rotation,color='#ff671c')]
    joints = []
    for side,x in [('left',-15),('right',15)]:
        items.append(dict(id=side,part='strut_holes-a_nut-f_060_10_10',
                          position=[x,BASE_Y,-35],rotation=[180,0,90],color='#394651'))
        for label,port in [('front','zp-2'),('rear','zp-3')]:
            key = side+'-'+label
            joints.append(dict(id=key,kind='insertScrew',through=dict(instance='foot',port=key),
                               seat=dict(instance=side,port=port),insert='insert_m3_5p7',screw='screw_m3_06'))
    data = {'$schema':'../../../tools/model.schema.json','version':1,'id':MODEL,'units':'mm',
            'name':'RDS3218 · Robot joint',
            'description':'Fixed short U on two 60 mm struts. Moving long U shown 30° from straight. Use the kit discs and screws. Bolt one flat adapter to each U with four M2.5 × 8 screws and nuts per face (not shown). Fit screw heads inside the channels. Check head and cable clearance before applying load. The modeled pose is not a travel limit.',
            'instances':items,'mechanics':dict(version=1,joints=joints)}
    path = DOCS/'models'/MODEL
    path.mkdir(exist_ok=True)
    (path/'model.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


def generate():
    for name,angle in [(FLAT,False),(ANGLE,True)]:
        plate = adapter(angle)
        shape = 'Right-angle' if angle else 'Flat'
        save_obj(DOCS/'parts'/(name+'.obj'),plate,
                 shape+' RDS3218 adapter for either metal U. Use the four inner bores with M2.5 bolts and nuts. The outer rows take M3 screws on the 10 mm grid. Check the kit hole pattern first.')
        save_stl(DOCS/'parts'/(name+'.stl'),plate,'Deck2000 RDS3218 grid adapter in mm')

    folder = DOCS/'helpers'
    path = folder/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    # Both local mounting faces point down so the same adapter works on either U.
    for name,groups in [(SERVO,motor()),(YOKE,dict(fork=[moving_yoke().rotate((180,0,0))]))]:
        text,(cx,cy,cz) = export(name,groups,COLORS)
        (folder/(name+'.obj')).write_text(text,encoding='utf-8')
        def local(y,z):
            return [round(-cx,5),round(y-cy,5),round(z-cz,5)]
        arm = name == YOKE
        if not arm:
            center = [round(v,5) for v in (cx,cy,cz)]
        placement = dict(kind='servoJoint',mountModels=[MODEL,'robot-gripper'],
                         mounts=[dict(mount=FLAT,mountSeat=[0,0,1.5],label='Flat grid adapter'),
                                 dict(mount=ANGLE,mountSeat=[0,0,-9.5],label='Right-angle grid adapter')],
                         seat=local(-ARM_Y,-37) if arm else local(BASE_Y,-27),
                         pivot=local(-ARM_Y,-10) if arm else local(ARM_Y,10),
                         drive='rds3218-discs',moving=arm)
        placement['mounts'].append(
            dict(mount='mount_rds3218_grip_moving_042_030_045',mountSeat=[9,0,22.5],label='Moving finger')
            if arm else dict(mount='mount_rds3218_grip_fixed_060_030_112',mountSeat=[10,0,-53],label='Fixed jaw'))
        entry = dict(credit='Deck2000 · Original parametric layout based on the DSSERVO kit dimensions',
                     source=SOURCE,license='Mesh notes',licenseId=SERVO,placement=placement,
                     changes='Simplified metalwork, holes and hubs. Verify the bracket revision, fasteners, cable path and travel. No load rating.')
        if arm:
            entry.update(name='RDS3218 · Moving U-bracket',facetName='Moving Parts',
                         spec='20 × 55.6 × 37 mm · aluminum',
                         description='Long U from the servo kit. Join the driven disc and opposite support with the kit screws. Fit a grid adapter to the four central holes. Turn 180° about X for the straight pose.')
        else:
            entry.update(name='RDS3218 · Robot servo',facetName='Servos, Motors & Drivers',
                         spec='40 × 20 × 40 mm body · 180° PWM',previewRotation=[-12,0,-35],
                         description='Robot joint servo with the fixed short U, 25T drive disc and opposite support disc. Add the long U to carry the moving link on both sides. The cable is shown at its exit only.')
        entries[name] = entry
    path.write_text(json.dumps(dict(sorted(entries.items())),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    assembly(center)


if __name__ == '__main__':
    generate()
