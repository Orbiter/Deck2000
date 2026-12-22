"""Generate the photographed 43 × 18 × 20 mm single-channel relay (manifold3d 4.0.0)."""
from collections import defaultdict
import json

from manifold3d import Manifold as Solid
from pcb import ROOT, box, cyl, export, header_pin, legend, rounded

ID = 'electronics_relay_5v_1ch'
NAME = '1-channel 5 V relay module · Status LEDs for Arduino'
SOURCE = 'https://paradisetronic.com/products/1-kanal-relais-modul-2-leds-5v'
TOP = 1.6
COLORS = dict(pcb='06616b', ink='e9f4ed', metal='c2ced5', gold='edbe65', header='20232a',
              case='3984b6', base='1e4970', block='1b609d', dark='132f47',
              red='e92c25', green='1ac969', glass='ad4129', edge='104453')


def mark(g, text, x, y, z, height, rotation=-90, color='ink'):
    strokes = defaultdict(list)
    legend(strokes,text,0,0,0,height,color)
    for s in strokes[color]:
        g[color].append(s.rotate((0,0,rotation)).translate((x,y,z)))


def solder(g, x, y):
    g['metal'].append(Solid.cylinder(1.05,.48,1.14,quality=24).translate((x,y,-1.05)))
    g['metal'].append(box(x,y,-1.5,.65,.65,.45))


def terminals(g):
    # Three wire entries face +Y. Leave their contact functions unassigned.
    body = rounded(0,17.4,TOP,15.4,8.2,10.4,.25)
    for x in (-2.54,2.54):
        body -= box(x,17.9,10.4,.36,7.8,2)
    for x,angle in zip((-5.08,0,5.08),(-40,16,-24)):
        body -= cyl(x,17.4,9,1.94,3.2)
        body -= box(x,20,3.15,3.85,5,4.35)
        g['metal'].append(box(x,19.18,3.42,3.48,3.36,3.72)-box(x,19.64,3.9,2.88,3.64,2.6))
        g['dark'].append(box(x,17.7,3.9,2.88,.24,2.6))
        head = cyl(0,0,9,1.67,1.95)-box(0,0,10.23,.52,3.7,1)
        g['metal'].append(head.rotate((0,0,angle)).translate((x,17.4,0)))
        solder(g,x,17.4)
    g['block'].append(body)


def relay(g):
    g['base'].append(rounded(0,3.45,TOP,15.75,19.3,.74,.38))
    z = 18.475
    cover = Solid.batch_hull([rounded(0,3.45,2.34,15.55,19.22,15.76,.46),
                              rounded(0,3.45,z-.05,14.95,18.62,.05,.52)])
    for x,y,r in [(0,3.45,.82),(6.12,-4.55,.88)]:
        cover -= cyl(x,y,z-.32,r,.4)
    g['case'].append(cover)
    mark(g,'JQC3F-05VDC-C',4.38,4.15,z,1.24,180)
    mark(g,'5V DC',.82,8.21,z,1.08,180)
    mark(g,'10A 250VAC  10A 30VDC',-2.95,3.45,z,.83,180)
    mark(g,'10A 125VAC  10A 28VDC',-5.31,3.45,z,.83,180)
    for x,y in [(-6,10.8),(6,10.8),(0,10.8),(-6,-1.4),(6,-1.4)]:
        solder(g,x,y)


def controls(g):
    for x,name in zip((-2.54,0,2.54),('VCC','GND','IN')):
        header_pin(g,x,-17.35,TOP,up=True)
        mark(g,name,x,-20,TOP,.78,-180)
    for x,color in [(-6.48,'green'),(6.48,'red')]:
        y = -18.18
        g['ink'].append(cyl(x,y,TOP,2.22,.025)-cyl(x,y,TOP,2.04,.05))
        for dy in (-1.27,1.27):
            g['metal'].append(box(x,y+dy,TOP,.45,.45,1.1))
            solder(g,x,y+dy)
        g[color].append(cyl(x,y,2.7,1.87,.85))
        cap = Solid.sphere(1.53,quality=32).translate((x,y,6.12))
        g[color].append(Solid.batch_hull([cyl(x,y,3.55,1.53,2.57),cap]))
    # Three 1 kΩ resistors, the transistor and the striped glass diode.
    for x in (-6.25,1.2,3.65,6.1):
        for y in (-8.38,-11.55):
            g['metal'].append(box(x,y,TOP,1.6,1.38,.38))
        if x>0:
            g['header'].append(box(x,-9.965,TOP+.38,1.39,2.87,.53))
            mark(g,'102',x,-9.965,TOP+.91,.74,180)
        else:
            for y,d,c in [(-11.64,.6,'metal'),(-9.965,2.75,'glass'),(-8.29,.6,'metal'),(-9.2,.46,'header')]:
                g[c].append(cyl(0,0,-d/2,.74 if c=='glass' else .78,d).rotate((90,0,0)).translate((x,y,2.74)))
    for x,y in [(-3.78,-9.14),(-3.78,-10.98),(-1.36,-10.06)]:
        g['metal'].append(box(x,y,TOP,1.19,.65,.48))
    g['header'].append(box(-2.57,-10.06,TOP+.35,1.52,3.1,1.16))
    for x in (-7.92,-.12,2.43,4.88,7.56):
        g['ink'].append(box(x,-9.94,TOP,.16,5.78,.025))
    for x,t in [(-6.38,'ON'),(6.38,'PWR')]:
        g['ink'].append(box(x,-13.98,TOP,3.8,1.93,.025))
        mark(g,t,x,-13.98,TOP+.025,1.07,-90,'edge')


def generate():
    g = defaultdict(list)
    g['pcb'].append(rounded(0,0,0,18,43,TOP,.37))
    g['ink'].append(rounded(0,3.45,TOP,16.53,20.05,.025,.5)-rounded(0,3.45,TOP,16.16,19.68,.04,.32))
    terminals(g)
    relay(g)
    controls(g)
    text, center = export(NAME,g,COLORS)
    assert all(abs(a-b)<1e-5 for a,b in zip(center,(0,0,8.5)))
    (ROOT/(ID+'.obj')).write_text(text,encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='power', facetName='Power', previewRotation=[-1,-10,74],
        spec='43 × 18 × 20 mm · 5 V DC · JQC3F-05VDC-C · SPDT',
        description='Single-channel relay with green and red indicators, a VCC / GND / IN header and three screw terminals. Leave space for wires and screwdriver access. No mounting holes.',
        source=SOURCE, credit='Deck2000 · Original procedural model based on the supplied photo and Paradisetronic dimensions',
        license='Mesh notes', changes='Estimated component locations and solder clearance. Verify trigger polarity and terminal order on your board. The wiring guide covers an unloaded test only.',
        placement=dict(kind='manual'))
    path.write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    generate()
