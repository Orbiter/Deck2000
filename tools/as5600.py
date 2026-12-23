"""AS5600 magnetic angle sensor on the white V371 breakout (manifold3d)."""
from collections import defaultdict
import json

from manifold3d import Manifold as Solid
from pcb import ROOT, box, cyl, export, legend, rounded

ID = 'electronics_as5600'
NAME = 'AS5600 · Magnetic angle sensor'
ARM = 'mount_as5600_040_029_053'
CAP = 'mount_magnet_d6_020_020_05'
TOP = 1.6
HOLES = [(x, y) for x in (-8.5, 8.5) for y in (-8.5, 8.5)]
COLORS = dict(mask='d9eaf2', core='c5c0a6', ink='152c48', tin='c4cbd0',
              chip='23252b', ceramic='cca464', dark='8e6750', mark='adb4b6')


def label(g, text, x, y, size, z=TOP+.01, color='ink'):
    strokes = defaultdict(list)
    legend(strokes, text, 0, 0, z, size, color)
    g[color].extend(s.rotate((0,0,-90)).translate((x,y,0)) for s in strokes[color])


def passive(g, x, y, ref, code=None):
    label(g, ref, x, y+(2.65 if y>0 else -2.65), .8)
    g['ink'].append(box(x,y,TOP,1.68,4.04,.02)-box(x,y,TOP-.1,1.48,3.84,.2))
    for sign in (-1,1):
        g['tin'].append(rounded(x,y+sign*1.28,TOP,1.34,1.12,.1,.12))
        g['tin'].append(box(x,y+sign*.99,TOP+.1,1.27,.5,.6))
    body = 'chip' if code else ('ceramic' if ref=='C1' else 'dark')
    g[body].append(box(x,y,TOP+.1,1.24,1.48,.59))
    if code:
        legend(g,code,x,y,TOP+.69,.45,'mask')


def generate():
    g = defaultdict(list)
    pins = []
    board = rounded(0,0,0,23,23,TOP,2.65)
    for x,y in HOLES:
        board -= cyl(x,y,-.1,1.85,TOP+.2)

    # The square pads identify the first pin in each unpopulated row.
    for x, names in [(-6.35,['VCC','OUT','GND']), (6.35,['DIR','SCL','SDA','GPO'])]:
        height = len(names)*2.54
        outline = box(x,0,TOP,2.8,height+.2,.035)-box(x,0,TOP-.1,2.4,height-.2,.2)
        g['ink'].extend([outline,box(x,height/2-2.54,TOP,2.4,.18,.035)])
        for i,name in enumerate(names):
            y = round((len(names)/2-.5-i)*2.54,2)
            pins.append(dict(name=name,x=x,y=y))
            board -= cyl(x,y,-.1,.57,TOP+.2)
            bore = cyl(x,y,-.1,.52,TOP+.2)
            g['tin'].append(cyl(x,y,0,.57,TOP)-bore)
            for z in (-.035,TOP):
                pad = cyl(x,y,z,.91,.035) if i else box(x,y,z,1.82,1.82,.035)
                g['tin'].append(pad-bore)
            label(g,name,9.56 if x>0 else -9.56,y,1.04)
    for z in (0, TOP-.06):
        g['mask'].append(board ^ box(0,0,z,24,24,.06))
    g['core'].append(board ^ box(0,0,.06,24,24,TOP-.12))
    for i,ref in enumerate(['C1','C2','R1']):
        passive(g,(i-1)*3.2,6.65,ref,'0' if i==2 else None)
    for i,ref in enumerate(['R3','R2','R4']):
        passive(g,(i-1)*3.2,-6.65,ref,['103','103','102'][i])
    label(g,'V371',-6.55,-4.75,.66)

    # Center the SOIC-8 on the mechanical axis. Pin 1 faces the VCC pad.
    body = Solid.batch_hull([rounded(0,0,TOP+.12,3.7,4.68,.08,.15),
                             rounded(0,0,TOP+.77,3.9,4.9,.2,.12),
                             rounded(0,0,TOP+1.65,3.62,4.62,.04,.16)])
    g['chip'].append(body-cyl(-1.16,1.64,TOP+1.6,.25,.2))
    g['ink'].append(cyl(-2.4,2.84,TOP,.21,.02))
    for sign in (-1,1):
        for i in range(4):
            y=(1.5-i)*1.27
            g['tin'].append(rounded(sign*2.85,y,TOP,1.33,.68,.12,.23))
            g['tin'].append(box(sign*2.77,y,TOP+.12,.74,.41,.18))
            g['tin'].append(box(sign*2.49,y,TOP+.3,.18,.41,.46))
            g['tin'].append(box(sign*2.24,y,TOP+.76,.68,.41,.18))
    legend(g,'AS5600',-.36,0,TOP+1.69,.66,'mark')
    legend(g,'AMS',.64,0,TOP+1.69,.55,'mark')
    text, (_,_,cz) = export(NAME,g,COLORS)
    (ROOT/(ID+'.obj')).write_text(text,encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facetName='Sensors', pairedWith='motor_rds3218',
        spec='12-bit · 360° · I²C 0x36 · 23 × 23 mm',
        description='The RDS3218 joint requires a DIAMETRICALLY magnetized Ø6 × 2.5 mm neodymium disc. The poles must lie across the diameter. An axially magnetized disc will not work. Read the absolute angle over I²C, analog or PWM.',
        previewRotation=[-12,0,32], source='https://mechanics.ju.se/Mechatronics/I2CSensors.html',
        credit='Deck2000 · Original V371 layout based on the supplied board photo',
        license='Mesh notes', changes='17 × 17 mm mounting pattern. Verify bore diameter, pad offsets and component heights on your board. Magnet and headers omitted.',
        placement=dict(kind='pcb',bottom=round(-cz,5),diameter=3.7,fastener='unthreaded',
                       holes=HOLES,pins=pins,pitch=2.54,pinHoleDiameter=1.04,
                       mount=ARM,seat=[0,0,round(-cz,5)],mountSeat=[0,-5.9,13.5],mountTilt=-90,
                       label='Fixed sensor arm',relatedParts={CAP:'Rotating magnet cap'},mountModel='rds3218'))
    entries['motor_rds3218']['pairedWith'] = ID
    path.write_text(json.dumps(dict(sorted(entries.items())),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    generate()
