"""RAT-01 Mini V2, 120 × 150 mm standard frames. Units in mm."""
import json
import rat_frames
import rat_drive
import rat_decor

from manifold3d import OpType
from rat01 import INK, SILVER, update_list
from rat_hardware import (DOCS, Solid, prism, chamfer, box, cyl,
                          finish, GOLD)
from variant_mesh import save_stl, save_obj

ID = 'rat01-mini'
OUT = DOCS/'models'/ID
BASE = 'frame-b_holes-a_120_150_10'
LID = 'frame-t_holes-a_120_150_10'
VENT = 'plate_face-c_vent_040_070_02'
RIM = 'wheel_n20_038_038_014'
TREAD = 'tire_sport_048_048_014'
PINK, CYAN, NIGHT = 'ff2951', '28f4de', '242439'
BRASS = '#da9a42'


def round_part(r,z,h):
    return Solid.cylinder(h,r,quality=96).translate((0,0,z))


def wheel():
    # The outboard side is flat for printing face down. An annular groove
    # captures the TPU rib. The counterbore leaves room for the motor screws.
    part = round_part(19,4,10) - round_part(16.6,3,7)
    part += round_part(2.85,0,14)
    part += round_part(4.5,2.4,6)
    part += round_part(6,7,7)
    part -= round_part(20,6,4) - round_part(18.25,5,6)
    for angle in range(45,360,90):
        part -= box(20,0,3,2.8,10,12).rotate((0,0,angle))
    window = chamfer(11.25,0,9,9,7.5,6,2).rotate((0,0,8))
    for a in range(0,360,60):
        part -= window.rotate((0,0,a))
        part -= cyl(15,0,12,1,3).rotate((0,0,a+38))
    # The socket flat is opposite the local +X of the motor (the two
    # parts face each other). Allow for a 10 mm shaft with 0.4 mm end relief.
    socket = cyl(0,0,-1,1.53,7.9) ^ box(1,0,-1,4.06,5,8)
    part -= socket
    # Tap M2 through the hub. Reach the set screw through the rim before
    # the tire goes on, even with a shorter (9 mm) motor shaft.
    part -= cyl(0,0,0,.8,6).rotate((0,-90,0)).translate((0,0,4.35))
    part -= cyl(0,0,6,1.35,15).rotate((0,-90,0)).translate((0,0,4.35))
    part -= cyl(0,0,12.7,3.8,2)
    part += chamfer(0,0,12.6,5.8,1.4,.9,.45)
    return part, {14:CYAN,12:GOLD,13.5:PINK,12.7:NIGHT}


def tire():
    # One continuous tire. A chevron spans each station on the 48 mm OD.
    belt = round_part(22.7,0,14) - round_part(19.05,-1,16)
    belt += round_part(19.3,5.1,3.8) - round_part(18.35,4,6)
    # Opposed keys carry torque, independent of the rib's axial retention.
    for angle in range(45,360,90):
        belt += box(19.15,0,3.1,.9,6.6,7.8).rotate((0,0,angle))
    crown = round_part(24,.5,13)
    pad = prism([(-6.5,-2.5),(0,-.8),(6.5,-2.5),(6.5,.9),(0,2.6),(-6.5,.9)],
                22.1,2.3).rotate((0,90,0)).translate((0,0,7)) ^ crown
    return Solid.batch_boolean([belt]+[pad.rotate((0,0,a)) for a in range(0,360,15)], OpType.Add)


