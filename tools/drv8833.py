"""Generate the black 12-pin DRV8833 breakout and edge holder with manifold3d 4.0.0."""
from collections import defaultdict
import json
from chick_layout import register as register_chick

from manifold3d import CrossSection, Manifold as Solid, OpType

from pcb import ROOT, box, cyl, export, legend
from variant_mesh import DOCS, save_obj, save_stl

ID = 'electronics_drv8833'
MOUNT = 'mount_drv8833_030_040_05'
NAME = 'DRV8833 · Dual H-bridge motor driver'
SOURCE = 'https://store.siqma.com/Robotic/Motors-Drivers/MotorDrivers/drv8833-stepper-motor-driver.html'
COLORS = dict(pcb='202128', edge='908e83', trace='32333d', ink='f1eee0', metal='c4c6cc',
              body='303039', dot='77777e', ceramic='be986e', tantalum='ed9a32',
              stripe='a65122', led='fff6cf', marker='63a876')
# Top view with the LED at +Y. The module has no dedicated mounting holes.
W, D, TOP = 18.4, 16, 1.6
PITCH, SPACING, BORE = 2.54, 15.24, 1
ROWS = ('EEP OUT1 OUT2 OUT3 OUT4 ULT', 'IN4 IN3 GND VCC IN2 IN1')
PINS = [(name,side*SPACING/2,round((2.5-i)*PITCH,2))
        for side,row in zip((-1,1),ROWS) for i,name in enumerate(row.split())]
SEAT_Y, PLATE, SEAT_Z, HEIGHT = 5, 3, 3.5, 5
CLAMPS = [(1.6,SEAT_Y+s*10.6) for s in (-1,1)]


def rounded(w,d,r):
    return CrossSection.square((w-2*r,d-2*r),center=True).offset(r,quality=32)


def marking(groups,text,x,y,z,size,color='ink',back=False):
    letters = defaultdict(list)
    legend(letters,text,0,0,0,size,color)
    for letter in letters[color]:
        letter = letter.rotate((0,0,-90))
        if back:
            letter = letter.rotate((0,180,0))
        groups[color].append(letter.translate((x,y,z)))


def board():
    groups = defaultdict(list)
    holes = []
    for name,x,y in PINS:
        tool = cyl(x,y,-1,BORE/2,TOP+2)
        holes.append(cyl(x,y,-1,.54,TOP+2))
        groups['metal'].append(cyl(x,y,0,.54,TOP)-tool)
        for z in (-.03,TOP):
            groups['metal'].append(cyl(x,y,z,.89,.03)-tool)
        marking(groups,name,x*.62,y,0,.61,back=True)
    for z,h,group in [(0,.06,'pcb'),(.06,TOP-.12,'edge'),(TOP-.06,.06,'pcb')]:
        groups[group].append(Solid.batch_boolean([box(0,0,z,W,D,h),*holes],OpType.Subtract))

    # White octagonal outlines around the tinned plated holes.
    outer = CrossSection.circle(1.43,quality=8).rotate(22.5)
    inner = outer.offset(-.18)
    for side in (-1,1):
        rings = CrossSection()
        for i in range(6):
            rings += (outer-inner).translate((side*SPACING/2,(2.5-i)*PITCH))
        groups['ink'].append(rings.extrude(.025).translate((0,0,TOP)))

    # Sixteen gull-wing terminals on a 0.65 mm pitch.
    cx,cy = -.95,-.35
    for side in (-1,1):
        for i in range(8):
            y = cy+(i-3.5)*.65
            foot = box(cx+side*2.9,y,TOP,.78,.29,.16)
            knee = box(cx+side*2.57,y,TOP+.12,.18,.29,.52)
            tip = box(cx+side*2.42,y,TOP+.52,.44,.29,.15)
            groups['metal'].append(foot+knee+tip)
        for i in range(4):
            y = (i-1.5)*1.12
            x = cx+side*3.41
            groups['trace'].append(Solid.batch_hull([cyl(x,y,TOP,.08,.015),
                                    cyl(side*5.87,y*1.32,TOP,.08,.015)]))
    chip = rounded(4.4,5,.16).extrude(1.05).translate((cx,cy,TOP+.12))
    groups['body'].append(chip)
    groups['dot'].append(cyl(cx-1.74,cy+2.04,TOP+1.17,.23,.025))
    legend(groups,'DRV8833',cx-.48,cy,TOP+1.17,.56,'dot')
    legend(groups,'DUAL',cx+.52,cy,TOP+1.17,.58,'dot')
    marking(groups,'DRV8833',cx,-3.38,TOP,.62)

    def component(x,y,w,d,h,group):
        groups[group].append(box(x,y,TOP,w-.78,d,h))
        for side in (-1,1):
            groups['metal'].append(box(x+side*(w-.39)/2,y,TOP,.39,d,h))
    component(-.85,6.12,3.55,1.28,.82,'led')
    groups['marker'].append(box(-.05,6.12,TOP+.82,.27,1.2,.03))
    for x,y,code in [(-4.7,5.75,'472'),(2.35,-4.95,'103')]:
        component(x,y,2.4,1.16,.52,'body')
        marking(groups,code,x,y,TOP+.52,.4)
    for y in (5.83,3.35):
        component(4.35,y,2.55,1.32,1.05,'ceramic')
    component(-2.2,-5.75,4.35,2.2,1.8,'tantalum')
    groups['stripe'].append(box(-3.48,-5.75,TOP+1.8,.34,2.2,.03))
    marking(groups,'106',-1.96,-5.75,TOP+1.8,.62,'stripe')
    # Rear sleep jumper pads. Headers and solder are deliberately omitted.
    for x in (-1.05,.1):
        groups['metal'].append(box(x,6.35,-.03,.82,1.12,.03))
    marking(groups,'DRV8833',0,-3.65,0,.72,back=True)
    return groups


