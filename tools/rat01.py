"""Rebuild the RAT-01 layouts and their cut faceplates with manifold3d 4."""
from copy import deepcopy
import csv
from collections import Counter
import json
import rat_hardware as hardware
import rat_display
import rat_drive
import rat_decor
from variant_mesh import DOCS, blank, save_obj
from pcb import box, cyl

BASE = 'frame-b_holes-a_220_150_10'
LID = 'frame-t_holes-a_220_150_10'
POST = 'strut_holes-b_nut-f_060_10_10'
PANEL = 'plate_face-a_rim-a_080_100'
VENT = 'plate_face-a_vent_080_150_02'
STOCK = 'aluminium-struts_10x10_'
ORANGE, INK, SLATE, SILVER = '#ff4819', '#1d2434', '#364256', '#a6b1bc'
AXLE = 35.6
HEIGHT = 24.5


def patterns():
    """Each cut is (x, y, diameter) or (x, y, width, height), in panel coordinates."""
    front = [(33,-26,3.6),(-33,-24,3.6),(33,-11,26,18),(-33,-13,17,6)]
    side = [(AXLE,HEIGHT-40,16),(AXLE-11,HEIGHT-40,5.1)]
    side.extend((y,rat_drive.RAIL_Z-40,3.6) for y in rat_drive.RAIL_TIES)
    for sign in (-1,1):
        # Use the lower center bolts to avoid existing holes in the blank.
        front.extend([(13.25*sign,15.5,17.7),(21.5*sign,15.5+8.9*sign,1.7),
                      (33+10*sign,4,3.6),(-33+10*sign,-9,2.9)])
        side.extend([(70*sign,-20,3.6),(70*sign,20,3.6),(AXLE-20.6,HEIGHT-40+8.75*sign,2.9)])
    return {
        'instrument-panel': (PANEL,front,'100 mm faceplate cut for the sonar, rocker frame and optical mount.'),
        'drive-panel': (VENT,side,'150 mm vent with TT shaft, peg, motor, post and upper rail holes. Print twice.'),
    }


def cut_panels():
    panels = {}
    for key,(stock,cuts,note) in patterns().items():
        part = blank(stock).translate((-75 if stock==VENT else -50,-40,0))
        for x,y,*size in cuts:
            part -= cyl(x,y,-1,size[0]/2,5) if len(size)==1 else box(x,y,-1,*size,5)
        if key == 'instrument-panel':
            part, planes = hardware.nose_markings(part)
        else:
            panels[key] = (part,note)
            continue
        panels[key] = (part,note,planes)
    floor = rat_drive.glide_seats(blank(BASE).translate((-110,-75,0)))
    panels['glide-base'] = (floor,'RAT-01 floor. Two underside insert seats for the reversible glide. Point the pair of pilots toward the sonar.')
    lid, planes = hardware.roof(LID)
    # A shallow instrument land replaces the two central armor tips.
    lid -= box(0,rat_display.FRONT,3,47,35,12)
    lid = rat_display.pad(lid,rat_display.FRONT,3.5)
    panels['lift-off'] = (lid,'RAT-01 lift-off lid. Fit the left bridge at X = -83 mm.', planes)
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
        label = ['FRONT   /   1×','DRIVE   /   2×'][i]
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
                ['Ø16     Hub','Ø5.1    Peg','Ø2.9    Gearbox','Ø3.6    Posts + rail','Cut both vents','the same way.']][i]):
            svg.append(f'<text x="{w+17}" y="{mid-24+row*7}">{line}</text>')
    # Both floors use the same two holes, referenced to the outside of the rim.
    svg.extend(['<text class="title" x="12" y="211">FRONT GLIDE   /   ROVER + SPRINT   /   UNDERSIDE</text>',
                '<text x="12" y="219">Center on the bare floor. Align the solid line with the front edge of the frame.</text>',
                '<g transform="translate(52 229)" fill="none" stroke="#333" stroke-width=".2">',
                '<path d="M-40 0H40 M-40 7.2H40 M0 -5V19" stroke-dasharray=".8 .5"/>',
                '<path d="M-40 0H40" stroke-width=".4"/>'])
    for x in rat_drive.GLIDE_X:
        svg.append(f'<g transform="translate({x} {75-rat_drive.RIM_Y:g})" stroke="#bf3800">'
                   '<circle r="1.9"/><path d="M-1 0h2 M0 -1v2"/></g>')
    svg += ['</g>',
            '<text x="99" y="230">20 mm pitch   /   3.6 mm from the front edge</text>',
            '<text x="99" y="237">Ø3.8 × 4.8 mm is too small for M3 × 5.7 mm</text>',
            '<text x="12" y="256">Use these centers only. Revise the floor for Ø4 mm bores at least 6.7 mm deep.</text>',
            '<text x="12" y="264">Fit the two low heads from underneath. Point the dome forward and down for driving.</text>']
    svg += ['<text x="12" y="291">Orange = new cuts     /     Dashed = existing holes for alignment     /     Keep the top edges up.</text>','</svg>']
    (DOCS/'models/rat01/drilling.svg').write_text('\n'.join(svg)+'\n',encoding='utf-8')



