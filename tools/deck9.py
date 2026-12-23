"""Rebuild the 9-inch HDMI kit and both Deck 9 frames with manifold3d 4.0.0."""
from collections import defaultdict
import json
from math import cos, sin, pi

from manifold3d import CrossSection as Section, Manifold as Solid

import brand
from inlays import PCB, POST
from deck9_layout import PANELS, OFFSET, MODELS, TRAY, SPACER, HEIGHT, PI, POWER, STATIONS, holes, location, register, PIS
from pcb import ROOT, box, cyl, export, legend
from variant_mesh import DOCS, blank, save_obj, save_stl

ID = 'display_hdmi_9inch_pcb800168'
COMPACT = ID + '_compact'
NAME = '9″ HDMI touch monitor · PCB800168'
SOURCE = 'https://de.aliexpress.com/item/1005006015186751.html'
MODEL, CASE = MODELS
SIDE = 'mount_deck9_side_040_160_019'
LINK = 'connector_pad_25_10_03'
LINK_PITCH = 15
FRONT_BOLT = 'screw_m2p5_06_csk'
BOARD_BOLT = 'screw_m2p5_06_small'
REAR = -6.5
HEAD_TOP = -3.65
RAIL = 'strut_holes-a_nut-f_200_10_10'
# Measure the assembled LCD and bonded digitizer before printing. Keep the rear
# datum and outer part dimensions fixed when adjusting the retaining lip.
STACK = 8.0
BACK = -2.5
FACE = BACK + STACK
COLORS = dict(rim='acb1ae', border='222a31', glass='121e30', distant='284059',
              rock='182c41', foreground='0b1522', water='397486', sun='ffaf32',
              light='ffe8b2', ribbon='bb6622', flex='eb9d32', board='155740',
              metal='b9c3c4', chip='24272a', ivory='e9e9dc', pad='46494e')


def polygon(points, z, height):
    return Section([points]).extrude(height).translate((0, 0, z))


def slot(x, y, z, w, d, h, r=1.2):
    return Section.square((w-2*r, d-2*r), center=True).offset(r, quality=24).extrude(h).translate((x,y,z))


def cheek():
    # Right-hand part in assembly coordinates. Turn a second copy 180° about Z.
    # The screw lands and gussets share the flat Z=9 rim, the print bed in the STL.
    if not 6 <= STACK <= 9:
        raise ValueError('Rework the lip for a stack outside 6–9 mm')
    outline = [(76,-78),(78,-80),(109,-80),(116,-73),(116,73),(109,80),(78,80),(76,78)]
    body = polygon(outline, -10, 19)
    body -= box(0,0,-11,211.2,127.2,FACE+11.5)  # 0.6 mm perimeter gap
    body -= box(0,0,FACE+.5,204.8,127.2,10)    # retain 2.6 mm of the inactive border
    body -= box(0,0,-11,192.6,140,21)          # tray ends at X=96
    for side in (-1, 1):
        body -= box(0,side*76,-11,200.6,12.4,11)  # clear the rail ends
        gusset = polygon([(82,70),(96.4,65),(99,65),(99,71),(82,71)],0,9)
        body += gusset if side == 1 else gusset.mirror((0,1,0))
        for x in (80,90):
            body -= cyl(x,side*75,-1,1.8,11)
        # Two ways into each socket. The stock pad fits straight through
        # the 11.6 mm mouth. A clamp shoe can slide up the 16 mm dovetail.
        # All flanks run parallel to the print axis, open at the bottom.
        socket = polygon([(112,-8),(113,-8),(115.2,-5.8),(117,-5.8),
                          (117,5.8),(115.2,5.8),(113,8),(112,8)],-11,16.4)
        # A continuous 0.8 mm bevel outlines the flat rim and stops just
        # below the rail chamfer. Clip both corners of the visible outline.
        rim = Solid.hull_points([
            (115.2+d,hand*y,z) for d in (0,1) for hand in (-1,1)
            for y,z in [(9.6+d,-11),(9.6+d,3.2+d*.4),(7+d*.4,5.8+d)]])
        # Transverse catch below the insert, with a printable ramp back
        # to the bearing face when the rail is printed rim down.
        catch = polygon([(110.4,-5.8),(112.5,-8.425),(112.5,-3.8),
                         (110.4,-3.8)],-5,10).rotate((90,0,0))
        body -= (socket + rim + catch).translate((0,side*50,0))
        # Keep the 100 mm pitch. A 5 mm blind seat leaves 1.4 mm of material
        # between the end of the pilot and the glass pocket.
        body -= cyl(0,0,0,1.9,10).rotate((0,-90,0)).translate((117,side*50,0))
    # Long chamfer on the outside edge, with paired banks of transverse slots.
    bevel = polygon([(114,9),(117,6),(118,11),(114,11)],-90,180).rotate((90,0,0))
    body -= bevel
    for y in (-37,-30,-23,-16,16,23,30,37):
        body -= slot(110,y,-11,6,2.8,22)
    body -= slot(110,0,-11,3.4,17,22)
    return body


