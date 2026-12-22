"""Generate the socketed MAX7219 8×8 module reference with manifold3d 4.0.0."""
from collections import defaultdict
import json

from manifold3d import Manifold as Solid
from pcb import ROOT, box, cyl, export, legend, rounded

ID = 'display_max7219_8x8'
NAME = 'MAX7219 · 8×8 LED matrix module · 5 V'
SOURCE = 'https://sigmanortec.ro/de/8x8-led-matrixmodul-max7219-5v'
TOP = 1.6
PITCH = 2.54
HOLES = [(x,y) for y in (-22,22) for x in (-13,13)]
COLORS = dict(pcb='0b815b', pad='e3b959', metal='bac6ce', ink='f9f8e9', socket='181822',
              plastic='e5e3d3', face='1c1a21', lens='fff6db', chip='302e37', print='ada9af',
              trace='106849', ceramic='bc873c')


def solder(g,x,y):
    g['metal'].append(Solid.cylinder(.79,.43,.84,quality=16).translate((x,y,-.79)))
    g['metal'].append(box(x,y,-1.23,.46,.46,.44))


def matrix(g):
    cy = 7.4
    for side in (-1,1):
        y = cy+side*11.43
        g['socket'].append(box(0,y,TOP,20.32,2.54,4.4))
        for i in range(8):
            x = (i-3.5)*PITCH
            solder(g,x,y)
            g['metal'].append(box(x,y,6,.45,.45,1.3))
    g['plastic'].append(rounded(0,cy,7.3,32,32,7.7,.3))
    g['face'].append(rounded(0,cy,15,32,32,.24,.3))
    for i in range(8):
        for j in range(8):
            x,y = (i-3.5)*4,cy+(j-3.5)*4
            # A shallow diffusing dome above the matte black mask.
            g['lens'].append(Solid.batch_hull([cyl(x,y,15.24,1.51,.02),cyl(x,y,15.3,1.32,.02)]))


def driver(g):
    y = -13.82
    socket = rounded(0,y,TOP,30.74,9.33,2.82,.38)-box(0,y,1,26,4.25,4)
    g['socket'].append(socket)
    body = rounded(0,y,4.94,30.15,6.47,3.54,.48)
    body -= cyl(-15.06,y,7.84,1.16,.85)
    body -= cyl(-13.08,y-1.54,8.24,.48,.42)
    g['chip'].append(body)
    for side in (-1,1):
        for i in range(12):
            x = (i-5.5)*PITCH
            row = y+side*3.81
            solder(g,x,row)
            leg = box(x,row,4.42,.51,.28,2.07)
            leg += box(x,y+side*3.53,6.24,1.24,.84,.32)
            g['metal'].append(leg)
    marks = defaultdict(list)
    legend(marks,'MAX7219CNG',0,0,0,1.3,'print')
    for s in marks['print']:
        g['print'].append(s.rotate((0,0,-90)).translate((0,y,8.48)))
    for x in (-9.05,9.05):
        g['metal'].append(box(x,-20.3,TOP,3.1,1.41,.4))
        g['ceramic' if x>0 else 'chip'].append(box(x,-20.3,TOP+.4,1.86,1.41,.23))


def generate():
    g = defaultdict(list)
    pcb = rounded(0,0,0,32,50,TOP,1)
    for x,y in HOLES:
        pcb -= cyl(x,y,-.1,1.5,2)
    # Right-angle input at -Y. The opposite row is an unpopulated output.
    pins = []
    for side in (-1,1):
        y = side*23.46
        for i,label in enumerate(('VCC','GND','DIN' if side<0 else 'DOUT','CS','CLK')):
            x = (i-2)*PITCH
            pins.append((('IN' if side<0 else 'OUT')+' · '+label,x,y))
            bore = cyl(x,y,-.1,.5,2)
            pcb -= bore
            for z in (-.03,TOP):
                g['pad'].append(cyl(x,y,z,.91,.03)-bore)
            if side<0:
                marks = defaultdict(list)
                legend(marks,label,0,0,0,1.02,'ink')
                for s in marks['ink']:
                    g['ink'].append(s.rotate((0,0,180)).translate((x,-20.34,TOP)))
                solder(g,x,y)
                g['socket'].append(rounded(x,y-.23,TOP+.03,2.54,2.28,1.37,.25))
                pin = box(x,y,-.4,.62,.62,4.16)
                pin += Solid.batch_hull([box(x,-27.22,3.14,.62,8.14,.62),box(x,-31.74,3.30,.3,.04,.3)])
                g['metal'].append(pin)
    for x in (-10.9,10.9):
        g['trace'].append(box(x,1,-.015,.43,35,.015))
    g['pcb'].append(pcb)
    matrix(g)
    driver(g)
    text,(cx,cy,cz) = export(NAME,g,COLORS)
    (ROOT/(ID+'.obj')).write_text(text,encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='displays', facetName='Displays', previewRotation=[-6,-6,72],
        spec='8x8 · 64 LEDs · 5 V DC · DIN / CS / CLK · PCB ≈ 50 × 32 mm',
        description='Monochrome dot matrix with a socketed MAX7219 driver. The five input pins project past the PCB. The output pads under the opposite edge allow another display to be chained.',
        source=SOURCE, credit='Deck2000 · Original procedural model based on the supplied photo and SigmaNortec module description',
        license='Mesh notes', changes='Estimated PCB, four hole centers, socket heights and connector clearances. Verify your revision before designing a mount. Loose jumper leads omitted.',
        placement=dict(kind='pcb',bottom=round(-cz,5),diameter=3,fastener='unthreaded',
                       holes=[[round(x-cx,5),round(y-cy,5)] for x,y in HOLES],
                       pins=[dict(name=n,x=round(x-cx,5),y=round(y-cy,5)) for n,x,y in pins],
                       pitch=PITCH,pinHoleDiameter=1))
    path.write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    generate()
