"""Generate Raspberry Pi layout helpers in mm. Requires manifold3d 4.0.0."""
import json
from chick_layout import register as register_chick

import deck9_layout

from manifold3d import Manifold as Solid, OpType

from pcb import ROOT, box, cyl, export

FAMILY = 'electronics_raspberry_pi'
# Use the front left corner of the PCB underside as the drawing origin.
TOP = 1.6
HOLES = [(3.5, 3.5), (61.5, 3.5), (61.5, 52.5), (3.5, 52.5)]
COLORS = {
    'pcb': '148457', 'pads': 'e8bd59', 'contacts': 'ffc758',
    'metal': 'c4cbd2', 'shield': 'dde1e4', 'chip': '2a3139',
    'socket': '20272b', 'usb3': '2585dc', 'ceramic': 'c6ac80',
    'plastic': 'efe7d9', 'led': '89cb53', 'substrate': '14554a',
}
BOARDS = {
    '2b': ('Raspberry Pi 2 Model B',
           'https://raspiworld.com/images/other/drawings/Raspberry-Pi-1-2-3-Model-B.pdf',
           'Micro-USB power, full-size HDMI, audio, four USB 2.0 ports and Ethernet.'),
    '3b': ('Raspberry Pi 3 Model B', 'https://pip.raspberrypi.com/documents/RP-008335-DS',
           'Micro-USB power, full-size HDMI, audio, four USB 2.0 ports, Ethernet and onboard wireless.'),
    '4b': ('Raspberry Pi 4 Model B', 'https://pip.raspberrypi.com/documents/RP-008343-DS',
           'USB-C, dual micro HDMI and audio. Ethernet at the GPIO edge.'),
    '5': ('Raspberry Pi 5', 'https://pip.raspberrypi.com/documents/RP-008347-DS',
          'USB-C, dual micro HDMI, dual camera/display sockets, PCIe and a power button.'),
    'pico2': ('Raspberry Pi Pico 2', 'https://datasheets.raspberrypi.com/pico/pico-2-datasheet.pdf#page=8',
              'RP2350, micro-USB, BOOTSEL button and 40 castellated side pads. No headers.'),
    'zero2w': ('Raspberry Pi Zero 2 W', 'https://pip.raspberrypi.com/documents/RP-008358-DS',
               'Mini HDMI, two micro-USB ports, microSD, camera socket and wireless. No GPIO header.'),
}


