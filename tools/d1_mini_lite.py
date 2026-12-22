"""Generate the headerless D1 Mini Lite ESP8285 reference with manifold3d 4.0.0."""
from collections import defaultdict
import json

from manifold3d import CrossSection, Manifold as Solid, OpType
from d1_mini import BORE, PITCH, ROWS, SPACING
from pcb import ROOT, box, cyl, export, legend, rounded

ID = 'electronics_d1_mini_lite_esp8285'
NAME = 'D1 Mini Lite - ESP8285'
SOURCE = 'https://www.berrybase.de/d1-mini-lite-esp8285-entwicklungsboard'
LENGTH, WIDTH, TOP = 34.2, 25.6, 1.2
PINS = [(name, 7.75+i*PITCH, WIDTH/2+side*SPACING/2)
        for side,row in zip((-1,1),ROWS) for i,name in enumerate(row.split())]
COLORS = dict(pcb='084c94', trace='1565a5', gold='edbd66',
              metal='bcc7d1', ink='ffffff', chip='262732', print='a6a6af',
              socket='181824', plastic='f3eee1', ceramic='bc9264', led='75c6ed')


def carrier(g):
    # Antenna at -X, Micro-B at +X. Round just the two antenna corners.
    body = rounded(17.1,12.8,0,LENGTH,WIDTH,TOP,3.8)+box(29.1,12.8,0,10.2,WIDTH,TOP)
    cuts = [box(31.6,.6,-.1,6.6,2.4,2),cyl(28.3,0,-.1,1.8,2),
            rounded(34.48,13.55,-.1,2.46,9.1,2,.63)]
    for name,x,y in PINS:
        bore = cyl(x,y,-1,BORE/2,TOP+2)
        cuts.append(bore)
        for z in (-.03,TOP):
            g['gold'].append(cyl(x,y,z,.82,.03)-bore)
        y_text = 3.45 if y<12.8 else 22.36
        h = .74 if len(name)==3 else .85
        legend(g,name,x,y_text,TOP,h,'ink')
        rear = defaultdict(list)
        legend(rear,name,0,0,0,h,'ink')
        g['ink'].extend(s.rotate((180,0,0)).translate((x,y_text,0)) for s in rear['ink'])
        g['trace'].append(box(x,6.28 if y<12.8 else 19.32,-.013,.16,3.1,.013))
    g['pcb'].append(Solid.batch_boolean([body,*cuts],OpType.Subtract))
    # Gold meander, feed and shorting stub on the PCB itself.
    path = [(5.15,5.63),(.57,5.63),(.57,9.96),(3.16,9.96),(3.16,12.3),
            (.57,12.3),(.57,14.66),(3.16,14.66),(3.16,17.04),(.57,17.04),
            (.57,19.41),(4.58,19.41)]
    tracks = [box((a+x)/2,(b+y)/2,TOP,abs(a-x)+.52,abs(b-y)+.52,.04)
              for (a,b),(x,y) in zip(path,path[1:])]
    tracks += [box(2.94,7.72,TOP,5.21,.48,.04),box(2.94,5.63,TOP,5.21,.89,.04)]
    g['gold'].append(Solid.batch_boolean(tracks,OpType.Add))
    for x,y in [(5.2,1.37),(32.18,22.26)]:
        g['gold'].append(cyl(x,y,TOP,.47,.03))
    rear = defaultdict(list)
    for name,x,y,h in [('D1 MINI LITE',2.2,0,1.52),('ESP8285   1MB',-1.6,0,1.12)]:
        legend(rear,name,x,y,0,h,'ink')
    g['ink'].extend(s.rotate((0,180,90)).translate((17.4,12.8,0)) for s in rear['ink'])


def usb(g):
    # The five-contact Micro-B port sits in a small notch on the component side.
    section = CrossSection([(-3,0),(3,0),(3.8,.8),(3.8,2.65),(-3.8,2.65),(-3.8,.8)])
    shell = section.extrude(5.85)-section.offset(-.24).extrude(5.5).translate((0,0,.46))
    shell = shell.rotate((90,0,90)).translate((28.31,13.55,TOP))
    for side in (-1,1):
        shell -= rounded(32.03,13.55+side*2.4,TOP+2.25,1.68,.64,.65,.2)
        g['metal'].append(box(31.02,13.55+side*3.94,TOP,2.14,.91,.32))
        for x,dy in [(29.03,2.3),(31.66,3.5)]:
            g['metal'].append(cyl(x,13.55+side*dy,-.38,.49,.38))
    g['metal'].append(shell)
    g['socket'].append(box(28.9,13.55,TOP+.28,.24,6.42,2.1))
    g['socket'].append(box(31.18,13.55,TOP+1.35,4.87,4.6,.54))
    for i in range(-2,3):
        g['gold'].append(box(31.24,13.55+i*.65,TOP+1.28,4.75,.28,.07))
        g['metal'].append(box(27.75,13.55+i*.65,TOP,1.12,.32,.25))
    g['plastic'].append(box(31.1,2.86,TOP,4.69,2.12,1.87))
    g['chip'].append(box(31.1,1.19,TOP+.37,1.82,1.23,1.18))
    for s in (-1,1):
        g['metal'].append(box(31.1+s*1.63,4.35,TOP,1.01,.92,.35))
    legend(g,'LITE',31.18,7.04,TOP,.81,'ink')
    legend(g,'1MB',32.75,7.04,TOP,.84,'ink')


