"""Compact DIP-selected USB-C PD sink. Dimensions in mm, USB opening at −X."""
from collections import defaultdict
import json

from manifold3d import Manifold as Solid

from pcb import ROOT, box, cyl, export, legend, rounded, usb_c

ID = 'electronics_usb_c_pd_trigger_dip'
NAME = 'USB-C PD Trigger · 100 W · 3-switch DIP'
SOURCE = 'https://www.amazon.de/dp/B0GZ2WSLRZ'
TOP = 1.4
COLORS = dict(pcb='27926f', edge='58bc91', trace='19795a', terminal='329869',
              bevel='3aaf7c', cavity='0a3b30', metal='cdd1cd', steel='8a9498',
              black='191f2a', gold='edbd57', red='cd2642', face='ed3a54',
              slider='fff9ed', ink='fff1de', ceramic='be8855')


def selector(g):
    x = -.96
    g['red'].append(rounded(x,0,TOP,9.52,9.36,4.35,.32))
    cover = rounded(x,0,TOP+4.35,9.52,9.36,1.12,.32)
    # Molded indexing channel and three separate recessed slide tracks.
    cover -= box(x,1.75,TOP+5.25,10,.34,.38)
    for i in range(3):
        at = x+(i-1)*2.54
        cover -= rounded(at,0,TOP+4.27,1.91,3.13,1.36,.2)
        g['red'].append(rounded(at,0,TOP+4.35,1.82,3.04,1.01,.18))
        g['slider'].append(rounded(at,.52,TOP+5.36,1.45,1.57,1.43,.5))
        letters = defaultdict(list)
        legend(letters,str(i+1),0,0,TOP+5.47,.94,'ink')
        g['ink'].extend(s.rotate((0,0,-90)).translate((at,-2.61,0)) for s in letters['ink'])
        for side in (-1,1):
            y = side*3.81
            g['steel'].append(box(at,y,-2.2,.51,.28,2.2))
            g['metal'].append(Solid.cylinder(.58,.36,.83,quality=24).translate((at,y,-.58)))
    g['face'].append(cover)


def terminal(g):
    x = 8.86
    body = rounded(x,0,TOP,8.95,9.52,7.88,.37)
    # The upper housing tapers towards the screw wells. Cut the screwdriver
    # access and insulated wire entries into the housing before adding clamps.
    crown = Solid.batch_hull([rounded(x,0,TOP+7.86,8.95,9.52,.04,.37),
                              rounded(x+.46,0,12.95,6.3,9.18,.05,.52)])
    for side in (-1,1):
        y = side*2.35
        body -= rounded(4.44,side*4.78,TOP-.1,1.82,.95,8.1,.19)
        well = rounded(9.32,y,8.32,3.28,3.29,5,.55)
        crown -= well
        body -= well
        slit = rounded(5.41,y,9.86,2.5,.85,2.56,.22)
        crown -= slit
        g['cavity'].append(rounded(6.48,y,9.86,.24,.85,2.56,.12))
        screw = cyl(9.32,y,8.32,1.47,1.78)
        slot = box(0,0,9.5,3.2,.51,.76).rotate((0,0,side*25)).translate((9.32,y,0))
        g['metal'].append(screw-slot)
        g['steel'].append((slot ^ screw).translate((0,0,-.54)))
        entry = rounded(0,0,0,3.85,3.6,5.35,.43).rotate((0,90,0)).translate((8.34,y,5.39))
        body -= entry
        g['cavity'].append(box(8.45,y,3.97,.2,3.55,2.95))
        g['steel'].append(box(10.48,y,6.55,3.93,3.12,.77))
        g['gold'].append(box(10.48,y,3.46,3.92,2.88,.36))
        g['metal'].append(box(x,y,-1.83,.77,1.11,1.83))
        g['steel'].append(Solid.cylinder(.73,.7,1.23,quality=24).translate((x,y,-.73)))
    g['terminal'].append(body)
    g['bevel'].append(crown)


def underside(g):
    # Indicative electronics only. Leave room under the PCB for the DIP tails.
    g['black'].append(rounded(-3.29,0,-.96,3.45,2.97,.96,.16))
    g['ink'].append(cyl(-4.46,1,-.99,.18,.03))
    for sign in (-1,1):
        for i in range(5):
            x = -4.59+i*.65
            g['metal'].append(box(x,sign*1.8,-.52,.29,.71,.52))
        g['trace'].append(rounded(3.9,sign*2.29,-.025,10,.72,.025,.27))
        for x in (-7.16,.41,3.23):
            y = sign*1.26
            g['ceramic' if x<1 else 'black'].append(box(x,y,-.58,1.16,.85,.58))
            for dx in (-.77,.77):
                g['metal'].append(box(x+dx,y,-.6,.38,.9,.6))


def generate():
    g = defaultdict(list)
    g['pcb'].append(rounded(0,0,0,27,10,TOP-.14,.78))
    g['edge'].append(rounded(0,0,TOP-.14,27,10,.14,.78))
    usb_c(g, -13.5, TOP)
    selector(g)
    terminal(g)
    underside(g)
    text, _ = export(NAME,g,COLORS)
    (ROOT/(ID+'.obj')).write_text(text,encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='power', facetName='Power', spec='27 × 10 × 13 mm · 5 / 9 / 12 / 15 / 20 V',
        description='Adjustable USB-C Power Delivery trigger with three DIP switches and a two-pole screw terminal. Up to 100 W at 20 V / 5 A with a suitable source, cable and output path. Allow another 2.2 mm below the PCB for solder tails.',
        previewRotation=[-22,28,58], source=SOURCE, credit='Deck2000 · Original geometry based on the supplied product image, ASIN B0GZ2WSLRZ',
        license='Mesh notes', changes='Photo-based layout. Component sizes, underside details and pin lengths are estimates. Check polarity and the DIP chart on your board. The slider positions are illustrative.',
        placement=dict(kind='manual'))
    path.write_text(json.dumps(dict(sorted(entries.items())),ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


if __name__ == '__main__':
    generate()
