"""Heltec WiFi LoRa 32 V4.2 (S3R2), component side up, USB-C at −X."""
from collections import defaultdict
import json

from manifold3d import CrossSection, Manifold as Solid, OpType
from pcb import ROOT, box, cyl, export, header_pin, legend, rounded, usb_c

ID = 'electronics_heltec_wifi_lora_32_v4'
NAME = 'Heltec WiFi LoRa 32 V4'
SOURCE = 'https://hackaday.io/project/206424-getting-started-with-the-heltec-wifi-lora-32-v4'
TOP = 1.4
# Viewed with USB on the left. Pin 1 of both headers is the square ground pad.
J3 = 'GND 3V3 3V3 37 46 45 42 41 40 39 38 1 2 3 4 5 6 7'
J2 = 'GND 5V VE VE 44 43 RST 0 36 35 34 33 47 48 26 21 20 19'
COLORS = dict(pcb='232329', edge='918647', metal='c4c6ca', steel='767880', gold='efbd5b',
              ink='f0f0ee', black='0e0e14', header='202029', ceramic='c2a565',
              socket='f3e8c9', button='fff2ac', led='ffbc36', bezel='29292e',
              screen='071022', bright='40f3ff', screw='424248', cable='975520')


def label(g, text, x, y, z, height, color='ink', back=False):
    strokes = defaultdict(list)
    legend(strokes, text, 0, 0, 0, height, color)
    for s in strokes[color]:
        s = s.rotate((0, 0, -90))
        if back:
            s = s.rotate((180, 0, 0))
        g[color].append(s.translate((x, y, z)))


def carrier(g):
    outline = CrossSection([(-25.85,-10.7),(-23.85,-12.7),(22,-12.7),(22,-9.2),
                            (25.85,-5.35),(25.85,5.35),(22,9.2),(22,12.7),
                            (-23.85,12.7),(-25.85,10.7)])
    pins, cutters = [], []
    def pad(name, x, y, square=False):
        pins.append((name,x,y))
        bore = cyl(x,y,-.1,.5,TOP+.2)
        cutters.append(bore)
        for z in (-.03, TOP):
            land = box(x,y,z,1.8,1.8,.03) if square else cyl(x,y,z,.91,.03)
            g['gold'].append(land-bore)
    for y, row in [(11.43,J3),(-11.43,J2)]:
        for i,name in enumerate(row.split()):
            x = -22.54+2.54*i
            pad(name,x,y,i==0)
            header_pin(g,x,y,TOP)
            label(g,name,x,y*.866,-.035,.52,back=True)
    for name,y in zip(['15','16','17','18'],[5.72,3.18,-3.18,-5.72]):
        pad(name,23.36,y)
        label(g,name,24.78,y,-.035,.45,back=True)
    pcb = Solid.batch_boolean([outline.extrude(TOP), *cutters], OpType.Subtract)
    g['edge'].append(pcb.trim_by_plane((0,0,1),.16).trim_by_plane((0,0,-1),-TOP+.16))
    g['pcb'].extend([pcb.trim_by_plane((0,0,-1),-.16),pcb.trim_by_plane((0,0,1),TOP-.16)])
    return pins


def coax(g,x,y,z,back=False):
    def part(color,solid):
        if back:
            solid = solid.rotate((180,0,0))
        g[color].append(solid.translate((x,y,z)))
    part('socket',box(0,0,0,2.77,3.18,.52))
    part('gold',cyl(0,0,.52,1.04,.73)-cyl(0,0,.51,.84,.83))
    part('gold',cyl(0,0,.52,.24,.68))
    for dy in (-1.68,1.68):
        part('metal',box(0,dy,0,1.8,.55,.27))