def tray():
    # Edges enter the stock 3.2 mm grooves by 2.5 mm. The cutouts are open
    # toward the lower rail so the cables can be laid in without threading.
    plate = box(0,0,REAR,192,145,3)
    for x,w in [(0,48),(76,17)]:
        plate -= slot(x,-69,-7,w,24,5,3)
    # Vent banks and paired tie slots beside the insulated controller pads.
    for sign in (-1,1):
        # Leave solid lands beside the battery posts.
        top = (8,20,32,44,56,68) if sign < 0 else (8,20,32,42,57,68)
        for x in top:
            plate -= slot(sign*x,49,-7,4.2,23,5,1.9)
        for x in (29,42,55 if sign < 0 else 57):
            plate -= slot(sign*x,-46,-7,4.2,16,5,1.9)
    # 40 mm bridge pitch. Preserve the mounting lands for the Pi and V8.
    for sign in (-1,1):
        for x in (-83,-50,-40,40,50,84):
            plate -= slot(x,sign*20,-7,3.4,11,5)
        for x in (-30,-20,-10,10,20,30):
            plate -= slot(x,sign*10,-7,3.6,11,5)
    # The 90° head sits 0.15 mm below the LCD face. Print with the countersinks up.
    for station in STATIONS:
        for x,y in holes(station):
            land = cyl(x,y,REAR,4,3)
            if (land-plate).volume() > 1e-5:
                raise ValueError(f'{station} hole at {x},{y} too close to a slot')
            plate -= cyl(x,y,REAR-1,1.5,5)
            plate -= Solid.cylinder(2,1.25,3.25,quality=32).translate((x,y,HEAD_TOP-1.5))
    return plate


def hardware(entries):
    """Reusable purchased parts, with clearance envelopes in place of threads."""
    def hexagon(z, flats, h):
        return Solid.cylinder(h,flats/3**.5,quality=6).translate((0,0,z))

    post = hexagon(0,5,HEIGHT)-cyl(0,0,-1,1.27,HEIGHT+2)
    flat = cyl(0,0,0,2.35,.4) + Solid.cylinder(1.1,2.35,1.25,quality=32).translate((0,0,.4))
    flat += cyl(0,0,1.5,1.25,4.5)
    for angle in (0,90):
        flat -= box(0,0,-.1,2.6,.55,1).rotate((0,0,angle))
    cap = cyl(0,0,-2.5,1.9,2.5) + cyl(0,0,0,1.25,6) - hexagon(-2.6,2,1.4)
    for key, part, title, spec, text, source in [
        (SPACER,post,'M2.5 × 20 female standoff','5 mm AF · M2.5 both ends',
         'Raise each PCB on four posts. Fit the screws from the display side first, then attach the board from the rear.',
         'https://www.harwin.com/products/R25-1002002'),
        (FRONT_BOLT,flat,'M2.5 × 6 countersunk screw','DIN 965 · 90° · Ø4.7 mm',
         '6 mm overall, including the head. Seat flush or below the tray surface and check against a straightedge before fitting the LCD.',
         'https://www.westfieldfasteners.co.uk/Datasheets/ScrewBolt_PhilCsk_M.pdf'),
        (BOARD_BOLT,cap,'M2.5 × 6 small head screw','Ø3.8 × 2.5 mm head · 2 mm hex',
         '6 mm under the head. The narrow head clears the cell cradle on the modelled V8. Check the screw land and holder on your board.',
         'https://www.nbk1560.com/products/specialscrew/nedzicom/socketheadcapscrew/SNSS-SD/SNSS-M2.5-SD/SNSS-M2.5-6-SD/')]:
        save_obj(ROOT/(key+'.obj'), part, title+'. '+text)
        entries[key] = dict(name=title, facet='screw', facetName='Screws & Nuts',
                            spec=spec, description=text, source=source,
                            credit='Deck2000 · Original procedural geometry',
                            license='Mesh notes', licenseId='deck9_hardware',
                            changes='Simplified threads and drive details. Verify the actual hardware.',
                            color='#bec9d4', placement=dict(kind='manual', mountModels=MODELS if key == BOARD_BOLT else [MODEL]))


