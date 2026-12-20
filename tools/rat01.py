"""Rebuild the RAT-01 layouts and their cut faceplates with manifold3d 4."""
from copy import deepcopy
import json
from math import sqrt
from variant_mesh import DOCS, blank, save_obj
from pcb import box, cyl

BASE = 'frame-b_holes-a_220_150_10'
LID = 'frame-t_holes-a_220_150_10'
POST = 'strut_holes-b_nut-f_060_10_10'
CHEEK = 'plate_face-a_rim-a_080_060'
PANEL = 'plate_face-a_rim-a_080_100'
VENT = 'plate_face-a_vent_080_150_02'
STOCK = 'aluminium-struts_10x10_'
ORANGE, INK, SLATE, SILVER = '#ff561c', '#293342', '#465568', '#a6b1bc'
AXLE = 35.6
HEIGHT = 24.5


def patterns():
    """Each cut is (x, y, diameter) or (x, y, width, height), in panel coordinates."""
    front = [(33,-26,3.6),(-33,-24,3.6),(33,-11,26,18),(-33,-13,17,6)]
    rear, side = [], [(AXLE,HEIGHT-40,16),(AXLE-11,HEIGHT-40,5.1)]
    for sign in (-1,1):
        rear.extend([(20*sign,0,3.6),(35*sign,0,3.6)])
        # Use the lower center bolts to avoid existing holes in the blank.
        front.extend([(13.25*sign,15.5,17.7),(21.5*sign,15.5+8.9*sign,1.7),
                      (33+10*sign,4,3.6),(-33+10*sign,-9,2.9)])
        side.extend([(70*sign,-20,3.6),(70*sign,20,3.6),(AXLE-20.6,HEIGHT-40+8.75*sign,2.9)])
    return {
        'instrument-panel': (PANEL,front,'100 mm faceplate cut for the sonar, rocker frame and optical mount.'),
        'grip-panel': (PANEL,rear,'100 mm faceplate drilled for the stock 80 mm handle.'),
        'drive-panel': (VENT,side,'150 mm vent with TT shaft, peg, motor and corner post holes. Print twice.'),
    }


def cut_panels():
    panels = {}
    for key,(stock,cuts,note) in patterns().items():
        part = blank(stock).translate((-75 if stock==VENT else -50,-40,0))
        for x,y,*size in cuts:
            part -= cyl(x,y,-1,size[0]/2,5) if len(size)==1 else box(x,y,-1,*size,5)
        panels[key] = (part,note)
    return panels


def template():
    """A4 drilling guide, sharing the dimensions used to cut the mesh."""
    svg = ['<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297">',
           '<title>RAT-01 · Deck2000 faceplate patterns in millimeters</title>',
           '<style>text{font:3.3px sans-serif;fill:#16202e} .title{font:bold 4px sans-serif}</style>',
           '<text x="12" y="10" class="title">RAT-01   /   PANEL CUTS     ·     1:1     ·     mm</text>',
           '<text x="12" y="16">A4 at 100%   /   Verify the 50 mm line before marking</text>',
           '<path d="M145 10h50 M145 8v4 M195 8v4" stroke="black" stroke-width=".25"/>',
           '<text x="165" y="16">50 mm</text>']
    for i,(name,(stock,cuts,_)) in enumerate(patterns().items()):
        mid = 64+i*90
        w = 150 if stock==VENT else 100
        label = ['FRONT   /   1×','REAR   /   1×','DRIVE   /   2×'][i]
        svg.extend([f'<text class="title" x="12" y="{mid-42}">{label}</text>',
                    f'<text x="85" y="{mid-42}">{w} × 80   ·   '+('Front edge at left' if w==150 else 'View from outside')+'</text>',
                    f'<g transform="translate({12+w/2} {mid}) scale(1 -1)" fill="none" stroke-width=".2">',
                    f'<rect x="{-w/2}" y="-40" width="{w}" height="80" stroke="#333"/>'])
        # The gray marks register the pattern on existing corner bores.
        for x in (-w/2+5,w/2-5):
            for y in (-25,25) if w==150 else (-35,35):
                svg.append(f'<circle cx="{x}" cy="{y}" r="1.8" stroke="#888" stroke-dasharray=".8 .5"/>')
        for x,y,*size in cuts:
            svg.append(f'<g transform="translate({x:g} {y:g})" stroke="#bf3800">')
            if len(size)==1:
                svg.append(f'<circle r="{size[0]/2:g}"/><path d="M-1 0h2 M0 -1v2"/>')
            else:
                a,b = size
                svg.append(f'<rect x="{-a/2}" y="{-b/2}" width="{a}" height="{b}"/>')
            svg.append('</g>')
        svg.append('</g>')
        for row,line in enumerate([
                ['Ø17.7   Sonar','Ø1.7     Spacers','Ø2.9     Optical board','Ø3.6     Mounts','26 × 18   Switch relief','17 × 6     Header relief'],
                ['Ø3.6   Grip bolts','Use the 80 mm grip.'],
                ['Ø16     Hub','Ø5.1    Peg','Ø2.9    Gearbox','Ø3.6    Posts','Cut both vents','the same way.']][i]):
            svg.append(f'<text x="{w+17}" y="{mid-24+row*7}">{line}</text>')
    svg += ['<text x="12" y="291">Orange = new cuts     /     Dashed = existing holes for alignment     /     Keep the top edges up.</text>','</svg>']
    (DOCS/'models/rat01/drilling.svg').write_text('\n'.join(svg)+'\n',encoding='utf-8')



