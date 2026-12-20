"""Rebuild the 9-inch HDMI kit and Deck 9 frame with manifold3d 4.0.0."""
from collections import defaultdict
import json
from math import cos, sin, pi

from manifold3d import CrossSection as Section, Manifold as Solid

from pcb import ROOT, box, cyl, export, legend
from variant_mesh import DOCS, blank, save_obj, save_stl

ID = 'display_hdmi_9inch_pcb800168'
NAME = '9″ HDMI touch monitor · PCB800168'
SOURCE = 'https://de.aliexpress.com/item/1005006015186751.html'
MODEL = 'deck9'
SIDE = 'mount_deck9_side_040_160_019'
TRAY = 'mount_deck9_tray_192_145_03'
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
    # A bridge across each rail joins the outer spine to two verified insert seats.
    if not 6 <= STACK <= 9:
        raise ValueError('Rework the lip for a stack outside 6–9 mm')
    outline = [(76,-78),(78,-80),(109,-80),(116,-73),(116,73),(109,80),(78,80),(76,78)]
    body = polygon(outline, -10, 19)
    body -= box(0,0,-11,211.2,127.2,FACE+11.5)  # 0.6 mm perimeter gap
    body -= box(0,0,FACE+.5,204.8,127.2,10)    # retain 2.6 mm of the inactive border
    body -= box(0,0,-11,192.6,140,21)          # tray ends at X=96
    for side in (-1, 1):
        body -= box(0,side*76,-11,200.6,12.4,11)  # clear the rail ends
        body -= box(0,side*76,3,200.6,12.4,8)
        gusset = polygon([(82,70),(96.4,65),(99,65),(99,71),(82,71)],0,3)
        body += gusset if side == 1 else gusset.mirror((0,1,0))
        for x in (80,90):
            body -= cyl(x,side*75,-1,1.8,5)
        # Blind insert seats for an external hinge or bracket, clear of the glass.
        bore = cyl(0,0,0,1.9,7).rotate((0,-90,0)).translate((117,side*50,0))
        body -= bore
    # Long chamfer on the outside edge, with paired diagonal ventilation slots.
    bevel = polygon([(114,9),(117,6),(118,11),(114,11)],-90,180).rotate((90,0,0))
    body -= bevel
    for y in (-37,-30,-23,-16,16,23,30,37):
        body -= slot(0,0,-11,2.8,6,22).rotate((0,0,55)).translate((110,y,0))
    body -= slot(110,0,-11,3.4,17,22)
    return body


def tray():
    # Edges enter the stock 3.2 mm grooves by 2.5 mm. The cutouts are open
    # toward the lower rail so the cables can be laid in without threading.
    plate = box(0,0,-6.5,192,145,3)
    for x,w in [(0,48),(76,17)]:
        plate -= slot(x,-69,-7,w,24,5,3)
    # Vent banks and paired tie slots beside the insulated controller pads.
    for sign in (-1,1):
        for i in range(6):
            plate -= slot(sign*(8+i*12),49,-7,4.2,23,5,1.9)
        for x in (29,42,55):
            plate -= slot(sign*x,-46,-7,4.2,16,5,1.9)
    for x in (-83,-50,-40,40,52,84):
        for y in (-19,19):
            plate -= slot(x,y,-7,3.4,11,5)
    return plate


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


def flex(g, x, width, end, z):
    # A smooth 180° return from the lower edge to the back of the tray.
    radius = 4.8
    arc = []
    for r, steps in [(radius+.1,range(34)),(radius-.1,range(33,-1,-1))]:
        for i in steps:
            # Join the two quarter circles with a straight section in the slot.
            angle = pi*(i if i<17 else i-1)/32
            center = z-radius if i<17 else -12+radius
            arc.append((-63-r*sin(angle), center+r*cos(angle)))
    loop = polygon(arc,x-width/2,width).rotate((90,0,90))
    strip = box(x,(end-63)/2,-12.1,width,end+63,.2)
    g['ribbon'].append(loop+strip)
    for offset in (-.39,-.13,.13,.39):
        g['flex'].append(box(x+width*offset,(end-63)/2,-12.13,width*.055,end+63,.03))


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


def electronics(g):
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
    pcb(g,68,-3,19,69,[(-6.5,31),(6.5,-31)])
    for y in (-13,4):
        chip(g,68,y,7,8)
    g['ivory'].append(box(70,27,-15.1,12,7,5))
    g['chip'].append(box(65,-30,-14.1,11,9,4))
    pcb(g,-66,0,15,77,[(0,-26),(0,26)])
    for y in (-18,-6,6,18):
        g['metal'].append(box(-66,y,-12.1,6,6,2))
        g['chip'].append(cyl(-66,y,-14,1.75,1.9))
    g['ivory'].append(box(-71.5,0,-14.1,4,15,4))
    flex(g,0,29,-26.5,-1.15)
    flex(g,76,5,-45,FACE-1)


def monitor():
    g = defaultdict(list)
    g['rim'].append(box(0,0,BACK,210,126,STACK-.7))
    g['border'].append(box(0,0,FACE-.7,209.6,125.6,.5))
    g['glass'].append(box(0,0,FACE-.2,198,110,.04))
    artwork(g)
    electronics(g)
    return g


def assembly(center):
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
                                   insert='insert_m3_04',screw='screw_m3_06'))
    add('lower',RAIL,[0,-75,-5],[-90,0,0],'#354450')
    add('upper',RAIL,[0,75,-5],[-90,0,180],'#354450')
    add('tray',TRAY,[0,0,-5],[0,0,0],'#24303b')
    items.append(dict(id='monitor',helper=ID,position=center,rotation=[0,0,0]))
    model = {'$schema':'../../../tools/model.schema.json', 'version':1, 'id':MODEL,
             'name':'Deck 9 · HDMI touch frame', 'units':'mm',
             'description':f'232 × 160 × 25.7 mm open-back display frame. Slide the tray into two 200 mm rails with grooves inward. Route the ribbons through the lower notches. Set the {STACK:g} mm panel stack on 1 mm foam strips and pad the inactive edges with 0.5 mm foam. Fit the side pieces from opposite ends. Secure with eight M3 × 6 screws and 4 mm inserts. Mount the boards on insulating pads. Check the stack and cable bends before printing.',
             'instances':items, 'mechanics':dict(version=1,joints=joints)}
    path = DOCS/'models'/MODEL
    path.mkdir(exist_ok=True)
    (path/'model.json').write_text(json.dumps(model,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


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
            (SIDE,side,'Deck 9 side rail. Print two with the outer edge down. Turn the second 180 degrees. Four M3 screws join each side to the struts. Outer insert seats are 100 mm apart.'),
            (TRAY,plate,'Deck 9 controller tray. Slide both long edges into the 200 mm strut grooves. Place the cable notches at the bottom, narrow notch on the right as seen from the front. Use insulating pads and secure the leads through the paired slots.')]:
        save_obj(DOCS/'parts'/(key+'.obj'), part, description)
        save_stl(DOCS/'parts'/(key+'.stl'), part, 'Deck2000 '+key+' in mm')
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
                       mount=TRAY,mountSeat=[0,0,1.5],label='Controller tray',mountModel=MODEL,
                       relatedParts={SIDE:'Side rail × 2',RAIL:'200 mm strut × 2'}))
    path.write_text(json.dumps(dict(sorted(entries.items())),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    assembly(center)


if __name__ == '__main__':
    generate()