def artwork(g):
    """Original landscape for the preview. No bitmap or vendor artwork."""
    def shape(group, points, layer):
        g[group].append(polygon(points, FACE-.16+layer*.025, .025))
    # Sun above layered ridges. Horizontal cuts reveal the sky.
    disk = Section.circle(24,quality=96).translate((38,12))
    for i in range(6):
        disk -= Section.square((54, .58+i*.32),center=True).translate((38,13-4*i))
    g['sun'].append(disk.extrude(.025).translate((0,0,FACE-.16)))
    for layer, (color, ridge) in enumerate([
        ('distant',[(-99,4),(-80,17),(-62,9),(-36,24),(-16,7),(-8,10),(10,-1),(27,6),(44,-2),(72,16),(83,9),(99,15)]),
        ('rock',[(-99,12),(-82,0),(-75,4),(-66,1),(-44,15),(-31,5),(-22,8),(2,-9),(21,-6),(40,-10),(60,0),(68,-3),(91,9),(99,5)]),
        ('water',[(-99,-12),(99,-12)]),
        ('foreground',[(-99,2),(-79,-7),(-61,-6),(-39,-17),(-19,-20),(-43,-23),(-31,-26),(-14,-29),(7,-42),(21,-45),(8,-50),(42,-48),(58,-39),(88,-36),(96,-28),(66,-29),(53,-25),(82,-19),(44,-16),(62,-12),(87,-7),(99,0)])
    ],1):
        shape(color, [(-99,-55),(99,-55),*reversed(ridge)],layer)
    for i,w in enumerate((16,23,12,25,17,11,14,7,10)):
        g['light'].append(box(38+2*sin(3*i),-14.4-i*2.7,FACE-.035,w,.77,.024))
    text = defaultdict(list)
    legend(text,'DECK 09',0,0,FACE-.16,6.8,'light')
    g['light'].extend(s.rotate((0,0,-90)).translate((-62,39,0)) for s in text['light'])
    for i in range(3):
        g['sun'].append(box(-82+5*i,30,FACE-.16,3,1.4,.025))
    for x,y,r in [(-7,37,.9),(7,22,.55),(65,39,.8),(-22,28,.54),(83,31,.6),(14,44,.5)]:
        g['light'].append(cyl(x,y,FACE-.16,r,.025))


def flex(g, x, width, end, z, level=-12):
    # A smooth 180° return from the lower edge to the back of the tray.
    radius = 4.8
    arc = []
    for r, steps in [(radius+.1,range(34)),(radius-.1,range(33,-1,-1))]:
        for i in steps:
            # Join the two quarter circles with a straight section in the slot.
            angle = pi*(i if i<17 else i-1)/32
            center = z-radius if i<17 else level+radius
            arc.append((-63-r*sin(angle), center+r*cos(angle)))
    loop = polygon(arc,x-width/2,width).rotate((90,0,90))
    strip = box(x,(end-63)/2,level-.1,width,end+63,.2)
    g['ribbon'].append(loop+strip)
    for offset in (-.39,-.13,.13,.39):
        g['flex'].append(box(x+width*offset,(end-63)/2,level-.13,width*.055,end+63,.03))


def pcb(g,x,y,w,d,holes):
    board = slot(x,y,-10.1,w,d,1.6,1.7)
    for dx,dy in holes:
        tool = cyl(x+dx,y+dy,-11,1.45,3)
        board -= tool
        g['metal'].append(cyl(x+dx,y+dy,-10.14,2.25,.04)-tool)
    g['board'].append(board)
    for sign in (-1,1):
        g['pad'].append(box(x,y+sign*d*.27,-8.5,w-8,6,2))


def chip(g,x,y,w,d):
    g['chip'].append(box(x,y,-11.5,w,d,1.4))
    for sign in (-1,1):
        for i in range(8):
            g['metal'].append(box(x+sign*(w/2+.63),y+(i-3.5)*d/8,-10.45,1.26,.42,.35))


