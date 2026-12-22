"""Generate the Grove Piezo Vibration Sensor v1.1 interface board (manifold3d 4.0.0)."""
from collections import defaultdict
import json

from manifold3d import Manifold as Solid
from pcb import ROOT, box, cyl, export, legend, rounded

ID = 'electronics_grove_piezo_vibration'
NAME = 'Grove - Piezo Vibration Sensor'
SOURCE = 'https://wiki.seeedstudio.com/Grove-Piezo_Vibration_Sensor/'
TOP = 1.6
HOLES = [(-20,0),(10,10),(10,-10)]
COLORS = dict(pcb='105477', trace='0b456a', tin='c0ccd1', brass='c7a86c',
              ink='f4f5ea', chip='26232b', ceramic='bb8e65', socket='eeede4',
              shadow='a3a4a4', screw='e1e4e6', slot='43454b')


def label(g, text, x, y, height, z=TOP, color='ink'):
    strokes = defaultdict(list)
    legend(strokes,text,0,0,z,height,color)
    g[color].extend(s.rotate((0,0,-90)).translate((x,y,0)) for s in strokes[color])


def outline(g,x,y,w,d):
    g['ink'].append(box(x,y,TOP,w,d,.025)-box(x,y,TOP-.01,w-.22,d-.22,.05))


def board(g):
    pcb = rounded(0,0,0,40,20,TOP,.56)
    for sign in (-1,1):
        pcb -= cyl(-10,sign*10,-.1,2.77,TOP+.2)
        for offset in (5.5,6.6,7.7):
            pcb -= cyl(-20,sign*offset,-.1,.38,TOP+.2)
    for x,y in HOLES:
        pcb += cyl(x,y,0,2,TOP)
        bore = cyl(x,y,-.1,1.1,TOP+.2)
        pcb -= bore
        for z in (-.03,TOP):
            g['brass'].append(cyl(x,y,z,1.36,.03)-bore)
    g['pcb'].append(pcb)
    for x,y,w,d in [(10.5,5.4,8,.27),(6.63,4.27,.26,2.21),(-9.85,1.27,8,.29),
                    (-9.85,-1.27,8,.29),(3.8,5.26,3.8,.24),(2,3.96,.21,2.6)]:
        g['trace'].append(box(x,y,TOP,w,d,.013))
    for x,y in [(-12,3.72),(-12,-3.72),(-9,6.65),(1.6,7.42),(8.64,4.35),(10,-4.57)]:
        g['trace'].append(cyl(x,y,TOP,.22,.02))


def connector(g,x,count,pitch,w,d,h):
    # Open keyed housings. On both ends the latch faces the board center.
    side = -1 if x>0 else 1
    outline(g,x,0,w+.54,d+.54)
    body = rounded(x,0,TOP,w,d,h,.24)-box(x,0,TOP+.92,w-1.08,d-1.08,h)
    for sign in (-1,1):
        body -= box(x+side*w/2,sign*d*.27,TOP+h*.31,1.44,.72,h)
    body -= box(x+side*w/2,0,TOP+h*.69,1.5,d*.45,h)
    g['socket'].append(body)
    for i in range(count):
        y = (i-(count-1)/2)*pitch
        pin = Solid.batch_hull([box(x,y,TOP+.92,.54,.54,h-2.37),
                                box(x,y,TOP+h-.99,.27,.27,.05)])
        g['tin'].append(pin)
        g['tin'].append(Solid.cylinder(.61,.46,.88,quality=20).translate((x,y,-.61)))
        g['tin'].append(box(x,y,-1.15,.54,.54,.54))


