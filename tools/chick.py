"""Rebuild PIP, its reusable corner plates and passive layout references (manifold3d 4)."""
import json
from math import cos, sin, radians, pi, tan

import numpy as np
from manifold3d import CrossSection, Manifold as Solid, Mesh

from pcb import box, cyl
from rat_hardware import chamfer
from robot_joints import sg90_opening, horn_cut, RAIL, SERVO, HORN, rounded, x_bore
from variant_mesh import DOCS, save_obj, save_stl

YOLK, GOLD, BILL = '#ffcb28', '#ffac08', '#ff6412'
INK, STEEL, CYAN, IVORY = '#243044', '#a8bed2', '#00eddf', '#fff2ca'
SIGNS = (-1, 1)
DIR = DOCS / 'models/chick'
instances, joints, ports = [], [], {}
centers = {}


def polar(radius, degrees):
    a = radians(degrees)
    return radius*cos(a), radius*sin(a)


def clean(values):
    return [round(float(v), 9) or 0 for v in values]


def dimensions(body):
    bounds = np.array(body.bounding_box()).reshape((2,3))
    return bounds.mean(axis=0), bounds[1]-bounds[0]


def part(stem, body, description):
    assert len(body.decompose()) == 1, f'Disconnected print: {stem}'
    center, size = dimensions(body)
    nominal = np.rint(size).astype(int)
    assert np.max(abs(size-nominal)) < .05, (stem, size)
    w, d, h = nominal
    name = f'{stem}_{w:03}_{d:03}_{h:02}'
    centers[name] = center
    save_obj(DOCS/'parts'/(name+'.obj'), body, description)
    save_stl(DOCS/'parts'/(name+'.stl'), body, 'Deck2000 '+stem+' in mm')
    return name


def add(key, name, color=None, position=None, rotation=(0,0,0)):
    item = {'id':key, 'part' if name in centers or (DOCS/'parts'/(name+'.obj')).exists() else 'helper':name,
            'position':clean(centers[name] if position is None else position), 'rotation':rotation}
    if color:
        item['color'] = color
    instances.append(item)


def bores(name, profile, holes):
    ports[name] = [dict(profile=profile, inward=[0,0,-1],
                        ports={key:clean(pos-centers[name]) for key,pos in holes.items()})]


def join(i, through, target, seat):
    joints.append(dict(id=f'corner-{i}-{through}',kind='insertScrew',
                       through=dict(instance=f'corner-{i}',port=through),
                       seat=dict(instance=target,port=seat),insert='insert_m3_5p7',screw='screw_m3_06'))


def corner(angle, gap):
    # A virtual sharp vertex stays on the rail axes. Both square ends are
    # shortened by the same setback to clear their 5 mm half-widths.
    holes = {}
    pads = [cyl(0,0,0,5,3)]
    for sign, side in zip(SIGNS,('next','prev')):
        for index in (1,2):
            x,y = polar(gap+index*10,sign*angle/2)
            holes[f'{side}-{index}'] = (x,y,3)
            pads.append(cyl(x,y,0,5,3))
    if angle == 120:
        # Extend the inner edge for a fifth, independent chassis attachment.
        holes['hub'] = (15,0,3)
        pads.extend([cyl(15,0,0,5,3),box(12,0,0,2,52,3)])
    else:
        pads.append(cyl(26,0,0,5,3))
        holes['hub'] = (24,0,3)
    body = Solid.batch_hull(pads)
    for x,y,z in holes.values():
        body -= cyl(x,y,-1,1.8,5)
    body -= cyl(6 if angle == 120 else 10,0,-1,3,5)
    name = part(f'connector_hex-{angle}', body,
                f'{angle}° joining plate for 10 × 10 mm struts. Leave {gap} mm from each end to the virtual corner. '
                'Use the 10 and 20 mm stations on both rails with four M3 × 6 screws and inserts. '
                'The fifth hole on the bisector takes a panel. Print flat.')
    bores(name,'pass-m3',holes)
    return name


