"""Generate the three-pin LM393 sound detector (manifold3d 4.0.0)."""
from collections import defaultdict
import json

from manifold3d import Manifold as Solid
from pcb import ROOT, box, cyl, export, legend, rounded

ID = 'electronics_sound_lm393'
NAME = 'Sound Detection Sensor Module LM393'
SOURCE = 'https://www.dhm-online.com/en/arduino-modules/2060-sound-detection-sensor-module-arduino-pic-pi-lm393.html'
TOP = 1.4
HOLE = (0,-9.12)
COLORS = dict(pcb='174982', edge='92b1bb', trace='0d3866', tin='c0c6c7', metal='e4e6e3',
              ink='f4f4e9', chip='25252b', dark='141820', ceramic='bb9668', blue='1763cc',
              bright='338bfa', red='ed483b', green='36d581', lens='fff1b7', core='18563e')


def mark(g, text, x, y, height, z=TOP, color='ink', angle=-90):
    strokes = defaultdict(list)
    legend(strokes,text,0,0,z,height,color)
    g[color].extend(s.rotate((0,0,angle)).translate((x,y,0)) for s in strokes[color])


def outline(g,x,y,w,d):
    g['ink'].append(box(x,y,TOP,w,d,.025)-box(x,y,TOP-.01,w-.24,d-.24,.05))


def board(g):
    bore = cyl(*HOLE,-.1,1.63,TOP+.2)
    blank = rounded(0,0,0,17,32,TOP,.21)-bore
    middle = box(0,0,.17,18,33,1.06)
    g['edge'].append(blank ^ middle)
    g['pcb'].append(blank-middle)
    for x,y,w,d in [(-6,6,.22,14),(-3.9,6.1,3.8,.22),(.27,4.23,.22,12),
                    (7.7,9.12,.24,10.7),(-1.27,-5.15,.22,8),(-4.38,-9.21,.23,7.94),
                    (4.38,-9.21,.23,7.94),(-3.47,-12.97,2.1,.22),(3.47,-12.97,2.1,.22)]:
        g['trace'].append(box(x,y,TOP,w,d,.014))
    for sign in (-1,1):
        for x,y in [(3.12,8.35),(1.2,.72),(4.36,-7.53),(4.37,-12.95)]:
            g['trace'].append(cyl(sign*x,y,TOP,.21,.019))
        g['trace'].append(box(sign*3.94,-4.73,-.018,.31,16.3,.018))
    # Text faces outward on the solder side.
    rear = defaultdict(list)
    mark(rear,'LM393',0,4.97,1.65,0)
    for i,name in enumerate(['VCC','GND','OUT']):
        mark(rear,name,(i-1)*2.54,-11.94,.76,0)
    g['ink'].extend(s.rotate((0,180,0)) for s in rear['ink'])


def microphone(g):
    # The capsule axis runs along +Y. Recess the mesh behind the rolled lip.
    def disc(group,y,r,d):
        g[group].append(cyl(0,0,0,r,d).rotate((-90,0,0)).translate((0,y,4.75)))
    disc('core',16.32,4.35,.2)
    rear = cyl(0,0,0,4.58,.26)-cyl(0,0,-.1,3.92,.47)
    g['metal'].append(rear.rotate((-90,0,0)).translate((0,16.26,4.75)))
    disc('tin',16.52,4.7,5.23)
    for y in (16.52,21.68):
        disc('metal',y,4.65,.21)
    rim = cyl(0,0,0,4.53,.31)-cyl(0,0,-.1,3.33,.6)
    g['metal'].append(rim.rotate((-90,0,0)).translate((0,21.89,4.75)))
    disc('dark',21.89,3.33,.09)
    for i in range(-3,4):
        for j in range(-3,4):
            if i*i+j*j<=11:
                mesh = cyl(0,0,0,.22,.025).rotate((-90,0,0))
                g['chip'].append(mesh.translate((i*.89,21.98,4.75+j*.89)))
    for x in (-1.27,1.27):
        contact = cyl(0,0,0,.76,.22).rotate((-90,0,0))
        g['metal'].append(contact.translate((x,16.10,3.62)))
        outline(g,x,14.61,2.34,2.43)
        g['tin'].append(cyl(x,14.54,TOP,.72,.26))
        lead = Solid.batch_hull([cyl(x,14.54,TOP,.25,.24),cyl(x,16.32,3.49,.25,.25)])
        g['tin'].append(lead)
        g['tin'].append(cyl(x,14.54,-.48,.65,.48))