def controls(g):
    usb_c(g,-27.05,TOP)
    for sign, name in [(1,'PRG'),(-1,'RST')]:
        y = sign*7.8
        g['socket'].append(rounded(-22.54,y,TOP,4.52,3.42,1.54,.46))
        g['metal'].append(rounded(-22.54,y,TOP+1.54,4.46,3.35,.2,.44))
        g['button'].append(rounded(-22.54,y,TOP+1.74,3.12,2.28,.65,1.02))
        label(g,name,-24.86,sign*10.15,TOP,.57)
        for dx in (-2.46,2.46):
            for dy in (-1.22,1.22):
                g['metal'].append(box(-22.54+dx,y+dy,TOP,.88,.52,.25))
    for x,y in [(-16.45,7.36),(-12.72,5.95),(-13.61,-5.68)]:
        g['black'].append(box(x,y,TOP,2.85,1.47,1.02))
        for dx,dy in [(-.95,1),(.95,1),(-.95,-1),(0,-1),(.95,-1)]:
            g['metal'].append(box(x+dx,y+dy,TOP,.38,.77,.32))
    for x,y in [(-18.65,7.6),(-18.65,5.2),(-13.71,8.75),(-13.8,3.78),
                (-17.56,2.37),(-12.95,-8.51),(-15.53,-9.45),(-12.77,-2.61)]:
        g['metal'].append(box(x,y,TOP,1.94,.97,.4))
        g['ceramic'].append(box(x,y,TOP,1.05,.99,.6))
    for i in range(5):
        g['metal'].append(box(-17.05,1.45-i*.7,TOP,1.54,.52,.23))
        g['black'].append(box(-17.05,1.45-i*.7,TOP,.89,.53,.42))
    for i,color in enumerate(['ink','led']):
        g['metal'].append(box(-17.45,-7.2-i*1.41,TOP,2.44,1,.29))
        g[color].append(box(-17.45,-7.2-i*1.41,TOP+.29,1.42,.97,.43))
    g['ink'].append(box(-13.7,0,TOP,3,2.54,.04))
    label(g,'V4',-13.7,0,TOP+.04,1.28,'black')
    coax(g,24.34,0,TOP)


def screen(g):
    # OLED stack, flex and raised polycarbonate protector with side cutouts.
    x,y = 5.3,.28
    g['black'].append(rounded(x,y,3.4,28.7,16.9,.95,.42))
    g['metal'].append(rounded(x,y,4.35,27.28,15.46,.39,.45))
    g['screen'].append(box(x,1.62,4.74,23,12.3,1.21))
    for dx in (-4.2,4.2):
        g['cable'].append(box(x+dx,-7.64,4.3,2.12,1.89,.38))
    body = rounded(x,y,3.38,33.85,18.55,3.38,1.96)
    body -= box(x,1.62,3.3,22,11.38,4)
    body -= box(x,y,3.32,22.94,19,2.43)
    body -= box(x,1.62,4.7,23.1,12.4,1.3)
    body -= box(x,y,3.32,28.89,17.1,1.58)
    for dx in (-14.81,14.81):
        for dy in (-7.16,7.16):
            u,v = x+dx,y+dy
            g['metal'].append(cyl(u,v,TOP,1.91,3.38-TOP))
            g['gold'].append(cyl(u,v,-.07,1.87,.07))
            g['steel'].append(cyl(u,v,-.16,1.41,.09))
            g['black'].append(cyl(u,v,-.2,.96,.04))
            body -= cyl(u,v,6.12,1.91,1)
            head = Solid.batch_hull([cyl(0,0,6.12,1.79,.49),cyl(0,0,6.87,1.49,.07)])
            cross = box(0,0,6.43,2.66,.72,.65)+box(0,0,6.43,.72,2.66,.65)
            angle = 27 if dx*dy>0 else -12
            g['screw'].append((head-cross).rotate((0,0,angle)).translate((u,v,0)))
            g['black'].append(cross.trim_by_plane((0,0,-1),-6.46)
                              .rotate((0,0,angle)).translate((u,v,0)))
    g['bezel'].append(body)
    # Cyan dot-matrix boot lettering. Joined runs keep the OBJ compact.
    glyphs = dict(H=[17,17,17,31,17,17,17], E=[31,16,16,30,16,16,31],
                  L=[16,16,16,16,16,16,31], T=[31,4,4,4,4,4,4], C=[15,16,16,16,16,16,15],
                  A=[14,17,17,31,17,17,17], U=[17,17,17,17,17,17,14], O=[14,17,17,17,17,17,14],
                  M=[17,27,21,21,17,17,17], I=[31,4,4,4,4,4,31], N=[17,25,25,21,19,19,17])
    for text,mid,base,pitch in [('HELTEC',x,2.74,.56),('AUTOMATION',x,-.98,.268)]:
        for i,char in enumerate(text):
            for row,mask in enumerate(glyphs[char]):
                start = None
                for j,bit in enumerate(f'{mask:05b}0'):
                    if bit=='1' and start is None:
                        start = j
                    elif bit=='0' and start is not None:
                        u = mid+((i-(len(text)-1)/2)*6+(j+start-5)/2+(3-row)*.16)*pitch
                        g['bright'].append(box(u,base+(3-row)*pitch,5.95,(j-start)*pitch,pitch*.96,.03))
                        start = None
    label(g,'HELTEC AUTOMATION',6.5,-9.76,TOP,.55)