def ring():
    corner(60,10)
    plate = corner(120,4)
    for i in range(6):
        a = i*60
        x,y = polar(68,a)
        u,v = polar(68,a+60)
        add(f'rail-{i}',RAIL,INK,((x+u)/2,(y+v)/2,78),(180,0,a+120))
        # The origin in an OBJ instance is the bounding box center.
        add(f'corner-{i}',plate,GOLD,(*polar(68-centers[plate][0],a),84.5),(0,0,a+180))
        for index in (1,2):
            join(i,f'next-{index}',f'rail-{i}',f'zp-{index}')
            join(i,f'prev-{index}',f'rail-{(i-1)%6}',f'zp-{5-index}')
        join(i,'hub','carrier',f'hub-{i}')


def hexagon(r,z,h):
    return Solid.cylinder(h,r,quality=6).translate((0,0,z))


def carrier():
    deck = hexagon(58,75,3)
    holes = {}
    for i in range(6):
        x,y = polar(53,i*60)
        deck += cyl(x,y,75,5 if i%3==0 else 5.1,8)
        deck -= cyl(x,y,77,1.9,7)
        holes[f'hub-{i}'] = (x,y,83)
    deck -= sg90_opening().translate((0,13.8,75))
    belly = {}
    for sign in SIGNS:
        # Fixed shoulder screws, head below slider. Pilot holes for M3 taps.
        deck += cyl(24*sign,-6.5,75,5,8)
        deck -= cyl(24*sign,-6.5,74,1.25,10)
        # Two wear pads take landing loads under the rotating head floor.
        deck += cyl(sign*17,3,75,4,17)
        deck -= rounded(10,21,4).extrude(5).translate((sign*34,14,74))
        deck -= rounded(14,20,5).extrude(5).translate((sign*13,-26,74))
        for y in (-37,37):
            deck -= cyl(sign*20,y,74,1.8,5)
            key = f'vest-{sign+1}-{37+y}'
            belly[key] = (sign*20,y,78)
            joints.append(dict(id=key,kind='insertScrew',through=dict(instance='carrier',port=key),
                               seat=dict(instance='breast',port=key),insert='insert_m3_5p7',screw='screw_m3_06'))
    # Short standoffs bridge the cable openings. The long IMU edge is
    # transverse and its data pads are accessible from the front.
    deck += box(0,-21.9,75,22,6,3)
    for sign in SIGNS:
        deck += cyl(sign*8.4,-21.9,78,2.38,4)
        deck -= cyl(sign*8.4,-21.9,74,1.04,9)
    add('imu','electronics_mpu6050_gy521',position=(0,-28,83.65),rotation=(0,0,90))
    # This pendant is the gearbox face. Webs behind it keep the cam track clear.
    deck += box(0,-1.5,19,18,3,57)
    for sign in SIGNS:
        deck += Solid.batch_hull([box(sign*7.5,0,29,3,4,47),box(sign*8.5,7,69,2.5,12,7)])
    # A nut needs to slide under the front ear of the pan servo.
    deck -= box(0,-1,69,6,6,6)
    for dz,r in ((0,2.3),(-4.5,1),(4.5,1)):
        deck -= cyl(0,0,-1,r,5).rotate((90,0,0)).translate((0,0,27+dz))
    name = part('chick_carrier',deck,
                'Hexagonal motor deck. Six M3 insert seats attach to the 120° plates. Tap the two central guide pilots M3. '
                'Fit the SG90 from above, N20 from behind and route leads through the windows.')
    bores(name,'seat-m3',holes)
    ports[name].append(dict(profile='pass-m3',inward=[0,0,-1],
                            ports={k:clean(v-centers[name]) for k,v in belly.items()}))
    add('carrier',name,INK)
    add('pan',SERVO,position=(0,13.8,76.5))
    add('neck-horn',HORN,position=(0,19,90.9))
    add('drive','motor_n20',position=(0,7.8,27),rotation=(-90,0,0))
    for sign in SIGNS:
        add(f'face-bolt-{1+sign}','screw_m1p6_04_pan',STEEL,(0,-1.425,27+4.5*sign),(-90,0,0))


