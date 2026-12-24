"""Generate the notched USB-C TP4056 board with manifold3d 4.0.0."""
from collections import defaultdict
import json

from manifold3d import CrossSection, Manifold as Solid, OpType

from pcb import ROOT, box, cyl, export, legend

ID = 'electronics_tp4056_usb_c'
NAME = 'TP4056 USB-C · Li-ion charger with protection'
SOURCE = 'https://www.nznelectronics.co.nz/apps/nzn/doc/tp4056-usb-c-lithium-battery-charging-module-5v-1a-18650-protection/28575571476576'
COLORS = dict(pcb='10578d', edge='658498', trace='103d6a', ink='edf4f7',
              metal='bec4ce', shell='acafb8', gold='dba447', led='fff6df',
              chip='22232a', ceramic='987c5c', mark='646571', socket='292830')
# Coordinates before centering, looking down on the component side, USB-C at +Y.
TOP, BORE = 1.6, 1.3
PINS = [('IN-',-7,12.35),('IN+',7,12.35),
        ('OUT-',-7,-10.55),('B-',-3.45,-10.55),('B+',3.8,-10.55),('OUT+',7,-10.55)]
ANCHORS = [(x,y) for x in (-4.4,4.4) for y in (8.25,12.55)]


def label(groups,text,x,y,height,angle=180,z=TOP,color='ink'):
    strokes = defaultdict(list)
    legend(strokes,text,0,0,0,height,color)
    groups[color].extend(s.rotate((0,0,angle)).translate((x,y,z)) for s in strokes[color])


def board(groups):
    outline = CrossSection.square((17,28),center=True)
    notch = CrossSection.square((10.7,3),center=True).offset(1.3,quality=32)
    outline -= notch.translate((.1,-15.2))
    for _,x,y in PINS:
        outline -= CrossSection.circle(BORE/2,quality=32).translate((x,y))
        for z in (-.035,TOP):
            groups['metal'].append(box(x,y,z,2.32,2.32,.035)-cyl(x,y,z-.1,BORE/2,.25))
    for x,y in ANCHORS:
        outline -= CrossSection.square((.15,.88),center=True).offset(.34,quality=16).translate((x,y))
    for z,h,key in [(0,.06,'pcb'),(.06,TOP-.12,'edge'),(TOP-.06,.06,'pcb')]:
        groups[key].append(outline.extrude(h).translate((0,0,z)))
    for text,x,y,height in [('-',-7.1,10,.85),('+',6,10.5,.82),('4056',-7.4,-2.25,.84),
                            ('OUT-',-7.35,-6.5,.9),('OUT+',7.3,-6.25,.85),
                            ('B-',-1.1,-10.5,.85),('B+',1.55,-10.5,.85),('M',7.6,-12.8,.78),
                            ('U1',-2,-1.45,.64),('U2',3.3,-4,.64),('U3',-2.95,-3.8,.62),
                            ('C1',-.8,-1.65,.57),('C2',-.58,-3.4,.51),('R1',4.4,-1.05,.55),
                            ('R2',3.2,5.55,.55),('R3',-7.15,3.45,.55),('R8',6,9.1,.55),
                            ('C4',-7.15,.85,.55)]:
        label(groups,text,x,y,height)
    for text,x,y in [('R4',-5.45,5.85),('C3',-1.1,5.8),('R6',-4.7,-2.17),('R5',6.6,-2.25)]:
        label(groups,text,x,y,.6,-90)


def tracks(groups):
    # Short, raised mask details on both faces. These are visual references.
    def path(points,r,z):
        dots = [cyl(x,y,z,r,.014) for x,y in points]
        groups['trace'].append(Solid.batch_boolean(
            [Solid.batch_hull([a,b]) for a,b in zip(dots,dots[1:])],OpType.Add))
    for side in (-1,1):
        for j in range(3):
            y = 1.5+j*.65
            path([(side*2,y),(side*(4.4+j*.48),y),(side*6.8,y+1.9-j*.42)],.09,TOP)
        path([(side*2.7,-6.3),(side*4.4,-6.3),(side*4.4,-8),
              (side*5.25,-8.85),(side*7,-8.85),(side*7,-9.6)],.13,TOP)
    # The reverse photo is mirrored into the same local XY frame as the top.
    for points in [[(7.25,8.6),(6.1,7.5),(6.1,3.1)],
                   [(-4.3,5.2),(1.85,5.2),(2.42,4.6),(1.85,4.1),(-4.3,4.1),(-5,4.75),(-4.3,5.2)],
                   [(-5,4.75),(-6,3.75),(-6,-.65)],
                   [(4.05,-6.4),(1.15,-3.5),(-3.65,-3.5)],
                   [(2.9,-8),(.2,-5.3),(-4.2,-5.3)],
                   [(-1.9,6.45),(1.9,6.45),(1.9,8.65),(-1.9,8.65),(-1.9,6.45)]]:
        path(points,.19,-.014)
    for x in (-.87,0,.87):
        for y in (.8,2,3.2):
            groups['trace'].append(cyl(x,y,-.02,.105,.02))


