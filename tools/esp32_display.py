"""Generate the dual-USB 2.8 inch ESP32 display and open mount with manifold3d 4.0.0."""
from collections import defaultdict
import json
from chick_layout import register as register_chick

from manifold3d import CrossSection, Manifold as Solid

from pcb import ROOT, box, cyl, export, legend
from variant_mesh import DOCS, save_obj, save_stl

ID = 'electronics_esp32_2432s028r'
MOUNT = 'mount_esp32_2432s028r_090_070_10'
NAME = 'ESP32-2432S028R · 2.8″ TFT display'
SOURCE = 'https://mischianti.org/wp-content/uploads/2025/04/ESP32-2432S028-Specifications-EN.pdf#page=6'
# Screen facing +Z, antenna at +X. The reverse photo is mirrored about X.
HOLES = [(x,y) for y in (-21,21) for x in (-39,39)]
TOP, PAD = 1.6, .03
BASE, HEIGHT = 3, 10
RAILS = [(x,y) for y in (-30,30) for x in (-40,-30,-20,20,30,40)]
COLORS = dict(pcb='ed971d', copper='ac5e0d', metal='c4c6c9', gold='efbe58', shell='8e919a',
              bezel='101117', screen='1c2028', ink='f8f6e8', chip='26272e', contact='574539',
              orange='ff9915', teal='13bcbf', purple='aa3baa', red='d73958', green='38bb73',
              sky='3ca6fa', blue='1460ba', navy='1155aa')


def rounded(w, d, r):
    return CrossSection.square((w-2*r,d-2*r),center=True).offset(r,quality=32)


def label(g, text, x, y, z, size, rear=False):
    strokes = defaultdict(list)
    legend(strokes,text,0,0,0,size,'ink')
    for s in strokes['ink']:
        s = s.rotate((0,0,-90))
        if rear:
            s = s.rotate((0,180,0))
        g['ink'].append(s.translate((x,y,z)))


def screen(g):
    g['bezel'].append(rounded(69.6,49.8,.65).extrude(4).translate((-.4,0,TOP)))
    frame = rounded(68.1,49,.5) - rounded(66.9,47.8,.3)
    g['metal'].append(frame.extrude(.65).translate((0,0,5.6)))
    g['bezel'].append(box(0,0,5.6,66.8,47.7,.65))
    g['screen'].append(box(1.9,0,6.25,57.6,43.2,.085))
    # Shallow, solid pictograms form a static sample screen in the offline OBJ.
    icons = [
        ('IMAGE','orange',[(-2.2,-1.5),(2.2,-1.5),(2.2,1.1),(0,1.1),(-.6,1.7),(-2.2,1.7)]),
        ('SLIDER','teal',[(0,2.4),(2,1.2),(2,-1.2),(0,-2.4),(-2,-1.2),(-2,1.2)]),
        ('CURVE','purple',[(-2,-1.5),(-1,.8),(0,-.2),(1,1.8),(2,-1.5)]),
        ('SWITCH','red',None),
        ('DOWNLOADS','green',[(-.6,2),(.6,2),(.6,0),(2,0),(0,-2),(-2,0),(-.6,0)]),
        ('TEXT','sky',[(-2,2),(2,2),(2,1.2),(.4,1.2),(.4,-2),(-.4,-2),(-.4,1.2),(-2,1.2)]),
        ('POINTER','blue',[(-1.6,2.4),(2.2,.1),(.6,-.2),(1.6,-1.9),(.7,-2.3),(-.2,-.6),(-1.3,-1.7)]),
        ('POWER','navy',[(.2,2.6),(-1.6,-.3),(-.2,-.3),(-.5,-2.6),(1.7,.6),(.2,.6)])]
    for i,(name,color,points) in enumerate(icons):
        x,y = 1.9+12.3*(i%4-1.5), 10-i//4*16.5
        g[color].append(rounded(7.8,7.8,1.75).extrude(.035).translate((x,y,6.335)))
        if points:
            # Positive winding is required by the polygon constructor.
            area = sum(x*v-y*u for (x,y),(u,v) in zip(points,points[1:]+points[:1]))
            symbol = CrossSection(points if area > 0 else points[::-1])
        else:
            symbol = CrossSection.circle(2.4,quality=32) - CrossSection.circle(1.85,quality=32)
        g['ink'].append(symbol.extrude(.03).translate((x,y,6.37)))
        label(g,name,x,y-5.8,6.335,1.06)


