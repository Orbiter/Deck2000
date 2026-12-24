"""DUO six-axis biped. Generate printable parts and assembled rest pose with manifold3d 4."""
import json
from math import acos, degrees, sin

from manifold3d import Manifold as Solid
from pcb import box, cyl, rounded
from robot_joints import SERVO, HORN, horn_cut, sg90_opening
from variant_mesh import DOCS, save_obj, save_stl
from duo_layout import (ANKLE, ARM, BREADBOARD, DECK, FOOT, HIP, IMU, KNEE, MODEL,
                        PICO, ROD, SENSOR, SHIELD, SHIELD_HOLES, HEADER,
                        PICO_X, IMU_X, IMU_Y, IMU_PAD, register)

INK, CREAM, ORANGE, METAL = '#263345', '#fff1cb', '#ff651c', '#8392a5'
LENGTH = 52
DROP = 46


def link(driven):
    # The long and short links have identical pivot distances.
    def span(y,z,r,base=0,h=3):
        return Solid.batch_hull([cyl(0,d,base,r,h) for d in (y,z)])
    bar = span(-15 if driven else 0,LENGTH,5)
    bar -= span(22 if driven else 8,44,2,-1,5)
    bar -= cyl(0,LENGTH,-1,1.4,5)
    return bar - (horn_cut().rotate((0,0,90)) if driven else cyl(0,0,-1,1.4,5))


def carrier(two):
    # Local X points up. Turning the part about vertical swaps front and
    # rear drive positions, so both sides can use an identical print.
    plate = rounded(0,0,-1.5,20,44 if two else 44.4,3,3)
    if two:
        plate += rounded(12,-5.2,-1.5,44,24,3,4)
        plate += rounded(24,-4.8,-1.5,20,34,3,4)
        plate -= rounded(23,-4.8,-2,10,12,4,3)
    plate -= sg90_opening().translate((0,2,-2.5))
    # Servo center is 2 mm along local Y from the plate center.
    for x,y in [(0,-16.8)]+([(24,-16.8),(24,7.2)] if two else []):
        boss = cyl(x,y,1.5,4.4,15)
        if x == 0:
            boss -= box(0,y+5,1.5,10,5,6)
        plate += boss
        plate -= cyl(x,y,-2,1.4,20)
    return plate


def fork():
    # The fork is drawn upright. Both cheeks take the same passive
    # linkage. Extend the bearing faces inward for the 12 mm pins.
    part = box(0,-4,11,20,3,42)

    for side in (-1,1):
        x = side*8.25
        wall = box(x,0,34,3.5,34,19) + box(x,-4,11,3.5,12,24)
        wall -= box(x,0,39,6,24,4)
        for y in (-12,12):
            wall += cyl(0,0,-3,4.5,6).rotate((0,90,0)).translate((side*7,y,48))
            wall -= cyl(0,0,-6,1.4,12).rotate((0,90,0)).translate((x,y,48))
        part += wall
    return part - sg90_opening().translate((0,0,-2.5)).rotate((-90,0,0)).translate((0,-4,26.2))


def sole():
    pad = rounded(0,0,0,44,64,2.4,7)
    for x in (-10,10):
        for y in (-15,23):
            pad -= rounded(x,y,-1,14,13 if y>0 else 24,5,4)
    back = rounded(0,0,0,42,18,3,4).rotate((-90,0,0)).translate((0,12.5,19))
    back += box(0,14,2.4,36,3,12)
    back -= horn_cut().rotate((-90,0,0)).translate((0,12.5,21))
    for x in (-16,16):
        back += Solid.batch_hull([box(x,14,2,3,3,10),box(x,5,2,3,2,1)])
    return pad+back


def hip_frame():
    # One rigid pair. Keep the top of the servo windows at least 3.6 mm
    # below the ties and leave the center open for access to both motors.
    frame = Solid()
    for side in (-1,1):
        frame += carrier(False).rotate((0,-90,90+90*side)).translate((side*17,-side*4.8,0))
        frame += rounded(side*17,0,9,4,43,5,1.5)
    for side in (-1,1):
        frame += rounded(0,side*17,10,38,8,3,1.5)
        for x in (-15,15):
            frame += box(x,side*17.5,11,8,9,12)
            frame -= cyl(0,0,0,2,8).rotate((side*90,0,0)).translate((x,side*23,16))
    return frame