def model():
    instances,joints = [],[]
    def add(key,asset,xyz,rotation=(0,0,0),color=None):
        record = dict(id=key,position=[round(v,5) for v in xyz],rotation=rotation)
        record['part' if (DOCS/'parts'/(asset+'.obj')).exists() else 'helper'] = asset
        if color:
            record['color'] = color
        instances.append(record)

    rat_decor.install(add,'mini')
    # Feet inboard. The skin sits at Z 0–3, leaving 4 mm under the rover.
    add('floor',BASE,(0,0,6.5),color=INK)
    add('shell',LID,(0,0,46.5),color=INK)
    rat_frames.equipment(add,joints,'shell',120,50,'#'+PINK)

    for end,f in [('front',-1),('rear',1)]:
        rat_frames.end_plate(add,joints,end,f,'shell',0)
        for side,s in [('left',-1),('right',1)]:
            k = end+'-'+side
            add(k+'-post',rat_frames.POST,(35*s,70*f,25),(0,0,-90*f),'#'+PINK)
            for z,port in [(25,'xp-2'),(35,'xp-3')]:
                edge = 'right-' if s!=f else 'left-'
                joints.append(dict(id=f'{k}-post-{z}',kind='insertScrew',
                                   through=dict(instance=end,port=edge+str(z)),
                                   seat=dict(instance=k+'-post',port=port),
                                   insert=rat_drive.INSERT,screw='screw_m3_06'))
            add(k+'-fix-5','screw_m3_06',(s*35,f*75.5,5),(90*f,0,0),SILVER)
            add(k+'-nut-5',rat_drive.INSERT,(s*35,f*72.15,5),(90*f,0,0),BRASS)
            rat_drive.n20_drive(add,k,s,50*f,60,RIM,TREAD,'#'+CYAN,INK)
        add(end+'-driver','electronics_drv8833',(33,35.5*f,6))
    # Two 40 mm corners leave a centered 70 mm span on each 150 mm rim.
    for side,s in [('left',-1),('right',1)]:
        wall = side+'-wall'
        add(wall,VENT,(61*s,0,20),(90,0,90*s),'#'+PINK)
        # Match the N20 feet. The low heads clear the swept tires.
        for i,y in enumerate((-30,30)):
            key = f'{wall}-rim-{i}'
            rat_drive.bolt(add,key+'-bolt',rat_drive.LOW,s,62,y,5)
            add(key+'-seat',rat_drive.INSERT,(57.15*s,y,5),(0,-90*s,0),BRASS)

    add('sonar','electronics_hc_sr04',(0,-75.22,23.45),(90,0,0))
    add('drive-switch','electronics_kcd1',(0,69.98315,22),(90,0,180))
    add('controller','electronics_esp32_s3_devkitc_1',(-34,0,11.5),(0,0,90))
    add('logic-supply','electronics_18650_battery_shield_v3',(-5.5,0,14.5),(0,0,90))
    return {'$schema':'../../../tools/model.schema.json','version':1,'id':ID,'units':'mm',
            'name':'RAT-01 · Mini V2',
            'description':'Four-wheel skid-steer robot. 157 × 176 × 77 mm overall. '
                          'Two standard 120 × 150 mm frames with the lower feet facing inward house four N20 motors, an ESP32-S3 and two motor drivers. '
                          'Four reversible N20 mounts wrap around the ends. Centered 70 × 40 mm vents close both sides. '
                          'Release the four captive screws with a 2.5 mm hex key. A guarded OLED faces the sonar end. '
                          'See the guide for the separate AAA pack, wiring and mounting hardware.',
            'instances':instances,'mechanics':dict(version=1,joints=joints)}


def generate():
    rat_frames.publish()
    for key,part,planes,note in [
            (RIM,*wheel(),'N20 wheel with 3 mm D bore. Tap the radial pilot M2 and fit a 3 mm set screw before seating the 48 mm sport tire.'),
            (TREAD,tire(),None,'Flexible 48 mm chevron tire for the 38 mm N20 wheel. Seat the locating rib in the rim groove.')]:
        filename = DOCS/'parts'/(key+'.obj')
        if planes is not None:
            finish(filename,part,note,planes)
        else:
            save_obj(filename,part,note)
        save_stl(filename.with_suffix('.stl'),part,key)
    rover = model()
    (OUT/'model.json').write_text(json.dumps(rover,ensure_ascii=False,indent=2)+'\n')
    update_list(rover)


if __name__ == '__main__':
    rat_decor.publish()
    generate()