def test_deck(rover):
    """Reuse the bare Deck 9 assembly, including its original eight joints."""
    model = deepcopy(rover)
    model.update(id='rat01-deck', name='RAT-01 · Test deck',
                 description='Removable 232 × 160 mm work surface using the Deck 9 side rails and tray. '
                             'Move the OLED pod to the rear vent slots and the electronics to the tray. '
                             'The tray bolts to the lift bridges. Disconnect the patch leads, back out the four captive screws, then lift the whole deck straight up.')
    items = model['instances']
    joints = model['mechanics']['joints']
    # The bottom of the slotted tray rests on both lift bridges.
    height = 73 + 32 + 6.5
    frame = json.loads((DOCS/'models/deck9/model.json').read_text(encoding='utf-8'))
    for item in frame['instances']:
        if item['id'] not in {'left','right','upper','lower','tray','nameplate'}:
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

    for i,(x,y) in enumerate(hardware.FEET):
        for key,asset,z,color in [('washer',STOCK+'washer_m3',108.25,SILVER),
                                  ('insert',rat_drive.INSERT,102.15,'#da9a42'),
                                  ('screw','screw_m3_06',107,SILVER)]:
            items.append(dict(id=f'deck-{key}-{i}',helper=asset,position=[x,y,z],
                              rotation=[180,0,0],color=color))

    # The tray surface is 3.5 mm below the side insert axis. Preserve the
    # controller's position relative to the breadboard, including pin depth.
    surface = height-3.5
    by_id = {item['id']:item for item in items}
    for key in ('breadboard','controller'):
        x,y,z = by_id[key]['position']
        by_id[key]['position'] = [x+16,y+25,round(z+surface-10,6)]
    by_id['imu']['position'] = [-62,-17,round(surface+2.62,6)]
    return model


def assembly(packed,bench=False):
    items, joints = [], []
    def add(key, asset, pos, rot=(0,0,0), color=None, variant=None):
        entry = dict(id=key, position=[round(v,5) for v in pos], rotation=rot)
        entry['part' if (DOCS/'parts'/(asset+'.obj')).exists() else 'helper'] = asset
        if color:
            entry['color'] = color
        if variant:
            entry['variant'] = variant
        items.append(entry)

    add('base',BASE,(0,0,3.5),(180,0,0),INK,'glide-base')
    rat_drive.front_glide(add,packed)
    rat_decor.install(add,'rover')
    add('lid',LID,(0,0,76.5),variant='lift-off')
    for i,(x,y) in enumerate(hardware.FEET):
        if y < 0:
            add(f'lid-bridge-{i}',hardware.HANDLE,(x,0,89),color=INK)
        add(f'lid-screw-{i}','screw_m3_06',(x,y,71.5),color=SILVER)
        add(f'lid-insert-{i}',rat_drive.INSERT,(x,y,75.85),color='#da9a42')
    for end,f in [('front',1),('rear',-1)]:
        face = (90,0,0 if f==1 else 180)
        add(end,PANEL,(0,-76.3*f,40),face,None if f==1 else SLATE,'instrument-panel' if f==1 else None)
        for side,s in [('left',-1),('right',1)]:
            key = end+'-'+side
            flipped = f!=s
            add(key,hardware.GUARD,(80*s,-79*f,40),face)
            hardware.latch(add,joints,key,'lid',80*s,-f,75,key,'cap-')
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
            for x in (45,55):
                k = key+'-base-'+str(x)
                add(k+'-bolt','screw_m3_06',(x*s,-75.5*f,5),(-90*f,0,0),SILVER)
                add(k+'-insert',rat_drive.INSERT,(x*s,-72.15*f,5),(-90*f,0,0),rat_drive.BRASS)

            # Turn the same 60 mm upright across each seam. Its first two
            # sockets join the panels and its far end butts against the post.
            tie = key+'-tie'
            add(tie,POST,(70*s,-70*f,65),(-90,0,90*f),ORANGE)
            inner = 'right-' if flipped else 'left-'
            joints.append(dict(id=tie+'-outer',kind='insertScrew',
                               through=dict(instance=key,port=inner+'top'),
                               seat=dict(instance=tie,port='xp-2' if flipped else 'xp-3'),
                               insert='insert_m3_5p7',screw='screw_m3_06'))
            joints.append(dict(id=tie+'-corner',kind='insertScrew',
                               through=dict(instance=key,port=edge+'tie'),
                               seat=dict(instance=tie,port='xp-4' if flipped else 'xp-1'),
                               insert='insert_m3_5p7',screw='screw_m3_06'))
            if f<0:
                joints.append(dict(id=tie+'-center',kind='insertScrew',
                                   through=dict(instance=end,port=edge+'tie'),
                                   seat=dict(instance=tie,port='xp-1' if flipped else 'xp-4'),
                                   insert='insert_m3_5p7',screw='screw_m3_06'))
            else:
                # The cut instrument plate does not inherit the stock ports.
                add(tie+'-bolt','screw_m3_06',(45*s,-75.5,65),(-90,0,0),SILVER)
                add(tie+'-insert',rat_drive.INSERT,(45*s,-72.15,65),(-90,0,0),rat_drive.BRASS)

    add('power-plate','mount_kcd1_030_040_03',(33,-78.5,29),(90,0,0),ORANGE)
    for i,(x,z) in enumerate([(33,14),(23,44),(43,44),(-33,16)]):
        add(f'nose-nut-{i}',STOCK+'nut_hex_m3',(x,-73.8,z),(90,0,0),SILVER)
    add('power','electronics_kcd1',(33,-72.98315,29),(90,0,0))
    add('range-plate','mount_vl53l0x_030_030_05',(-33,-79.5,26),(90,0,0),ORANGE)
    add('range','electronics_vl53l0x',(-33,-82.78,31),(90,0,0))
    add('sonar','electronics_hc_sr04',(0,-75.22,52.6),(90,0,0))
    for label,s,motor_x in [('left',-1,-99.6),('right',1,98.6)]:
        add(label+'-wall',VENT,(111*s,0,40),(90,0,90),SLATE,'drive-panel')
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
    if bench:
        # Use the -56 and -20 mm slots in the rear vent bank.
        rat_display.install(add,'deck',-38,48,108,3)
    else:
        rat_display.install(add,'lid',0,rat_display.FRONT,73.5,3.5)
    add('imu','electronics_mpu6050_gy521',(-77,-43,27))
    name = 'rat01-pack' if packed else 'rat01'
    state = ('Both wheels ride under the lid. The front glide is reversed into the floor recess.'
             if packed else 'Move the wheels from the lid to the TT shafts. Fit the round glide facing forward and down.')
    model = {'$schema':'../../../tools/model.schema.json','version':1,'id':name,'units':'mm',
             'name':'RAT-01 · '+('Travel' if packed else 'Rover'),
             'description':f'{state} Back out the four recessed center screws with a 2.5 mm hex key. Lift by the two bridges, unplug the AA and OLED leads and remove the lid. See the build guide for hardware and wiring.',
             'instances':items,'mechanics':dict(version=1,joints=joints)}
    return model


