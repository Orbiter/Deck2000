"""Original RDS3218 kit layout, printable grid adapters and example (manifold3d 4)."""
from collections import defaultdict
import json
from math import cos, radians, sin

from manifold3d import CrossSection, Manifold as Solid
import as5600
from pcb import box, cyl, export, legend, rounded
from variant_mesh import DOCS, save_obj, save_stl

SERVO = 'motor_rds3218'
YOKE = 'moving-parts_rds3218_yoke'
FLAT = 'mount_rds3218_040_030_03'
ANGLE = 'mount_rds3218_angle_050_030_025'
MODEL = 'rds3218'
RAIL = 'rail_m3_060_010_010'
ARM = as5600.ARM
CAP = as5600.CAP
MAGNET = 'magnet_ndfeb_diametral_006_02p5'
SOURCE = 'https://aifitlab.com/products/dsservo-rds3218-servo-motor'
COLORS = dict(case='252934', band='c42727', edge='891b24', silver='c4cbd0',
              steel='606977', brass='e7ab3b', ink='fff3e1', red='e32d27',
              brown='693224', orange='ff801f', fork='b9c5d0', chrome='e1e5eb')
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


def screw(x, y, z, sign, radius):
    # Visible kit hardware only. Keep the disc and bracket separable.
    head = Solid.cylinder(.35,radius,quality=28)
    head += Solid.cylinder(.65,radius,.73*radius,quality=28).translate((0,0,.35))
    for w,d in ((radius*1.38,.43),(.43,radius*1.38)):
        head -= box(0,0,.35,w,d,.85)
    return head.rotate((-90*sign,0,0)).translate((x,y,z))


def bends(channel, y, span, face, direction, thickness):
    # Quarter-round bends across the 20 mm strip, preserving both flat seats.
    for side in (-1,1):
        cy = y + side*(span/2-2.8)
        cz = face - direction*2.8
        def corner(radius):
            block = box(0,cy+side*radius/2,cz+min(0,direction*radius),22,radius,radius)
            roll = Solid.cylinder(22,radius,quality=48).rotate((0,90,0)).translate((-11,cy,cz))
            return block - roll
        channel -= corner(2.8)
        channel += corner(2.8-thickness) ^ box(0,cy,cz-2,20,6,4)
    return channel


def moving_yoke():
    fork = bridge(ARM_Y,55.6,35,True)
    for y in (-27,26.6):
        cheek = box(0,y+1,10,20,2,26) + axle(0,y,10,10,2)
        cheek -= axle(0,y-1,10,4,4)
        for x,z in CROSS + [(-4.95,4.95),(4.95,4.95)]:
            cheek -= axle(x,y-1,10+z,1.5,4)
        fork += cheek
    heads = [screw(x,y,10+z,sign,2.15) for y,sign in [(-27,-1),(28.6,1)] for x,z in CROSS]
    return dict(fork=[bends(fork,ARM_Y,55.6,37,1,2)], chrome=heads)


def motor():
    g = defaultdict(list)
    # Molded end covers and the red aluminum center band.
    for y,depth,color in [(-20,10,'case'),(-10,1,'edge'),(-9,16,'band'),
                          (7,1,'edge'),(8,12,'case')]:
        section = CrossSection.square((17,37),center=True).offset(1.5,quality=24)
        shell = section.extrude(depth).rotate((-90,0,0)).translate((0,y,0))
        if color == 'case':
            rear = y < 0
            for x,z in DIAGONAL if rear else CROSS:
                shell -= axle(x,-21 if rear else 16,-10+z,.85,6)
            for x in (-7.5,7.5):
                seat = -20 if rear else 19.2
                shell -= axle(x,seat,17.5,1.85,1)
                head = axle(x,seat+.1,17.5,1.67,.68)
                for w,h in ((2.3,.44),(.44,2.3)):
                    head -= box(x,seat+(.15 if rear else .66),17.5-h/2,w,.34,h)
                g['steel'].append(head)
        g[color].append(shell)

    # Body label on each broad face. No external texture or logo.
    for sign in (-1,1):
        art = defaultdict(list)
        legend(art,'20',-3,-4,10,7,'ink')
        legend(art,'KG',-3,8,10,3,'ink')
        legend(art,'RDS3218',4,0,10,3,'ink')
        for line in art['ink']:
            g['ink'].append(line.rotate((90,0,0)).rotate((0,0,90*sign)).translate((0,-1,0)))
    g['case'].append(box(0,-12,20,6,3,2))
    for x,col in [(-1.6,'brown'),(0,'red'),(1.6,'orange')]:
        g[col].append(cyl(x,-12,22,.72,3))

    fixed = bridge(BASE_Y,44.5,-27,False)
    for y,rear in [(-22.35,True),(20,False)]:
        thickness = 2.35 if rear else 2.15
        cheek = box(0,y+thickness/2,-26,20,thickness,26) - axle(0,y-1,-10,4,4)
        for x,z in DIAGONAL if rear else CROSS:
            cheek -= axle(x,y-1,-10+z,1.1,4)
            g['steel'].append(screw(x,y if rear else y+2.15,-10+z,-1 if rear else 1,1.8))
        fixed += cheek
    g['silver'].append(bends(fixed,BASE_Y,44.5,-27,-1,2.15))

    # Separate output and follower discs. No second power transmission implied.
    for rear in (False,True):
        y = -25 if rear else 24.6
        g['case'].append(axle(0,-21.8 if rear else 20,10,6.1,1.8 if rear else 1.6))
        g['steel' if rear else 'brass'].append(axle(0,-23 if rear else 21.6,10,3,1.2 if rear else 3))
        disc = axle(0,y,10,9.75,2) - axle(0,y-1,10,1.7,4)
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