def electronics(groups, compact):
    # Reposition the three loose boards of the same kit as rigid groups.
    g = defaultdict(list)
    def place(x=0, y=0, angle=0):
        for color, pieces in g.items():
            groups[color].extend(piece.rotate((0,0,angle)).translate((x,y,0)) if compact else piece
                                 for piece in pieces)
        g.clear()


    # Rear-facing components. HDMI and power exit toward the upper rail.
    pcb(g,0,-2,70,50,[(x,y) for x in (-30,30) for y in (-22,22)])
    chip(g,6,-5,15,12)
    chip(g,-18,2,6,7)
    for x,w,d,h in [(0,15,11,6.6),(-20,8,6,3)]:
        shell = box(x,25-d/2,-10.1-h,w,d,h)-box(x,26-d/2,-9.6-h,w-1,d,h-1)
        g['metal'].append(shell)
        g['chip'].append(box(x,25-d/2,-10.1-h*.58,w-2,d-2,.65))
    for x,y,w,d in [(0,-24,32,5),(30,6,5,14),(-25,-17,7,6),(-28,10,7,7)]:
        g['ivory'].append(box(x,y,-13.7,w,d,3.6))
    for i in range(5):
        g['metal'].append(box(21,-12+i*4,-11.2,4,1.7,1.1))
    place(0,-3)
    pcb(g,68,-3,19,69,[(-6.5,31),(6.5,-31)])
    for y in (-13,4):
        chip(g,68,y,7,8)
    g['ivory'].append(box(70,27,-15.1,12,7,5))
    g['chip'].append(box(65,-30,-14.1,11,9,4))
    place(-1,-108.5,90)  # Touch board centre (2, -40.5)
    pcb(g,-66,0,15,77,[(0,-26),(0,26)])
    for y in (-18,-6,6,18):
        g['metal'].append(box(-66,y,-12.1,6,6,2))
        g['chip'].append(cyl(-66,y,-14,1.75,1.9))
    g['ivory'].append(box(-71.5,0,-14.1,4,15,4))
    place(1,127,90)    # Keypad centre (1, 61)
    if compact:
        # Return below the touch PCB, then rise into the LCD socket.
        flex(groups,0,29,-30.5,-1.15,-16)
        ramp = polygon([(-30.5,-16.1),(-29.5,-12.1),(-29.5,-11.9),(-30.5,-15.9)],-14.5,29)
        groups['ribbon'].append(ramp.rotate((90,0,90)))
    else:
        flex(groups,0,29,-26.5,-1.15)
    flex(groups,76,5,-54 if compact else -45,FACE-1)


def monitor(compact=False):
    g = defaultdict(list)
    g['rim'].append(box(0,0,BACK,210,126,STACK-.7))
    g['border'].append(box(0,0,FACE-.7,209.6,125.6,.5))
    g['glass'].append(box(0,0,FACE-.2,198,110,.04))
    artwork(g)
    electronics(g,compact)
    return g


def assembly(center, entries, compact_center):
    items, joints = [], []
    def add(name, part, pos, rotation, color):
        items.append(dict(id=name, part=part, position=pos, rotation=rotation, color=color))
    for sign, name in [(1,'right'), (-1,'left')]:
        add(name,SIDE,[sign*96,0,-.5],[0,0,0 if sign==1 else 180],'#f4a51e')
        for row, y in [('lower',-1),('upper',1)]:
            for index, port in enumerate(['inner','outer']):
                through = ('top' if sign*y>0 else 'bottom') + '-' + port
                seat = ('yp-2','yp-1')[index] if sign*y>0 else ('yp-3','yp-4')[index]
                joints.append(dict(id=f'{name}-{row}-{port}',kind='insertScrew',
                                   through=dict(instance=name,port=through),
                                   seat=dict(instance=row,port=seat),
                                   insert='insert_m3_5p7',screw='screw_m3_12'))
    add('lower',RAIL,[0,-75,-5],[-90,0,0],'#354450')
    add('upper',RAIL,[0,75,-5],[-90,0,180],'#354450')
    add('tray',TRAY,[0,0,-5],[0,0,0],'#24303b')
    items.append(dict(id='nameplate',part=brand.WIDE,position=[0,-75,1],rotation=[0,0,0]))
    items.append(dict(id='monitor',helper=ID,position=center,rotation=[0,0,0]))
    for station,key in [('pi',PI), ('battery',POWER)]:
        placement = entries[key]['placement']
        x,y,z = location(placement)
        items.append(dict(id=station, helper=key, position=[x,y,round(z-5,5)],
                          rotation=placement['mountRotation']))
        # The M2.5 hardware uses threaded standoffs, not insert joints.
        board_face = REAR-HEIGHT-1.6-(.04 if key == PI else 0)
        for i,(x,y) in enumerate(holes(station),1):
            for label,asset,z,flip in [('post',SPACER,REAR-HEIGHT/2,0),
                                       ('base',FRONT_BOLT,HEAD_TOP-3,180),
                                       ('cap',BOARD_BOLT,board_face+(6-2.5)/2,0)]:
                items.append(dict(id=f'{station}-{label}-{i}', helper=asset,
                                  position=[x,y,round(z,5)], rotation=[flip,0,0], color='#bdc9d4'))
    model = {'$schema':'../../../tools/model.schema.json', 'version':1, 'id':MODEL,
             'name':'Deck 9 · HDMI touch frame', 'units':'mm',
             'description':f'232 × 160 × 56.1 mm with a Raspberry Pi 4B and an empty dual 18650 V8 holder. Fit eight 20 mm standoffs with M2.5 × 6 countersunk screws from the screen side. Check that the heads sit flush. Slide the tray into the inward-facing grooves. Route both ribbons through the lower notches. Seat the {STACK:g} mm panel on 1 mm foam and pad its inactive edges with 0.5 mm foam. The layout shows eight M3 × 12 screws and M3 × 5.7 mm heat-set inserts. Modify the seats before installation. Fit the display boards on insulating pads, then the Pi and V8 with M2.5 × 6 small head screws. Check the V8 hole pitch and cable bends on your kit.',
             'instances':items, 'mechanics':dict(version=1,joints=joints)}
    write_model(model)
    enclosure(model, compact_center)