def board(version, diameter):
    # Drawing dimensions govern the outline, mounting pattern and edge port centers.
    # Small packages and connector internals are visual approximations.
    old = version in ('2b', '3b')
    five = version == '5'
    groups = {}

    def add(group, solid):
        groups.setdefault(group, []).append(solid)

    def component(group, x, y, w, d, height, z=TOP):
        add(group, box(x, y, z, w, d, height))

    pcb = Solid.batch_hull([cyl(x, y, 0, 3, TOP) for x in (3, 82) for y in (3, 53)])
    for x, y in HOLES:
        drill = cyl(x, y, -1, diameter/2, TOP+2)
        pcb -= drill
        for z in (-.02, TOP):
            add('pads', cyl(x, y, z, 2.9, .02) - drill)
    if five:
        for x, y in [(3.5, 9.5), (61.5, 46.5)]:
            pcb -= cyl(x, y, -1, 1.5, TOP+2)
    add('pcb', pcb)
    # microSD opening faces -X.
    add('metal', box(7, 28, -1.6, 14, 14, 1.6) - box(5, 28, -1.4, 12, 12, 1.2))
    component('socket', 10.5, 28, 1, 12, 1.2, -1.4)

    def header(x, y, columns):
        component('socket', x, y, columns*2.54, 5.08, 2.5)
        for i in range(columns):
            for row in (-1.27, 1.27):
                px = x+(i-(columns-1)/2)*2.54
                component('contacts', px, y+row, .64, .64, 6, TOP+2.5)
                add('metal', cyl(px, y+row, -.7, .65, .7))
    header(32.5, 52.5, 20)
    if not old:
        header(61.5, 9.5 if five else 46.5, 2)

    # Recessed port faces on the +X edge.
    edge = 87.1 if old else 88
    usb = [(29, False), (47, False)] if old else (
        [(29.1, True), (47, False)] if five else [(9, False), (27, True)])
    for y, high_speed in usb:
        shell = box(edge-8.75, y, TOP, 17.5, 13.3, 16)
        for z in (TOP+3.85, TOP+12.15):
            shell -= box(edge-5, y, z-2.7, 12, 12.35, 5.4)
            component('usb3' if high_speed else 'socket', edge-5.8, y, 10.4, 11.6, 1.55, z+.35)
            for offset in (-3.5, -1, 1, 3.5):
                component('contacts', edge-5, y+offset, 6, .6, .13, z+.22)
        for offset in (-3, 3):
            shell -= box(edge-4, y+offset, TOP+14.5, 6, 2, 2)
            component('metal', edge-4.5, y+offset, 5, 1.5, .45, TOP+15.35)
        add('metal', shell)
    y = 10.25 if old else 10.2 if five else 45.75
    jack = box(edge-10.75, y, TOP, 21.5, 15.6, 13.5)
    jack -= box(edge-6, y, TOP+3.5, 14, 12, 8.5)
    jack -= box(edge-6, y, TOP+1, 14, 6, 3)
    component('socket', edge-12.5, y, 1, 12, 8.5, TOP+3.5)
    for i in range(8):
        component('contacts', edge-7, y+i-3.5, 10, .42, .6, TOP+11.4)
    for side, color in [(-5.4, 'led'), (5.4, 'contacts')]:
        jack -= box(edge, y+side, TOP+1, 2, 2.7, 1.55)
        component(color, edge-.5, y+side, 1, 2.7, 1.55, TOP+1)
    add('metal', jack)

    def front_port(x, w, depth, h, lip):
        shell = box(x, depth/2-lip, TOP, w, depth, h)
        shell -= box(x, depth/2-lip-1, TOP+.4, w-.85, depth, h-.8)
        add('metal', shell)
        component('socket', x, depth/2-lip, w-2, depth-2, h*.22, TOP+h*.39)
    if old:
        front_port(10.6, 7.5, 6, 3, 1)
        front_port(32, 14.5, 12, 6.5, 1.5)
    else:
        front_port(11.2, 9.2, 7.5, 3.2, 1.5)
        for x in ([25.8, 39.2] if five else [26, 39.5]):
            front_port(x, 6.8, 8, 3, 1.5)
    if not five:
        component('socket', 53.5, 5.75, 6, 11.5, 6)
        barrel = cyl(0, 0, 0, 3, 2.75) - cyl(0, 0, -1, 1.75, 5)
        add('socket', barrel.rotate((90, 0, 0)).translate((53.5, 0, TOP+3)))

    def ribbon(x, y, length, height):
        component('plastic', x, y, 2.75, length, height-.8)
        component('socket', x, y, 2.95, length-.5, .8, TOP+height-.8)

    if five:
        ribbon(3, 29, 11, 3.5)
        for x in (48.8, 55):
            ribbon(x, 8.5, 15.5, 4.1)
        component('metal', 1.4, 18.4, 2.8, 4.5, 2.5)
        component('socket', -.3, 18.4, .6, 2.4, 1.6, TOP+.45)
        for x, y, w, d in [(18.4, 4, 4.6, 3.5), (32.5, 4, 5, 3.5),
                            (66.7, 52, 3.4, 6), (66.7, 43.9, 3.4, 7)]:
            add('plastic', box(x, y, TOP, w, d, 4) - box(x, y, TOP+1, w-1, d-1, 4))
        component('substrate', 33.25, 23, 17, 17, .7)
        component('shield', 33.25, 23, 16.8, 12.5, 1.7, TOP+.7)
        component('chip', 33.25, 39, 14.5, 10, 1.2)
        component('chip', 58.5, 35, 12, 12, 1.5)
        add('chip', box(0, 0, TOP, 6, 6, 1.4).rotate((0, 0, 45)).translate((64, 23.5, 0)))
    else:
        ribbon(45 if old else 45.5, 11.5, 22.5, 5.5)
        ribbon(4, 28, 22, 5.5)
        if old:
            component('chip', 27, 31.5, 14, 14, 1.6)
            component('chip', 60, 34.5, 10, 10, 1.4)
            component('chip', 27, 31.5, 14, 14, 1.2, -1.2)
            if version == '3b':
                component('plastic', 1.6, 45, 1.5, 5, 1.1)
                component('chip', 10, 43, 6, 6, 1.1, -1.1)
        else:
            component('substrate', 29.25, 32.5, 15, 15, .7)
            component('shield', 29.25, 32.5, 13.5, 13.5, 1.7, TOP+.7)
            component('chip', 44.75, 32.5, 11.5, 15, 1.2)
            for y in (24, 37.5):
                component('chip', 59, y, 8, 8, 1.2)
    if not old:
        component('metal', 12.5, 42, 10.5, 13, 2.1)

    # Simplified regulator and nearby passive components.
    x, y = (11.5, 12.5) if not old else (14, 14)
    component('chip', x, y, 5, 5, 1.3)
    for offset in (-4.2, 0, 4.2):
        component('metal', x+offset, y+4.8, 3.2, 3.2, 2)
    strips = [(19, 10, 5), (18, 27, 5), (27, 47, 2), (43, 46, 2)]
    if not five:
        strips.extend([(65, 24, 4), (58, 8, 7)])
    if old:
        strips.extend([(50, 26, 7), (38, 29, 6)])
    for x, y, n in strips:
        for i in range(n):
            component('ceramic', x, y+1.6*i, 1.7, .85, .7)
            for end in (-1, 1):
                component('metal', x+end, y+1.6*i, .3, .85, .7)
    return groups