def insert_rail():
    # A solid rail leaves enough material for 6.8 mm seats. The grooved
    # stock strut only has 6 mm bores and cannot take the reference insert.
    rail = rounded(0,0,0,60,10,10,1)
    for x in (-20,-10,0,10,20):
        rail -= cyl(x,0,-1,2,7.8)
    return rail


def sensor_arm():
    # The two front rail seats are 20 mm forward of the fixed U center.
    # Datum is the foot's bottom face. The board center is 40 mm above it.
    arm = rounded(0,-30.6,-30,40,29,3,2)
    for x in (-15,15):
        arm -= cyl(x,-20.1,-31,1.8,5)
    # Open frame for pad access. The bosses incorporate 4.6 mm spacers.
    upright = rounded(0,-3.5,0,26,53,4,3)
    upright -= rounded(0,10,-1,13,13,6,3)
    upright -= rounded(0,-13,-1,15,20,6,4)
    for x,z in as5600.HOLES:
        upright += cyl(x,10+z,4,4,4.6)
        upright -= cyl(x,10+z,1.8,2,8)
    arm += upright.mirror((0,1,0)).rotate((-90,0,0)).translate((0,-45.1,0))
    for side in (-1,1):
        rib = CrossSection([(-42,-28),(-26,-28),(-42,-2)]).extrude(3)
        arm += rib.rotate((90,0,90)).translate((side*11-1.5,0,0))
    return arm


def magnet_cap():
    # Local +Z faces out of the joint. Register in the yoke's Ø8 bore.
    cap = cyl(0,0,0,10,4.2) + cyl(0,0,-.8,3.9,1)
    cap -= cyl(0,0,-1,3.1,2.25)
    for x,y in CROSS:
        cap -= cyl(x,y,-1,2.45,2.3)
    # 2.71 mm from the yoke to the pocket floor. A 2.5 mm magnet stands
    # 1.01 mm proud, leaving 1 mm to the package at the nominal PCB seat.
    return cap - cyl(0,0,2.71,3.1,2)


def magnet(folder,entries):
    disc = Solid.cylinder(2.5,3,quality=64)
    # The two colours denote opposite poles across the diameter.
    groups = dict(north=[disc ^ box(0,2,-1,8,4,5)],
                  south=[disc ^ box(0,-2,-1,8,4,5)])
    text,_ = export(MAGNET,groups,dict(north='da4739',south='2963bb'))
    (folder/(MAGNET+'.obj')).write_text(text,encoding='utf-8')
    entries[MAGNET] = dict(
        name='Neodymium disc · Ø6 × 2.5 mm · Diametrically magnetized',
        facetName='Magnets',spec='NdFeB · N35 · Ø6 × 2.5 mm',
        description='Opposite poles lie across the diameter. Use this disc for AS5600 feedback. Glue it into the rotating cap with a flat face toward the chip.',
        source='https://www.magnethandel.de/neodym-magnete-6-25-mm-n35-diametral',
        credit='Deck2000 · Original dimensional illustration',license='Mesh notes',
        changes='Red and blue illustrate the magnetic poles. Actual discs are usually nickel plated.',
        placement=dict(kind='disc',seat=[0,0,-1.25],mount=CAP,mountSeat=[0,0,1.01],
                       label='Rotating magnet cap',mountModel=MODEL))