def chip(g,x,y,ref):
    for sign in (-1,1):
        for i in range(4):
            px = x+(i-1.5)*1.27
            g['tin'].append(box(px,y+sign*2.85,TOP,.59,1.21,.23))
            g['tin'].append(box(px,y+sign*2.42,TOP+.23,.42,.52,.71))
            g['tin'].append(box(px,y+sign*2.12,TOP+.69,.42,.68,.26))
    body = rounded(x,y,TOP+.13,4.95,3.94,1.52,.23)
    g['chip'].append(body-cyl(x-1.81,y-1.34,TOP+1.53,.28,.21))
    label(g,ref,x,y+4.1,.76)
    label(g,ref,x,y,.81,TOP+1.65,'shadow')


def passive(g,x,y,ref):
    outline(g,x,y,2.93,1.52)
    for sign in (-1,1):
        g['tin'].append(box(x+sign*.94,y,TOP,.66,1.11,.52))
    resistor = ref.startswith('R')
    g['chip' if resistor else 'ceramic'].append(box(x,y,TOP,1.22,1.06,.53))
    label(g,ref,x-2.32,y,.62)


def trimmer(g):
    x,y = 6.05,-6.84
    outline(g,x,y,4.25,4.58)
    g['socket'].append(rounded(x,y,TOP,3.78,4.1,1.19,.28))
    for side in (-1,1):
        g['tin'].append(box(x+side*1.52,y,TOP+1.19,.66,2.57,.26))
    g['tin'].append(cyl(x,y,TOP+1.19,1.51,.49))
    g['slot'].append(cyl(x,y,TOP+1.68,1.18,.08))
    head = cyl(0,0,0,1.18,.42)-box(0,0,-.1,2.13,.37,.65)-box(0,0,-.1,.37,1.47,.65)
    g['screw'].append(head.rotate((0,0,24)).translate((x,y,TOP+1.76)))
    label(g,'R6',2.93,y,.79)


def generate():
    g = defaultdict(list)
    board(g)
    connector(g,-16.43,2,2.54,4.72,5.86,6.23)
    connector(g,16.79,4,2,5.32,10.18,8.75)
    for i,key in enumerate(('OUT','NC','VCC','GND')):
        label(g,key,12.12,3-2*i,.92)
    label(g,'J1',-16.43,-4.28,.96)
    label(g,'J2',16.79,-6.43,.96)
    chip(g,-5.27,.52,'U1')
    chip(g,5.59,.52,'U2')
    for x,y,ref in [(-10.13,1.1,'R1'),(-10.13,-1.05,'C1'),(-10.13,-3.18,'R7'),
                    (-5.29,-4.54,'R5'),(-5.29,6.45,'R3'),(5.66,6.45,'C2'),
                    (0,3.65,'C3'),(0,1.64,'R2'),(0,-.37,'R4'),(0,-2.38,'C4'),
                    (5.62,-3.59,'C5')]:
        passive(g,x,y,ref)
    trimmer(g)
    rear = defaultdict(list)
    label(rear,'GROVE PIEZO',0,0,1.22,0)
    for s in rear['ink']:
        g['ink'].append(s.rotate((180,0,0)))
    text,(cx,cy,cz) = export(NAME,g,COLORS)
    (ROOT/(ID+'.obj')).write_text(text,encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facetName='Sensors', spec='101020031 · 3.3 / 5 V · digital OUT · Grove 40 × 20 mm',
        description='Adjustable vibration threshold for an LDT0-028 piezo film. Connect the film at J1 and the controller at J2. Leave the film free to move and the R6 adjustment screw accessible.',
        previewRotation=[-4,0,66], source=SOURCE,
        credit='Deck2000 · Original procedural model based on the supplied photo and Seeed Studio Grove v1.1 documentation',
        license='Mesh notes', changes='Interface board only. The detachable piezo film and cables are omitted. Mounting tabs extend beyond the nominal PCB. Check estimated holes, socket heights and component positions on your board.',
        placement=dict(kind='pcb',bottom=round(-cz,5),diameter=2.2,fastener='unthreaded',
                       holes=[[round(x-cx,5),round(y-cy,5)] for x,y in HOLES]))
    path.write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    generate()