def spring():
    # Eight turns in the installed envelope. End seating and force must be verified.
    path = []
    for t in np.linspace(0,1,8*36+1):
        a = 16*pi*t
        for b in np.arange(12)*pi/6:
            r = 4+.44*cos(b)
            path.append((r*cos(a),r*sin(a),.44+24.12*t+.44*sin(b)))
    faces = []
    for i in range(len(path)-12):
        j = i-11 if i%12==11 else i+1
        faces.extend([(i,i+12,j),(j,i+12,j+12)])
    n = len(path)-12
    for i in range(1,11):
        faces.extend([(0,i,i+1),(n,n+i+1,n+i)])
    return Solid(Mesh(np.array(path,np.float32),np.array(faces,np.uint32)))


ROCKER = 112
LAND = 13
CAM_START = 3.5


def cam_radius(a):
    t = max(0, a-38)/322
    return 6+11*t*(1+.7*(1-t))


def cam(blank, phase, note):
    points = [polar(blank(a),90+a-phase) for a in range(361)]
    disc = CrossSection(points).extrude(4)
    disc -= cyl(0,0,-1,1.57,6) - box(2.07,0,-1,2,4,6)
    return part('chick_cam',disc.rotate((90,0,0)).translate((0,-4.5,27)),note)


def sole():
    # A continuous circular arc rolls onto broad tangent lands before either
    # end of the contact patch can run off the toes or heel. Section is Y,Z.
    angle = radians(LAND)
    edge = ROCKER*sin(angle)
    rise = ROCKER*(1-cos(angle))
    end = rise+(45-edge)*tan(angle)
    arc = [(ROCKER*sin(a),ROCKER*(1-cos(a))) for a in np.linspace(-angle,angle,105)]
    profile = CrossSection([(-45,end),*arc,(45,end),(45,55),(-45,55)])
    return profile.extrude(60).rotate((90,0,90)).translate((-30,-6.5,0))


def hop():
    # The follower is entirely on the trailing side of the shaft. Once the
    # radial edge passes x=0 it can fall the full stroke without hitting the lobe.
    # Retain the original constant-pitch part for existing links and builds.
    cam(lambda a: 6+11*max(0,a-38)/322,14,
        'Original linear 11 mm rise on a 3 × 2.5 mm N20 D-shaft. Turn clockwise from the beak side.')
    name = cam(cam_radius,CAM_START,
               'PIP variable-pitch cam for a 3 × 2.5 mm N20 D-shaft. Fast initial rise and a shallower ramp '
               'at high spring load. 11 mm stroke. Turn clockwise from the beak side. Polish the contact surfaces.')
    add('cam',name,BILL)
    slider = chamfer(0,-6.5,45,82,12,5,3)
    slider -= box(0,0,44,21,7,8)
    slider += box(-2,-6.5,33,4,5,13)
    slider += Solid.batch_hull([box(-2,-6.5,40,4,5,6),box(-5,-6.5,44,10,5,2)])
    coil = spring()
    shaft = cyl(0,0,41,3.5,4) + cyl(0,0,45,2,30) + cyl(0,0,75,1.23,5)
    shaft -= Solid.cylinder(2.5,1.65,quality=6).translate((0,0,40.5))
    save_obj(DOCS/'helpers/spring_od9_025.obj',coil,'PIP · spring envelope, installed length 25 mm.')
    save_obj(DOCS/'helpers/screw_shoulder_04_030.obj',shaft,'PIP · smooth 4 × 30 mm shoulder with M3 end.')
    foot = cyl(0,-6.5,0,9,9)
    for x in (-16,0,16):
        foot += Solid.batch_hull([cyl(0,-6.5,0,7,8),cyl(x,-37 if x else -43,0,5,12)])
    foot += Solid.batch_hull([cyl(0,-6.5,0,7,8),cyl(0,23,0,5,10)])
    foot += Solid.batch_hull([cyl(0,-6.5,3,8,6),cyl(0,-6.5,37,4.8,8)])
    foot += chamfer(0,-6.5,45,6,6,5,1)
    for z in (13,19,25):
        foot += cyl(0,-6.5,z,8-z/13,2.5)
    foot ^= sole()
    talon = part('chick_foot',foot,
                 'Two identical three-toed rocker feet. Bond the square keys into the crosshead. '
                 'R112 rolling sole and tangent 13° toe and heel lands. Use thin conformal grips. Keep the 11 mm stroke clear.')
    for sign,label in zip(SIGNS,('left','right')):
        slider -= cyl(sign*24,-6.5,44,2.15,7)
        slider -= chamfer(sign*35,-6.5,44,6.3,6.3,7,1)
        add(f'foot-{label}',talon,BILL,centers[talon]+(sign*35,0,0))
        add(f'guide-{label}','screw_shoulder_04_030',STEEL,(sign*24,-6.5,60.5))
        add(f'spring-{label}','spring_od9_025',CYAN,(sign*24,-6.5,62.5))
    add('slider',part('chick_slider',slider,
        'Foot crosshead with an offset cam follower. Ream the two guide bores for free travel. '
        'The sharp straight follower edge must face the shaft centerline.'),STEEL)


