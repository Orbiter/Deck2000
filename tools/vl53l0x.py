"""Generate the purple VL53L0X V2 breakout and rail mount with manifold3d 4.0.0."""
from collections import defaultdict
import json
from duo_layout import register as register_duo
from chick_layout import register as register_chick

from manifold3d import CrossSection, Manifold as Solid

from pcb import ROOT, box, cyl, export, legend
from variant_mesh import DOCS, save_obj, save_stl

ID = 'electronics_vl53l0x'
TILE = 'mount_vl53l0x_040_020_03'
MOUNT = 'mount_vl53l0x_030_030_05'
NAME = 'VL53L0X · Time-of-Flight distance sensor'
SOURCE = 'https://manuals.plus/asin/B0B9GP4BZM'
COLORS = dict(pcb='712692', trace='501871', gold='efc36e', ink='fff3ff',
              package='20202a', glass='453b60', lens='963e64', metal='c8c8d0', ceramic='cfac83')
# The optical face points up. The header starts at VIN on the left.
TOP, COPPER = 1.6, .03
OPTIC_Y, PIN_Y = 1.85, -4.05
PITCH = 2.54
PINS = [(name,round((i-2.5)*PITCH,2)) for i,name in enumerate('VIN GND SCL SDA GPIO1 XSHUT'.split())]
HOLES = [(-10,0),(10,0)]  # Estimated from the photo and header pitch.
SEAT_Y, PLATE, HEIGHT = 5, 3, 5


def trace(points, z):
    a,b,c = (cyl(*p,z,.065,.015) for p in points)
    return Solid.batch_hull([a,b]) + Solid.batch_hull([b,c])


def board():
    groups = defaultdict(list)
    outline = CrossSection.square((15.6,10.6),center=True)
    for x,y in HOLES:
        neck = CrossSection.square((4,5),center=True).translate((x*.8,y))
        outline += neck + CrossSection.circle(2.5,quality=48).translate((x,y))
    outline = outline.offset(.9,quality=32).offset(-.9,quality=32)
    carrier = outline.extrude(TOP)
    for x,y,r,pad in [(x,y,1.6,2.1) for x,y in HOLES]+[(x,PIN_Y,.5,.9) for _,x in PINS]:
        bore = cyl(x,y,-1,r,TOP+2)
        plating = cyl(x,y,0,r+.04,TOP)
        carrier -= plating
        groups['gold'].append(plating-bore)
        for z in (-COPPER,TOP):
            groups['gold'].append(cyl(x,y,z,pad,COPPER)-bore)
    groups['pcb'].append(carrier)

    # Front face with dual optical windows and header legends.
    sensor = box(0,OPTIC_Y,TOP,4.4,2.4,1)
    for x,r,color in [(-1.5,.4,'glass'),(1.5,.25,'lens')]:
        sensor -= cyl(x,OPTIC_Y,TOP+.89,r,.2)
        groups[color].append(cyl(x,OPTIC_Y,TOP+.89,r,.09))
    groups['package'].append(sensor)
    groups['gold'].append(cyl(-6.75,4.3,TOP,.48,COPPER))
    for label,x in PINS:
        legend(groups,label,x,-1.47,TOP,.64,'ink')
    title = defaultdict(list)
    legend(title,'VL53L0X-V2',0,0,TOP,.76,'ink')
    groups['ink'].extend(s.rotate((0,0,-90)).translate((0,4.25,0)) for s in title['ink'])
    for side in (-1,1):
        for i in range(3):
            y = .2+i*.55
            groups['trace'].append(trace([(side*(5.1-i*.45),y),(side*3.5,y),
                                          (side*2.65,y+.5)],TOP))
        for i in range(5):
            groups['metal'].append(box(side*2.35,.55+i*.62,TOP,.3,.28,.1))

    # Underside level shifters, resistor network and passives from the photo.
    for sign in (-1,1):
        x = sign*4
        groups['package'].append(box(x,-.25,-1.1,2.85,1.35,1))
        for y,offsets in [(-1.37,(-.95,0,.95)),(.87,(-.95,.95))]:
            for dx in offsets:
                groups['metal'].append(box(x+dx,y,-.4,.36,.89,.4))
        for dx in (-.95,0,.95):
                groups['trace'].append(trace([(x+dx,-1.9),(x+dx,-2.5),(x+dx+sign*.55,-3)],-.015))
    for x,y,ceramic in [(-1.5,.5,False),(-.1,.5,False),(1.3,.5,False),
                        (-1.6,3.55,True),(0,3.55,True),(1.6,3.55,True),
                        (-6.6,2,False),(6.6,2,True)]:
        groups['ceramic' if ceramic else 'package'].append(box(x,y,-.59,.82,1.08,.59))
        for s in (-1,1):
            groups['metal'].append(box(x,y+s*.72,-.62,.87,.36,.62))
    for label,x,y in [('R2',-6.6,-.3),('R3',-1.6,-1.4),('C3',2.8,3.8),('C1',6.55,-.4)]:
        letters = defaultdict(list)
        legend(letters,label,0,0,0,.54,'ink')
        groups['ink'].extend(s.rotate((0,180,0)).translate((x,y,0)) for s in letters['ink'])
    return groups


