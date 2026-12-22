"""Generate the standalone ESP-12E module in millimeters using manifold3d."""
from collections import defaultdict
import json

from manifold3d import Manifold as Solid, OpType
from pcb import ROOT, box, cyl, export, legend, rounded

ID = 'electronics_esp12e_esp8266'
NAME = 'ESP-12E - ESP8266 WiFi Serial Module'
SOURCE = 'https://www.berrybase.de/en/detail/019234a3c10d704bbe636b8f7ac099e8'
LEFT = ['RST','ADC','EN','16','14','12','13','VCC']
RIGHT = ['TXD','RXD','5','4','0','2','15','GND']
FLASH = ['CS0','MISO','9','10','MOSI','CLK']
COLORS = dict(pcb='1e2021', mask='303536', gold='efce79', plating='b58b41',
              metal='c4c4b8', lid='dfdecc', mark='786f58', ink='efefdf',
              tin='abb0aa', lens='fff9da', led='8bc2e2')
TOP = .94


def label(g,text,x,y,h,z=0,color='ink',rotation=-90):
    chars = defaultdict(list)
    legend(chars,text,0,0,z,h,color)
    g[color].extend(s.rotate((0,0,rotation)).translate((x,y,0)) for s in chars[color])


def carrier(g):
    pcb = rounded(0,0,.03,16,24,TOP-.03,.21)
    # Each edge pad has a plated half-hole and an inboard via. Rotate a
    # single pad about its outer edge so the solder face stays below the PCB.
    holes = cyl(0,0,-.1,.34,1.3)+cyl(.96,0,-.1,.28,1.3)
    barrel = cyl(0,0,.03,.398,TOP-.03)+cyl(.96,0,.03,.34,TOP-.03)
    foil = box(.83,0,0,1.66,.97,.03)-holes
    barrel = (barrel ^ box(1,0,0,2,1.2,1))-holes
    pads = [(x,4-i*2,angle) for x,angle in [(-8,0),(8,180)] for i in range(8)]
    pads += [(-5+i*2,-12,90) for i in range(6)]
    for x,y,angle in pads:
        def place(piece,z=0):
            return piece.rotate((0,0,angle)).translate((x,y,z))
        pcb -= place(holes)
        g['plating'].append(place(barrel))
        g['gold'].extend([place(foil),place(foil,TOP)])
    g['pcb'].append(pcb)
    # Solder-side legends in the top view's physical pad order, mirrored for reading.
    back = defaultdict(list)
    for x,names in [(5.11,LEFT),(-5.11,RIGHT)]:
        for i,name in enumerate(names):
            label(back,name,x if i<7 else x*1.065,4-i*2,.59)
    for i,name in enumerate(FLASH):
        label(back,name,(5-2*i)*.77,-9.03,.49,rotation=0)
    label(back,'ESP-12E',0,1.05,1)
    label(back,'ESP8266',0,-.54,.8)
    for s in back['ink']:
        g['ink'].append(s.rotate((0,180,0)).translate((0,0,.03)))
    for x in (-3.46,3.46):
        g['mask'].append(box(x,-2,.013,.16,10,.017))
    for x in (-3,-1,1,3):
        g['mask'].append(cyl(x,-5.8,.012,.27,.018))


def antenna(g):
    path = [(-5.65,5),(-5.65,11.02),(-4.4,11.02),(-4.4,7.15),(-3.1,7.15),
            (-3.1,11.02),(-1.79,11.02),(-1.79,7.15),(-.48,7.15),(-.48,11.02),
            (.83,11.02),(.83,7.15),(2.14,7.15),(2.14,11.02),(6.44,11.02)]
    runs = [Solid.batch_hull([cyl(x,y,TOP,.325,.035),cyl(u,v,TOP,.325,.035)])
            for (x,y),(u,v) in zip(path,path[1:])]
    runs.append(rounded(-1.38,6.17,TOP,9.12,.64,.035,.28))
    g['gold'].append(Solid.batch_boolean(runs,OpType.Add))
    g['pcb'].append(cyl(2.94,6.17,TOP+.035,.12,.018))
    # Status LED alongside the feed.
    g['ink'].append(box(5.23,5.84,TOP,2.52,1.44,.02)-box(5.23,5.84,TOP,2.26,1.19,.04))
    for x in (4.48,5.98):
        g['tin'].append(box(x,5.84,TOP,.61,.92,.28))
    g['lens'].append(box(5.23,5.84,TOP+.1,1.19,.86,.48))
    g['led'].append(box(5.23,5.84,TOP+.58,.46,.64,.03))
    g['ink'].append(cyl(7.28,11.26,TOP,.16,.021))


def shield(g):
    y = -2.72
    g['tin'].append(rounded(0,y,TOP,12.41,15.46,.13,.23))
    g['metal'].append(rounded(0,y,TOP+.13,12.06,15.08,1.73,.26))
    for sign in (-1,1):
        for i in range(7):
            g['gold'].append(box(sign*6.08,3.24-2*i,TOP+.13,.34,.92,.16))
            g['tin'].append(box(sign*6.04,3.24-2*i,TOP+1.49,.18,1.27,.28))
    g['lid'].append(Solid.batch_hull([rounded(0,y,2.80,12.1,15.18,.025,.27),
                                     rounded(0,y,2.94,11.86,14.95,.035,.28)]))
    z = 2.975
    g['mark'].append(cyl(-3.42,2.54,z,1.68,.025)-cyl(-3.42,2.54,z,1.56,.04))
    label(g,'AI',-3.42,2.54,1.17,z,'mark')
    frame = rounded(1.95,2.54,z,6.01,2.92,.025,1.12)
    g['mark'].append(frame-rounded(1.95,2.54,z,5.76,2.67,.04,1))
    label(g,'WIFI',1.95,2.54,1.10,z,'mark')
    label(g,'ESP8266MOD',0,-.41,.94,z,'mark')
    label(g,'ESP-12E',0,-2.36,1.15,z,'mark')
    label(g,'AI-THINKER',0,-4.31,.79,z,'mark')
    g['mark'].append(box(0,-5.49,z,9.47,.1,.025))
    label(g,'ISM 2400 MHZ',0,-6.79,.72,z,'mark')
    g['mark'].append(cyl(-1.8,-8.76,z,.095,.025))
    label(g,'802 11 B G N',0,-8.46,.72,z,'mark')


def generate():
    g = defaultdict(list)
    carrier(g)
    antenna(g)
    shield(g)
    text,_ = export(NAME,g,COLORS)
    (ROOT/(ID+'.obj')).write_text(text,encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='controllers', facetName='Controllers & Computers',
        spec='ESP8266EX · 3.3 V · 22 pads · 2 mm pitch · 16 × 24 × 3 mm',
        description='Bare Ai-Thinker ESP-12E Wi-Fi module with a PCB antenna and castellated contacts. Solder it onto a suitable carrier. Keep copper and metal away from the antenna.',
        previewRotation=[15,0,36], source=SOURCE,
        credit='Deck2000 · Original procedural model based on the supplied photo and Ai-Thinker ESP-12E datasheet',
        license='Mesh notes',changes='Uses the Ai-Thinker 16 × 24 mm footprint. BerryBase lists 17 × 12 mm. Shield, pad and antenna details are approximate. Verify the footprint on your revision.',
        placement=dict(kind='manual'))
    path.write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    generate()
