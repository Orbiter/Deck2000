"""Empty wired three-cell holder, modeled from the photo and BH-3K18650 outline."""
from collections import defaultdict
import json
from math import cos, sin, tau

import numpy as np
from manifold3d import Manifold as Solid, Mesh64

from battery_3s_18650 import MOUNT, PLATE, WALL
from pcb import ROOT, box, cyl, export, legend, rounded

ID = 'electronics_3s_18650_holder'
NAME = '12V Battery Holder Case Box for 3X 18650'
SOURCE = 'https://www.berrybase.de/en/product-datasheet/019234a3fcd470aa9f57d10992d577b4/create'
COLORS = dict(tray='242733', detail='4c5260', brass='e9b34b', nickel='bac2cb',
              red='e73542', black='14181e', recess='10151c')
FLOOR = 1.6
LANES = (19.5, 0, -19.5)


def wire(path, radius, normal):
    """Sweep round wire perpendicular to the tangent of a coil or bent lead."""
    tangent = np.gradient(np.array(path), axis=0)
    u = np.cross(tangent, normal)
    u /= np.linalg.norm(u,axis=1)[:,None]
    v = np.cross(tangent,u)
    v /= np.linalg.norm(v,axis=1)[:,None]
    n = 10
    vertices, faces = [], []
    for i,center in enumerate(path):
        for j in range(n):
            angle = tau*j/n
            vertices.append(center + radius*(u[i]*cos(angle)+v[i]*sin(angle)))
            if i:
                a,b = (i-1)*n+j,(i-1)*n+(j+1)%n
                faces.extend([(a,b,a+n),(b,b+n,a+n)])
    end = n*(len(path)-1)
    for j in range(1,n-1):
        faces.extend([(0,j+1,j),(end,end+j,end+j+1)])
    return Solid(Mesh64(np.array(vertices),np.array(faces,np.uint64)))


def end_contact(x,y,r,length):
    return cyl(0,0,0,r,length).rotate((0,90,0)).translate((x-length/2,y,11))


def tray():
    g = defaultdict(list)
    body = rounded(0,0,0,76,61,20,3) - rounded(0,0,FLOOR,72,58,22,1.4)
    # Lower the long edges for removal, leaving raised grips near both ends.
    for side in (-1,1):
        body -= box(0,side*30,16,71,5,6)
        notch = rounded(0,20,0,32,22,5,5).rotate((90,0,0))
        body -= notch.translate((0,side*30+2.5,0))
        body -= cyl(0,side*19.5,-1,1.65,4)
        for x in (-21,21):
            body += rounded(x,side*29.55,15,12,1.8,1.5,.72)
        divider = box(0,side*9.75,FLOOR-.1,73,.9,14)
        divider -= rounded(0,19,0,52,16,4,6).rotate((90,0,0)).translate((0,side*9.75+2,0))
        body += divider
        body -= box(side*37,-side*9.75,6,4,1.55,9)
        for y in LANES:
            body -= end_contact(side*37.9,y,3.85,1.3)
            body -= end_contact(side*37,y,1.65,5)
            g['brass'].append(end_contact(side*36.6,y,1.6,2.7))
            g['brass'].append(end_contact(side*37.53,y,2.25,.55) -
                              end_contact(side*37.85,y,1.25,.8))
        # Two stamped links put the center cell in reverse.
        g['nickel'].append(box(side*35.82,side*9.75,9.45,.36,19.5,3.1))
    for y in (6,11):
        body -= cyl(0,0,0,1,4).rotate((0,90,0)).translate((-39,y,3.8))
    for i,y in enumerate(LANES):
        pos = -1 if i==1 else 1
        g['brass'].append(end_contact(pos*35.36,y,2.3,.58))
        g['nickel'].append(end_contact(-pos*35.48,y,5.3,.38) -
                           end_contact(-pos*35.48,y,2.1,1))
        # Five open turns taper toward the cell's negative terminal.
        path = []
        for t in np.linspace(0,1,141):
            r = 4.85-1.8*t
            path.append((-pos*(35.1-12*t),y+r*sin(5*tau*t),11+r*cos(5*tau*t)))
        g['nickel'].append(wire(path,.43,[1,0,0]))
        for sign in (-1,1):
            x = sign*19
            g['detail'].append(cyl(x,y,FLOOR,2.6,.12)-cyl(x,y,1.5,2.28,.4))
            g['detail'].append(box(x,y,FLOOR,2.8,.45,.12))
            if sign==pos:
                g['detail'].append(box(x,y,FLOOR,.45,2.8,.12))
        outline = rounded(0,y,FLOOR,28,8.4,.12,.55)+box(pos*14.6,y,FLOOR,1.8,3.8,.12)
        outline -= rounded(0,y,1.5,27.3,7.7,.4,.25)+box(pos*14.35,y,1.5,1.6,3.1,.4)
        g['detail'].append(outline)
        if i==1:
            marks = defaultdict(list)
            legend(marks,'18650X3',0,0,FLOOR,2.55,'detail')
            g['detail'].extend(m.rotate((0,0,-90)) for m in marks['detail'])
    # Shortened pigtails exit together at the rear, above the cradle wall.
    for i,color in enumerate(('red','black')):
        y = -16+3*i
        z = 9.5
        body -= cyl(0,0,0,1.05,4).rotate((0,90,0)).translate((35,y,z))
        g['recess'].append(cyl(0,0,0,1.25,2.3).rotate((0,90,0)).translate((35.9,y,z)))
        r = 8-i*3
        path = [(35.7,y,z),(39,y,z),(41,y,z)]
        path += [(41+r*sin(a),y+r*(1-cos(a)),z) for a in np.linspace(0,tau/4,19)[1:]]
        path.append((41+r,27,z))
        path += [(37+(4+r)*cos(a),27+(4+r)*sin(a),z) for a in np.linspace(0,tau/4,19)[1:]]
        path.append((18+4*i,31+r,z))
        g[color].append(wire(path,.78,[0,0,1]))
        g['nickel'].append(cyl(0,0,0,.36,3).rotate((0,-90,0)).translate(path[-1]))
    g['tray'].append(body)
    return g


def generate():
    obj,center = export(NAME,tray(),COLORS)
    (ROOT/(ID+'.obj')).write_text(obj,encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='power', facetName='Power', source=SOURCE, license='Mesh notes',
        spec='76 × 61 × 20 mm · 3S · 11.1 V nominal · 12.6 V full',
        description='Empty 3 × 18650 series holder with red (+) and black (−) leads. No cells, protection circuit, charger or regulator included.',
        credit='Deck2000 · Original geometry from the reference photo and BerryBase BH-3K18650 dimensions',
        changes='Representative body size. Leads shortened for display. Spring geometry and floor holes are approximate. Check the actual case and strap it into the cradle.',
        previewRotation=[0,0,80],
        placement=dict(kind='pack',seat=[round(-v,5) for v in center],
                       mount=MOUNT,mountSeat=[0,0,PLATE-WALL/2],label='3S holder cradle'))
    path.write_text(json.dumps(dict(sorted(entries.items())),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    generate()