def test_deck(rover):
    """Reuse the bare Deck 9 assembly, including its original eight joints."""
    model = deepcopy(rover)
    model.update(id='rat01-deck', name='RAT-01 · Test deck',
                 description='Removable 232 × 160 mm work surface using the Deck 9 side rails and tray. '
                             'Move the breadboard, ESP32, OLED and IMU up from the case. '
                             'Use four straight links with 4 mm spacers at the posts. '
                             'Remove the deck before opening the lid. See the guide for the hardware and wiring route.')
    items = model['instances']
    joints = model['mechanics']['joints']
    # The outer holes in a straight bracket span 40 mm. The side seats
    # are 20 mm closer to the center than the post holes at Y = ±70.
    height = 60 + sqrt(40**2-20**2)
    frame = json.loads((DOCS/'models/deck9/model.json').read_text(encoding='utf-8'))
    for item in frame['instances']:
        if item['id']=='monitor':
            continue
        item['id'] = 'deck-'+item['id']
        item['position'][2] = round(item['position'][2]+height,6)
        if item['id'] in ('deck-left','deck-right'):
            item['color'] = ORANGE
        items.append(item)
    for joint in frame['mechanics']['joints']:
        joint['id'] = 'deck-'+joint['id']
        for endpoint in ('through','seat'):
            joint[endpoint]['instance'] = 'deck-'+joint[endpoint]['instance']
        joints.append(joint)

    for side,s in [('left',-1),('right',1)]:
        for end,f in [('front',-1),('rear',1)]:
            prefix = 'deck-'+side+'-'+end+'-'
            def hardware(key,asset,x,y,z,rotation=(0,-90*s,0)):
                items.append(dict(id=prefix+key,helper=asset,position=[s*x,f*y,round(z,6)],
                                  rotation=rotation,color=SILVER))
            hardware('link',STOCK+'bracket_straight',116.75,60,(60+height)/2,(90,-90-30*f,90))
            hardware('insert','insert_m3_04',114,50,height)
            hardware('upper','screw_m3_06',116,50,height)
            hardware('lower',STOCK+'bolt_square_m3_12',112.25,70,60)

    # The tray surface is 3.5 mm below the side insert axis. Preserve the
    # controller's position relative to the breadboard, including pin depth.
    surface = height-3.5
    by_id = {item['id']:item for item in items}
    for key in ('breadboard','controller'):
        x,y,z = by_id[key]['position']
        by_id[key]['position'] = [x+16,y+25,round(z+surface-10,6)]
    # Route the four OLED pins through the existing slot at (-50,19).
    by_id['oled'].update(position=[-62.35,19,round(surface-1.4,6)],rotation=[0,0,-90])
    by_id['imu']['position'] = [-62,-17,round(surface+2.62,6)]
    return model