def electronics(vest):
    # The ranging board faces forward. Leave the transmitter and receiver
    # looking through air, with the six wire pads below the opening.
    vest -= box(0,-47,57.5,15,12,8.5)
    for x in (-10,10):
        vest += cyl(0,0,0,2.4,4).rotate((90,0,0)).translate((x,-44.58,60))
        vest -= cyl(0,0,-1,1.4,9).rotate((90,0,0)).translate((x,-43,60))
    add('range','electronics_vl53l0x',position=(0,-43.7,60),rotation=(90,0,0))

    # Two ledges on opposite sides of the cam track. The open center lets
    # the loaded shell slide up past the drive before the feet are fitted.
    front = chamfer(0,-27,35,55,24,2.5,4)
    rear = chamfer(0,21,35,60,31,2.5,4) - box(0,14,34,13,34,5)
    for sign in SIGNS:
        front += box(14*sign,-41,35,7,12,2.5)
        rear += box(22*sign,39,35,7,14,2.5)
    for x in (-23.5,23.5):
        for y in (-32.7,-21.3):
            front += cyl(x,y,37,2,4)
            front -= cyl(x,y,34,.82,8)
    add('controller','electronics_raspberry_pi_pico2',position=(-.65,-27,42.91))
    # Clamp the hole-free DRV8833 on the two bare PCB edges. Keep its two
    # solder rows clear underneath and the N20 motor tabs clear to the right.
    for sign in SIGNS:
        y = 22+sign*10.6
        rear += box(-17,y,35,10,4.7,8.5)
        rear -= cyl(-15.4,y,34,1.25,11)
        for dx in (-2.65,2.1):
            rear += box(-17+dx,22+sign*6.65,35,1.4,2.7,7)
        rear += box(-17+sign*10.4,22,35,1.7,12,8.5)
        rear -= rounded(3.9,17,.6).extrude(5).translate((-17+sign*7.62,22,34))
    add('bridge','electronics_drv8833',position=(-17,22,43.7))
    for x,y in ((10.25,13.5),(23.75,29.5)):
        rear += cyl(x,y,35,2,7)
        rear -= cyl(x,y,34,.82,9)
    add('buck','electronics_d24v50f5',position=(17,21.5,45.285))
    return vest+front+rear