def compact_board(version, length, width, holes, diameter):
    """Unpopulated pin rows. The Pico 2 drawing is rotated with USB facing -X."""
    pico = version == 'pico2'
    top, corner = (1, .5) if pico else (1.6, 3)
    outline = Solid.batch_hull([cyl(x, y, 0, corner, top)
                               for x in (corner, length-corner) for y in (corner, width-corner)])
    groups = {}
    drills = []

    def add(group, solid):
        groups.setdefault(group, []).append(solid)

    def component(group, x, y, w, d, h, z=top):
        add(group, box(x, y, z, w, d, h))

    def drill(x, y, radius):
        tool = cyl(x, y, -1, radius, top+2)
        drills.append(tool)
        return tool

    for x, y in holes:
        tool = drill(x, y, diameter/2)
        for z in (-.02, top):
            add('pads', cyl(x, y, z, 1.85 if pico else 3, .02) - tool)

    # Each castellated pad has a full through hole and a half hole at the edge.
    def pad(x, y, dx=0, dy=0, square=False):
        bore = drill(x, y, .5)
        notch = drill(x+dx, y+dy, .5) if dx or dy else None
        for z in (-.02, top):
            land = box(x, y, z, 1.6, 1.6, .02) if square else cyl(x, y, z, .8, .02)
            if notch is not None:
                land += box(x+dx/2, y+dy/2, z, abs(dx) or 1.6, abs(dy) or 1.6, .02)
                land -= notch
            add('contacts', land - bore)

    for i in range(20):
        x = length/2 + (i-9.5)*2.54
        if pico:
            pad(x, 1.61, dy=-1.61)
            pad(x, width-1.61, dy=1.61)
        else:
            pad(x, 26.5-1.27, square=i == 0)
            pad(x, 26.5+1.27)
    if pico:
        for i in (-1, 0, 1):
            pad(length-1.6, width/2+i*2.54, dx=1.6)
    add('pcb', Solid.batch_boolean([outline, *drills], OpType.Subtract))

    def port(x, y, angle=0, hdmi=False):
        w, d, h, lip = (10.9, 7.5, 3.3, .55) if hdmi else (7.5, 6, 2.8, 1.3)
        def place(group, solid):
            add(group, solid.rotate((0, 0, angle)).translate((x, y, top)))
        shell = box(0, d/2-lip, 0, w, d, h)
        if not hdmi:
            shell += box(0, .3-lip, 0, w+.5, .6, h)
        place('metal', shell - box(0, d/2-lip-.6, .3, w-.6, d, h-.6))
        place('socket', box(0, d/2-lip, h/2-.3, w-2, d-1.2, .6))
        count = 10 if hdmi else 5
        for i in range(count):
            place('contacts', box((i-(count-1)/2)*.7, 1.75-lip, h/2+.3, .3, 2, .06))

    if pico:
        port(0, 10.5, -90)
        component('chip', 26, 10.5, 7, 7, .9)
        add('metal', cyl(23.1, 7.6, top+.9, .22, .02))
        component('chip', 33, 7.6, 2.5, 3.3, .8)
        component('shield', 19.1, 6.3, 3, 2, .8)
        component('chip', 10.8, 13.4, 2.5, 2.5, .85)
        component('metal', 6.2, 16.4, 2.6, 2, 1.1)
        component('plastic', 4.8, 4.8, .8, 1.6, .6)
        component('led', 4.8, 4.8, .7, .85, .15, top+.6)
        component('metal', 12, 7, 4.5, 3.5, .9)
        add('plastic', cyl(12, 7, top+.9, 1.4, .75))
        strips = [(7.6, 13.4, 3), (11, 16.5, 4), (13.5, 13.4, 2),
                  (19, 13.2, 5), (22.5, 6, 3), (32, 10.8, 4)]
    else:
        port(12.4, 0, hdmi=True)
        port(41.4, 0)
        port(54, 0)
        # Top-side microSD socket at -X and 22-pin camera connector at +X.
        add('metal', box(7.4, 16.9, top, 11.5, 12, 1.6) -
            box(6.6, 16.9, top+.15, 11.5, 11.4, 1.2))
        component('socket', 62.975, 15, 2.85, 16.2, 1.3)
        component('plastic', 64.7, 15, .6, 15, .65, top+.65)
        for i in range(22):
            component('contacts', 61.2, 15+(i-10.5)*.5, .7, .24, .2)
        component('substrate', 27.35, 14.05, 15, 15, .4)
        component('chip', 27.35, 14.05, 14.6, 14.6, .85, top+.4)
        add('metal', cyl(21, 7.7, top+1.25, .35, .02))
        component('metal', 43.8, 13.65, 12.2, 12.2, 1.25)
        component('shield', 43.8, 13.65, 11.4, 11.4, .25, top+1.25)
        component('chip', 55.5, 13.5, 3, 3, 1)
        component('shield', 52.9, 7.95, 4, 4, 1.6)
        component('led', 53.2, 22.7, 2, 1.5, .65)
        component('metal', 15, 16.2, 2.4, 3.2, .9)
        strips = [(15, 10, 4), (18, 19, 3), (24, 3.8, 5), (31, 3.8, 4),
                  (40, 22, 6), (54, 18, 6), (54.5, 11, 2)]

    for x, y, count in strips:
        for i in range(count):
            px = x+(i-(count-1)/2)*1.1
            component('ceramic', px, y, .6, .85, .5)
            for end in (-.55, .55):
                component('metal', px, y+end, .6, .25, .5)
    return groups


