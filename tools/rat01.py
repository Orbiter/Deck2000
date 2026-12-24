"""Rebuild the RAT-01 layouts and shared inlays with manifold3d 4."""
import csv
from collections import Counter
import json
import rat_hardware as hardware
import rat_display
import vl53l0x
import rat_drive
import rat_decor
from variant_mesh import DOCS, save_obj, save_stl
import inlays
from pcb import cyl
from tt_motor import TT_PANEL, AXLE_X, HOLE_X, PITCH

BASE = 'frame-b_holes-a_220_150_10'
POST = 'strut_holes-b_nut-f_060_10_10'
ORANGE, INK, SLATE, SILVER = '#ff4819', '#1d2434', '#364256', '#a6b1bc'
AXLE = 38.6
HEIGHT = 24.5


def drive_pattern():
    side = [(AXLE,HEIGHT-35,16),(AXLE-11,HEIGHT-35,5.1)]
    side.extend((y,-30,3.6) for y in (-60,0,60))
    side.extend((y,rat_drive.RAIL_Z-35,3.6) for y in rat_drive.RAIL_TIES)
    for sign in (-1,1):
        side.extend([(70*sign,-15,3.6),(70*sign,25,3.6),(AXLE-(AXLE_X-HOLE_X),HEIGHT-35+PITCH*sign/2,2.9)])
    return side


def air_slots():
    return sum((rat_decor.apertures(rat_decor.GRILLE,.3).translate((-36,z-35,0))
                for z in rat_decor.INTAKE_ROWS),hardware.Solid())


def publish_wall():
    cuts = drive_pattern()
    note = 'Reversible TT motor plate for 150 mm frames. Print twice, flat. Vents forward, shaft at Y +38.6 and Z 24.5 above the bottom edge. Use the TT saddle and 150 mm rail.'
    part = hardware.chamfer(0,0,0,150,70,2,2) - air_slots()
    for x,y,diameter in cuts:
        part -= cyl(x,y,-1,diameter/2,5)
    path = DOCS/'parts'/(TT_PANEL+'.obj')
    save_obj(path,part,note)
    save_stl(path.with_suffix('.stl'),part,TT_PANEL)
    return part


# The two inverted frames capture the inlays from above. Their ledge plane
# is 2.998 mm below the top of the rim. It bears directly on each inlay.
BRIDGE_BASE = 80 - 2.998


def install_lidar(add, end, sign, face):
    """Through-bolt the board, 3 mm carrier and 5 mm trim pad as one stack."""
    key = end+'-lidar'
    add(key+'-tile',vl53l0x.TILE,(-85,81.5*sign,50),face,ORANGE)
    add(key,vl53l0x.ID,(-85,83.78*sign,50),face)
    for side,x in [('left',-95),('right',-75)]:
        # PCB and copper are 1.66 mm. Button head is 1.5 mm high.
        add(key+'-'+side+'-bolt','screw_m2p5_12_button',(x,sign*(84.66-5.25),50),
            (90*sign,0,0),rat_drive.STEEL)
        add(key+'-'+side+'-nut',rat_drive.TT_NUT,(x,74*sign,50),face,rat_drive.STEEL)