def board():
    g = defaultdict(list)
    outline = rounded(86,50,3) - CrossSection.square((9,20),center=True).translate((40.5,0))
    pcb = outline.extrude(TOP)
    for x,y in HOLES:
        bore = cyl(x,y,-1,1.6,4)
        plating = cyl(x,y,0,1.66,TOP)
        pcb -= plating
        g['metal'].append(plating-bore)
        for z in (-PAD,TOP):
            g['metal'].append(cyl(x,y,z,2.65,PAD)-bore)
    g['pcb'].append(pcb)
    for y in (-2.4,5.4,7.5,14.7):
        g['metal'].append(box(-40.6,y,TOP,1.55,.9,.15))
    g['contact'].append(box(39,14.35,TOP,2.9,5,.65))
    for y in (12.25,16.45):
        g['metal'].append(box(39,y,TOP,3,.8,.68))
    for y in (2,3.8,5.6,7.4,9.2,11):
        g['gold'].append(box(-35.6,y,TOP,.8,.68,.22))
    screen(g)
    rear(g)
    return g


def rear(g):
    # ESP32 module with an exposed antenna in the edge cutout and a shield can.
    g['bezel'].append(box(30,0,-.9,26,17.8,.9))
    g['shell'].append(rounded(18,16,.55).extrude(2.3).translate((27,0,-3.2)))
    label(g,'ESP32',27,0,-3.2,1.95,True)
    g['chip'].append(cyl(20,5.7,-3.24,.42,.04))
    for side in (-1,1):
        for i in range(14):
            g['gold'].append(box(18+i*1.27,side*8.95,-.55,.68,1.4,.55))
    for i in range(10):
        g['gold'].append(box(16.95,(i-4.5)*1.27,-.55,1.45,.64,.55))
    # Side-entry USB shells. Each has an open mouth and an internal tongue.
    for y,w,h,r in [(11.8,7.6,2.7,.35),(1.8,9,3.4,1.55)]:
        def port(section, depth):
            return section.extrude(depth).rotate((90,0,90)).translate((-43,y,-h/2))
        g['metal'].append(port(rounded(w,h,r),6.2) - port(rounded(w-.5,h-.5,r-.25),5.65))
        g['chip'].append(box(-39.8,y,-h/2-.28,4.9,w-2,.56))
    # microSD slot opens toward +Y.
    sd = box(-3.8,17.8,-2,15.2,14.4,2) - box(-3.8,19.5,-1.7,12.4,12,1.4)
    sd -= cyl(-3.8,25.9,-2.5,2.2,3)
    g['metal'].append(sd)
    for i in range(9):
        g['gold'].append(box(-9+i*1.25,10,-.3,.6,1.2,.3))
    # Four edge connectors, with the two-pin speaker socket on the lower edge.
    for x,y,angle,n in [(28,22.6,0,4),(13,22.6,0,4),(-14,-22.6,180,2),(-40.6,-9,90,4)]:
        width = 8.6 if n==2 else 10.4
        socket = box(0,0,-4.4,width,4.8,4.4)-box(0,.7,-3.8,width-1.6,4.6,3)
        g['ink'].append(socket.rotate((0,0,angle)).translate((x,y,0)))
        for i in range(n):
            pin = box((i-(n-1)/2)*(2 if n==2 else 1.25),-.3,-2.4,.43,3.8,.43)
            g['gold'].append(pin.rotate((0,0,angle)).translate((x,y,0)))
    for x in (29.5,34):
        g['metal'].append(box(x,-18.6,-2.1,3.6,5.2,2.1))
        g['chip'].append(box(x,-18.6,-2.38,3,4,.28))
        g['ink'].append(box(x,-18.6,-3.3,1.7,3.2,.92))
    for x,y,w,d,n in [(-25,17,4.2,9.5,8),(20,-19,6,5.5,8),(6,-19,5,4,4),
                       (-24,-1,4,3.1,3),(-24,-9,4,3.1,3)]:
        g['chip'].append(box(x,y,-1.5,w,d,1.5))
        for side in (-1,1):
            for i in range(n):
                g['metal'].append(box(x+side*(w/2+.5),y+(.5+i-n/2)*d/n,-.5,1.1,.4,.5))
    for x,y,count in [(21,15,5),(-9,-20,7),(-14,2,4),(-33,-9,2)]:
        for i in range(count):
            px = x+i*1.7
            g['contact'].append(box(px,y,-.7,1.1,2.2,.7))
            for dy in (-.9,.9):
                g['metal'].append(box(px,y+dy,-.72,1.15,.42,.72))
    g['ink'].append(box(13,13.8,-1.5,5,5,1.5))
    g['gold'].append(cyl(13,13.8,-1.6,1.58,.1))
    label(g,'ESP32-2432S028',-12,-15.6,0,1.55,True)
    for i in range(5):
        a,b,c,d = [(16,5-i), (4-i,5-i), (-1-i,10-i), (-12,10-i)]
        for p,q in [(a,b),(b,c),(c,d)]:
            g['copper'].append(Solid.batch_hull([cyl(*v,-.02,.105,.02) for v in (p,q)]))