def breast():
    # Open at both ends. The bottom chamfer leaves room for the returning feet.
    def shell(inset):
        a = hexagon(57-inset,39,36) ^ box(0,0,39,100-2*inset,98-2*inset,36)
        b = hexagon(48-inset,27+inset,2) ^ box(0,0,27+inset,90-2*inset,80-2*inset,2)
        return Solid.batch_hull([a,b])
    holes = {}
    vest = shell(0) - shell(2.4) - box(0,0,26,86,63,7)
    for sign in SIGNS:
        for y in (-37,37):
            x = sign*20
            vest += Solid.batch_hull([cyl(x,y,66,4,9),cyl(x,46*np.sign(y),60,2.7,15)])
            vest -= cyl(x,y,69,1.9,7)
            holes[f'vest-{sign+1}-{37+y}'] = (x,y,75)
        # Expose the return springs and the dropping edge from the back.
        vest -= rounded(26,23,5).extrude(24).rotate((90,0,0)).translate((sign*16,55,48))
        for i in range(3):
            vest -= chamfer(0,0,-12,4,13,24,1).rotate((90,0,0)).rotate((0,28,0)).translate(
                (sign*15+(i-1)*7,-46,42))
    # Clear both ankle columns throughout the stroke.
    vest -= box(0,0,22,84,29,30)
    vest = electronics(vest)
    name = part('chick_breast',vest,
        'Sensor window and electronic shelves. Tap M2 for Pico and regulator. Clamp the DRV8833 edges with two M3 screws and washers. Fit four M3 inserts. '
        'Slip over the motor from below before fitting the feet.')
    bores(name,'seat-m3',holes)
    add('breast',name,IVORY)
    # A reversible feather panel. Two deep scallops separate the three tips.
    root = box(51,0,54,2,23,14)
    wing = root
    for i in (-1,0,1):
        wing += Solid.batch_hull([
            chamfer(54,0,56,8,33,12,3),
            chamfer(63,i*11,47,10,16,13,4),
            chamfer(74,i*17,24+abs(i)*7,6,9,5,2)])
    for i in (-1,0,1):
        wing -= chamfer(66,i*10,48,9,4,9,1.5)
    feather = part('chick_wing',wing,
        'Reversible three-feather armor. Bond the flat root on the side of the fairing, 7 mm below the rim. '
        'Turn the second copy 180° around Z.')
    for sign,label in zip(SIGNS,('left','right')):
        x,y,z = centers[feather]
        add('wing-'+label,feather,YOLK,(x*sign,y,z),(0,0,180 if sign<0 else 0))



def neck():
    # The yaw horn carries both pitch supports. The spare bearing carries
    # the opposite side of the helmet, coaxial with the SG90 at Y17 Z114.
    shoe = chamfer(0,12,93,52,48,3,6) - horn_cut().translate((0,19,93))
    shoe += box(6,11.8,96,3,38,28) - sg90_opening().rotate((0,90,0)).translate((4.5,11.8,114))
    # Relieve the free end of the jaw horn during intermediate nod angles.
    shoe -= box(6,-6.5,121,5,4,4)
    stand = box(-17.5,17,96,6,20,28)
    stand -= x_bore(-22,17,114,4.9,10) + x_bore(-19.5,17,114,6.6,6)
    # Slot just the 1 mm lip so the captive inner-race boss can slide
    # down from above. The bearing seat remains a complete circle.
    stand -= box(-20.1,17,114,1.3,5.8,12)
    shoe += stand
    for x in (-7.5,14):
        shoe -= rounded(8,19,3).extrude(6).translate((x,0,92))
    add('neck-yoke',part('chick_yoke',shoe,
        'Pan shoe with opposing pitch supports. Bolt the center slots to the yaw horn. '
        'Seat a 3 × 13 × 5 bearing against the inner shoulder and install the SG90 from the right.'),INK)
    add('neck-tilt',SERVO,position=(6,11.8,114),rotation=(0,90,0))
    add('head-pitch-horn',HORN,position=(20.4,17,114),rotation=(90,0,90))
    for label,asset,x in [('bearing','bearing',-17),('axle','bolt_button_m3_14',-19.3),
                          ('nut','nut_hex_m3',-13.3)]:
        add('head-'+label,'aluminium-struts_10x10_'+asset,STEEL,(x,17,114),(0,90,0))