def trimmer(g):
    x,y = 4.17,-.25
    outline(g,x,y,7.66,7.86)
    g['dark'].append(box(x,y,TOP,6.82,6.96,.29))
    body = rounded(x,y,TOP+.29,7.16,7.12,5.81,.27)
    for side in (-1,1):
        for i in (-1,0,1):
            body -= box(x+side*3.58,y+i*1.52,TOP+.92,.53,.73,5.28)
    z = TOP+6.1
    g['blue'].append(body-cyl(x,y,z-1.42,1.65,1.65))
    g['bright'].append(cyl(x,y,z,2.77,.16)-cyl(x,y,z-.1,1.65,.5))
    for i in range(12):
        notch = box(0,2.42,0,.14,.56,.035).rotate((0,0,i*30))
        g['pcb'].append(notch.translate((x,y,z+.16)))
    g['dark'].append(cyl(x,y,z-1.42,1.65,.52))
    screw = cyl(0,0,z-.9,1.49,1.01)
    for w,d in [(.42,3.2),(3.2,.42)]:
        screw -= box(0,0,z-.62,w,d,.92)
    g['metal'].append(screw.rotate((0,0,21)).translate((x,y,0)))
    mark(g,'3362',x+3.01,y,.54,z,'pcb',0)
    for dx,dy in [(0,2.54),(-2.54,-2.54),(2.54,-2.54)]:
        g['tin'].append(cyl(x+dx,y+dy,-.5,.72,.5))


def comparator(g):
    x,y = -4.58,-.78
    for side in (-1,1):
        for i in range(4):
            px = x+(i-1.5)*1.27
            g['tin'].append(box(px,y+side*2.88,TOP,.48,1.18,.23))
            g['tin'].append(box(px,y+side*2.47,TOP,.41,.38,.99))
            g['tin'].append(box(px,y+side*2.11,TOP+.77,.41,.89,.22))
    g['chip'].append(rounded(x,y,TOP+.21,5.04,3.91,1.48,.13))
    g['dark'].append(cyl(x+1.93,y+1.43,TOP+1.69,.24,.02))
    mark(g,'LM393',x,y,.78,TOP+1.69,'tin')


def components(g):
    for x,y,code in [(-5.46,14.38,'514'),(5.54,14.38,'103'),(-5.46,11.44,'103'),
                     (0,11.44,None),(5.54,11.44,None),(-5.46,8.5,'102'),(0,8.5,'513'),
                     (-5.46,5.56,None),(0,5.56,None),(-5.46,-5.92,'102'),(5.46,-5.92,'102')]:
        outline(g,x,y,4.87,2.34)
        for side in (-1,1):
            g['tin'].append(box(x+side*1.29,y,TOP,1.12,1.18,.25))
            g['metal'].append(box(x+side*1.04,y,TOP+.25,.38,1.1,.48))
        g['chip' if code else 'ceramic'].append(box(x,y,TOP+.19,1.7,1.1,.55))
        if code:
            mark(g,code,x,y,.47,TOP+.74)
    g['chip'].append(box(5.24,5.88,TOP+.13,3.05,1.64,.98))
    for x,y in [(4.25,7),(6.23,7),(5.24,4.76)]:
        g['tin'].append(box(x,y,TOP,.45,.95,.43))
    for x,color,name in [(-6.48,'green','OUT'),(6.48,'red','PWR')]:
        outline(g,x,-10.65,2.43,4.79)
        g['tin'].append(box(x,-10.65,TOP,1.27,3.62,.24))
        g['ink'].append(box(x,-10.65,TOP+.24,1.4,2.73,.46))
        g['lens'].append(box(x,-10.65,TOP+.7,1.22,1.78,.32))
        g[color].append(box(x,-10.65,TOP+1.02,.92,.72,.048))
        mark(g,name,x*.74,-10.1,.67,TOP,'ink',-180)


def header(g):
    outline(g,0,-14.5,8,2.82)
    for i,name in enumerate(['OUT','GND','VCC']):
        x = (i-1)*2.54
        mark(g,name,x,-11.87 if i==1 else -11.2,.64,TOP,'ink',-180)
        g['dark'].append(rounded(x,-14.51,TOP,2.51,2.44,2.52,.27))
        pin = box(x,-14.51,-.55,.64,.64,TOP+2.69)
        pin += Solid.batch_hull([box(x,-18.48,TOP+1.56,.64,8.0,.64),
                                 box(x,-22.78,TOP+1.72,.31,.04,.32)])
        g['tin'].append(pin)
        g['tin'].append(Solid.cylinder(.5,.46,.9,quality=16).translate((x,-14.51,-.5)))


def generate():
    g = defaultdict(list)
    for build in (board,microphone,trimmer,comparator,components,header):
        build(g)
    text,(cx,cy,cz) = export(NAME,g,COLORS)
    (ROOT/(ID+'.obj')).write_text(text,encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='electronics', facetName='Sensors', previewRotation=[14,0,0],
        spec='45 × 17 × 10 mm · 3.3–5 V · digital OUT',
        description='Three-pin electret microphone module with an adjustable sound threshold, LM393 comparator and power and trigger LEDs. OUT goes low on detection. Keep the microphone opening and adjustment screw accessible.',
        source=SOURCE, credit='Deck2000 · Original procedural model based on the supplied photo and DHM 08020248',
        license='Mesh notes', changes='Estimated PCB, Ø3.26 mm clearance hole, markings and component layout. Verify the mounting position and header labels on your board.',
        placement=dict(kind='pcb',bottom=round(-cz,5),diameter=3.26,fastener='unthreaded',
                       holes=[[round(HOLE[0]-cx,5),round(HOLE[1]-cy,5)]]))
    path.write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    generate()