def underside(g):
    # Side-entry connectors on the rear, with both two-pin ports facing USB.
    for x,y,n in [(-23,4.54,2),(-23,-4.54,2),(14.93,0,8)]:
        width = 1.25*(n-1)+5.24
        case = box(x,y,-3.76,4.3,width,3.76)-box(x-.63,y,-3.32,3.71,width-1.6,2.55)
        g['socket'].append(case)
        for i in range(n):
            v = y+(i-(n-1)/2)*1.25
            g['gold'].append(box(x,v,-2.21,3.68,.37,.38))
            g['metal'].append(box(x+2.4,v,-.37,1.51,.49,.37))
    coax(g,-9.4,3.47,0,True)
    g['black'].append(box(1.31,-4.29,-.94,7,7,.94))
    for i in range(14):
        t = (i-6.5)*.46
        for sign in (-1,1):
            g['metal'].extend([box(1.31+t,-4.29+3.68*sign,-.16,.22,.59,.16),
                               box(1.31+3.68*sign,-4.29+t,-.16,.59,.22,.16)])
    for x,y in [(-17.35,0),(-13.2,5.55),(-14.65,-5.32),(7.22,2.51),(10.44,-4.92)]:
        g['black'].append(box(x,y,-1.03,2.62,2.97,1.03))
        for sign in (-1,1):
            for i in range(3):
                g['metal'].append(box(x+sign*1.56,y+i*.92-.92,-.34,.73,.45,.34))
    for i in range(7):
        x = -5+i*1.52
        g['metal'].append(box(x,.89,-.42,1.03,2.26,.42))
        g['ceramic'].append(box(x,.89,-.62,.96,1.23,.62))
    label(g,'HELTEC V4',1.8,6.21,-.03,1.37,back=True)
    label(g,'ESP32-S3',1.31,-4.29,-.94,.68,'steel',True)


def generate():
    g = defaultdict(list)
    pins = carrier(g)
    controls(g)
    screen(g)
    underside(g)
    text,(cx,cy,cz) = export(NAME,g,COLORS)
    (ROOT / (ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT / 'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='controllers', facetName='Controllers & Computers',
        spec='ESP32-S3R2 · SX1262 · 0.96″ OLED · 51.7 × 25.4 mm PCB',
        description='Programmable Wi-Fi and Bluetooth LE controller with a LoRa transmitter and receiver. V4.2 with 16 MB flash, 2 MB PSRAM, USB-C and rear battery, solar and GNSS sockets. Two 18-pin headers on 2.54 mm pitch.',
        source=SOURCE, credit='Deck2000 · Original geometry based on Heltec V4.2 documentation and supplied photographs',
        previewRotation=[-4,1,62], license='Mesh notes',
        changes='Fitted headers and OLED cover. Connector positions, height, screw details and screen graphic are illustrative. Reserve space for the external LoRa antenna cable.',
        placement=dict(kind='pcb',bottom=round(-cz,5),holes=[],pitch=2.54,rowSpacing=22.86,pinHoleDiameter=1,
                       pins=[dict(name=n,x=round(x-cx,5),y=round(y-cy,5)) for n,x,y in pins]))
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