def electronics(g):
    # QFN-32 with internal flash, 26 MHz crystal and CH340 serial bridge.
    def place(s):
        return s.rotate((0,0,-45)).translate((12.92,11.42,TOP))
    for i in range(8):
        for side in (-1,1):
            t = (i-3.5)*.5
            g['metal'].append(place(box(t,side*2.56,0,.25,.48,.14)))
            g['metal'].append(place(box(side*2.56,t,0,.48,.25,.14)))
            g['metal'].append(box(22.47+side*2.62,15.78+(i-3.5)*1.27,TOP,1.55,.47,.39))
    g['chip'].append(place(rounded(0,0,.14,5,5,.85,.13)))
    g['print'].append(place(cyl(-1.88,-1.88,.99,.21,.03)))
    letters = defaultdict(list)
    for name,x in [('ESP',-.66),('8285',.67)]:
        legend(letters,name,x,0,.99,.84,'print')
    g['print'].extend(place(s) for s in letters['print'])
    g['metal'].append(rounded(0,0,TOP,2.7,3.35,.86,.27).rotate((0,0,-45)).translate((9.12,17.23,0)))
    g['chip'].append(rounded(22.47,15.78,TOP+.21,3.94,9.92,1.4,.22))
    legend(g,'CH340',22.47,15.78,TOP+1.61,1.02,'print')
    for x,y in [(22.62,6.31),(17.16,15.92),(29.03,21.13)]:
        g['chip'].append(box(x,y,TOP,1.61,2.74,1.1))
        for side in (-1,1):
            for i in (-1,0,1):
                g['metal'].append(box(x+side*1.13,y+i*.92,TOP,.66,.42,.3))
    for i,(x,y) in enumerate([(7.2,10.96),(8.44,10.96),(7.7,13.45),(12.48,5.62),
                              (10.91,5.62),(9.51,5.62),(15.26,18.55),(15.26,19.94),
                              (17.91,7.32),(19.19,5.68),(19.62,11.71),(21.83,9.08),
                              (23.17,9.08),(25.42,6.31),(28.57,6.2),(28.57,8.35)]):
        g['ceramic' if i%3 else 'chip'].append(box(x,y,TOP,.72,.92,.52))
        for s in (-1,1):
            g['metal'].append(box(x,y+s*.63,TOP,.72,.34,.55))
    g['led'].append(box(19.72,9.22,TOP,1.03,1.8,.67))
    for i in range(4):
        for side in (-1,1):
            g['trace'].append(box(12.1+i*.56,11.42+side*5.36,TOP,.17,4.84,.016))


def generate():
    g = defaultdict(list)
    carrier(g)
    usb(g)
    electronics(g)
    text,(cx,cy,cz) = export(NAME,g,COLORS)
    (ROOT/(ID+'.obj')).write_text(text,encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='controllers', facetName='Controllers & Computers',
        spec='34.2 × 25.6 mm · Micro-USB · 1 MB flash · D1MINI-LITE',
        description='ESP8285 Wi-Fi controller with an onboard PCB antenna, CH340 USB bridge and Micro-B socket. Two bare rows of eight pads on 2.54 mm pitch, 22.86 mm apart. Leave the antenna and side reset button clear.',
        credit='Deck2000 · Original procedural model based on the BerryBase listing and WEMOS D1 mini Lite v1.0.0 reference',
        source=SOURCE, license='Mesh notes', previewRotation=[-5,-14,-44],
        changes='Loose headers omitted. Estimated port position, package heights, pad offsets and board cutouts. Verify fit on your revision.',
        placement=dict(kind='pcb',bottom=round(-cz,5),holes=[],pins=[
            dict(name=label,x=round(x-cx,5),y=round(y-cy,5)) for label,x,y in PINS
        ],pitch=PITCH,rowSpacing=SPACING,pinHoleDiameter=BORE))
    path.write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    generate()