def assembly(packed):
    items, joints = [], []
    def add(key, asset, pos, rot=(0,0,0), color=None):
        entry = dict(id=key, position=[round(v,5) for v in pos], rotation=rot)
        entry['part' if (DOCS/'parts'/(asset+'.obj')).exists() else 'helper'] = asset
        if color:
            entry['color'] = color
        items.append(entry)

    add('base',BASE,(0,0,3.5),(180,0,0),INK)
    rat_drive.front_glide(add,packed,5)
    # The two short M3 inserts in the 6 mm pockets are purchased extras.
    # The catalog's 5.7 mm insert requires a deeper seat.
    for side,x in [('left',-35),('right',35)]:
        add('glide-'+side+'-screw','screw_m3_12',(x,-79.5,5),(-90,0,0),rat_drive.STEEL)
    rat_decor.install(add,'rover')
    add('lid',inlays.VENT,(0,0,75),color=SLATE)
    for side,x in [('left',-70),('right',70)]:
        add('lid-'+side,inlays.LONG,(x,0,75),(180,0,0),INK)
        add('lid-'+side+'-inlay',inlays.SLOTS,(x,0,BRIDGE_BASE-1.5),color=SLATE)
        for end,y in [('front',-70),('rear',70)]:
            add('lid-'+side+'-'+end+'-link',inlays.PAD,(30*x/70,y,81.5),color=ORANGE)
    for i,(x,y) in enumerate(hardware.FEET):
        if y < 0:
            add(f'lid-bridge-{i}',hardware.HANDLE,(x,0,BRIDGE_BASE+16),color=INK)
        add(f'lid-screw-{i}','screw_m3_06',(x,y,BRIDGE_BASE-1.5),color=SILVER)
        add(f'lid-insert-{i}',rat_drive.INSERT,(x,y,BRIDGE_BASE+2.85),color='#da9a42')
    for end,f in [('front',1),('rear',-1)]:
        face = (90,0,0 if f==1 else 180)
        install_lidar(add,end,-f,face)
        add(end,inlays.RIM,(0,-77.5*f,40),face,INK)
        add(end+'-inlay',inlays.SONAR if f==1 else inlays.PLAIN,
            (0,-(81 if f==1 else 78.5)*f,40),face,SLATE)
        for side,s in [('left',-1),('right',1)]:
            key = end+'-'+side
            flipped = f!=s
            add(key,hardware.GUARD,(85*s,-79*f,40),face)
            hardware.latch(add,joints,key,'lid',85*s,-f,75,key,'cap-',rim=75)
            add(key+'-post',POST,(105*s,-70*f,40),(180 if flipped else 0,0,90*f),ORANGE)
            # -X on each post faces the corresponding front or rear panel.
            edge = 'right-' if s==f else 'left-'
            for label,port in [('bottom',4 if flipped else 1),('top',1 if flipped else 4)]:
                joints.append(dict(id=key+'-'+label,kind='insertScrew',
                                   through=dict(instance=key,port=edge+label),
                                   seat=dict(instance=key+'-post',port='xp-'+str(port)),
                                   insert='insert_m3_5p7',screw='screw_m3_06'))
            # The two pieces on each side of a seam bolt independently into
            # the lower frame. The corner uses a smaller pilot than these two.
            add(key+'-foot','screw_m3_06',(105*s,-75.5*f,5),(-90*f,0,0),SILVER)
            add(key+'-foot-insert',rat_drive.INSERT,(105*s,-72.15*f,5),(-90*f,0,0),'#da9a42')
            for x in (55,65):
                k = key+'-base-'+str(x)
                add(k+'-bolt','screw_m3_06',(x*s,-75.5*f,5),(-90*f,0,0),SILVER)
                add(k+'-insert',rat_drive.INSERT,(x*s,-72.15*f,5),(-90*f,0,0),rat_drive.BRASS)

            # The tie spans X 40…100. Three occupied stations support the
            # recessed inner rim, the latch tile center and its outer edge.
            tie = key+'-tie'
            add(tie,POST,(70*s,-70*f,65),(-90,0,90*f),ORANGE)
            for tag,host,port,station in [('center',end,edge+'tie',2),
                                          ('outer',key,'center-tie',3),
                                          ('corner',key,edge+'tie',4)]:
                joints.append(dict(id=tie+'-'+tag,kind='insertScrew',
                                   through=dict(instance=host,port=port),
                                   seat=dict(instance=tie,port='xp-'+str(station if flipped else 5-station)),
                                   insert='insert_m3_5p7',screw='screw_m3_06'))

    for label,x,mount,side in [('power',28,inlays.SWITCH,'right'),('vent',-28,inlays.VENT_CAP,'left')]:
        inlays.install_socket(add,joints,'front-inlay',label,mount,(x,-85,26),(90,90,0),side)
    add('sonar','electronics_hc_sr04',(0,-77.22,52.1),(90,0,0))
    for label,s,motor_x in [('left',-1,-99.6),('right',1,98.6)]:
        add(label+'-wall',TT_PANEL,(111*s,0,35),(90,0,90),SLATE)
        add(label+'-motor','motor_tt_dual_shaft',(motor_x,AXLE-18.4,HEIGHT),(90,0,90))
        rat_drive.tt_drive(add,label,s,110,AXLE,HEIGHT)
        if packed:
            add(label+'-wheel','wheel_tt_065',(s*39,-15,52.5),(180,0,0))
        else:
            add(label+'-wheel','wheel_tt_065',(motor_x+s*26.4,AXLE,HEIGHT),(90,0,90*s))
    add('breadboard','electronics_mb102_breadboard',(0,-25,15.5),(0,0,-90))
    add('controller','electronics_esp32_s3_devkitc_1',(.605,-25,20.6825))
    add('logic-supply','electronics_18650_battery_shield_v8',(0,37,22.5))
    add('bridge','electronics_drv8833',(-57,-6,14))
    add('servo','motor_sg90',(79,-43,26))
    rat_display.install(add,'lid',0,-46,73,3)
    add('imu','electronics_mpu6050_gy521_compact',(-77,-43,27),(0,0,90))
    name = 'rat01-pack' if packed else 'rat01'
    state = ('Both wheels ride under the lid. Turn the front glide dome up on the same two screws so the case rests on its feet.'
             if packed else 'Move the wheels from the lid to the TT shafts. Fit the 80 mm front glide with the dome down.')
    model = {'$schema':'../../../tools/model.schema.json','version':1,'id':name,'units':'mm',
             'name':'RAT-01 · '+('Travel' if packed else 'Rover'),
             'description':f'{state} Optional front and rear VL53L0X LiDAR tiles replace two upper grilles. Two 80 × 150 C frames flank the vent. Fit two short inserts for the glide on the 5 mm front rim. Back out the four recessed center screws with a 2.5 mm hex key. Lift by the two bridges, unplug the AA and OLED leads and remove the lid. See the build guide for hardware and wiring.',
             'instances':items,'mechanics':dict(version=1,joints=joints)}
    return model


