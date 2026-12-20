"""Generate the switchable Adafruit #5991 HUSB238 layout with manifold3d 4.0.0."""
from collections import defaultdict
import json

from manifold3d import CrossSection

from pcb import ROOT, box, cyl, export, legend, screw_terminal, stemma_qt

ID = 'electronics_usb_c_pd_trigger'
NAME = 'USB-C PD trigger module · HUSB238'
SOURCE = 'https://learn.adafruit.com/adafruit-usb-type-c-power-delivery-switchable-breakout'
W, D, TOP = 20.32, 27.813, 1.6
# Dimensions in the board drawing's coordinate system (USB opening at +Y).
# The upper pair of holes is 0.127 mm to the left of the lower pair.
HOLES = [(2.54, 2.54), (17.78, 2.54), (2.413, 25.273), (17.653, 25.273)]
TERMINALS = [('VOUT+', 8.46, 3.81), ('GND', 11.96, 3.81)]
PINS = TERMINALS + [('D-', 16.51, 21.844), ('D+', 19.05, 21.844),
                    ('OFF 1', 16.51, 6.35), ('OFF 2', 19.05, 6.35)]
COLORS = dict(pcb='21222b', chip='161820', switch='343743', ink='f8f8ee', gold='d6ae64',
              metal='bcc3c8', ceramic='bf9869', terminal='37a768', led='b1f279')


def label(g, text, x, y, height, z=TOP):
    strokes = defaultdict(list)
    legend(strokes, text, 0, 0, z, height, 'ink')
    g['ink'].extend(s.rotate((0, 0, -90)).translate((x, y, 0)) for s in strokes['ink'])


def board(g):
    pcb = CrossSection.square((W-5.08, D-5.08)).offset(2.54, quality=48).extrude(TOP)
    pcb = pcb.translate((2.54, 2.54, 0))
    for x, y, r, pad in ([(x, y, 1.25, 1.86) for x, y in HOLES] +
                         [(x, y, .5, .88) for _, x, y in PINS]):
        bore = cyl(x, y, -.1, r, TOP+.2)
        pcb -= bore
        for z in (-.03, TOP):
            g['gold'].append(cyl(x, y, z, pad, .03)-bore)
    g['pcb'].append(pcb)
    label(g, 'D-', 16.51, 23.16, .64)
    label(g, 'D+', 19.05, 23.16, .64)
    legend(g, 'OFF', 14.95, 6.16, TOP, .77, 'ink')
    label(g, '+', 5.59, 1.26, 1.55)
    label(g, '-', 14.8, 1.26, 1.55)
    # Back lettering reads upright when turning the board about Y.
    letters = defaultdict(list)
    for text, y in [('HUSB238', 17), ('USB-C PD', 14), ('5-20V', 10.5)]:
        label(letters, text, W/2, y, 1.65, 0)
    g['ink'].extend(s.rotate((0, 180, 0)).translate((W, 0, 0)) for s in letters['ink'])


def sockets(g):
    # USB-C receptacle and tongue.
    profile = CrossSection.square((5.6, .18), center=True).offset(1.62, quality=48)
    shell = (profile-profile.offset(-.22)).extrude(7.5)
    g['metal'].append(shell.rotate((90, 0, 0)).translate((W/2, 29.1, TOP+1.71)))
    g['chip'].extend([box(W/2, 22.05, TOP+.33, 6.8, .9, 2.76),
                      box(W/2, 25.25, TOP+1.4, 6.45, 5.5, .62)])
    for i in range(12):
        x = W/2 + (i-5.5)*.5
        for z in (TOP+1.36, TOP+2.02):
            g['gold'].append(box(x, 26.1, z, .24, 3.4, .04))
        g['metal'].append(box(x, 21.32, TOP, .25, .56, .28))
    for x in (5.84, 14.48):
        for y in (22.176, 26.356):
            g['metal'].append(box(x, y, -.32, .95, 1.68, .32))

    stemma_qt(g, 2.32, 16.256, TOP)


def selector(g):
    # The upper slider is on (left) for the 5 V example.
    case = box(15.62, 12.573, TOP, 5.15, 8.81, 2.27)
    for i, volts in enumerate((5, 9, 12, 15, 18, 20)):
        y = 15.748-1.27*i
        label(g, str(volts)+'V', 10.29, y, .91)
        for x in (12.34, 18.9):
            g['metal'].append(box(x, y, TOP, 1.4, .58, .38))
        case -= box(15.62, y, TOP+1.86, 2.57, .88, .6)
        g['ink'].append(box(14.86 if i == 0 else 16.38, y, TOP+1.86, .94, .74, .83))
        label(g, str(6-i), 17.57, y, .68, TOP+2.27)
    g['switch'].append(case)
    legend(g, 'ON', 13.72, 15.58, TOP+2.27, .7, 'ink')


def components(g):
    for x, y in [(13.02, 19.11), (6.1, 10.73)]:
        g['chip'].append(box(x, y, TOP, 3, 3, .98))
        for sign in (-1, 1):
            for i in range(5):
                g['metal'].append(box(x+sign*1.76, y+(i-2)*.55, TOP, .52, .31, .23))
    for x, y, material in ([(1.9, y, 'ceramic') for y in (7.43, 9.46, 11.49)] +
                           [(7.1, 13.1+i*1.27, 'chip') for i in range(6)] +
                           [(1.8, 20.7, 'chip'), (1.8, 22, 'chip'), (4.28, 21.16, 'ceramic')]):
        g[material].append(box(x, y, TOP, .97, .81, .61))
        for dx in (-.69, .69):
            g['metal'].append(box(x+dx, y, TOP, .41, .83, .62))
    for x, y in [(18.1, 18.61), (5.08, 7.18)]:
        for dx in (-.46, .46):
            g['gold'].append(box(x+dx, y, TOP, .8, 1.26, .04))
    g['led'].append(box(5.55, 3.46, TOP, .8, 1.7, .62))
    label(g, 'LED', 2.25, 5.9, .8)


def generate():
    g = defaultdict(list)
    board(g)
    sockets(g)
    screw_terminal(g, TERMINALS, TOP)
    selector(g)
    components(g)
    text, (cx, cy, cz) = export(NAME, g, COLORS)
    (ROOT/(ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='power', facetName='Power', spec='29.1 × 20.3 × 10.1 mm · USB PD',
        description='Adafruit #5991 with a six-position DIP switch, STEMMA QT socket and screw terminals. Leave room for the USB-C plug, side cable and terminal screwdriver.',
        previewRotation=[19, 5, 11], source=SOURCE, credit='Deck2000 · Original geometry based on Adafruit #5991',
        license='Mesh notes', changes='PCB and hole coordinates from the board drawing. Connector shapes and heights are approximate. The preview shows 5 V selected.',
        placement=dict(kind='pcb', bottom=round(-cz, 5), diameter=2.5, fastener='unthreaded',
                       holes=[[round(x-cx, 5), round(y-cy, 5)] for x, y in HOLES],
                       pins=[dict(name=name, x=round(x-cx, 5), y=round(y-cy, 5)) for name, x, y in PINS],
                       pinHoleDiameter=1))
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
