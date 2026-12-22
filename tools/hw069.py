"""Generate the HW-069 red clock display with manifold3d 4.0.0."""
from collections import defaultdict
import json

from manifold3d import CrossSection, Manifold as Solid
from pcb import ROOT, box, cyl, export, legend, rounded

ID = 'electronics_hw069_tm1637'
NAME = 'HW-069 4-digit 7-segment display'
SOURCE = 'https://electronicspanga.com/shop/hw-069-4-digit-digital-display-module-with-four-serial-driver-board-pack-and-7-segment-4-bits-0-36-inch-clock-red-anode-digital-tube/'
TOP = 1.6
HOLES = [(x,y) for x in (-19,19) for y in (-10,10)]
PINS = ['CLK','DIO','VCC','GND']
COLORS = dict(pcb='07528a', trace='093c67', via='082f4c', metal='e6e8df', tin='bdc6ce', ink='f5f7ef',
              case='dddcd7', face='1d1b20', trim='2b282c', dark='14151b', chip='2f3035',
              print='b4b1a7', ceramic='c4a67d', red='ff2029', rim='b40c18', off='747379')


def mark(g,text,x,y,h,z=0,color='ink'):
    strokes = defaultdict(list)
    legend(strokes,text,0,0,z,h,color)
    g[color].extend(s.rotate((0,0,-90)).translate((x,y,0)) for s in strokes[color])


def trace(g,points):
    for (x,y),(u,v) in zip(points,points[1:]):
        g['trace'].append(Solid.batch_hull([cyl(x,y,0,.12,.014),cyl(u,v,0,.12,.014)]))
    x,y = points[0]
    g['via'].append(cyl(x,y,.014,.29,.02))
    g['tin'].append(cyl(x,y,.034,.115,.013))


def readout(g):
    # Seven chamfered segments per digit with the slight forward lean of the mould.
    g['case'].append(rounded(1.05,.34,0,31.2,14.55,7.23,.31))
    g['trim'].append(rounded(1.05,.34,7.23,31.2,14.55,.18,.31))
    g['face'].append(rounded(1.05,.34,7.41,31.02,14.37,.09,.28))
    for cx,digit in zip((-10.55,-2.86,4.91,12.6),'0120'):
        segments = [(0,4.13,0),(2.09,2.06,90),(2.09,-2.06,90),(0,-4.13,0),
                    (-2.09,-2.06,90),(-2.09,2.06,90),(0,0,0)]
        for bit,(dx,dy,angle) in enumerate(segments):
            lit = {'0':0x3f,'1':0x06,'2':0x5b}[digit] & (1<<bit)
            length = 1.94 if angle else 2.01
            points = [(-length,0),(.39-length,-.43),(length-.39,-.43),
                      (length,0),(length-.39,.43),(.39-length,.43)]
            def position(u,v):
                x,y = (-v,u) if angle else (u,v)
                return (cx+dx+x+.071*(dy+y),.34+dy+y)
            lens = CrossSection([position(u,v) for u,v in points])
            g['rim' if lit else 'dark'].append(lens.extrude(.04).translate((0,0,7.5)))
            g['red' if lit else 'off'].append(lens.offset(-.045).extrude(.06).translate((0,0,7.54)))
    for side in (-1,1):
        x,y = 1.02+side*.17,.34+side*2.52
        g['rim'].append(cyl(x,y,7.5,.67,.04))
        g['red'].append(cyl(x,y,7.54,.6,.06))


def front(g):
    readout(g)
    mark(g,'4-DIGIT DISPLAY -V1 1',2.4,-10.07,1.10)
    g['ink'].append(cyl(12.3,-10.51,0,.14,.025))
    mark(g,'HW',14.1,10.22,1.58)
    mark(g,'U1',1.33,8.48,.91)
    mark(g,'J1',18.95,6.32,.94)
    trace(g,[(-9.75,9.23),(10.23,9.23),(11.81,7.65)])
    for y in (1.38,2.72):
        trace(g,[(-16.42,y),(-14.53,y)])
    # Four right-angle pins with tapered tips. CLK is at +Y on both sides.
    g['ink'].append(box(18.64,0,0,2.82,10.56,.025)-box(18.64,0,0,2.56,10.26,.05))
    for i in range(len(PINS)):
        y = (1.5-i)*2.54
        g['dark'].append(rounded(18.62,y,0,2.48,2.49,2.51,.22))
        leg = box(18.62,y,-TOP-.76,.64,.64,TOP+2.32)
        leg += Solid.batch_hull([box(22.27,y,.95,7.32,.64,.64),
                                 box(26.29,y,1.11,.02,.32,.32)])
        g['tin'].append(leg)


