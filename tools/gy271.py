"""Generate the bare GY-271 / HW-246 QMC5883L module (manifold3d 4.0.0)."""
from collections import defaultdict
import json

from manifold3d import Manifold as Solid, OpType
from pcb import ROOT, box, cyl, export, legend, rounded

ID = 'electronics_gy271_qmc5883l'
NAME = 'GY-271 · QMC5883L digital 3-axis compass'
SOURCE = 'https://www.vipitec.de/produkt/gy-271-digitaler-3-achsen-kompass-3-3-5-v-i2c-qmc5883l_06-0002-00004A'
TOP = 1.55
PADS = ('VCC','GND','SCL','SDA','DRDY')
COLORS = dict(pcb='092f88', trace='082465', ink='f6f7ed', tin='c8c9bc',
              chip='22242c', print='b2b1a1', ceramic='d3b77b', orange='ffa012')


def label(g,text,x,y,z,h,color='ink',back=False,angle=-90):
    letters = defaultdict(list)
    legend(letters,text,0,0,0,h,color)
    for s in letters[color]:
        s = s.rotate((0,0,angle))
        if back:
            s = s.rotate((0,180,0))
        g[color].append(s.translate((x,y,z)))


def carrier(g):
    pcb = rounded(0,0,0,15,14,TOP,.14)
    pins = []
    for i,name in enumerate(PADS):
        x,y = -5.88,(2-i)*2.54
        pins.append(dict(name=name,x=x,y=y))
        tool = cyl(x,y,-.1,.5,TOP+.2)
        pcb -= tool
        for z in (-.03,TOP):
            g['tin'].append(cyl(x,y,z,1.04,.03)-tool)
        label(g,name,-2.99 if i<4 else -2.57,y,0,.92,back=True)
    g['pcb'].append(pcb)
    label(g,'GY-271',5.81,.1,0,1.09,back=True,angle=180)
    label(g,'HW-246',4.91,-5.84,0,.68,back=True)
    for i in range(3):
        x,y = -.25+1.33*i,-2.54*i
        path = [(-4.81,y),(-4.55,y-.85),(x-.58,y-.85),(x,y-.27),(x,1.1-.68*i)]
        segments = [Solid.batch_hull([cyl(u,v,-.014,.1,.014) for u,v in pair])
                    for pair in zip(path,path[1:])]
        g['trace'].append(Solid.batch_boolean(segments,OpType.Add))
        g['trace'].append(cyl(x,path[-1][1],-.024,.24,.01))
    return pins


def passive(g,x,y,w,d,color,code=''):
    # End caps on the long axis.
    vertical = d>w
    length = max(w,d)
    cap = min(.55,length*.22)
    for s in (-1,1):
        offset = s*(length-cap)/2
        g['tin'].append(box(x if vertical else x+offset,y+offset if vertical else y,
                            TOP,w if vertical else cap,cap if vertical else d,.62))
    g[color].append(box(x,y,TOP,w if vertical else w-2*cap,d-2*cap if vertical else d,.62))
    if code:
        label(g,code,x,y,TOP+.62,.42,angle=0 if vertical else -90)


def components(g):
    # Three lead pairs on the level translator and a five-lead regulator.
    for x,y,w,d,pitch,reg in [(-.42,5.04,1.49,2.88,.96,True),(-1.72,-1.86,1.96,1.31,.65,False)]:
        g['chip'].append(rounded(x,y,TOP+.13,w,d,.94,.11))
        for sign in (-1,1):
            for i in (-1,0,1):
                if reg and sign==1 and i==0:
                    continue
                if reg:
                    pad = box(x+sign*1.25,y+i*pitch,TOP,.99,.41,.42)
                else:
                    pad = box(x+i*pitch,y+sign*.99,TOP,.35,.68,.44)
                g['tin'].append(pad)
    legend(g,'3V3',-.42,5.04,TOP+1.07,.6,'print')
    g['orange'].append(rounded(4.44,5.67,TOP+.19,3.54,1.88,1.5,.2))
    for x in (2.51,6.37):
        g['tin'].append(box(x,5.67,TOP,.86,1.73,1.39))
    g['print'].append(box(3.13,5.67,TOP+1.69,.21,1.55,.03))
    for x,y in [(-3.65,5.21),(5.61,-1.87)]:
        passive(g,x,y,1.08,2.87,'ceramic')
    passive(g,4.87,-5.38,3.28,1.32,'ceramic')
    for y in (1.66,-5.51):
        passive(g,1.77,y,2.49,.94,'ceramic')
        passive(g,-1.57,y,2.48,.94,'chip','222')
    for y in (.02,-3.02):
        passive(g,-3.72,y,.9,2.34,'chip','222')
    # 3 mm QMC package, exposed lands and orientation dot.
    x,y = 1.84,-1.85
    for side in (-1,1):
        for i in (-1,0,1):
            g['tin'].append(box(x+side*1.5,y+i*.8,TOP,.55,.37,.18))
            g['tin'].append(box(x+i*.8,y+side*1.5,TOP,.37,.55,.18))
    g['chip'].append(rounded(x,y,TOP+.18,3,3,.78,.12))
    for i,s in enumerate(('DB','5883','8001')):
        label(g,s,x,y+.67-i*.67,TOP+.96,.47,'print')
    g['print'].append(cyl(x-1.11,y-1.08,TOP+.96,.13,.025))


def axes(g):
    # Match the supplied silkscreen with the pad row on the left.
    x,y = 4.14,2.87
    g['ink'].append(cyl(x,y,TOP,.37,.025))
    for angle in (0,-90):
        for a,b in [((0,0),(2.28,0)),((2.28,0),(1.85,.36)),((2.28,0),(1.85,-.36))]:
            s = Solid.batch_hull([cyl(u,v,TOP,.111,.025) for u,v in (a,b)])
            g['ink'].append(s.rotate((0,0,angle)).translate((x,y,0)))
    for text,u,v in [('X',5.43,.78),('Y',6.32,3.92),('Z',3.04,3.41)]:
        label(g,text,u,v,TOP,.83)


def generate():
    g = defaultdict(list)
    pins = carrier(g)
    components(g)
    axes(g)
    text,(cx,cy,cz) = export(NAME,g,COLORS)
    assert abs(cx)+abs(cy)<1e-6
    (ROOT/(ID+'.obj')).write_text(text,encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facetName='Sensors', spec='15 × 14 × 3.3 mm · 3.3–5 V · I²C 0x0D · HW-246',
        description='Three-axis magnetic field sensor with five solder pads and printed axis markers. Keep the compass away from steel fasteners, magnets, motors and high-current wiring.',
        previewRotation=[8,0,20], source=SOURCE,
        credit='Deck2000 · Original procedural model based on the supplied photo and vipitec product dimensions',
        license='Mesh notes', changes='Loose headers omitted. Pad centers, hole diameters, package heights, markings and traces are illustrative. Verify fit on your revision.',
        placement=dict(kind='pcb',bottom=round(-cz,5),holes=[],pins=pins,pitch=2.54,pinHoleDiameter=1))
    path.write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    generate()
