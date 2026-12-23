"""RAT-01 Sprint. Rebuild from the full-size kit with manifold3d 4."""
import rat_frames
import rat_drive
import rat_decor
import json

from rat01 import AXLE, HEIGHT, POST, TT_PANEL, INK, SILVER, publish_wall, update_list
from rat_hardware import DOCS
from inlays import GRID, PAD

ID = 'rat01-sprint'
OUT = DOCS/'models'/ID
BASE = 'frame-b_holes-a_080_150_10'
LID = 'frame-t_holes-a_080_150_10'
PANEL = 'plate_face-a_rim-a_080_030'
VIOLET = '9864ff'
BRASS = '#da9a42'


def model():
    parts,joints = [],[]

    def add(key, asset, pos, rotation=(0,0,0), color=None):
        entry = dict(id=key,position=[round(v,5) for v in pos],rotation=rotation)
        entry['part' if (DOCS/'parts'/(asset+'.obj')).exists() else 'helper'] = asset
        if color:
            entry['color'] = color
        parts.append(entry)

    add('base',BASE,(0,0,3.5),(180,0,0),INK)
    rat_drive.front_glide(add)
    rat_decor.install(add,'sprint')
    add('lid',LID,(0,0,76.5),color=INK)
    rat_frames.equipment(add,joints,'lid',80,80,'#'+VIOLET)

    for end,f in [('front',1),('rear',-1)]:
        rat_frames.end_plate(add,joints,end,-f,'lid',30)
        add(end+'-extension',PANEL,(0,-76.3*f,15),(90,90,0 if f==1 else 180),'#'+VIOLET)
        for side,s in [('left',-1),('right',1)]:
            key = end+'-'+side
            edge = 'right-' if s==f else 'left-'
            add(key+'-post',POST,(35*s,-70*f,40),(180 if f!=s else 0,0,90*f),'#'+VIOLET)
            for z,port in [(55,2 if s!=f else 3),(65,1 if s!=f else 4)]:
                joints.append(dict(id=key+'-post-'+str(z), kind='insertScrew',
                                   through=dict(instance=end, port=edge+str(z-30)),
                                   seat=dict(instance=key+'-post', port='xp-'+str(port)),
                                   insert='insert_m3_5p7',screw='screw_m3_06'))
            # Share the two lower front screws with the 4 mm glide pads.
            # The stock horizontal insert seats remain layout hardware.
            for z in (5,25):
                pad = 4 if end=='front' and z==5 else 0
                add(key+'-screw-'+str(z),'screw_m3_10' if pad else 'screw_m3_06',
                    (35*s,-(75.5+pad/2)*f,z),(-90*f,0,0),SILVER)
                add(key+'-insert-'+str(z),rat_drive.INSERT,(35*s,-72.15*f,z),(-90*f,0,0),BRASS)
    for label,s in [('left',-1),('right',1)]:
        add(label+'-wall',TT_PANEL,(41*s,0,35),(90,0,90),'#'+VIOLET)
        # Flip the left gearbox about the axle plane to seat both wheels
        # equally far from the center. The pair spans exactly 141 mm.
        add(label+'-motor','motor_tt_dual_shaft',(s*28.6,AXLE-18.4,HEIGHT),(90*s,0,90))
        rat_drive.tt_drive(add,label,s,40,AXLE,HEIGHT)
        add(label+'-wheel','wheel_tt_065',(55*s,AXLE,HEIGHT),(90,0,90*s))

    add('sonar','electronics_hc_sr04',(0,-75.22,53.45),(90,0,0))
    add('power','electronics_kcd1',(0,69.98315,52),(90,0,180))
    add('bridge','electronics_drv8833',(0,3,14))
    # Keep the front pair outside the AA holder and the rear pair between gearboxes.
    for side,s in [('left',-1),('right',1)]:
        for end,x,y in [('front',34,-30),('rear',7.5,50)]:
            add(f'tray-{end}-{side}',rat_frames.POST,(x*s,y,25),color=INK)
    # Removable carrier. The outer extensions stop 1.5 mm inside each wall.
    add('service-tray',GRID,(0,4,41.5),(0,0,90),INK)
    for end,y in [('front',-18),('rear',26)]:
        for side,x in [('left',-26),('middle',0),('right',26)]:
            add(f'service-{end}-{side}',PAD,(x,y,44.5),color='#d2ff17')
    add('logic-supply','electronics_18650_battery_shield_v8',(-13,4,57.5),(0,0,90))
    add('controller','electronics_esp32_s3_devkitc_1',(26,4,53.5),(0,0,90))
    return {'$schema':'../../../tools/model.schema.json','version':1,'id':ID,'units':'mm',
            'name':'RAT-01 · Sprint',
            'description':'Scout on two standard 80 × 150 mm frames. 141 mm across the tires. The lift bridge and OLED share the same reversible edge connectors. '
                          'Back out the four captive center screws with a 2.5 mm hex key. Unplug the OLED lead before lifting clear. '
                          'See the build guide for the removable tray, AA pack and unshown hardware.',
            'instances':parts,'mechanics':dict(version=1,joints=joints)}


def generate():
    OUT.mkdir(parents=True,exist_ok=True)
    rat_frames.publish()
    rat_drive.publish_front_glide()
    publish_wall()
    rover = model()
    (OUT/'model.json').write_text(json.dumps(rover,ensure_ascii=False,indent=2)+'\n')
    update_list(rover)


if __name__ == '__main__':
    rat_decor.publish()
    rat_drive.publish_rail()
    generate()