def battery(low=False):
    # Slide the loaded cradle in from the rear and retain it through the
    # crown. Slots run under the pack so straps never load the terminals.
    base = 149 if low else 163
    tray = chamfer(0,-5,base,58,32,3,2)
    for sign in SIGNS:
        tray += box(0,-5+sign*14.5,base+3,52,2,4)
        tray += box(27*sign,-5,base+3,4,30,189-base)
        tray += box(30*sign,-4,184,9,16,8)
        tray -= cyl(30*sign,-4,183,1.3,11)
        for end in SIGNS:
            tray -= box(13*sign,-5+end*12.7,base-1,8,1.9,10)
    tray -= box(27,-5,base+5,9,16,14)
    if low:
        # Keep the original bed for a lower center of mass with the same roof pattern.
        part('chick_cradle',tray,'Lower battery bed for a steadier stance. Mount the strapped pack 14 mm lower. Tap both ears M3.')
        return
    add('head-tray',part('chick_cradle',tray,
        'Removable 2S cradle. Sleeve the short pack, secure with two soft straps and route the leads out the back. '
        'Tap both ears M3. Attach through the crown before fitting the crest.'),INK)
    add('head-pack','electronics_tattu_450_2s',position=(0,-5,172.5))


def badge():
    # A continuous underline makes the three stencil letters one print.
    p = CrossSection([(0,0),(2.6,0),(2.6,3),(7.7,3),(9,4.3),(9,7.7),
                      (7.7,9),(0,9)])
    p -= CrossSection.square((3.9,1.8)).translate((2.6,5.1))
    word = p + p.translate((17,0)) + CrossSection.square((3,9)).translate((11.5,0))
    word += CrossSection.square((26,1.2))
    return part('decor_pip',word.extrude(2),
                'PIP nameplate. Print flat with the shared underline at the bottom. '
                'Glue one to the face and one to the removable rear panel.')


def backplate(hood):
    # Work in helmet coordinates. From the rear, left on the page is +X.
    plate = rounded(113,87,20.5).extrude(3).rotate((90,0,0)).translate((0,43,137))
    for sign in SIGNS:
        # Clear the center badge, side markings and the two louver banks.
        for x in (20,40):
            for z in (127,137,147):
                plate -= cyl(0,0,0,1.8,5).rotate((90,0,0)).translate((sign*x,44,z))
        for i in range(5):
            # Two mirrored banks of cooling slits echo the cheek louvers.
            for height,tilt in [(115,1),(159,-1)]:
                slot = rounded(3,14,1.4).extrude(5).rotate((90,0,0)).rotate((0,sign*tilt*26,0))
                plate -= slot.translate((sign*(6+i*7),44,height))
        for z in (115,159):
            x = sign*47
            # Tie each longitudinal insert boss to the full side wall with
            # a bridge. Both bores open on the same flat rear interface.
            hood += box(sign*50,36,z-4,11,8,8)
            hood += cyl(0,0,0,4.8,8).rotate((90,0,0)).translate((x,40,z))
            hood -= cyl(0,0,0,1.9,7).rotate((90,0,0)).translate((x,41,z))
            plate -= cyl(0,0,0,1.8,5).rotate((90,0,0)).translate((x,44,z))
    name = part('chick_cover',plate,
                'Vented rear cover with two mirrored 20 × 20 mm mounting patterns on a 10 mm grid. Print flat. Use the four outer holes on 94 × 44 mm centers for PIP. '
                'Release the cover from the rear for battery access. Keep the lower cable slot clear.')
    add('head-cover',name,INK)
    mark = badge()
    add('head-name',mark,INK,(32.5,-47,112),(90,0,0))
    add('head-cover-name',mark,GOLD,(0,44,137),(90,0,180))
    for sign,side in zip(SIGNS,('left','right')):
        add('head-cover-mark-'+side,'decor_mark_010_010_002',BILL,(sign*29,44,137),(90,0,180))
        for z,end in [(115,'low'),(159,'high')]:
            key = side+'-'+end
            joints.append(dict(id='head-cover-'+key,kind='insertScrew',
                               through=dict(instance='head-cover',port=key),
                               seat=dict(instance='head-shell',port=key),insert='insert_m3_5p7',screw='screw_m3_06'))
    for stem,solid,profile,y in [('chick_helmet_114_086_88',hood,'seat-m3',40),(name,plate,'pass-m3',43)]:
        center,_ = dimensions(solid)
        ports[stem] = [dict(profile=profile,inward=[0,-1,0],
                            ports={side+'-'+end:clean((s*47,y,z)-center)
                                   for s,side in zip(SIGNS,('left','right'))
                                   for z,end in [(115,'low'),(159,'high')]})]
    ports[name][0]['ports'].update({f'grid-{i}-{j}':[x,1.5,z]
        for i,x in enumerate((-40,-20,20,40)) for j,z in enumerate((-10,0,10))})
    return hood


