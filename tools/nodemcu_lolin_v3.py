"""Generate the wide Micro-USB NodeMCU LoLin V3 with a fitted ESP-12F (manifold3d 4.0.0)."""
from collections import defaultdict
import json

from manifold3d import CrossSection
from pcb import ROOT, box, cyl, esp12, export, header_pin, legend, rounded

ID = 'electronics_nodemcu_lolin_v3'
NAME = 'NodeMCU Lolin V3 Module ESP8266 ESP-12F WiFi'
SOURCE = 'https://www.az-delivery.de/products/nodemcu-lolin-v3-modul-mit-esp8266'
TOP, PITCH, SPACING = 1.6, 2.54, 27.94
ROWS = ('A0 G VU S3 S2 S1 SC S0 SK G 3V EN RST G VIN',
        'D0 D1 D2 D3 D4 3V G D5 D6 D7 D8 RX TX G 3V')
PINS = [(name,side*SPACING/2,round((7-i)*PITCH,2))
        for side,row in zip((-1,1),ROWS) for i,name in enumerate(row.split())]
HOLES = [(x,y) for x in (-12.7,12.7) for y in (-25.4,25.4)]
COLORS = dict(pcb='21252e', trace='323947', module='142837', header='151821', gold='eac66a',
              metal='c4cbd2', shield='aab1b5', ink='f2f4ee', chip='151921', ceramic='bb976c',
              mark='424a51', button='434854', led='538cef')


def label(g, text, x, y, z, height, color='ink', back=False):
    letters = defaultdict(list)
    legend(letters, text, 0, 0, 0, height, color)
    for s in letters[color]:
        s = s.rotate((0,0,-90))
        if back:
            s = s.rotate((0,180,0))
        g[color].append(s.translate((x,y,z)))


def usb(g):
    # Recessed Micro-B tongue and five gold contacts. Opening faces -Y.
    outer = CrossSection([(-3,0),(3,0),(3.8,.8),(3.8,2.65),(-3.8,2.65),(-3.8,.8)])
    shell = outer.extrude(5.85)-outer.offset(-.24).extrude(5.38).translate((0,0,.5))
    g['metal'].append(shell.rotate((90,0,0)).translate((0,-23.95,TOP)))
    g['header'].append(box(0,-26.85,TOP+1.35,4.6,4.85,.54))
    for i in range(-2,3):
        g['gold'].append(box(i*.65,-26.9,TOP+1.28,.28,4.65,.07))
        g['metal'].append(box(i*.65,-23.3,TOP,.32,1.3,.25))
    for side in (-1,1):
        g['metal'].append(box(side*4,-26.55,TOP,.75,2.42,.34))