def generate():
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    for version, (name, source, description) in BOARDS.items():
        key = FAMILY + '_' + version
        if version == 'pico2':
            length, width, diameter, fastener = 51, 21, 2.1, 'M2'
            holes = [(2, 4.8), (49, 4.8), (49, 16.2), (2, 16.2)]
        elif version == 'zero2w':
            length, width, diameter, fastener = 65, 30, 2.7, 'M2.5'
            holes = [(3.5, 3.5), (61.5, 3.5), (61.5, 26.5), (3.5, 26.5)]
        else:
            length, width, holes, fastener = 85, 56, HOLES, 'M2.5'
            diameter = 2.75 if version in ('2b', '3b') else 2.7
        groups = (compact_board(version, length, width, holes, diameter)
                  if version in ('pico2', 'zero2w') else board(version, diameter))
        pitch_x, pitch_y = holes[2][0]-holes[0][0], holes[2][1]-holes[0][1]
        text, (cx, cy, cz) = export(name, groups, COLORS)
        (ROOT/(key+'.obj')).write_text(text, encoding='utf-8')
        entries[key] = dict(
            name=name, facet='controllers', facetName='Controllers & Computers',
            spec=f'PCB {length} × {width} mm · 4 × {fastener}',
            description=description + f' Mounting pitch {pitch_x:g} × {pitch_y:g} mm.',
            credit='Deck2000 · Original layout mesh based on Raspberry Pi mechanical drawings',
            source=source, license='Mesh notes', licenseId=FAMILY,
            changes='Approximate connector bodies and components. Verify clearances on the actual board.',
            placement=dict(kind='pcb', holes=[[round(x-cx, 5), round(y-cy, 5)] for x, y in holes],
                           bottom=round(-cz, 5), diameter=diameter, fastener=fastener))
        deck9_layout.register(key, entries[key]['placement'])
        register_chick(key, entries[key]['placement'])
    path.write_text(json.dumps(entries, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