def helmet():
    start = len(instances)
    # Front is -Y. A hollow visor prints face down. Rear opening provides
    # access to the board, horns, flange bolts and wiring after assembly.
    def shell(t):
        # A domed shoulder around the front, then a short, open rear skirt.
        def rim(inset,y):
            section = rounded(114-2*inset,88-2*inset,21-inset)
            return section.extrude(.1).rotate((90,0,0)).translate((0,y,137))
        return Solid.batch_hull([rim(t+4,-45.9+t),rim(t,-39+t),rim(t,40)])
    hood = shell(0) - (shell(1.8) ^ box(0,0,96,120,86,90))
    # Leave a flat full perimeter for the removable back. Route the leads below.
    hood -= box(0,33,92,16,18,6)
    hood -= rounded(60,44,6).extrude(10).rotate((90,0,0)).translate((0,-40,149))
    hood -= chamfer(8,106,-1,5,16,9,1).rotate((90,0,0)).translate((0,-41,0))
    # The pan shoe and pitch actuator stay inside this opening as the
    # helmet nods. Local coordinates here are 13 mm below the final pose.
    hood -= box(0,9,92,45,58,6)
    for sign in SIGNS:
        hood -= cyl(30*sign,-4,176,1.7,7)
        hood += box(sign*24,17,94,3,37,14)
    hood -= horn_cut().rotate((90,0,90)).translate((22.5,17,101))
    hood += x_bore(-22.5,17,101,2.55,3)
    hood -= x_bore(-27,17,101,1.65,10)
    # Access to the pivot and pitch horn screws through the side walls.
    for y in (6,17,28):
        hood -= x_bore(47,y,101,3,12)
    hood -= x_bore(-60,17,101,3.8,13)
    # A 12 mm M2.5 screw passes the front wall, spacer and PCB.
    bolt = cyl(0,0,-1.5,2.4,1.5) + cyl(0,0,0,1.25,12)
    bolt -= Solid.cylinder(1.15,1.15,quality=6).translate((0,0,-1.6))
    save_obj(DOCS/'helpers/screw_m2p5_12_button.obj',bolt,'M2.5 × 12 button screw, simplified drive and thread.')
    # Standoffs reach the front of the PCB, around the screen glass.
    for sign in SIGNS:
        for z in (128,170):
            x = sign*39-1.9
            hood += cyl(0,0,0,3.8,6.8).rotate((90,0,0)).translate((x,-38.13,z))
            hood -= cyl(0,0,-1,1.4,11).rotate((90,0,0)).translate((x,-37,z))
            add(f'head-bolt-{1+sign}-{z}','screw_m2p5_12_button',INK,(x,-40.75,z),(-90,0,0))
            add(f'head-nut-{1+sign}-{z}','nut_m2p5_02',STEEL,
                (x,-35.47,z),(-90,0,0))
        for i in range(3):
            hood -= chamfer(0,0,0,5,25,12,2).rotate((0,90,0)).rotate((24,0,0)).translate(
                (sign*55-6,-6,133+i*10))
    # Vertical 3 mm servo plate. Install from the right through the open back.
    hood += box(-10,-25,95,3,19,37) - sg90_opening().rotate((-90,0,-90)).translate((-11.5,-25,114))
    hood = backplate(hood)
    add('head-shell',part('chick_helmet',hood,
        'Face shell with four rear M3 insert seats. Seat the display on four posts, fit the jaw servo through the vertical rib and '
        'bolt the right cheek to the pitch horn and secure the left cheek to the bearing. Leave a flexible harness loop.'), YOLK)
    add('head-screen','electronics_esp32_2432s028r',position=(-1.9,-37.5,149),rotation=(90,0,0))
    add('head-jaw',SERVO,position=(-10,-25,114),rotation=(-90,0,-90))
    add('beak-horn',HORN,position=(4.4,-25,108.8),rotation=(-90,0,-90))
    # Fixed upper bill with a flat glue face and two nostrils.
    upper = Solid.batch_hull([chamfer(0,-48,114,31,4,11,1.8),
                              chamfer(0,-63,114,10,6,3,2)])
    for sign in SIGNS:
        upper -= cyl(5.5*sign,-55,119,1.45,7)
    add('head-bill',part('chick_bill',upper,
        'Fixed upper bill. Glue the flat rear to the face, centered just above the jaw opening.'),BILL)
    jaw = Solid.batch_hull([chamfer(0,-51,105,27,4,7,1.8),chamfer(0,-63,109,10,6,3,2)])
    jaw += box(8,-30,105,3,42,7)
    jaw -= horn_cut().rotate((-90,0,-90)).translate((6.5,-25,108.8))
    add('beak-jaw',part('chick_jaw',jaw,
        'Moving lower bill and linkage. Bolt the slotted arm to the SG90 horn. Set the neutral gap before testing 14° of travel.'),BILL)
    # Orange crest. Offset the three tufts like the fins of a mohawk.
    crest = chamfer(0,-6.5,181,25,25,3,5)
    for x,y,z in ((-12,7,197),(0,20,205),(12,4,194)):
        crest += Solid.batch_hull([chamfer(x*.55,-9,182,10,16,7,3),chamfer(x,y,z-4,6,8,4,2)])
    add('head-crest',part('chick_crest',crest,
        'Three swept feathers on one flat pad. Glue to the crown with the longest feather pointing back.'),BILL)
    for sign,label in zip(SIGNS,('left','right')):
        add('head-mark-'+label,'decor_mark_010_010_002',BILL,(sign*43,-47,145),(90,0,0))
    for item in instances[start:]:
        item['position'][2] += 13


def write_model():
    DIR.mkdir(exist_ok=True)
    data = {'$schema':'../../../tools/model.schema.json','version':1,'id':'chick','units':'mm',
            'name':'PIP · Hopping chick',
            'description':'A nod shifts the battery and tips PIP onto its toes or heels. The N20 winds two springs '
                          'through a variable-pitch cam. Choose Forward and Hop for a three-hop preview at the '
                          '2 Hz design target. Speed, balance and reach need bench tests.',
            'instances':instances,'mechanics':dict(version=1,joints=joints)}
    (DIR/'model.json').write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')


if __name__ == '__main__':
    ring()
    carrier()
    hop()
    breast()
    neck()
    helmet()
    battery(low=True)
    battery()
    # Keep explicit ports in sync with the actual centered solids.
    specs = json.loads((DOCS/'parts/mechanics.json').read_text())
    for name,groups in ports.items():
        assert specs['parts'][name] == groups, f'Check mounting coordinates on {name}'
    write_model()