def feedback(items,angle):
    # Follower side is −Y. The cap is indexed to the rotating yoke, while
    # the PCB faces +Y, fixed to the rails. Local PCB bottom is −1.64.
    items.extend([
        dict(id='sensor-arm',part=ARM,position=[0,-30.6,-3.5],rotation=[0,0,0],color='#168b89'),
        dict(id='encoder',helper=as5600.ID,position=[0,-34.86,10],rotation=[-90,0,0]),
        dict(id='magnet-cap',part=CAP,position=[0,-28.7,10],rotation=[90,angle,0],color='#ff8533'),
        dict(id='magnet',helper=MAGNET,position=[0,-30.96,10],rotation=[90,angle,0])])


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
    feedback(items,angle)
    joints = [dict(id='encoder-'+port,kind='insertScrew',
                   through=dict(instance='encoder',port=port),
                   seat=dict(instance='sensor-arm',port=port),insert='insert_m3_5p7',screw='screw_m3_06')
              for port in ('lower-left','upper-left','lower-right','upper-right')]
    for side,x in [('left',-15),('right',15)]:
        items.append(dict(id=side,part=RAIL,
                          position=[x,BASE_Y,-35],rotation=[180,0,90],color='#394651'))
        joints.append(dict(id=side+'-arm',kind='insertScrew',
                           through=dict(instance='sensor-arm',port=side),
                           seat=dict(instance=side,port='zp-1'),insert='insert_m3_5p7',screw='screw_m3_06'))
        for label,port in [('front','zp-2'),('rear','zp-4')]:
            key = side+'-'+label
            joints.append(dict(id=key,kind='insertScrew',through=dict(instance='foot',port=key),
                               seat=dict(instance=side,port=port),insert='insert_m3_5p7',screw='screw_m3_06'))
    data = {'$schema':'../../../tools/model.schema.json','version':1,'id':MODEL,'units':'mm',
            'name':'RDS3218 · Robot joint',
            'description':('AS5600 feedback requires a DIAMETRICALLY magnetized Ø6 × 2.5 mm neodymium disc. '
                           'An axially magnetized disc will not work. Bond the cap only to the moving U at the follower end, '
                           'clear of the center screw. Glue the disc into its outer pocket. '
                           'Fit four M3 inserts to the fixed arm and screw the PCB to its bosses, chip toward the magnet. '
                           'Center both on the shaft and start with a 1 mm air gap. Check STATUS, AGC and cable clearance throughout travel. '
                           'On the 270° version limit motion to ±120° or less. The adapter contacts the case near ±133°. '
                           'Set software zero at 1500 µs. The 30° pose is illustrative. '
                           'Use the kit discs and screws and four M2.5 × 8 bolts with nuts per U adapter (not shown), heads inside.'),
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

    for name,solid,description in [
        (RAIL,insert_rail(),'Solid reversible rail with five Ø4 × 6.8 mm seats on 10 mm centers for M3 × 5.7 mm inserts. Print with holes up.'),
        (ARM,sensor_arm(),'AS5600 upright for 30 mm rail spacing. Axis 40 mm above the rails. Integrated spacers on a 17 mm square take four M3 × 5.7 inserts. Shim equally to adjust the gap.'),
        (CAP,magnet_cap(),'Rotating Ø6 mm magnet carrier. Locate the collar in the Ø8 mm follower opening. Align the four reliefs over the screw heads and bond to the moving U only. Keep adhesive off the center screw.')]:
        save_obj(DOCS/'parts'/(name+'.obj'),solid,description)
        save_stl(DOCS/'parts'/(name+'.stl'),solid,name)

    folder = DOCS/'components'
    path = folder/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    magnet(folder,entries)
    # Standalone download shows the complete kit. Models keep the two
    # halves independent so the output can turn around its actual pivot.
    body, arm_groups = motor(), moving_yoke()
    kit = {**body, **arm_groups}
    (folder/'kits').mkdir(exist_ok=True)
    (folder/'kits'/(SERVO+'.obj')).write_text(export(SERVO,kit,COLORS)[0],encoding='utf-8')
    inverted = {key:[solid.rotate((180,0,0)) for solid in solids]
                for key,solids in arm_groups.items()}
    # Both local mounting faces point down so the same adapter works on either U.
    for name,groups in [(SERVO,body),(YOKE,inverted)]:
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
                     changes='Nominal dimensions exclude screw heads and leads. The 64 mm kit uses a 27 × 44.5 mm fixed U and a 37 × 55.6 mm moving U. The separate 31.5 mm dimension conflicts with the assembled drawing. Check bracket reach, hole spacing and cable clearance on your revision before fabrication.')
        if arm:
            placement['relatedParts'] = {CAP:'Follower magnet cap'}
            entry.update(name='RDS3218 · Moving U-bracket',facetName='Moving Parts',
                         spec='20 × 55.6 × 37 mm · aluminum',
                         description='Long U from the servo kit. Join the driven disc and opposite support with the kit screws. Fit a grid adapter to the four central holes. Turn 180° about X for the straight pose.')
        else:
            placement['relatedParts'] = {ARM:'Fixed angle sensor arm'}
            placement['companion'] = dict(helper=YOKE,position=[0,0,19.5],rotation=[180,0,0])
            entry.update(name='RDS3218 · Robot servo',facetName='Servos, Motors & Drivers',
                         pairedWith='electronics_as5600',
                         spec='64 × 55.6 × 20 mm kit · 180° / 270° PWM',previewRotation=[0,90,52],
                         description='The short U holds the 40 × 20 × 40 mm servo. The moving U spans the 25T output disc and opposite support disc. The editor inserts both halves together. An optional AS5600 can read the actual joint angle.')
        entries[name] = entry
    path.write_text(json.dumps(dict(sorted(entries.items())),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    assembly(center)


if __name__ == '__main__':
    generate()
