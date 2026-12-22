"""Generate the two independently placeable 433 MHz ASK boards (manifold3d 4.0.0)."""
from collections import defaultdict
import json
from math import cos, sin, tau

import numpy as np
from manifold3d import Manifold as Solid, Mesh64
from pcb import ROOT, box, cyl, export, legend, rounded

TX = 'electronics_433mhz_transmitter'
RX = 'electronics_433mhz_receiver'
SOURCE = 'https://sigmanortec.ro/en/433mhz-transmitter-receiver-module'
TOP = 1.2
COLORS = dict(pcb='0b7145', trace='0b5633', ink='f4fae6', tin='c5c6b7', brass='c3a052',
              chip='24252a', socket='181822', ceramic='ae9055', copper='c36229',
              steel='969a99', core='7a3526', green='11826c', dark='393835')


def label(g,text,x,y,h,z=TOP,color='ink',back=False,angle=-90):
    chars = defaultdict(list)
    legend(chars,text,0,0,0,h,color)
    for s in chars[color]:
        s = s.rotate((0,0,angle))
        if back:
            s = s.rotate((0,180,0))
        g[color].append(s.translate((x,y,z)))


def winding(g,x,y,r,turns,pitch,wire):
    # Sweep a round wire around the X axis, starting and ending at the PCB.
    vertices, faces = [], []
    n, sides = 24*turns, 8
    for i in range(n+1):
        angle = tau*turns*i/n
        for j in range(sides):
            a = tau*j/sides
            radius = r+wire*cos(a)
            vertices.append([x+(i/n-.5)*pitch*turns+wire*sin(a),
                             y+radius*sin(angle), TOP+r+wire-radius*cos(angle)])
            if i:
                u,v = (i-1)*sides+j,(i-1)*sides+(j+1)%sides
                faces.extend([(u,v,u+sides),(v,v+sides,u+sides)])
    end = n*sides
    for j in range(1,sides-1):
        faces.extend([(0,j+1,j),(end,end+j,end+j+1)])
    mesh = Mesh64(np.array(vertices,float),np.array(faces,np.uint64))
    coil = Solid(mesh)
    if coil.volume()<0:
        coil = Solid(Mesh64(np.array(vertices,float),np.array(faces,np.uint64)[:,::-1].copy()))
    g['copper'].append(coil)
    for sign in (-1,1):
        px = x+sign*pitch*turns/2
        g['tin'].append(cyl(px,y,TOP,.57,.23))
        g['tin'].append(cyl(px,y,-.4,.74,.4))


def carrier(g,w,d,ant,center,names):
    pcb = rounded(0,0,0,w,d,TOP,.24)
    x,y = ant
    bore = cyl(x,y,-.1,.51,TOP+.2)
    g['pcb'].append(pcb-bore)
    for z in (-.03,TOP):
        g['tin'].append(cyl(x,y,z,.99,.03)-bore)
    for i,name in enumerate(names):
        x,y = center+(i-(len(names)-1)/2)*2.54,-d/2+1.3
        g['socket'].append(rounded(x,y,TOP,2.52,2.46,2.48,.28))
        pin = Solid.batch_hull([box(x,y-4.46,TOP+.96,.64,9.54,.64),
                                box(x,y-9.62,TOP+1.12,.32,.04,.32)])
        g['tin'].append(pin+box(x,y,-.61,.64,.64,TOP+2.2))
        g['tin'].append(Solid.cylinder(.59,.51,.92,quality=16).translate((x,y,-.59)))
        label(g,name,x,y+1.69,.55,0,back=True)
        g['trace'].append(box(x,y+3.82,-.017,.19,2.7,.017))


def smd(g,x,y,cap=False,vertical=False):
    w,d = (1.01,2.26) if vertical else (2.26,1.01)
    g['ink'].append(box(x,y,TOP,w+.41,d+.41,.02)-box(x,y,TOP,w+.16,d+.16,.04))
    g['tin'].append(box(x,y,TOP,w,d,.38))
    g['ceramic' if cap else 'chip'].append(box(x,y,TOP+.38,w*.61 if not vertical else w,d*.61 if vertical else d,.25))