def usb_c(groups):
    # Open rounded sleeve, tongue, contacts and four soldered retaining tabs.
    profile = CrossSection.square((5.6,.18),center=True).offset(1.62,quality=48)
    sleeve = (profile-profile.offset(-.22)).extrude(7.5)
    shell = sleeve.rotate((90,0,0)).translate((0,15.4,TOP+1.85))
    for x in (-1.8,1.8):
        shell -= cyl(x,10.3,TOP+3.1,.41,.8)
        groups['metal'].append(cyl(x,10.3,TOP+3.24,.39,.2))
    groups['shell'].append(shell)
    groups['socket'].extend([box(0,8.28,TOP+.48,6.9,.86,2.74),box(0,11.3,TOP+1.5,6.5,5.8,.7)])
    for i in range(12):
        x = (i-5.5)*.5
        for z in (TOP+1.46,TOP+2.2):
            groups['gold'].append(box(x,12.35,z,.23,3.4,.04))
        groups['metal'].append(box(x,7.72,TOP,.23,1.1,.32))
    for x,y in ANCHORS:
        groups['metal'].append(box(x,y,-.25,.53,1.24,TOP+2.1))
        foot = CrossSection.square((.25,.68),center=True).offset(.45,quality=24)
        groups['metal'].append(foot.extrude(.44).translate((x,y,-.44)))
    for x in (-2.2,2.2):
        groups['chip'].append(cyl(x,10.25,-.13,.53,.13))


def packages(groups):
    # Charger, dual MOSFET and protection controller.
    for x,y,w,d,h,n,pitch,code in [
        (-.5,2.05,3.9,4.95,1.55,4,1.27,'TP4056'),
        (-2.55,-6.4,4.35,2.9,1.12,4,.65,'8205A'),
        (3.85,-6.2,1.65,2.92,1.05,3,.95,'DW01A')]:
        body = CrossSection.square((w-.24,d-.24),center=True).offset(.12,quality=16)
        groups['chip'].append(body.extrude(h).translate((x,y,TOP+.1)))
        groups['mark'].append(cyl(x-w/2+.39,y+d/2-.4,TOP+.1+h,.145,.02))
        label(groups,code,x,y,.46,180,TOP+.1+h,'mark')
        for side in (-1,1):
            reach = 1.35 if code=='TP4056' else .86
            edge = x+side*w/2
            for i in range(n):
                yy = y+(i-(n-1)/2)*pitch
                foot = box(edge+side*(reach-.36),yy,TOP,.72,.34,.19)
                bend = box(edge+side*(reach-.62),yy,TOP+.15,.2,.34,.42)
                tip = box(edge+side*(reach-.62)/2,yy,TOP+.48,reach-.5,.34,.18)
                groups['metal'].append(foot+bend+tip)

    def passive(x,y,w,d,kind,vertical=False):
        frame = CrossSection.square((w+.1,d+.06),center=True).offset(.29,quality=16)
        outline = (frame-frame.offset(-.09)).extrude(.025)
        solids = [('ink',outline), (kind,box(0,0,0,w-.56,d,.5))]
        for side in (-1,1):
            solids.append(('metal',box(side*(w-.28)/2,0,0,.28,d,.51)))
        for key,s in solids:
            if vertical:
                s = s.rotate((0,0,90))
            groups[key].append(s.translate((x,y,TOP)))

    for x,y in [(7.35,9.7),(4.65,3.95),(4.65,.92),(-5.9,3.5)]:
        passive(x,y,1.65,.72,'chip',True)
    passive(-5.9,.75,1.65,.72,'ceramic',True)
    for x,y in [(-3.55,5.75),(-4.65,-3.48),(6.7,-3.62)]:
        passive(x,y,1.55,.73,'chip')
    for x,y in [(.92,5.75),(1.1,-3.48)]:
        passive(x,y,1.6,.75,'ceramic')
    passive(1.1,-1.93,2.36,1.26,'ceramic')
    for y in (5.45,.65):
        frame = box(7.2,y,TOP,1.96,4.78,.025)-box(7.2,y,TOP-.04,1.74,4.54,.12)
        groups['ink'].append(frame)
        groups['led'].append(box(7.2,y,TOP,1.35,2.55,.76))
        for side in (-1,1):
            groups['metal'].append(box(7.2,y+side*1.67,TOP,1.35,.8,.42))
        groups['ceramic'].append(box(7.2,y,TOP+.76,.53,.67,.025))


def generate():
    groups = defaultdict(list)
    board(groups)
    tracks(groups)
    usb_c(groups)
    packages(groups)
    text,(cx,cy,cz) = export(NAME,groups,COLORS)
    (ROOT/(ID+'.obj')).write_text(text,encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='power', facetName='Power', spec='PCB ≈ 28 × 17 mm · USB-C · 1S',
        description='Single-cell charger with two status LEDs. This six-pad variant requires separate protection circuitry on the board. Verify the protection ICs, wiring and charge current on the exact revision before use.',
        credit='Deck2000 · Original mesh based on the supplied front and rear photos and NZN Electronics module data',
        source=SOURCE, license='Mesh notes', previewRotation=[-6,5,142],
        changes='Estimated pad centers, end notch, package heights and USB-C overhang. Check your board before fabrication.',
        placement=dict(kind='pcb',bottom=round(-cz,5),holes=[],pinHoleDiameter=BORE,
                       pins=[dict(name=name,x=round(x-cx,5),y=round(y-cy,5)) for name,x,y in PINS]))
    path.write_text(json.dumps(dict(sorted(entries.items())),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    generate()
