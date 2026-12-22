"""Generate the classic Arduino Nano V3.0 with fitted headers (manifold3d 4.0.0)."""
from collections import defaultdict
import json

from manifold3d import CrossSection
from pcb import ROOT, box, cyl, export, header_pin, legend

ID = 'electronics_arduino_nano_v3'
NAME = 'Arduino Nano V3.0'
SOURCE = 'https://docs.arduino.cc/hardware/nano/'
TOP, PITCH = 1.6, 2.54
ROWS = ('D13 3V3 REF A0 A1 A2 A3 A4 A5 A6 A7 5V RST GND VIN',
        'D12 D11 D10 D9 D8 D7 D6 D5 D4 D3 D2 GND RST RX0 TX1')
PINS = [(name, x, round((7-i)*PITCH, 2))
        for x, row in zip((-7.62, 7.62), ROWS) for i, name in enumerate(row.split())]
HOLES = [(x, y) for x in (-7.62, 7.62) for y in (-20.32, 20.32)]
COLORS = dict(pcb='007d84', trace='138f94', ink='f4faf3', metal='c3cdd5', steel='99a9b5',
              chip='242930', header='191e26', gold='efc568', ceramic='c49761',
              amber='ffbc38', green='a5db61', mark='b5bbc0')


def label(g, text, x, y, z, height, angle=0, color='ink'):
    letters = defaultdict(list)
    legend(letters, text, 0, 0, z, height, color)
    g[color].extend(s.rotate((0, 0, angle-90)).translate((x,y,0)) for s in letters[color])


def mini_usb(g):
    # Mini-B mouth at +Y. Folded shell with two latch slots and five contacts.
    profile = CrossSection([(-3.55,0),(3.55,0),(3.9,.38),(3.9,1.28),(3.44,1.78),
                            (3.44,3.8),(-3.44,3.8),(-3.44,1.78),(-3.9,1.28),(-3.9,.38)])
    shell = (profile-profile.offset(-.22)).extrude(9.2).rotate((90,0,0)).translate((0,23.4,TOP))
    for sign in (-1,1):
        shell -= box(sign*1.78,20.36,TOP+3.45,1.1,2.52,.62)
        g['steel'].append(box(sign*1.78,20.22,TOP+3.38,.86,2.23,.19))
        for y in (15.8,20.1):
            g['metal'].append(box(sign*4.06,y,TOP,.98,1.95,.32))
    g['metal'].append(shell)
    g['header'].extend([box(0,15,TOP+.25,6.36,1.55,3.28), box(0,18.86,TOP+1.86,5.55,6.3,.96)])
    for i in range(-2,3):
        g['gold'].append(box(i*.8,18.95,TOP+1.71,.4,6.3,.15))
        g['metal'].append(box(i*.8,13.65,TOP,.39,1.16,.22))


def board():
    g = defaultdict(list)
    pcb = box(0,0,0,18,43.2,TOP)
    for x,y in HOLES:
        pcb -= cyl(x,y,-.1,.9,TOP+.2)
    for name,x,y in PINS:
        pcb -= cyl(x,y,-.1,.5,TOP+.2)
        header_pin(g,x,y,TOP)
        legend(g,name,x*.77,y,TOP,.73 if len(name)==3 else .85,'ink')
        g['trace'].append(box(x*.78,y,-.01,1.95,.21,.01))
    for x in (-PITCH,0,PITCH):
        for y in (-19.71,-17.17):
            pcb -= cyl(x,y,-.1,.5,TOP+.2)
            header_pin(g,x,y,TOP,up=True)
    g['pcb'].append(pcb)
    mini_usb(g)
    # ATmega328P TQFP-32, leads, pin-one mark and top legend.
    def place(s):
        return s.rotate((0,0,45)).translate((0,-.8,0))
    g['chip'].append(place(box(0,0,TOP+.12,7,7,1.04)))
    for angle in range(0,360,90):
        for i in range(8):
            lead = box((i-3.5)*.8,4,TOP,.36,1,.28)
            g['metal'].append(place(lead.rotate((0,0,angle))))
    g['mark'].append(place(cyl(-2.87,2.86,TOP+1.16,.25,.02)))
    label(g,'ATMEGA',-.57,-.23,TOP+1.16,.81,45,'mark')
    label(g,'328P',.51,-1.31,TOP+1.16,.85,45,'mark')
    # Reset switch, resonator, indicators and passives.
    g['metal'].append(box(0,-10.65,TOP,5.82,4.52,1.22))
    g['header'].append(cyl(0,-10.65,TOP+1.22,1.39,.87))
    for x in (-2.32,2.32):
        for y in (-12.3,-9):
            g['chip'].append(cyl(x,y,TOP+1.22,.25,.08))
    g['steel'].append(box(0,-7.16,TOP,3.5,1.48,.8))
    label(g,'NANO',0,-14.53,TOP,1.25)
    for x,name in zip((-3.75,-1.25,1.25,3.75),('L','TX','RX','ON')):
        label(g,name,x,9.04,TOP,.77)
        g['ink'].append(box(x,7.14,TOP,1.11,2,.48))
        g['green' if name=='ON' else 'amber'].append(box(x,7.14,TOP+.48,.86,1.32,.19))
        for y in (5.16,10.72):
            g['metal'].append(box(x,y,TOP,1.89,.9,.42))
            g['chip' if y<7 else 'ceramic'].append(box(x,y,TOP+.42,1.05,.9,.07))
    # USB-to-serial bridge and regulator on the underside.
    g['chip'].append(box(0,8.1,-1.78,5.32,10.2,1.78))
    for side in (-1,1):
        for i in range(14):
            g['metal'].append(box(side*3.23,8.1+(i-6.5)*.65,-.48,1.14,.32,.48))
        for y in (-4,-1.7,.6,15.46,17.35):
            g['metal'].append(box(side*3.35,y,-.53,2.16,1.07,.53))
            g['ceramic'].append(box(side*3.35,y,-.62,1.35,1.07,.09))
    g['chip'].append(box(0,-10,-1.75,6.46,3.52,1.75))
    g['metal'].append(box(0,-12.66,-.41,3.5,1.8,.41))
    for x in (-2.3,0,2.3):
        g['metal'].append(box(x,-7.32,-.41,.84,1.85,.41))
    return g


def generate():
    text, (cx,cy,cz) = export(NAME, board(), COLORS)
    (ROOT/(ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='controllers', facetName='Controllers & Computers',
        spec='45 × 18 mm · ATmega328P · 16 MHz · 5 V',
        description='Classic Nano with Mini-B USB, two 15-pin breadboard headers and a six-pin ICSP header. Allow space below the board for the fitted pins and above for the reset button.',
        source=SOURCE, credit='Deck2000 · Original procedural model based on Arduino Nano A000005 documentation',
        license='Mesh notes', previewRotation=[-10,0,0],
        changes='43.2 mm PCB with 1.8 mm USB overhang. Header lengths, socket details, markings and component placement are approximate. Check clearance on your board.',
        placement=dict(kind='pcb', bottom=round(-cz,5), diameter=1.8, fastener='unthreaded',
                       holes=[[round(x-cx,5),round(y-cy,5)] for x,y in HOLES],
                       pins=[dict(name=n,x=round(x-cx,5),y=round(y-cy,5)) for n,x,y in PINS],
                       pitch=PITCH,rowSpacing=15.24,pinHoleDiameter=1))
    path.write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