def transmitter(g):
    carrier(g,19,19,(7.7,7.8),0,['DATA','VCC','GND'])
    label(g,'FS1000A',-4.84,8.12,.93)
    label(g,'ANT',4.41,7.93,.89)
    label(g,'DATA',-6.42,-7.98,.96)
    label(g,'VCC',-.42,-5.27,.91)
    label(g,'GND',6.42,-7.98,.96)
    # Round metal SAW resonator, rolled rim and two air-core coils.
    for y in (-2.77,1.03):
        g['tin'].append(cyl(-4.06,y,TOP,.47,.74))
        g['tin'].append(cyl(-4.06,y,-.55,.91,.55))
    g['tin'].append(cyl(-4.06,-.87,TOP+.74,4.27,.51))
    g['steel'].append(cyl(-4.06,-.87,TOP+1.25,3.83,2.14))
    g['tin'].append(cyl(-4.06,-.87,TOP+3.39,3.81,.17))
    label(g,'R433',-4.06,-.87,1.14,TOP+3.56,'dark')
    winding(g,4.31,-2.16,2.28,8,.78,.34)
    winding(g,5.19,3.48,1.88,6,.68,.29)
    for x in (-7.15,-3.22,.15):
        smd(g,x,5.43,x<0)
    label(g,'TX 433',0,1.81,1.23,0,back=True)


def receiver(g):
    carrier(g,30,14,(-13.73,-5.62),7.04,['VCC','DATA','DATA','GND'])
    winding(g,-10.36,-4.85,1.23,5,.65,.26)
    label(g,'ANT',-13.62,-3.04,.61)
    # Slotted adjustable coil and the eight-pin receiver comparator.
    x,y = 2.45,-1.62
    g['green'].append(cyl(x,y,TOP,2.81,5.18)-cyl(x,y,TOP+.54,1.81,5.3))
    g['copper'].append(cyl(x,y,TOP+.54,1.81,4.31)-cyl(x,y,TOP+.7,1.41,4.45))
    g['core'].append((cyl(0,0,0,1.41,4.32)-box(0,0,3.48,.57,3,.99)).rotate((0,0,-12)).translate((x,y,TOP+.7)))
    g['chip'].append(rounded(12.37,3.17,TOP+.23,3.38,4.86,1.34,.18))
    for j in range(4):
        for side in (-1,1):
            g['tin'].append(box(12.37+side*2.08,3.17+(j-1.5)*1.27,TOP,.98,.46,.5))
    legend(g,'358',12.37,3.17,TOP+1.57,.82,'tin')
    for x,y in [(-10.56,-1.62),(-2.61,-2.51)]:
        g['chip'].append(box(x,y,TOP,2.78,1.45,1.09))
        for dx,dy in [(-.98,-1.08),(.98,-1.08),(0,1.08)]:
            g['tin'].append(box(x+dx,y+dy,TOP,.57,.72,.44))
    for i,(x,y) in enumerate([(-12.15,5.76),(-12.15,4.13),(-10.93,2.47),(-8.27,5.72),
                              (-7.83,3.96),(-7.3,1.73),(-7.3,.03),(-6.19,-2.46),
                              (-2.53,4.92),(-2.53,3.21),(-2.53,1.46),(-4.41,-5.5),
                              (-1.47,-5.5),(7.22,1.42),(7.22,-.31),(7.22,-2.12),
                              (11.64,-.77),(11.64,-2.52)]):
        smd(g,x,y,i%3==0)
    for i,x in enumerate((-13.7,-12.1,-.12,1.55,3.2,6.17,8.18)):
        smd(g,x,4.87 if x>=-.2 else .53,i%2==0,True)
    label(g,'RX 433',0,2.18,1.23,0,back=True)


def generate():
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    for tx in (True,False):
        key,other = (TX,RX) if tx else (RX,TX)
        name = '433 MHz transmitter · FS1000A' if tx else '433 MHz receiver · XY-MK-5V type'
        g = defaultdict(list)
        (transmitter if tx else receiver)(g)
        text,_ = export(name,g,COLORS)
        (ROOT/(key+'.obj')).write_text(text,encoding='utf-8')
        entries[key] = dict(
            name=name, pairedWith=other, facet='emitter' if tx else 'electronics',
            facetName='Emitter' if tx else 'Sensors', previewRotation=[9,0,35] if tx else [-2,1,7],
            spec=('19 × 19 mm PCB · TX' if tx else '30 × 14 mm PCB · RX')+' · 433.92 MHz ASK pair',
            description=('Transmitter in the SigmaNortec 433MHz set. Sends on-off keyed data to the matching receiver. Three pins and an ANT pad.' if tx else
                         'Receiver in the SigmaNortec 433MHz set. Listens for the matching FS1000A transmitter. Four pins with two copies of DATA and an ANT pad.'),
            credit='Deck2000 · Original procedural model based on the supplied photo and SigmaNortec dimensions',
            source=SOURCE, license='Mesh notes', licenseId='radio_433',
            changes='Estimated package positions, coil geometry and header projection. Antenna wire omitted. Confirm pin labels on your revision.',
            placement=dict(kind='manual'))
    path.write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    generate()