def update_list(rover):
    """Keep guide quantities and printable files synchronized with the CSV."""
    folder = DOCS/'models'/rover['id']
    rat_decor.update_bill(folder,rover)
    rat_display.blank_list(folder)
    with (folder/'bom.csv').open() as stream:
        items = list(csv.DictReader(stream))
    actual = Counter(item.get('part') or item.get('helper') for item in rover['instances'])
    for joint in rover.get('mechanics',{}).get('joints',[]):
        actual[joint['screw']] += 1
        actual[joint['insert']] += 1
    rows = []
    previous = None
    for item in items:
        group,qty,title,key,note = item.values()
        if group != previous:
            rows.append(f'<tr><th>Qty</th><th colspan="2">{group}</th></tr>')
            previous = group
        if key:
            if actual.pop(key,0) != int(qty):
                raise ValueError(f'Check BOM for {key}')
            if group=='Custom':
                href = '../../index.html#view=parts&amp;type=custom&amp;part='+key
                note = f'<a href="../../parts/{key}.stl" download>STL</a> · <a href="../../parts/{key}.obj" download>OBJ</a> · {note}'
            elif group in ('Stock','Decor'):
                href = '../../parts/'+key+'.stl'
            else:
                href = '../../index.html#view=helpers&amp;helper='+key
            title = f'<a href="{href}">{title}</a>'
        rows.append(f'<tr><td>{qty}</td><td>{title}</td><td>{note}</td></tr>')
    if actual:
        raise ValueError(f'Missing BOM entries {actual}')
    page = DOCS.parent/'tools'/'guides'/(folder.name+'.html')
    text = page.read_text()
    table = text.index('<table aria-label="RAT-01 bill') if rover['id']=='rat01' else text.index('<table aria-label="')
    start = text.index('\n',table)
    end = text.index('</table>',start)
    page.write_text(text[:start]+'\n'+'\n'.join(rows)+'\n'+text[end:])


def save_layout(model):
    path = DOCS/'models'/model['id']
    path.mkdir(exist_ok=True,parents=True)
    (path/'model.json').write_text(json.dumps(model,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    rat_decor.publish()
    hardware.publish()
    rat_drive.publish_rail()
    rat_drive.publish_front_glide()
    inlays.publish()
    rat_drive.wall_sample(publish_wall(),POST)
    rover = assembly(False)
    update_list(rover)
    for model in (rover,assembly(True)):
        save_layout(model)