def assembly(packed):
    items, joints = [], []
    def add(key, asset, pos, rot=(0,0,0), color=None, variant=None):
        entry = dict(id=key, position=[round(v,5) for v in pos], rotation=rot)
        entry['part' if (DOCS/'parts'/(asset+'.obj')).exists() else 'helper'] = asset
        if color:
            entry['color'] = color
        if variant:
            entry['variant'] = variant
        items.append(entry)

    add('base',BASE,(0,0,3.5),(180,0,0),INK)
    add('lid',LID,(0,0,76.5),color=SLATE)
    for end,f in [('front',1),('rear',-1)]:
        face = (90,0,0 if f==1 else 180)
        add(end,PANEL,(0,-76.3*f,40),face,SLATE,'instrument-panel' if f==1 else 'grip-panel')
        for side,s in [('left',-1),('right',1)]:
            key = end+'-'+side
            flipped = f!=s
            add(key,CHEEK,(80*s,-76.3*f,40),face,INK)
            add(key+'-post',POST,(105*s,-70*f,40),(180 if flipped else 0,0,90*f),ORANGE)
            # -X on each post faces the corresponding front or rear panel.
            edge = 'right-' if s==f else 'left-'
            for label,port in [('bottom',4 if flipped else 1),('top',1 if flipped else 4)]:
                joints.append(dict(id=key+'-'+label,kind='insertScrew',
                                   through=dict(instance=key,port=edge+label),
                                   seat=dict(instance=key+'-post',port='xp-'+str(port)),
                                   insert='insert_m3_04',screw='screw_m3_06'))
            # Partial rims at the bottom of the frame pockets. Show hardware
            # explicitly and keep these locations out of the verified ports.
            for level,z in [('lock',75),('foot',5)]:
                add(key+'-'+level,'screw_m3_06',(105*s,-75.5*f,z),(-90*f,0,0),ORANGE if z==75 else SILVER)
                add(key+'-'+level+'-insert','insert_m3_04',(105*s,-73*f,z),(-90*f,0,0),'#da9a42')
            add(key+'-splice',STOCK+'bracket_straight',(55*s,-74.25*f,65),face,SILVER)
            for x in (45,55):
                add(key+'-nut-'+str(x),STOCK+'nut_hex_m3',(x*s,-72.3*f,65),face,SILVER)

    add('grip','handle_080_25_10',(0,89.5,40),color=ORANGE)
    add('power-plate','mount_kcd1_030_040_03',(33,-78.5,29),(90,0,0),ORANGE)
    for i,x in enumerate((-35,-20,20,35)):
        add(f'grip-nut-{i}',STOCK+'nut_hex_m3',(x,73.8,40),(90,0,0),SILVER)
    for i,(x,z) in enumerate([(33,14),(23,44),(43,44),(-33,16)]):
        add(f'nose-nut-{i}',STOCK+'nut_hex_m3',(x,-73.8,z),(90,0,0),SILVER)
    add('power','electronics_kcd1',(33,-72.98315,29),(90,0,0))
    add('range-plate','mount_vl53l0x_030_030_05',(-33,-79.5,26),(90,0,0),ORANGE)
    add('range','electronics_vl53l0x',(-33,-82.78,31),(90,0,0))
    add('sonar','electronics_hc_sr04',(0,-75.22,52.6),(90,0,0))
    for label,s,motor_x in [('left',-1,-99.6),('right',1,98.6)]:
        add(label+'-wall',VENT,(111*s,0,40),(90,0,90),SLATE,'drive-panel')
        add(label+'-motor','motor_tt_dual_shaft',(motor_x,AXLE-18.4,HEIGHT),(90,0,90))
        if packed:
            add(label+'-wheel','wheel_tt_065',(s*39,-15,52.5),(180,0,0))
        else:
            add(label+'-wheel','wheel_tt_065',(motor_x+s*26.4,AXLE,HEIGHT),(90,0,90*s))
    add('breadboard','electronics_mb102_breadboard',(0,-25,15.5),(0,0,-90))
    add('controller','electronics_esp32_s3_devkitc_1',(.605,-25,20.6825))
    add('logic-supply','electronics_18650_battery_shield_v8',(0,37,22.5))
    add('bridge','electronics_drv8833',(-57,-6,14))
    add('servo','motor_sg90',(79,-43,26))
    add('oled','display_ssd1306_096',(-77,-43,17))
    add('imu','electronics_mpu6050_gy521',(-77,-43,27))
    name = 'rat01-pack' if packed else 'rat01'
    state = ('Both wheels ride under the lid. Unplug the AA lead before lifting it away.'
             if packed else 'Move the wheels from the lid to the TT shafts. Fit the front glide before driving.')
    model = {'$schema':'../../../tools/model.schema.json','version':1,'id':name,'units':'mm',
             'name':'RAT-01 · '+('Travel' if packed else 'Rover'),
             'description':f'Field kit built from two 220 × 150 rack frames, four posts and eight faceplates. {state} Release the four orange M3 screws at the top corners, two front and two rear. See the guide for plate cuts, unshown hardware, restraints and wiring.',
             'instances':items,'mechanics':dict(version=1,joints=joints)}
    return model


def save_layout(model,panels):
    path = DOCS/'models'/model['id']
    (path/'variants').mkdir(exist_ok=True,parents=True)
    for key,(solid,note) in panels.items():
        save_obj(path/'variants'/(key+'.obj'),solid,note)
    (path/'model.json').write_text(json.dumps(model,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    template()
    panels = cut_panels()
    rover = assembly(False)
    for model in (rover,assembly(True),test_deck(rover)):
        save_layout(model,panels)
