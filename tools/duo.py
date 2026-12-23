"""DUO six-axis biped. Generate printable parts and assembled rest pose with manifold3d 4."""
import json
from math import acos, degrees, sin

from manifold3d import Manifold as Solid
from pcb import box, cyl, rounded
from robot_joints import SERVO, HORN, horn_cut, sg90_opening
from variant_mesh import DOCS, save_obj, save_stl
from duo_layout import ANKLE, ARM, FOOT, HIP, IMU, KNEE, MODEL, PICO, ROD, TRAY, register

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
    plate = rounded(0,0,-1.5,20,44,3,3)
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


def bridge():
    plate = rounded(0,0,0,44,54,2.2,4)
    for x in (-7,7):
        plate -= rounded(x,0,-1,9,38,5,3)
    # Pico rotated 90 degrees, IMU X points right and Y aft.
    for x,y,r in [(x,y,.85) for x in (-15.7,-4.3) for y in (-23.5,23.5)] + [
                    (16.15,y,1.25) for y in (-7.62,7.62)]:
        plate += cyl(x,y,2.2,2.9,2.8)
        plate -= cyl(x,y,-1,r,7)
    return plate


def prints():
    return {
        HIP:(carrier(False),'Single-row four-bar SG90 carrier. Output to idler pitch 24 mm. Print on the flat back.'),
        KNEE:(carrier(True),'Two-row four-bar SG90 carrier. Pivot rows on 24 mm centers. Use M2.5 pivot bolts.'),
        ARM:(link(True),'SG90 drive crank. Double horn slots and a 52 mm pivot radius. Fit the horn to the flat side.'),
        ROD:(link(False),'Lightweight parallel link. Two M2.5 pivots on 52 mm centers. Use in pairs with a matching crank.'),
        ANKLE:(fork(),'SG90 roll fork. Pivot holes on 24 mm centers for parallel links on either cheek.'),
        FOOT:(sole(),'Open sole with a horizontal SG90 double horn seat. Print sole down. Bond thin rubber strips under the perimeter.'),
        TRAY:(bridge(),'Pico 2 and GY-521 bridge. Six pilot holes in raised pads for short nylon screws. Route wires through the windows.')
    }


def model():
    items = []

    def add(key,asset,xyz,rot=(0,0,0),color=None):
        data = dict(id=key,position=[round(v,6) for v in xyz],rotation=[round(v,6) for v in rot])
        data['part' if asset in (HIP,KNEE,ARM,ROD,ANKLE,FOOT,TRAY) else 'helper'] = asset
        if color:
            data['color'] = color
        items.append(data)

    angle = acos(DROP/LENGTH)
    offset = -LENGTH*sin(angle)
    low = 48+DROP
    high = low+24+DROP
    add('bridge',TRAY,(0,0,high+12.5),color=INK)
    add('pico',PICO,(-10,-.65,high+16.91),(0,0,90))
    add('imu',IMU,(11,0,high+16.555),(0,0,90))
    for label,s in [('left',-1),('right',1)]:
        def put(name,asset,x,y,z,rot=(0,0,0),color=None):
            add(label+'-'+name,asset,(s*x,y,z),rot,color)

        # Carrier X points up, Y runs along the row of parallel pivots.
        mount = (0,-90,90+90*s)
        put('hip',HIP,24.5,-s*4.8,high,mount,INK)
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
            'description':'Two stacked parallelograms per leg keep the ankle forks parallel to the hip bridge. Six 9 g SG90 servos drive stride, lift and lateral balance. Onboard Pico 2 and GY-521 IMU with tethered power. Walk shows the nominal gait. Prototype for supported testing.',
            'instances':items}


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
    path = DOCS/'helpers/library.json'
    entries = json.loads(path.read_text())
    for key in (SERVO,HORN,IMU,PICO):
        register(key,entries[key]['placement'])
    path.write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n')