def back(g):
    # Local +X is right when looking at the underside with the header on the left.
    mark(g,'HW-069',-12.14,8.66,.94)
    for i,name in enumerate(PINS):
        y = (1.5-i)*2.54
        mark(g,name,-15.31,y,1.03)
        if i==3:
            g['tin'].append(box(-18.62,y,0,1.88,1.88,.085))
        else:
            g['tin'].append(cyl(-18.62,y,0,.92,.085))
        solder(g,-18.62,y)
    for side in (-1,1):
        for i in range(6):
            x,y = -7.43+i*2.54,.34+side*5.08
            solder(g,x,y)
            trace(g,[(x,y),(x+side*.84,y-side*.84),(9.05,y-side*.84)])
    for y in (3.81,1.27,-1.27,-3.81):
        trace(g,[(-17.72,y),(-9.08,y),(-8.04,y-.89),(8.44,y-.89)])
    for i in range(3):
        trace(g,[(-7.43+2.54*i,-4.74),(-3.65+2.54*i,-8.51+.46*i),
                 (8.53,-8.51+.46*i),(11.13,-5.7)])
    # TM1637 in a 20-lead small-outline package.
    x = 13.18
    g['chip'].append(rounded(x,0,.19,7.45,12.91,1.61,.14)-cyl(x-2.63,5.17,1.6,.41,.38))
    g['dark'].append(cyl(x-2.63,5.17,1.6,.4,.018))
    legend(g,'TM1637',x,0,1.8,1.04,'print')
    mark(g,'U2',x,-7.41,1.02)
    for side in (-1,1):
        for i in range(10):
            y = (i-4.5)*1.27
            g['tin'].extend([box(x+side*5.06,y,0,1.48,.57,.17),
                             box(x+side*4.52,y,.17,.36,.48,.78),
                             box(x+side*4.03,y,.78,1.14,.47,.23)])
    for i,(x,y) in enumerate([(15.69,9.25),(15.69,7.46),(1.83,-.66),(-2.96,-.66),
                              (1.83,1.43),(-2.96,1.43)]):
        g['ink'].append(box(x,y,0,3.54,1.91,.025)-box(x,y,0,3.31,1.67,.04))
        g['tin'].append(box(x,y,0,2.92,1.39,.45))
        g['chip' if i>=4 else 'ceramic'].append(box(x,y,.45,1.74,1.28,.25))
        if i>=4:
            mark(g,'103',x,y,.46,.70)
        dx = 2.83 if i in (2,4) else -2.83
        mark(g,('C1','C2','C3','C4','R1','R2')[i],x+dx,y,.73)


def solder(g,x,y):
    g['tin'].append(Solid.cylinder(.58,.87,.49,quality=20).translate((x,y,0)))
    g['metal'].append(cyl(x,y,.58,.34,.22))


def generate():
    parts = defaultdict(list)
    pcb = rounded(0,0,0,42,24,TOP,1.0)
    for x,y in HOLES:
        pcb -= cyl(x,y,-.1,1.3,TOP+.2)
    parts['pcb'].append(pcb)
    for build in (front,back):
        g = defaultdict(list)
        build(g)
        for color,solids in g.items():
            parts[color].extend(s.translate((0,0,TOP)) if build is front else s.rotate((0,180,0)) for s in solids)
    text,(cx,cy,cz) = export(NAME,parts,COLORS)
    (ROOT/(ID+'.obj')).write_text(text,encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='emitter', facetName='Emitter',
        spec='TM1637 · 0.36 in · red · 3.3–5 V · 42 × 24 mm PCB',
        description='Four red seven-segment digits with a center colon and eight brightness levels. The right-angle header carries CLK, DIO, VCC and GND. The preview shows the 01:20 test pattern.',
        previewRotation=[22,3,14], source=SOURCE,
        credit='Deck2000 · Original procedural model based on the supplied photo and HW-069 specifications',
        license='Mesh notes',changes='The header extends beyond the PCB. Hole centers, pin projection and component heights are estimated. Check your board before making a mount.',
        placement=dict(kind='pcb',bottom=round(-cz,5),diameter=2.6,fastener='M2',
                       holes=[[round(x-cx,5),round(y-cy,5)] for x,y in HOLES]))
    path.write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    generate()