def mount():
    # Keep the area behind the electronics open. Print flat, bosses upward.
    frame = (rounded(90,70,4)-rounded(70,50,5)).extrude(BASE)
    for x,y in HOLES:
        frame += Solid.cylinder(1,4,3.35,quality=40).translate((x,y,BASE))
        # A flat on the inside of each post clears the tactile switch body.
        post = cyl(x,y,BASE+1,3.35,HEIGHT-BASE-1)
        frame += post - box(0,y,BASE+1,72.8,8,HEIGHT-BASE)
        frame -= cyl(x,y,-1,1.8,HEIGHT+2)
    for x,y in RAILS:
        frame -= cyl(x,y,-1,1.8,BASE+2)
    return frame


def generate():
    groups = board()
    text,(cx,cy,cz) = export(NAME,groups,COLORS)
    assert abs(cx)+abs(cy)<1e-6
    frame = mount()
    # Check the actual solids with the plated underside resting on the posts.
    for solids in groups.values():
        for solid in solids:
            if solid.bounding_box()[2] < -PAD and (frame ^ solid.translate((0,0,HEIGHT+PAD))).volume() > 1e-6:
                raise ValueError('Component intersects mount')
    (ROOT/(ID+'.obj')).write_text(text,encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='displays', facetName='Displays', spec='86 × 50 mm PCB · 240 × 320 px · Dual USB',
        previewRotation=[8,0,12],
        description='ESP32 Wi-Fi and Bluetooth board with a 2.8-inch touchscreen, USB-C, Micro-USB and microSD. Four Ø3.2 mm holes on a 78 × 42 mm pattern.',
        credit='Deck2000 · Original mesh based on the Shenzhen Jingcai drawing and supplied dual-USB photo',
        source=SOURCE, license='Mesh notes',
        changes='Estimated stack height, connector positions and component outlines. Check the hole pattern on your board revision before printing.',
        placement=dict(kind='pcb', bottom=round(-cz,5), holes=HOLES, diameter=3.2, fastener='M2.5',
                       seat=[0,0,round(-PAD-cz,5)], mount=MOUNT, mountSeat=[0,0,HEIGHT/2]))
    register_chick(ID, entries[ID]['placement'])
    path.write_text(json.dumps(dict(sorted(entries.items())),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    save_obj(DOCS/'parts'/(MOUNT+'.obj'),frame,
             '90 x 70 x 10 mm ESP32-2432S028R mount. Bolt the display to the four posts with M2.5 screws and nuts. Use M3 screws on the two rail rows, 60 mm apart.')
    save_stl(DOCS/'parts'/(MOUNT+'.stl'),frame,'Deck2000 ESP32-2432S028R display mount in mm')


if __name__ == '__main__':
    generate()
