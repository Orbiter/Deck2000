"""Generate Seeed Studio's monochrome Grove 16x2 LCD, SKU 104020111 (manifold3d 4.0.0)."""
from collections import defaultdict
import json

from manifold3d import Manifold as Solid
from pcb import ROOT, box, cyl, export, legend, rounded

ID = 'display_grove_lcd_16x2_white_blue'
NAME = 'Grove - 16x2 LCD (White on Blue)'
SOURCE = 'https://www.seeedstudio.com/Grove-16x2-LCD-White-on-Blue.html'
TOP = 1.6
HOLES = [(x,y) for y in (-18,18) for x in (-38,38)]
COLORS = dict(pcb='095a9e', pad='e3ac43', tin='bcc9d0', ink='f7f9ef', dark='141b24',
              frame='242d37', lip='394452', glass='153197', cell='1942bb',
              lit='f4ffff', socket='e7e7db', ceramic='c5a372', trace='124c81')

# Five-bit rows of the lit dots in the two example lines.
FONT = {
    'D':(30,17,17,17,17,17,30), 'E':(31,16,16,30,16,16,31),
    'C':(14,17,16,16,16,17,14), 'K':(17,18,20,24,20,18,17),
    '2':(14,17,1,2,4,8,31), '0':(14,17,19,21,25,17,14),
    'G':(14,17,16,23,17,17,14), 'R':(30,17,17,30,20,18,17),
    'O':(14,17,17,17,17,17,14), 'V':(17,17,17,17,17,10,4),
    'L':(16,16,16,16,16,16,31), '1':(4,12,4,4,4,4,14),
    '6':(6,8,16,30,17,17,14), 'x':(0,0,17,10,4,10,17), ' ':(0,)*7
}


def label(g, text, x, y, height, back=False):
    strokes = defaultdict(list)
    legend(strokes,text,0,0,0,height,'ink')
    for s in strokes['ink']:
        s = s.rotate((0,0,-90))
        if back:
            s = s.rotate((0,180,0))
        g['ink'].append(s.translate((x,y,0 if back else TOP)))


def display(g):
    # Stepped, folded bezel and inset 64.5 × 14.5 viewing area.
    x,y = -2.1,3.59
    g['dark'].append(rounded(x,y,TOP,71,24,6.52,.62))
    g['glass'].append(rounded(x,y,8.12,66,16,.22,.35))
    opening = rounded(x,y,8,64.5,14.5,2,.34)
    g['frame'].append(rounded(x,y,8.12,70.8,23.8,.61,.58)-opening)
    g['lip'].append(rounded(x,y,8.73,65.4,15.4,.17,.48)-opening)
    for dx in (-29,0,29):
        for sign in (-1,1):
            g['frame'].append(box(x+dx,y+sign*11.99,TOP,3.6,.33,6.9))
            g['tin'].append(box(x+dx,y+sign*10.54,-.48,3.6,3.1,.48))
    for row,text in enumerate(['DECK2000','GROVE LCD 16x2']):
        for col,char in enumerate(text.center(16)):
            cx,cy = x+(col-7.5)*3.65,y+(.5-row)*5.05
            g['cell'].append(box(cx,cy,8.34,2.95,4.35,.025))
            for j,bits in enumerate(FONT[char]):
                for i in range(5):
                    if bits & (16 >> i):
                        g['lit'].append(box(cx+(i-2)*.6,cy+(3-j)*.55,8.365,.55,.5,.04))


def grove(g):
    # Keyed, four-contact socket opening toward the lower edge of the board.
    x,y = -16,-15.25
    body = rounded(x,y,TOP,10.2,9.5,5,.35)
    body -= box(x,y-.8,TOP+.66,8.94,9.7,3.68)
    body -= box(x,y-2.53,TOP+4,3.6,4.86,1.3)
    for side in (-1,1):
        body -= box(x+side*3.13,y-1.42,TOP+4,.65,6.9,1.3)
    g['socket'].append(body)
    for dx in (-3,-1,1,3):
        g['pad'].append(box(x+dx,y+.74,TOP+2.03,.54,6.57,.54))
        g['tin'].append(cyl(x+dx,y+3.45,-1.23,.33,1.23))
        g['tin'].append(cyl(x+dx,y+3.45,-.58,.72,.58))
    label(g,'J1',-23.4,-12,1.08)
    for i,name in enumerate(('GND','VCC','SDA','SCL')):
        label(g,name,-8.25,-11.65-i*2.02,.96)


def board():
    g = defaultdict(list)
    pcb = rounded(0,0,0,80,40,TOP,.65)
    for x,y in HOLES:
        bore = cyl(x,y,-.1,1.25,TOP+.2)
        pcb -= bore
        for z in (-.03,TOP):
            g['pad'].append(cyl(x,y,z,1.75,.03)-bore)
    g['pcb'].append(pcb)
    display(g)
    grove(g)
    label(g,'GROVE - 16X2 LCD',15,-12.84,1.72)
    label(g,'WHITE ON BLUE',15,-16.3,1.14)
    # Backlight tabs, epoxy-covered controllers and rear passives.
    for y in (1,6):
        g['tin'].append(cyl(36.75,y,TOP,1.17,.23))
        g['tin'].append(box(35.05,y,TOP+.23,3.3,.97,.45))
    for x in (-17,17):
        g['dark'].append(Solid.sphere(1,quality=32).scale((5.95,5.95,1.54)).translate((x,4,0))
                         -box(x,4,0,15,15,3))
        for i in range(9):
            g['trace'].append(box(x+(i-4)*1.13,11.8,-.012,.22,6.67,.012))
    for i,x in enumerate((-31,-26,-5,0,5,26,31)):
        for y in (-1,3,7):
            g['tin'].append(box(x,y,-.54,2.2,1.06,.54))
            g['ceramic' if (i+y)%3 else 'dark'].append(box(x,y,-.63,1.34,1.06,.09))
    label(g,'GROVE 16X2 LCD',12,-12.95,1.52,back=True)
    label(g,'104020111',12,-16.34,1.07,back=True)
    return g


def generate():
    text, (cx,cy,cz) = export(NAME,board(),COLORS)
    assert abs(cx)+abs(cy) < 1e-6
    (ROOT/(ID+'.obj')).write_text(text,encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='displays', facetName='Displays', previewRotation=[17,5,16],
        spec='80 × 40 mm PCB · 16 × 2 characters · I²C 0x3E · 104020111',
        description='Seeed Studio character LCD with white dots on a blue backlight. Allow room at the lower edge for a keyed Grove cable. The visible window is 64.5 × 14.5 mm.',
        source=SOURCE, credit='Deck2000 · Original procedural model based on the Seeed Studio Grove 16×2 LCD series',
        license='Mesh notes', changes='Illustrative text, socket, rear components and bezel. Check the estimated hole centers on your revision. Allow up to 13.5 mm module depth plus cable clearance.',
        placement=dict(kind='pcb',bottom=round(-cz,5),holes=HOLES,diameter=2.5,fastener='unthreaded'))
    path.write_text(json.dumps(entries,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    generate()
