"""Rebuild the MP3-TF-16P layout helper with manifold3d 4.0.0."""
from collections import defaultdict
import json

from manifold3d import CrossSection, JoinType, Manifold as Solid

from pcb import ROOT, box, cyl, export, legend

ID = 'electronics_mp3_tf_16p'
NAME = 'MP3-TF-16P · MP3 player'
SOURCE = 'https://make.net.za/wp-content/datasheets/MP3-TF-16P.pdf'
COLORS = dict(board='126c50', copper='0c5440', gold='efbd55', tin='aec0cd', ink='f5f8e9',
              plastic='222932', dark='111823', ceramic='c79964', steel='bfccd5',
              edge='e2e8e9', led='62b7ed')
TOP = 1.6
PITCH = 2.54
ROW = 9  # Drawing on page 13, nominal 18 mm between pin rows.


def rounded(w, d, r, z, h):
    return CrossSection.square((w-2*r, d-2*r), center=True).offset(r, quality=24).extrude(h).translate((0,0,z))


def board():
    parts = defaultdict(list)
    # Card opening faces -Y. Pin 1 is at the upper left viewed from +Z.
    pcb = rounded(20.5, 20.5, .35, 0, TOP) - cyl(0, 10.25, -1, 1, 4)
    for sign in (-1, 1):
        x = sign*ROW
        for i in range(8):
            y = (3.5-i)*PITCH
            bore = cyl(x,y,-1,.51,4)
            pcb -= bore
            pad = box(x,y,TOP,1.8,1.8,.05) if sign == -1 and i == 0 else cyl(x,y,TOP,.92,.05)
            parts['gold'].append(pad-bore)
            # Moulded header with clipped corners, solder fillet and tapered pin tip.
            stripe = CrossSection.square((2.44,2.54),center=True)
            block = stripe.offset(-.35, join_type=JoinType.Square).offset(.35, join_type=JoinType.Square)
            parts['plastic'].append(block.extrude(2.5).translate((x,y,-2.5))-box(x,y,-3,.64,.64,4))
            shaft = box(x,y,-8.15,.64,.64,TOP+8.9)
            tip = box(x,y,-8.5,.34,.34,.05)
            parts['gold'].append(Solid.batch_hull([shaft,tip]))
            solder = Solid.cylinder(.48,.8,.44,quality=24).translate((x,y,TOP+.05))
            parts['tin'].append(solder-box(x,y,TOP,.64,.64,1))
            parts['copper'].append(box(sign*7.7,y,TOP, .7,.16,.02))
    parts['board'].append(pcb)
    parts['ink'].append(CrossSection([(-7.9,8.89),(-7.05,8.4),(-7.05,9.38)]).extrude(.025).translate((0,0,TOP)))
    title = defaultdict(list)
    legend(title,'MP3-TF-16P',0,0,0,.92,'ink')
    parts['ink'].extend(letter.rotate((0,0,-90)).translate((0,8.3,TOP)) for letter in title['ink'])

    # Empty microSD receptacle, with a folded steel shell and exposed contacts.
    parts['dark'].append(box(0,-2.25,TOP,13.4,15.8,.42))
    for sign in (-1,1):
        parts['plastic'].append(box(sign*6.18,-2.25,TOP+.42,1.04,15.8,1.28))
        parts['steel'].append(box(sign*6.81,-2.25,TOP,.22,15.8,1.7))
        for y in (-8.4,3.8):
            parts['tin'].append(box(sign*7.22,y,TOP,.6,1.65,.23))
    parts['plastic'].append(box(0,4.92,TOP+.42,11.32,1.46,1.28))
    for i in range(8):
        x = (i-3.5)*1.1
        parts['gold'].append(box(x,1.7,TOP+.42,.56,4.9,.18))
        parts['tin'].append(box(x,6.17,TOP,.56,1.04,.22))
    z = TOP+1.7
    shield = rounded(13.84,15.8,.32,z,.24).translate((0,-2.25,0))
    shield -= cyl(0,-11,z-.1,2.5,.5)
    for sign in (-1,1):
        for y in (-7.9,3.92):
            shield -= rounded(1.05,1.85,.22,z-.1,.5).translate((sign*5.96,y,0))
        # Stamped spring tongues and two longitudinal stiffening ribs.
        x = sign*2.9
        shield -= rounded(1.95,5.6,.33,z-.1,.5).translate((x,-1.3,0))
        shield += box(x,-.95,z,1.43,5.1,.24)
        parts['edge'].append(rounded(.42,6.8,.19,z+.24,.085).translate((sign*4.68,-2.12,0)))
        parts['edge'].append(box(sign*4.62,-10.1,z+.24,3.8,.18,.11))
    parts['steel'].append(shield)
    parts['plastic'].append(box(5.95,8.3,TOP,1.72,.92,.35))
    parts['led'].append(box(5.95,8.3,TOP+.35,1.02,.92,.32))

    # Underside decoder, amplifier and passives are indicative of the layout.
    for x,y,n,pitch in [(-3,.5,8,1.05),(3.8,2.5,4,1.27)]:
        parts['plastic'].append(box(x,y,-1.48,3.85,n*pitch,1.38))
        parts['tin'].append(cyl(x-1.22,y+n*pitch/2-.65,-1.5,.23,.02))
        for side in (-1,1):
            for i in range(n):
                yy = y+(i-(n-1)/2)*pitch
                parts['tin'].append(box(x+side*2.43,yy,-.51,1.01,.4,.51))
    for row,y in enumerate((-8.3,-6.1,7.4)):
        for i,x in enumerate((-5.7,-2.85,0,2.85,5.7)):
            parts['ceramic' if (row+i)%3 else 'dark'].append(box(x,y,-.6,1.12,.86,.6))
            for s in (-1,1):
                parts['tin'].append(box(x+s*.73,y,-.61,.34,.88,.61))
    return parts


def generate():
    text, _ = export(NAME, board(), COLORS)
    (ROOT/(ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text())
    item = dict(
        name=NAME, facet='emitter', facetName='Emitter', spec='20.5 × 20.5 mm PCB · 16 pins · 2.54 mm pitch',
        description='MicroSD audio player with UART control, stereo DAC outputs and a mono speaker amplifier. '
                    'Leave clearance at the front for card insertion and underneath for the two header rows.',
        source=SOURCE, credit='Deck2000 · Original procedural model based on the MP3-TF-16P datasheet, pages 3 and 13',
        license='Mesh notes', previewRotation=[-11,0,0],
        changes='Nominal 18 mm between rows. PCB thickness, component details and fitted header height are estimates. '
                'Check dimensions on your board. Card and speaker are separate.',
        placement=dict(kind='manual'))
    entries[ID] = item
    path.write_text(json.dumps(entries, ensure_ascii=False, indent=2)+'\n')


if __name__ == '__main__':
    generate()