def mount():
    plate = rounded(30,40,2.5).extrude(PLATE)
    # Insulating lands support the board between the two open pin rows.
    for sign in (-1,1):
        for x in (-2.65,2.1):
            plate += box(x,SEAT_Y+sign*6.65,PLATE,1.4,2.7,SEAT_Z-PLATE)
        plate += box(sign*10.55,SEAT_Y,PLATE,1.9,12,HEIGHT-PLATE)
        plate += box(0,SEAT_Y+sign*10.9,PLATE,10.8,5.3,HEIGHT-PLATE)
        slot = rounded(3.8,16.6,.65).extrude(PLATE+2)
        plate -= slot.translate((sign*SPACING/2,SEAT_Y,-1))
    # Vent below the driver. Screw heads with washers overlap the two bare edges.
    plate -= rounded(8.6,8.6,1.5).extrude(PLATE+2).translate((0,SEAT_Y,-1))
    for x,y in CLAMPS:
        plate -= cyl(x,y,-1,1.7,HEIGHT+2)
    for x in (-10,0,10):
        plate -= cyl(x,-15,-1,1.8,PLATE+2)
    return plate


def generate():
    text, (_,_,cz) = export(NAME,board(),COLORS)
    (ROOT/(ID+'.obj')).write_text(text,encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='motor', facetName='Servos, Motors & Drivers',
        spec='18.4 × 16 mm PCB · 2 × 6 pins',
        previewRotation=[0,0,3],
        description='Dual H-bridge breakout for two DC motors. Two bare pin rows on 2.54 mm pitch. Retain the PCB by its edges without drilling.',
        credit='Deck2000 · Original mesh based on the black 12-pin module and reference photo',
        source=SOURCE, license='Mesh notes',
        changes='Assumed 1.6 mm board thickness. Check pin labels, edge clearance and the actual dimensions before assembly.',
        placement=dict(kind='pcb',bottom=round(-cz,5),holes=[],pitch=PITCH,rowSpacing=SPACING,
                       pins=[dict(name=n,x=x,y=y) for n,x,y in PINS],pinHoleDiameter=BORE,
                       seat=[0,0,round(-cz,5)],mount=MOUNT,mountSeat=[0,SEAT_Y,SEAT_Z-HEIGHT/2],
                       mountBolts=[dict(name='M3 edge clamp',position=[x,y,HEIGHT/2]) for x,y in CLAMPS]))
    register_chick(ID, entries[ID]['placement'])
    path.write_text(json.dumps(dict(sorted(entries.items())),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    plate = mount()
    save_obj(DOCS/'parts'/(MOUNT+'.obj'),plate,
             '30 x 40 x 5 mm DRV8833 holder. Clamp the bare PCB edges with two M3 bolts and 7 mm OD washers. Use two M3 screws on the strut grid.')
    save_stl(DOCS/'parts'/(MOUNT+'.stl'),plate,'Deck2000 DRV8833 edge mount in mm')


if __name__ == '__main__':
    generate()