def update_list(rover):
    """Keep guide quantities and printable files synchronized with the CSV."""
    folder = DOCS/'models'/rover['id']
    rat_decor.update_bill(folder,rover)
    rat_display.blank_list(folder)
    with (folder/'bom.csv').open() as stream:
        items = list(csv.DictReader(stream))
    actual = Counter((item.get('part') or item.get('helper'),item.get('variant')) for item in rover['instances'])
    for joint in rover.get('mechanics',{}).get('joints',[]):
        actual[(joint['screw'],None)] += 1
        actual[(joint['insert'],None)] += 1
    rows = []
    previous = None
    for item in items:
        group,qty,title,key,note = item.values()
        if group != previous:
            rows.append(f'<tr><th>Qty</th><th colspan="2">{group}</th></tr>')
            previous = group
        if key:
            variant = note if group=='Modified' else None
            if actual.pop((key,variant),0) != int(qty):
                raise ValueError(f'Check BOM for {key} {variant}')
            if variant:
                href = '../../index.html#view=models&amp;model='+rover['id']
                note = f'<a href="variants/{variant}.obj" download>{variant}.obj</a>'
            elif group in ('Stock','Decor'):
                href = '../../parts/'+key+'.stl'
            else:
                href = '../../index.html#view=helpers&amp;helper='+key
            title = f'<a href="{href}">{title}</a>'
        rows.append(f'<tr><td>{qty}</td><td>{title}</td><td>{note}</td></tr>')
    if actual:
        raise ValueError(f'Missing BOM entries {actual}')
    page = folder/'index.html'
    text = page.read_text()
    table = text.index('<table aria-label="RAT-01 bill') if rover['id']=='rat01' else text.index('<table aria-label="')
    start = text.index('\n',table)
    end = text.index('</table>',start)
    page.write_text(text[:start]+'\n'+'\n'.join(rows)+'\n'+text[end:])


def save_layout(model,panels):
    path = DOCS/'models'/model['id']
    (path/'variants').mkdir(exist_ok=True,parents=True)
    for key,panel in panels.items():
        write = hardware.finish if len(panel)==3 else save_obj
        write(path/'variants'/(key+'.obj'),*panel)
    (path/'model.json').write_text(json.dumps(model,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    rat_decor.publish()
    hardware.publish()
    rat_drive.publish_rail()
    rat_drive.publish_glide()
    hardware.drill_template()
    template()
    panels = cut_panels()
    rat_drive.wall_sample(panels['drive-panel'][0],POST)
    rover = assembly(False)
    update_list(rover)
    for model in (rover,assembly(True),test_deck(assembly(False,bench=True))):
        save_layout(model,panels)