def mount():
    plate = CrossSection.square((25,25),center=True).offset(2.5,quality=32).extrude(PLATE)
    # The raised seats leave space for components on the back of the PCB.
    for x,y in HOLES:
        plate += cyl(x,SEAT_Y+y,PLATE,2.5,HEIGHT-PLATE)
        plate -= cyl(x,SEAT_Y+y,-1,1.6,HEIGHT+2)
    slot = CrossSection.square((14.4,2),center=True).offset(1,quality=32)
    plate -= slot.extrude(PLATE+2).translate((0,SEAT_Y+PIN_Y,-1))
    for x in (-10,0,10):
        plate -= cyl(x,-10,-1,1.8,PLATE+2)
    return plate


def grille_tile():
    """Same outline as the 40 × 20 grille. Keep the rear components clear."""
    from rat_hardware import chamfer
    body = chamfer(0,0,0,40,20,1.4,3)
    for x,y in HOLES:
        body += cyl(x,y,1.4,2.5,1.6)
        body -= cyl(x,y,-1,1.5,5)
    # The second slot lets the carrier turn through 180 degrees.
    for s in (-1,1):
        body -= chamfer(0,s*4,-1,15,4,5,.6)
        for y in (-5,0,5):
            body -= chamfer(16*s,y,-1,3.8,2.4,5,.6)
    return body


def register_tile(placement):
    placement.update(mounts=[dict(mount=MOUNT,mountSeat=placement['mountSeat']),
                             dict(mount=TILE,mountSeat=[0,0,1.5],label='40 × 20 grille position')],
                     mountModels=['rat01','rat01-pack'])
    register_chick(ID, placement)
    register_duo(ID, placement)


def publish_tile():
    body = grille_tile()
    save_obj(DOCS/'parts'/(TILE+'.obj'),body,
             '40 × 20 mm VL53L0X V2 tile. Print bosses up. Replace a grille on a drilled end plate with two M2.5 × 12 bolts and nuts. Route wires through the lower slot.')
    save_stl(DOCS/'parts'/(TILE+'.stl'),body,TILE)


def generate():
    text, (_,_,cz) = export(NAME,board(),COLORS)
    (ROOT/(ID+'.obj')).write_text(text,encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facetName='Sensors', spec='25 × 10.6 mm PCB · 6 pins · 2.54 mm pitch',
        previewRotation=[0,0,15],
        description='Six-pin VL53L0X V2 LiDAR breakout. Aim the optical windows along +Z. Use the rail mount or the 40 × 20 mm grille tile and route leads through the slot.',
        credit='Deck2000 · Original mesh based on the V2 module drawing, ST package data and reference photo',
        source=SOURCE, license='Mesh notes',
        changes='Estimated 20 mm mounting pitch, hole sizes, thickness and component locations. Check your board before printing.',
        placement=dict(kind='pcb', bottom=round(-cz,5), holes=HOLES, diameter=3.2, fastener='M2.5',
                       pins=[dict(name=label,x=x,y=PIN_Y) for label,x in PINS],pitch=PITCH,pinHoleDiameter=1,
                       seat=[0,0,round(-COPPER-cz,5)], mount=MOUNT, mountSeat=[0,SEAT_Y,HEIGHT/2],
                       opticalCenter=[0,OPTIC_Y,round(TOP+1-cz,5)]))
    register_tile(entries[ID]['placement'])
    publish_tile()
    path.write_text(json.dumps(dict(sorted(entries.items())),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
    plate = mount()
    save_obj(DOCS/'parts'/(MOUNT+'.obj'),plate,
             '30 x 30 x 5 mm VL53L0X mount. Seat the PCB on both bosses with two M2.5 bolts at 20 mm pitch. Use two M3 screws on the strut grid.')
    save_stl(DOCS/'parts'/(MOUNT+'.stl'),plate,'Deck2000 VL53L0X mount in mm')


if __name__ == '__main__':
    generate()