def expansion():
    # The underside is 13 mm above the old plate tops. M3 clamp faces
    # sit at Y ±22 in hip coordinates, 6 mm aft of the deck center.
    frame = rounded(0,-15,13,82,64,3,4) - rounded(0,-15,12,74,54,5,3)
    frame += rounded(0,29,13,100,36,3,4) - rounded(0,29,12,85,28,5,3)
    for x,y in SHIELD_HOLES:
        frame += cyl(x,y,16,2.1,5)
        frame -= cyl(x,y,12,1.025,10)
    for side in (-1,1):
        x = side*15
        frame += box(x,0,13,5,90,3)
        for end in (-1,1):
            y = 6+end*23.5
            frame += box(x,y,0,8,3,13)
            frame -= cyl(0,0,-3,1.8,6).rotate((90,0,0)).translate((x,y,6))
        # A shallow tapped lug on either side of the cable notch.
        frame += rounded(side*10,-44.7,10,5.8,4.6,11,1)
        frame -= cyl(0,0,0,1.025,6).rotate((-90,0,0)).translate((side*10,-48,16))
    return frame - box(0,-45,9,14,7,13)


def prints():
    return {
        HIP:(hip_frame(),'Paired SG90 carrier. Drive and idler on 24 mm centers. Heat-set four M3 × 5.7 inserts into the front and rear Ø4 × 7 mm sockets. Print upside down with supports.'),
        KNEE:(carrier(True),'Two-row four-bar SG90 carrier. Pivot rows on 24 mm centers. Use M2.5 pivot bolts.'),
        ARM:(link(True),'SG90 drive crank. Double horn slots and a 52 mm pivot radius. Fit the horn to the flat side.'),
        ROD:(link(False),'Lightweight parallel link. Two M2.5 pivots on 52 mm centers. Use in pairs with a matching crank.'),
        ANKLE:(fork(),'SG90 roll fork. Pivot holes on 24 mm centers for parallel links on either cheek.'),
        FOOT:(sole(),'Open sole with a horizontal SG90 double horn seat. Print sole down. Bond thin rubber strips under the perimeter.'),
        DECK:(expansion(),'Removable MB-102 and V3 carrier. Clamp to a 44 mm span with four horizontal M3 × 6 screws on 30 mm centers. Tap the four shield posts and two VL53L0X lugs M2.5.')
    }