def write_model(model):
    path = DOCS/'models'/model['id']
    path.mkdir(exist_ok=True)
    (path/'model.json').write_text(json.dumps(model,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


def shelf_wall():
    # Outside on the bed. The two ledges grow straight up from the skin.
    # X runs along the wall, Y up. Both ends take the same 40 mm face plates.
    panel = box(0,0,0,150,40,2)
    for sign in (-1,1):
        panel += box(70*sign,5,-10,10,30,10)
        panel += box(55*sign,15,-7,20,10,7)
        panel += box(50*sign,12,-16,8,9,16)
        panel -= cyl(0,0,0,2,7.8).rotate((0,-90*sign,0)).translate((sign*76,15,-5))
        panel -= cyl(sign*50,15,-4.8,2,8)
        panel -= cyl(sign*50,-15,-1,1.8,4)
        panel -= cyl(0,0,0,2,7.8).rotate((90,0,0)).translate((sign*50,17.5,-12))
        panel -= slot(sign*38,14,-11,15,16,14,1.2)
        for x in range(3,40,6):
            panel -= slot(sign*x,-7,-1,3.6,11,4,1.7)
        for x in (56,62):
            panel -= slot(sign*x,-2,-1,3.6,15,4,1.7)
    panel -= slot(0,8.5,-1,59,16,4,1.5)
    return panel.translate((0,0,7))


def end_panel(key):
    # Both faces have the same edge relief so one vent print fits either end.
    # The 0.5 mm bevels mark the seams without leaving a gap through the wall.
    half = {'front':55, 'outer':40, 'usb':40, 'vent70':35, 'center':30, 'cable':30}[key]
    edge = half-.5
    panel = polygon([(-edge,-1),(edge,-1),(half,-.5),(half,.5),
                     (edge,1),(-edge,1),(-half,.5),(-half,-.5)],-20,40).rotate((90,0,0))
    # M3 clearances sit 5 mm from each edge. The offset USB window
    # occupies the upper left corner in the plate's local coordinates.
    # The 110 mm plate also uses the central column for the floor screw.
    columns = (-50,0,50) if key == 'front' else (5-half,half-5)
    for x in columns:
        for y in (-15,15):
            if key == 'usb' and x < 0 and y > 0:
                continue
            panel -= cyl(x,y,-2,1.8,4)
    if key == 'vent70':
        for s in (-1,1):
            for x in (6,12,18,24):
                panel -= slot(0,0,-2,3.6,17,4,1.7).rotate((0,0,20*s)).translate((s*x,0,0))
    elif key == 'usb':
        # Rear panel local X points left. Keep the complete Pi window in one print.
        panel -= slot(-4,3,-2,64,26,4,2)
    elif key == 'cable':
        panel -= slot(0,6,-2,26,15,4,3)
        for x in (-21,21):
            panel -= slot(x,0,-2,3,17,4,1.4)
    else:
        slots = {'front': range(-42,43,6), 'outer': range(-33,34,6),
                 'center': (-21,-15,-9,9,15,21)}[key]
        for x in slots:
            angle = 20 if key == 'center' and x>0 else -20
            panel -= slot(0,0,-2,3,17,4,1.4).rotate((0,0,angle)).translate((x,0,0))
    return panel


VENT70 = 'plate_face-c_vent_040_070_02'


def publish_vent70():
    panel = end_panel('vent70')
    save_obj(DOCS/'parts'/(VENT70+'.obj'),panel,
             'Reversible vent plate. Eight mirrored slots and four Ø3.6 mm through holes on a 60 × 30 mm pattern. Center on a 10 mm grid. Print flat.')
    save_stl(DOCS/'parts'/(VENT70+'.stl'),panel.translate((35,20,1)),VENT70)


def panels():
    publish_vent70()
    for key, name in PANELS.items():
        side = key == 'shelf'
        part = shelf_wall() if side else end_panel(key)
        if side:
            description = ('Reversible 150 mm shelf wall. Use on either side. Two ledges on 100 mm centers take a horizontal PCB inlay. '
                           'Fit M3 × 5.7 inserts in the Ø4 × 6.8 seats at the ledges, ends and upper links. '
                           'Lower Ø3.6 clearances on 100 mm centers. Print outside face down.')
        elif key in ('center','cable'):
            feature = 'Vent panel with six angled slots' if key == 'center' else 'Cable panel with a 26 × 15 mm opening'
            description = (f'{feature}. Four Ø3.6 mm through holes on a 50 × 30 mm pattern. '
                           'In the Deck 9 enclosure, use the lower pair with two M3 × 6 screws.')
        elif key == 'outer':
            description = ('Reversible vent plate with twelve angled slots. Four Ø3.6 mm through holes on a 70 × 30 mm pattern. '
                           'For Deck 9, fit at the rear right using the upper outer and lower inner holes.')
        elif key == 'front':
            description = ('Reversible vent plate with fifteen angled slots. Six Ø3.6 mm through holes on a 50 × 30 mm grid. '
                           'For Deck 9, print two and turn the right plate over to mirror the slots. '
                           'Use the upper outer and lower center holes on each plate.')
        else:
            description = ('USB and Ethernet access plate with a 64 × 26 mm opening. Three Ø3.6 mm through holes, 5 mm from each edge. '
                           'For Deck 9, fit at the rear left using the upper outer and lower inner holes.')
        save_obj(DOCS/'parts'/(name+'.obj'),part,description)
        printable = part.rotate((180,0,0))
        save_stl(DOCS/'parts'/(name+'.stl'),printable.translate(tuple(-x for x in printable.bounding_box()[:3])),
                 'Deck2000 '+name+' in mm')


def enclosure(frame, center):
    items = []
    for item in frame['instances']:
        key = item['id']
        station, _, fixing = key.partition('-')
        if station in OFFSET:
            if fixing and not fixing.startswith('cap-'):
                continue
            dx,dy,dz = OFFSET[station]
            x,y,z = item['position']
            item = dict(item,position=[x+dx,y+dy,round(z+dz,5)])
        elif key == 'monitor':
            item = dict(item,helper=COMPACT,position=center)
        items.append(item)
    joints = list(frame['mechanics']['joints'])
    dark, graphite = '#24303b', '#354450'

    def add(name, part, pos, rotation, color=dark):
        items.append(dict(id=name, part=part, position=pos, rotation=rotation, color=color))

    def bolt(panel, hole, member, seat):
        joints.append(dict(id=f'{panel}-{hole}', kind='insertScrew',
                           through=dict(instance=panel, port=hole),
                           seat=dict(instance=member, port=seat),
                           insert='insert_m3_5p7', screw='screw_m3_06'))

    add('floor', 'frame-b_holes-a_220_150_10', [0,0,-46.5], [180,0,0], graphite)
    for side,hand,station in [('left',-1,'pi'),('right',1,'battery')]:
        angle = hand*90
        wall = side+'-wall'
        add(wall,PANELS['shelf'],[hand*103,0,-30],[90,0,angle],graphite)
        carrier = side+'-inlay'
        add(carrier,PCB,[hand*69,0,-12],[180,0,angle-90],'#546675')
        for sign,label in [(-1,'a'),(1,'b')]:
            # On both walls the positive X edge of the inlay faces outward.
            port = 'east-low' if sign>0 else 'east-high'
            bolt(carrier,port,wall,'shelf-'+label)
        dx,dy,_ = OFFSET[station]
        for i,(x,y) in enumerate(holes(station),1):
            add(f'{station}-post-{i}',POST,[x+dx,y+dy,-15],[0,0,0],'#e8a343')
        # In both local frames the bracket seats sit at ±50 mm along Y.
        for sign,end,seat in [(-1,'bottom','a'),(1,'top','b')]:
            link = side+'-link-'+end
            add(link,LINK,[hand*113.5,hand*sign*50,-LINK_PITCH/2],
                [-90,90,angle],'#687987')
            bolt(link,'zp-1',side,'bracket-'+end)
            bolt(link,'zp-2',wall,'top-'+seat)
        bolt(wall,'low-a','floor','xp-25' if side=='left' else 'xn-125')
        bolt(wall,'low-b','floor','xp-125' if side=='left' else 'xn-25')
    # Flip the right copy about the vertical axis to mirror the vents.
    for sign,side in [(-1,'left'),(1,'right')]:
        panel = 'front-'+side
        face = '-back' if sign > 0 else ''
        add(panel,PANELS['front'],[sign*55,-76,-30],[90,0,180 if sign > 0 else 0])
        bolt(panel,'high'+face,side+'-wall','end-b' if sign < 0 else 'end-a')
        bolt(panel,'low'+face,'floor',f'yn-{110+sign*55}')
    # The rear modules face the opposite way, reversing their local X.
    add('rear-center',PANELS['cable'],[0,76,-30],[90,0,180],graphite)
    for sign,side in [(-1,'left'),(1,'right')]:
        bolt('rear-center','low-a' if sign>0 else 'low-b','floor',f'yp-{110+sign*25}')
        panel = 'rear-'+side
        add(panel,PANELS['usb' if sign < 0 else 'outer'],[sign*70,76,-30],[90,0,180])
        bolt(panel,'high',side+'-wall','end-b' if sign>0 else 'end-a')
        bolt(panel,'low','floor',f'yp-{110+sign*35}')
    write_model(dict(frame, id=CASE, name='Deck 9 · Compact enclosure',
                     description='236 × 160 × 65 mm including feet and side screw heads. Use identical shelf walls and 65 × 129 inlays on both sides. Fit six M3 × 5.7 inserts per wall. The upper side rails and floor still need revised insert seats. Tap the eight locating posts M2.5. Orient each inlay with the hole patterns offset toward the case center and the reliefs facing down. Bond four posts per inlay with the shoulders toward the floor. Use 49 × 58 mm centers on the left and 33 × 94.5 on the right. Screw each inlay onto the two ledges from above with two M3 × 6 screws before fitting the lid. Fit the screen and tray as in the open frame. Omit the 20 mm standoffs and countersunk screws. On insulating pads, center the driver at (0, −5), touch board at (2, −40.5) and keypad at (1, 61) mm as viewed through the screen. Route the wide ribbon under the touch board. Check cable reach and bends. Seat the four 25 mm links vertically in the side sockets, in line with the floor screws. Use two M3 × 6 screws per link. Screw the Pi 4B and V8 to their posts with M2.5 × 6 screws. Check the V8 pitch and cell fit before closing. Fit the floor and use two M3 × 6 screws per panel. Fit two 110 mm front vents with the upper outer and lower center holes. Flip the right vent to mirror the slots. At the rear, fit the 80 mm USB plate on the left, the 60 mm cable plate in the center and the 80 mm vent on the right. Use both lower holes on the cable plate and the upper outer and lower inner holes on the 80 mm plates.',
                     instances=items, mechanics=dict(version=1, joints=joints)))


def template(plate):
    """Rear view at actual size, generated from the same through-cut contours."""
    svg = ['<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297">',
           '<title>Deck 9 · Rear mounting template</title>',
           '<style>@page{size:A4;margin:0}text{font-family:Arial,sans-serif;font-size:3.5px;fill:#162535}'
           '.h{font-weight:bold;font-size:6px}.k{font-weight:bold;font-size:3.6px;letter-spacing:.2px}</style>',
           '<rect width="210" height="297" fill="white"/>',
           '<text x="10" y="16" class="k">DECK2000.org   /   DECK 9</text>',
           '<text x="10" y="26" class="h">Rear mounting template</text>',
           '<text x="10" y="34">A4 · Print at 100% without scaling. Check the 50 mm line before marking holes.</text>',
           '<path d="M149 17v5m0-2.5h50m0-2.5v5" stroke="#142739" stroke-width=".3"/>',
           '<text x="174" y="26" text-anchor="middle">50 mm</text>',
           '<text x="105" y="47" text-anchor="middle" class="k">TOP   /   USB + ETHERNET</text>',
           '<g transform="translate(105 125) scale(-1 -1)">']
    for outline in plate.slice(REAR+.5).to_polygons():
        points = ' '.join(f'{x:.2f},{y:.2f}' for x,y in outline)
        svg.append(f'<polygon points="{points}" stroke="#8495a2" stroke-width=".2" fill="none"/>')
    for station,width,height,cx,cy,color in [
            ('battery',48,100,66,.25,'#007669'), ('pi',56,85,-6,8,'#a84408')]:
        svg.append(f'<rect x="{cx-width/2}" y="{cy-height/2}" width="{width}" height="{height}" '
                   f'rx="4" fill="{color}" fill-opacity=".08" stroke="{color}" stroke-width=".4"/>')
        for x,y in holes(station):
            svg.append(f'<g transform="translate({x} {y})" stroke="{color}" stroke-width=".25">'
                       '<circle r="1.5" fill="white"/><path d="M-3.5 0h7M0 -3.5v7"/></g>')
    svg += ['</g>',
            '<g text-anchor="middle">',
            '<text x="39" y="112" class="h" style="fill:#007669">V8</text>',
            '<text x="39" y="119">33 × 94.5 mm</text>',
            '<text x="111" y="112" class="h" style="fill:#a84408">Pi</text>',
            '<text x="111" y="119">49 × 58 mm</text>',
            '<text x="105" y="205" class="k">BOTTOM   /   RIBBON EXIT</text></g>',
            '<text x="10" y="220" class="h">Fit the posts before the screen</text>',
            '<text x="10" y="230">1   Check the crosses against the actual PCB holes. V8 dual holders vary. The outlines show the boards only.</text>',
            '<text x="10" y="238">2   The eight Ø3 holes have 90° countersinks on the opposite face, towards the LCD.</text>',
            '<text x="10" y="246">3   Use M2.5 × 6 countersunk screws and 20 mm female standoffs. Check that no head stands proud.</text>',
            '<text x="10" y="254">4   Fit the display boards and cables first. Keep both ribbons clear of the posts.</text>',
            '<text x="10" y="262">5   Attach the Pi and V8 from the rear with M2.5 × 6 screws. Check the Ø3.8 heads against the cell cradle.</text>',
            '<path d="M10 271h190" stroke="#8495a2" stroke-width=".25"/>',
            '<text x="10" y="280">Pi 2B / 3B / 4B / 5   ·   Dual 18650 V8   ·   Mechanical fit only. Check the power budget separately.</text>',
            '</svg>']
    (DOCS/'models'/MODEL/'mounting.svg').write_text('\n'.join(svg)+'\n', encoding='utf-8')


def generate():
    groups = monitor()
    side, plate = cheek(), tray()
    rail = blank(RAIL).translate((-100,-5,-5)).rotate((-90,0,0)).translate((0,-75,-5))
    frame = [side,side.rotate((0,0,180)),rail,rail.rotate((0,0,180)),plate]
    for i, part in enumerate(frame):
        for other in frame[:i] + [s for group in groups.values() for s in group]:
            if (part ^ other).volume()>1e-5:
                raise ValueError('Frame interference at piece '+str(i))
    for key, part, description in [
            (SIDE,side,'Deck 9 side rail. Print two with the flat rim down as in the STL. Turn the left rail 180 degrees for assembly. Use four M3 × 12 screws per side. Twin sockets on 100 mm centers. The Ø3.8 × 5 mm blind seats are too small for M3 × 5.7 mm inserts. For a sliding clamp, leave the seat empty. The dovetail opens below with a 16 mm bed, 11.6 mm mouth and 1.6 mm latch ledge.'),
            (TRAY,plate,'Electronics tray with mirrored 3.6 × 11 mm mounting slots on a 10 mm grid and 40 mm bridge pitch. Print flat with the eight head recesses up, facing the LCD. Use M2.5 × 6 countersunk screws here, 20 mm female standoffs and M2.5 × 6 small heads at the boards. Pi 2B, 3B, 4B or 5 on 58 × 49 mm centres. Dual 18650 V8 on estimated 94.5 × 33 mm centres. Check your board. Keep the narrow cable notch on the right as seen from the front.')]:
        save_obj(DOCS/'parts'/(key+'.obj'), part, description)
        # Keep the OBJ and port axes in assembly coordinates. Put the rim on
        # the bed for printing, so the lip and both screw tabs start on layer 1.
        printable = part.rotate((180,0,0)).translate((-76,80,9)) if key == SIDE else part.translate((96,72.5,-REAR))
        save_stl(DOCS/'parts'/(key+'.stl'), printable, 'Deck2000 '+key+' in mm')
    text, pivot = export(NAME,groups,COLORS)
    center = [round(v,5) or 0 for v in pivot]
    (ROOT/(ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='displays', facetName='Displays', spec='210 × 126 mm · HDMI + USB',
        description='AliExpress 1005006015186751 complete monitor kit. The 70 × 50 mm HDMI driver, USB touch board and button strip sit behind the panel in the Deck 9 layout.',
        source=SOURCE, credit='Deck2000 · Original geometry and screen artwork based on the listing dimensions',
        license='Mesh notes', previewRotation=[8,0,0],
        changes=f'Assumed {STACK:g} mm LCD and touch stack. Board positions, control strip, flex bends and screen image are illustrative. Measure the stack and verify ribbon reach before printing.',
        placement=dict(kind='monitor',seat=[-center[0],-center[1],round(-3.5-center[2],5)],
                       mount=TRAY,mountSeat=[0,0,1.5],label='Controller tray',mountModels=[MODEL],
                       relatedParts={SIDE:'Side rail × 2',RAIL:'200 mm strut × 2'}))
    panels()
    name = NAME+' · Compact layout'
    text, pivot = export(name,monitor(True),COLORS)
    compact_center = [round(v,5) or 0 for v in pivot]
    (ROOT/(COMPACT+'.obj')).write_text(text,encoding='utf-8')
    entries[COMPACT] = dict(entries[ID],name=name,licenseId=ID,
        description='Same 9″ kit with its touch PCB and keypad mounted across the centre of the compact Deck 9 tray.',
        placement=dict(entries[ID]['placement'],mountModels=[CASE],
                       seat=[-compact_center[0],-compact_center[1],round(-3.5-compact_center[2],5)]))
    for key in PIS | {POWER}:
        register(key, entries[key]['placement'])
    hardware(entries)
    path.write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    assembly(center, entries, compact_center)
    template(plate)


if __name__ == '__main__':
    generate()