def board():
    g = defaultdict(list)
    pcb = rounded(0,0,0,31,58,TOP,2.25)
    for x,y in HOLES:
        cut = cyl(x,y,-.1,1.5,TOP+.2)
        pcb -= cut
        for z in (-.03,TOP):
            g['metal'].append(cyl(x,y,z,1.86,.03)-cut)
    for name,x,y in PINS:
        pcb -= cyl(x,y,-.1,.5,TOP+.2)
        header_pin(g,x,y,TOP)
        label(g,name,x*.805,y,TOP,.82 if len(name)==3 else 1)
        g['trace'].append(box(x*.77,y,-.014,3.8,.21,.014))
        g['metal'].append(cyl(x*.63,y,-.02,.18,.02))
    g['pcb'].append(pcb)

    # Place the module along +Y, with the printed antenna at the top edge.
    radio = defaultdict(list)
    z = esp12(radio, TOP)
    for color, parts in radio.items():
        g[color].extend(s.rotate((0,0,-90)).translate((-12.5,28.6,0)) for s in parts)
    label(g,'ESP-12F',0,16.68,z,1.5,'mark')
    label(g,'ESP8266',0,13.8,z,1.08,'mark')
    label(g,'WIFI',0,10.48,z,.92,'mark')
    g['led'].append(box(5.73,5.23,TOP+1,.98,.58,.52))
    label(g,'LOLIN V3',0,1.83,TOP,1.04)

    # CH340G, external quartz crystal and voltage regulator.
    g['chip'].append(box(-2.95,-7.12,TOP,4.04,9.98,1.53))
    g['mark'].append(cyl(-4.34,-2.81,TOP+1.53,.28,.022))
    legend(g,'CH340G',-2.95,-7.12,TOP+1.53,1.14,'metal')
    for s in (-1,1):
        for i in range(8):
            g['metal'].append(box(-2.95+s*2.6,-7.12+(i-3.5)*1.27,TOP,1.16,.5,.36))
    g['metal'].append(rounded(-2.95,-15.86,TOP,11.1,4.7,.32,2.15))
    g['shield'].append(rounded(-2.95,-15.86,TOP+.32,10.32,4.04,2.42,1.95))
    label(g,'12M',-2.95,-15.86,TOP+2.74,.89,'mark')
    g['chip'].append(box(6,-6.9,TOP,3.52,6.45,1.76))
    g['metal'].append(box(8.63,-6.9,TOP,1.74,3.52,.38))
    for y in (-9.2,-6.9,-4.6):
        g['metal'].append(box(3.35,y,TOP,1.78,.76,.35))
    legend(g,'1117',6,-6.9,TOP+1.76,.95,'metal')
    for i,(x,y) in enumerate([(-7.96,-3),(-7.96,-5),(-7.96,-9),(6,-1.7),(6,-12.1),
                              (6,-14),(6,-16),(-4,-19.8),(-1,-19.8),(2,-19.8),(5,-19.8)]):
        g['metal'].append(box(x,y,TOP,2.2,1.05,.51))
        g['ceramic' if i%3 else 'chip'].append(box(x,y,TOP+.51,1.34,1.05,.11))
    for x,name in [(-7.62,'RST'),(7.62,'FLASH')]:
        label(g,name,x,-21.62,TOP,.93)
        g['header'].append(box(x,-25.68,TOP,4.55,4.55,1.56))
        g['metal'].append(box(x,-25.68,TOP+1.56,4.44,4.44,.2))
        g['button'].append(cyl(x,-25.68,TOP+1.76,1.33,1.1))
        for dx in (-1.84,1.84):
            for dy in (-1.84,1.84):
                g['chip'].append(cyl(x+dx,-25.68+dy,TOP+1.76,.25,.07))
    usb(g)
    label(g,'NODEMCU',0,5.5,0,2.02,back=True)
    label(g,'LOLIN V3',0,1.94,0,1.32,back=True)
    label(g,'ESP8266',0,-4.45,0,1.31,back=True)
    return g


def generate():
    text, (cx,cy,cz) = export(NAME,board(),COLORS)
    (ROOT/(ID+'.obj')).write_text(text,encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='controllers', facetName='Controllers & Computers',
        spec='58 × 31 mm PCB · 2 × 15 pins · Micro-USB · CH340G',
        description='Wide NodeMCU V3 with ESP-12F Wi-Fi module and two fitted headers on 27.94 mm centers. Keep metal clear of the antenna at the opposite end from the Micro-B connector.',
        source=SOURCE, credit='Deck2000 · Original geometry based on the AZ-Delivery LoLin V3 and the ESP-12F layout',
        license='Mesh notes', previewRotation=[-10,0,0],
        changes='Estimated mounting hole positions and diameters, component placement, connector overhang and header length. Check fit and pin labels on your revision.',
        placement=dict(kind='pcb',bottom=round(-cz,5),diameter=3,fastener='unthreaded',
                       holes=[[round(x-cx,5),round(y-cy,5)] for x,y in HOLES],
                       pins=[dict(name=n,x=round(x-cx,5),y=round(y-cy,5)) for n,x,y in PINS],
                       pitch=PITCH,rowSpacing=SPACING,pinHoleDiameter=1))
    path.write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    generate()