def model():
    items = []

    def add(key,asset,xyz,rot=(0,0,0),color=None):
        data = dict(id=key,position=[round(v,6) for v in xyz],rotation=[round(v,6) for v in rot])
        data['part' if asset in (HIP,KNEE,ARM,ROD,ANKLE,FOOT,DECK) else 'helper'] = asset
        if color:
            data['color'] = color
        items.append(data)

    angle = acos(DROP/LENGTH)
    offset = -LENGTH*sin(angle)
    low = 48+DROP
    high = low+24+DROP
    add('hips',HIP,(0,0,high+6.5),color=INK)
    deck_y, bed = -6, high+26
    add('expansion',DECK,(0,deck_y,bed-5.5),color=INK)
    board_y = deck_y-15
    add('breadboard',BREADBOARD,(0,board_y,bed+4.5),(0,0,90))
    add('pico',PICO,(PICO_X,board_y,bed+9+HEADER+1.91))
    add('imu',IMU,(IMU_X,board_y+IMU_Y,bed+9+HEADER+IMU_PAD+1.555))
    # Model only the exposed header and the tip in the socket mouth.
    header_z = bed+9+HEADER/2+1
    for side,dy in [('front',-8.89),('rear',8.89)]:
        add('pico-'+side,'electronics_header_1x20',(PICO_X+.65,board_y+dy,header_z))
    add('imu-header','electronics_header_1x8',(IMU_X,board_y+IMU_Y+6.72,header_z))
    add('battery',SHIELD,(-4,deck_y+29,bed+12))
    add('range',SENSOR,(0,deck_y-47.78,bed),(90,0,0))
    # Under-head faces rest on the 1.6 mm shield PCB and the 1.66 mm
    # plated sensor pads. The screw mesh extends along local +Z.
    inset = (6-2.5)/2
    for i,(x,y) in enumerate(SHIELD_HOLES):
        add(f'battery-bolt-{i}', 'screw_m2p5_06_small', (x,deck_y+y,bed+5+1.6-inset),(180,0,0))
    for side,x in [('left',-10),('right',10)]:
        add('range-bolt-'+side, 'screw_m2p5_06_small', (x,deck_y-47-1.66+inset,bed),(-90,0,0))
    joints = []
    for end in ('front','rear'):
        for side in ('left','right'):
            port = end+'-'+side
            joints.append(dict(id='deck-'+port,kind='insertScrew',
                               through=dict(instance='expansion',port=port),
                               seat=dict(instance='hips',port=port),
                               insert='insert_m3_5p7',screw='screw_m3_06'))
    for label,s in [('left',-1),('right',1)]:
        def put(name,asset,x,y,z,rot=(0,0,0),color=None):
            add(label+'-'+name,asset,(s*x,y,z),rot,color)

        # Carrier X points up, Y runs along the row of parallel pivots.
        mount = (0,-90,90+90*s)
        put('knee',KNEE,24.5,offset-s*4.8,low+12,mount,INK)
        put('fork',ANKLE,23.5,0,32,color=INK)
        put('roll',SERVO,23.5,-4,26.2,(-90,0,0))
        put('roll-horn',HORN,23.5,10.4,21,(-90,0,0))
        put('foot',FOOT,23.5,0,14,color=ORANGE)
        for level,y,z,a in [('upper',0,high,-angle),('lower',offset,low,angle)]:
            theta = degrees(a)
            put(level+'-motor',SERVO,17,y-s*6.8,z,mount)
            put(level+'-horn',HORN,31.4,y-s*12,z,(s*90,90-theta,90))
            for sign,part,key,mid,color in [(-1,ARM,'crank',18.5,ORANGE),(1,ROD,'rod',26,CREAM)]:
                put(level+'-'+key,part,35,y+s*sign*12+mid*sin(a),z-mid*DROP/LENGTH,
                    (-90,s*theta,-s*90),color)
        for row,y,z in [('hip',0,high),('top',offset,low+24),('base',offset,low),('toe',0,48)]:
            for sign in ([1] if row in ('hip','base') else [-1,1]):
                length = 12 if row=='toe' else 25
                key = row+('-idler' if sign==1 else '-drive')
                put(key+'-bolt',f'screw_m2p5_{length}_button',36.5-(length-1.5)/2,
                    y+s*sign*12,z,(0,-90*s,0),METAL)
                put(key+'-nut','nut_m2p5_02',26.5 if row=='toe' else 14.5,
                    y+s*sign*12,z,(0,-90*s,0),METAL)
    return {'$schema':'../../../tools/model.schema.json','version':1,'id':MODEL,'units':'mm',
            'name':'DUO · Parallel-link biped',
            'description':'Six 9 g servos drive two parallel-link legs. Open deck lifts the complete electronics module off the paired hip carrier. Release two M3 × 6 screws at each end. The Pico 2 and GY-521 plug into the MB-102, with the V3 shield behind and VL53L0X facing forward. Use a separate servo supply. Walk previews the nominal gait for supported testing.',
            'instances':items,'mechanics':dict(version=1,joints=joints)}


if __name__ == '__main__':
    for key,(solid,note) in prints().items():
        bounds = solid.bounding_box()
        size = [round(bounds[i+3]-bounds[i],5) for i in range(3)]
        assert size == list(map(int,key.split('_')[-3:])), (key,size)
        save_obj(DOCS/'parts'/(key+'.obj'),solid,note)
        save_stl(DOCS/'parts'/(key+'.stl'),solid,'Deck2000 four-bar robotics in mm')
    folder = DOCS/'models'/MODEL
    folder.mkdir(exist_ok=True)
    (folder/'model.json').write_text(json.dumps(model(),ensure_ascii=False,indent=2)+'\n')
    path = DOCS/'components/library.json'
    entries = json.loads(path.read_text())
    for key in (SERVO,HORN,IMU,PICO,SHIELD,BREADBOARD,SENSOR):
        register(key,entries[key].setdefault('placement',{}))
    path.write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n')
