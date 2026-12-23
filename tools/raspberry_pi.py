"""Generate Raspberry Pi layout helpers in mm. Requires manifold3d 4.0.0."""
from collections import defaultdict
import json
from chick_layout import register as register_chick
from duo_layout import register as register_duo

import deck9_layout

from manifold3d import CrossSection, Manifold as Solid, OpType

from pcb import ROOT, box, cyl, export, legend, rounded, usb_c

FAMILY = 'electronics_raspberry_pi'
# Use the front left corner of the PCB underside as the drawing origin.
TOP = 1.6
HOLES = [(3.5, 3.5), (61.5, 3.5), (61.5, 52.5), (3.5, 52.5)]
COLORS = {
    'pcb': '148457', 'pads': 'e8bd59', 'contacts': 'ffc758',
    'metal': 'c4cbd2', 'shield': 'dde1e4', 'chip': '2a3139',
    'socket': '20272b', 'usb3': '2585dc', 'ceramic': 'c6ac80',
    'silk': 'fffde5', 'mark': 'b4bbc0', 'track': '22986a', 'via': '063d2d',
    'ferrite': '50555b', 'red': 'ec3836', 'tab': '878f99',
    'plastic': 'efe7d9', 'led': '89cb53', 'substrate': '14554a',
}
BOARDS = {
    '2b': ('Raspberry Pi 2 Model B',
           'https://www.raspberrypi.com/products/raspberry-pi-2-model-b/',
           'Revision 1.1 with BCM2836, 1 GB LPDDR2 and 40-pin GPIO. Micro-USB power, full-size HDMI, '
           'audio, four USB 2.0 ports, Ethernet, camera and display connectors.'),
    '3b': ('Raspberry Pi 3 Model B', 'https://pip.raspberrypi.com/documents/RP-008335-DS',
           'Revision 1.2 with BCM2837, 1 GB LPDDR2, Wi-Fi, Bluetooth and 40-pin GPIO. '
           'Micro-USB power, full-size HDMI, audio, four USB 2.0 ports, Ethernet, camera and display connectors.'),
    '4b': ('Raspberry Pi 4 Model B', 'https://pip.raspberrypi.com/documents/RP-008343-DS',
           'BCM2711, LPDDR4, Wi-Fi, Bluetooth, 40-pin GPIO and PoE header. USB-C power, dual micro HDMI, '
           'audio, camera and display connectors, two USB 2.0 and two USB 3.0 ports, and Gigabit Ethernet.'),
    '5': ('Raspberry Pi 5', 'https://pip.raspberrypi.com/documents/RP-008347-DS',
          'BCM2712, LPDDR4X, RP1 I/O controller, Wi-Fi, Bluetooth and 40-pin GPIO. USB-C power, dual micro HDMI, '
          'two camera/display sockets, PCIe, Gigabit Ethernet, PoE header, two USB 3.0 and two USB 2.0 ports. '
          'Power button, RTC battery, debug UART and fan connectors.'),
    'pico2': ('Raspberry Pi Pico 2', 'https://datasheets.raspberrypi.com/pico/pico-2-datasheet.pdf#page=8',
              'RP2350A, 4 MB QSPI flash, Micro-USB, BOOTSEL switch and GP25 LED. '
              '40 castellated side pads, three SWD debug pads and seven underside test points. No headers.'),
    'zero2w': ('Raspberry Pi Zero 2 W', 'https://pip.raspberrypi.com/documents/RP-008358-DS',
               'RP3A0 with 512 MB LPDDR2, Wi-Fi and Bluetooth. Mini HDMI, Micro-USB OTG and power, '
               'microSD, 22-pin CSI camera socket and 40 unpopulated GPIO pads.'),
}


def radio_module(add, label, trace, smd):
    # RF can with folded skirt, adjacent antenna keep-out and matching network.
    add('tab', rounded(12.5, 42, TOP, 10.5, 13, .33, .54))
    add('metal', rounded(12.5, 42, TOP+.33, 10.12, 12.64, 1.53, .58))
    add('shield', rounded(12.5, 42, TOP+1.86, 9.84, 12.32, .24, .65))
    for side in (-1, 1):
        for y in (37.8, 41.9, 46):
            add('tab', box(12.5+side*5.12, y, TOP+.33, .12, 1.94, 1.18))
    label('WLAN', 12.5, 43.1, 1.28, TOP+2.1, 'ferrite')
    label('BT', 12.5, 40.7, 1.08, TOP+2.1, 'ferrite')
    trace([(7.2, 43), (5.7, 43), (4.8, 43.9), (3.4, 43.9)], width=.32)
    trace([(3.4, 43.9), (1.1, 41), (1.1, 47.3), (3.4, 44.4)], width=.42, color='ceramic')
    for y in (41.4, 43, 45.1):
        smd(5.7, y, 'chip' if y == 43 else 'ceramic')


def pi5_components(add, label, trace, smd):
    """Pi 5. Package positions and routing are representative of a populated board."""
    radio_module(add, label, trace, smd)

    # BCM2712 with a bevelled rectangular heat spreader on its square carrier.
    add('substrate', rounded(33.25, 23, TOP+.02, 17, 17, .68, .42))
    add('tab', rounded(33.25, 23, TOP+.7, 16.8, 12.5, .28, .4))
    add('shield', Solid.batch_hull([
        rounded(33.25, 23, TOP+.98, 16.68, 12.4, 1.04, .4),
        rounded(33.25, 23, TOP+2.35, 15.85, 11.57, .05, .5)]))
    add('tab', cyl(26.65, 27.5, TOP+2.4, .37, .025))
    label('BROADCOM', 33.25, 24.3, 1.22, TOP+2.4, 'ferrite')
    label('BCM2712', 33.25, 21.87, 1.45, TOP+2.4, 'ferrite')
    for y in (15.6, 30.4):
        for i in range(7):
            x = 26.65+2.2*i
            add('metal', box(x, y, TOP+.7, 1.44, .65, .15))
            add('ceramic', box(x, y, TOP+.85, .91, .65, .28))

    # Memory, RP1 I/O controller and DA9091 power management.
    for x, y, w, d, h, name in [(33.25, 39, 14.5, 10, 1.2, 'LPDDR4X'),
                               (58.5, 35, 12, 12, 1.5, 'RP1'),
                               (11.5, 12.5, 5, 5, 1.3, 'DA9091')]:
        add('substrate', rounded(x, y, TOP+.02, w, d, .25, .22))
        add('chip', rounded(x, y, TOP+.27, w-.28, d-.28, h-.27, .26))
        add('mark', cyl(x-w/2+.83, y+d/2-.83, TOP+h, .21, .02))
        label(name, x, y, min(2, (w-.7)/len(name)), TOP+h, 'mark')
    # The Ethernet PHY is rotated between the RP1 and the network jack.
    for color, z, size, h in [('tab', .02, 6, .18), ('chip', .2, 5.8, 1.2)]:
        part = rounded(0, 0, TOP+z, size, size, h, .16)
        add(color, part.rotate((0, 0, 45)).translate((64, 23.5, 0)))
    label('PHY', 64, 23.5, 1.15, TOP+1.4, 'mark', angle=-45)
    for x, y in [(7.6, 17.45), (11.5, 17.45), (15.4, 17.45),
                 (7.6, 21.35), (11.5, 21.35), (15.4, 21.35)]:
        add('metal', box(x, y, TOP+.02, 3.62, 2.72, .19))
        add('ferrite', rounded(x, y, TOP+.21, 3.2, 3.2, 1.74, .4))
        label('1R0', x, y, .83, TOP+1.95, 'mark')
    for x, y in [(20.9, 29.8), (57.6, 23.5)]:
        add('tab', rounded(x, y, TOP+.02, 3.6, 2.6, .3, .26))
        add('shield', rounded(x, y, TOP+.32, 3.3, 2.3, .55, .4))

    # Side-actuated power switch, adjacent indicator, and keyed JST sockets.
    add('socket', box(1.4, 18.4, TOP, 2.8, 4.5, 2.2))
    add('metal', rounded(1.4, 18.4, TOP+2.2, 2.8, 4.5, .3, .26))
    add('socket', rounded(-.3, 18.4, TOP+.45, .6, 2.4, 1.6, .2))
    for y in (16.9, 19.9):
        add('metal', box(3.2, y, TOP, .8, .75, .24))
    smd(1.4, 14.2, 'plastic')
    add('led', box(1.4, 14.2, TOP+.506, .96, .7, .45))

    def jst(x, y, count, angle=0):
        def place(color, solid):
            add(color, solid.rotate((0, 0, angle)).translate((x, y, TOP)))
        w = count+2.5
        housing = rounded(0, 0, 0, w, 3.5, 4, .18) - box(0, 0, .9, w-.9, 2.55, 3.2)
        for side in (-1, 1):
            housing -= box(side*(w/2-.9), -1.5, 2.2, .65, 1, 2)
            tab = .13 if count == 2 else .5  # RTC socket sits next to the USB-C tabs.
            place('metal', box(side*(w+tab)/2, 0, 0, tab, 2.1, .32))
        place('plastic', housing)
        for i in range(count):
            px = i-(count-1)/2
            place('contacts', box(px, .26, .9, .25, .35, 2.43))
            place('metal', box(px, 1.98, 0, .36, .46, .25))

    jst(18.4, 4, 2)
    jst(32.5, 4, 3)
    jst(66.7, 52, 4, 90)

    # Silkscreen, small packages, decoupling banks and solder-mask traces.
    label('RASPBERRY PI 5', 33.25, 47.15, 1.58)
    label('PCIE', 6.72, 29, 1.12, angle=0)
    label('PWR', 3.9, 14.12, .91)
    label('GPIO', 52.3, 48.45, 1.04)
    label('POE', 61.5, 13.42, 1.06)
    label('FAN', 66.8, 47.08, 1)
    label('LAN', 65.2, 10.1, 1, angle=0)
    label('USB 3', 69.1, 29.1, 1.02, angle=0)
    label('USB 2', 69.1, 47, 1.02, angle=0)
    for x, name in [(11.2, 'USB C'), (18.4, 'RTC'), (25.8, 'HDMI 0'),
                    (32.5, 'UART'), (39.2, 'HDMI 1'), (44.3, 'VID')]:
        label(name, x, 8.53, .96)
    for x, name in [(46.35, 'CAM DISP 1'), (52.22, 'CAM DISP 0')]:
        label(name, x, 9.5, .97, angle=0)
    for x, y, count in [(7.35, 9.4, 5), (15.7, 9.6, 5), (18.9, 10.5, 11),
                        (22.68, 15.6, 9), (9.5, 25, 7), (15.25, 25, 7),
                        (19.8, 35.6, 10), (23.5, 35.6, 9), (43.8, 18, 11),
                        (42.7, 34, 9), (48, 34, 10), (50.5, 29.4, 8),
                        (66.65, 30, 9), (58.75, 14.8, 5), (44.55, 11, 4)]:
        for i in range(count):
            smd(x, y+1.26*i, 'chip' if i%4 == 2 else 'ceramic')
    for i in range(8):
        smd(25.95+i*2.08, 12.29)
        smd(51.34+i*2.13, 42.55, 'chip')
        trace([(27+i, 18), (27+i, 15+i*.36), (24+i, 12+i*.36), (24+i, 7)])
        trace([(29+i, 30), (29+i, 32), (30+i, 33), (30+i, 36)])
        trace([(39, 21+i), (44, 21+i), (54, 31+i)])
        trace([(4, 26+i*.8), (13, 26+i*.8), (18, 31+i*.8), (26, 31+i*.8)], back=True)
        trace([(39, 36+i), (45+i*.36, 36+i), (51+i*.36, 42+i), (51+i*.36, 51)], back=True)
    for i in range(6):
        trace([(41, 28+i*.8), (46+i*.34, 28+i*.8), (49+i*.34, 25+i*.8), (49+i*.34, 16)], back=True)
        trace([(62, 32+i), (65, 32+i), (69, 28+i), (72, 28+i)])
        trace([(62, 36+i), (64, 36+i), (72, 44+i)], back=True)
    for x, y in [(18, 32.6), (29, 10.4), (42, 45.8), (46.7, 26.9), (54, 26.7), (64.6, 44.6)]:
        for i in range(4):
            add('substrate', cyl(x+i*1.12, y, TOP+.016, .27, .02))
            add('via', cyl(x+i*1.12, y, TOP+.036, .13, .02))

    for x, y in [(8, 9), (13, 9), (14.4, 14.4), (19, 9), (24, 17), (41, 12),
                 (53, 14), (52, 33), (59, 17), (64, 36), (14, 41), (24, 43)]:
        add('pads', cyl(x, y, -.04, .76, .04))
    for x, y, n in [(17.7, 24, 8), (28, 19, 7), (30.4, 19, 7), (32.8, 19, 7),
                    (35.2, 19, 7), (37.6, 19, 7), (48, 14, 6), (56, 32, 5), (59, 32, 5)]:
        for i in range(n):
            smd(x, y+1.35*i, 'chip' if i%4 == 3 else 'ceramic', back=True)
    for x in (73, 80):
        for y in (4, 16.4):
            add('metal', cyl(x, y, -.85, 1.05, .85))
    for x in (76.4, 78.9):
        for i in range(5):
            add('metal', cyl(x, 25.1+i*2, -.75, .59, .75))



def pi4_components(add, label, trace, smd):
    """Pi 4 B. Package and solder-mask details are illustrative."""
    # The processor has a stepped metal heat spreader. LPDDR4 sits alongside it.
    add('substrate', rounded(29.25, 32.5, TOP+.02, 15, 15, .61, .38))
    add('tab', rounded(29.25, 32.5, TOP+.63, 13.6, 13.6, .35, .45))
    add('shield', Solid.batch_hull([
        rounded(29.25, 32.5, TOP+.98, 13.5, 13.5, 1.03, .44),
        rounded(29.25, 32.5, TOP+2.34, 12.65, 12.65, .06, .48)]))
    add('tab', cyl(24.2, 37.55, TOP+2.4, .38, .025))
    label('BROADCOM', 29.25, 34, 1.19, TOP+2.4, 'ferrite')
    label('BCM2711', 29.25, 31.7, 1.22, TOP+2.4, 'ferrite')
    add('substrate', rounded(44.75, 32.5, TOP+.02, 11.5, 15, .25, .16))
    add('chip', rounded(44.75, 32.5, TOP+.27, 11.2, 14.7, .93, .26))
    add('mark', cyl(49.2, 38.8, TOP+1.2, .28, .025))
    label('LPDDR4', 44.75, 32.5, 1.28, TOP+1.2, 'mark')

    radio_module(add, label, trace, smd)

    # USB host, Gigabit Ethernet PHY and power management IC.
    for x, y, size, name in [(59, 24, 8, 'VL805'), (59, 37.5, 8, 'BCM54213'),
                              (11.5, 12.5, 5, 'MXL7704')]:
        add('chip', rounded(x, y, TOP+.13, size, size, 1.07, .19))
        for i in range(12 if size == 8 else 8):
            off = (i-5.5)*.58 if size == 8 else (i-3.5)*.52
            for sign in (-1, 1):
                edge = sign*(size/2+.24)
                add('metal', box(x+edge, y+off, TOP+.02, .48, .26, .24))
                add('metal', box(x+off, y+edge, TOP+.02, .26, .48, .24))
        add('mark', cyl(x-size/2+.72, y+size/2-.72, TOP+1.2, .23, .024))
        label(name, x, y, min(1.14, (size-.7)/len(name)), TOP+1.2, 'mark')
    for x, y in [(59, 30.75), (53.5, 17.25)]:
        add('substrate', rounded(x, y, TOP+.02, 3.9, 2.64, .3, .24))
        add('shield', rounded(x, y, TOP+.32, 3.55, 2.34, .57, .41))
    for x in (8.7, 12.6, 16.5):
        add('metal', box(x, 17.35, TOP+.02, 3.62, 2.72, .19))
        add('ferrite', rounded(x, 17.35, TOP+.21, 3.2, 3.2, 1.74, .4))
        label('1R0', x, 17.35, .83, TOP+1.95, 'mark')
    for y, color, name in [(11, 'led', 'ACT'), (7.9, 'red', 'PWR')]:
        smd(1.8, y, 'plastic')
        add(color, box(1.8, y, TOP+.506, .95, .77, .36))
        label(name, 5, y, 1.02)

    # Representative memory fan-out, display pairs, and USB / Ethernet traces.
    for i in range(9):
        trace([(35, 29+i), (37, 29+i), (38, 28+i), (40, 28+i)])
        trace([(6, 23+i), (12, 23+i), (15.5, 26.5+i), (22, 26.5+i)])
        trace([(31+i, 27), (31+i, 21+i*.44), (38+i, 14+i*.44),
               (38+i, 10)], back=True)
    for i in range(6):
        trace([(26+i*.83, 7.5), (26+i*.83, 12+i*.45), (22+i*.83, 16+i*.45), (22+i*.83, 26)])
        trace([(39+i*.65, 7.5), (39+i*.65, 14+i*.4), (32+i*.65, 21+i*.4), (32+i*.65, 26)])
        trace([(26+i, 38), (26+i, 41+i*.28), (30+i, 45+i*.28), (30+i, 50)])
        trace([(61, 22+i), (65, 22+i), (68, 25+i), (72, 25+i)])
        trace([(61, 36+i), (64, 36+i), (69, 41+i)], back=True)
    for x, y, count in [(9, 23, 8), (13.7, 21, 6), (19.8, 26, 10), (52.6, 26, 11),
                        (65, 22, 8), (64.64, 34, 6), (18.9, 8, 7), (15.9, 10, 4),
                        (48.95, 10.5, 9), (58.9, 7, 8), (23, 15, 5), (36.8, 14, 6)]:
        for i in range(count):
            smd(x, y+1.26*i, 'chip' if i%4 == 2 else 'ceramic')
    for i in range(6):
        smd(23.4+i*2.35, 23.1)
        smd(23.4+i*2.35, 41.75, 'chip')
        smd(40+i*1.98, 41.75)
    for x, y in [(14.7, 30), (24.3, 19.8), (42, 23.65), (54.6, 42.8), (62, 31.5)]:
        for i in range(4):
            add('substrate', cyl(x+i*1.12, y, TOP+.016, .27, .02))
            add('via', cyl(x+i*1.12, y, TOP+.036, .13, .02))

    label('RASPBERRY PI 4 MODEL B', 31.6, 46.4, 1.12)
    label('J2', 45.8, 46.5, .98)
    label('POE', 56.15, 46.5, 1.08)
    label('GPIO', 21.3, 49, .96)
    label('DISPLAY', 7.32, 29, .98, angle=0)
    label('CAMERA', 42.35, 16.56, .98, angle=0)
    label('USB C', 11.5, 8.29, 1)
    label('HDMI 0', 26, 9.2, 1.02)
    label('HDMI 1', 39.5, 9.2, 1.02)
    label('AUDIO', 53.6, 13.67, 1)
    label('ETHERNET', 65.15, 47.4, .94, angle=0)
    for y, name in [(9, 'USB 2'), (27, 'USB 3')]:
        label(name, 68, y, 1.12, angle=0)

    # Back of the board. The Pi 4 has its RAM on the component side.
    label('RASPBERRY PI 4', 37, 43, 1.45, .018, back=True)
    for x, y in [(9, 9), (13, 9), (15.7, 14.6), (19, 9), (24, 17), (28, 17),
                 (41, 12), (53, 14), (52, 33), (59, 17), (64, 36), (14, 41), (24, 43)]:
        add('pads', cyl(x, y, -.04, .76, .04))
    for x, y, n in [(17.7, 24, 8), (26, 29, 6), (28.2, 29, 6), (30.4, 29, 6),
                    (32.6, 29, 6), (42, 28, 6), (48, 14, 6), (57.5, 22, 7), (60, 35, 4)]:
        for i in range(n):
            smd(x, y+1.35*i, 'chip' if i%4 == 3 else 'ceramic', back=True)
    for i in range(8):
        add('metal', cyl(68+2.54*(i%2), 41.3+i*1.27, -.79, .79, .79))
    for x in (73, 80):
        for y in (39.5, 52):
            add('metal', cyl(x, y, -.85, 1.05, .85))
    for x in (76.4, 78.9):
        for i in range(5):
            add('metal', cyl(x, 23+i*2, -.75, .59, .75))


def populate(groups, version, top=TOP):
    """Component artwork shared by Raspberry Pi PCBs."""
    def add(color, part):
        groups.setdefault(color, []).append(part)

    def label(text, x, y, h, z=top+.018, color='silk', angle=-90, back=False):
        chars = {color: []}
        legend(chars, text, 0, 0, z, h, color)
        for char in chars[color]:
            char = char.rotate((0, 0, angle))
            if back:
                if version in ('pico2', 'zero2w'):
                    char = char.scale((1, 1, .8))
                char = char.rotate((180, 0, 0))
            add(color, char.translate((x, y, 0)))

    def trace(points, back=False, width=.19, color='track'):
        nodes = [box(x, y, -.016 if back else top, width, width, .016) for x, y in points]
        add(color, Solid.batch_boolean(
            [Solid.batch_hull([a, b]) for a, b in zip(nodes, nodes[1:])], OpType.Add))

    def smd(x, y, color='ceramic', back=False):
        z = -.51 if back else top+.016
        add(color, box(x, y, z, 1, .77, .49))
        for side in (-1, 1):
            add('metal', box(x+side*.65, y, z, .30, .8, .51))

    if version == 'pico2':
        pico_components(add, label, trace, top)
        return
    if version == 'zero2w':
        zero_components(add, label, trace, smd)
        return
    if version == '5':
        pi5_components(add, label, trace, smd)
    elif version == '4b':
        pi4_components(add, label, trace, smd)
    else:
        classic_components(add, label, trace, smd, version)

    # Rear solder joints and microSD slot.
    usb_rows = {'4b': (9, 27), '5': (29.1, 47)}
    for y in usb_rows.get(version, (29, 47)):
        for x in (71.4, 74):
            for dy in (-3.5, -1, 1, 3.5):
                add('metal', Solid.cylinder(.91, .35, .89, quality=12).translate((x, y+dy, -.91)))
        for x in (73, 80):
            for side in (-1, 1):
                add('metal', cyl(x, y+side*6.2, -.8, 1, .8))
    for i in range(8):
        if version != '4b':
            add('metal', cyl(67.4+2.54*(i%2), 5.8+i*1.27, -.79, .79, .79))
        add('contacts', box(14.6, 24.15+i*1.1, -.28, 1.2, .59, .28))
    label('MICRO SD', 7.7, 17.9, 1.16, 0, back=True)
    if version != '4b':
        label('RASPBERRY PI '+version[0], 43, 42.8, 1.38, .018, back=True)
    for y in (23, 33):
        if version != '2b':
            # Friction-fit socket with two separate stamped retaining fingers.
            add('tab', box(6.1, y, -1.49, 5.6, 1.12, .09))
            add('shield', box(6.4, y, -1.6, 5, .73, .11))
        else:
            add('socket', box(8, y, -1.50, 7.5, .82, .1))
            add('shield', box(7.1, y, -1.6, 5.7, .52, .10))
    if version != '2b':
        for i in range(8):
            add('metal', box(11.9, 24.15+i*1.1, -1.6, 1.85, .56, .10))


def classic_components(add, label, trace, smd, version):
    """Pi 2 B v1.1 and Pi 3 B v1.2, in the same PCB frame."""
    wireless = version == '3b'
    model = 'RASPBERRY PI 3' if wireless else 'RASPBERRY PI 2'

    # Ribbon tails, GPIO fan-out, HDMI, memory and the USB differential pairs.
    # These are visual cues under the solder mask, not a routing schematic.
    for i in range(10):
        trace([(8.6, 23+i), (11+i*.32, 23+i), (15+i*.32, 27+i), (21, 27+i)])
        trace([(28+i, 12.5), (28+i, 15+i*.36), (23+i, 20+i*.36), (23+i, 25)])
        trace([(9+i*.83, 30), (9+i*.83, 32+i*.42), (15+i*.83, 38+i*.42),
               (15+i*.83, 51)], back=True)
    for i in range(8):
        trace([(27+i, 38), (27+i, 40+i*.33), (32+i, 45+i*.33), (32+i, 50)])
        trace([(32, 26+i), (39, 26+i), (45, 20+i), (56, 20+i)], back=True)
        trace([(43, 9+i), (40, 9+i), (36, 13+i), (36, 25+i), (33, 28+i)])
    for i in range(4):
        for delta in (0, .47):
            y = 33.3+i*1.12+delta
            trace([(32, y), (39, y), (42, y-3), (49, y-3), (52, y), (56, y)])
            trace([(65, y), (67, y), (72, y+5), (80, y+5)], back=True)
    for x, y in [(10, 22), (14, 38), (37, 22), (37, 39), (45.8, 29.8), (51, 40.2), (66, 42)]:
        for i in range(4):
            add('substrate', cyl(x+i*1.12, y, TOP+.016, .27, .02))
            add('via', cyl(x+i*1.12, y, TOP+.036, .13, .02))

    # Moulded BGA on a dark green substrate, separate memory underneath.
    add('substrate', rounded(27, 31.5, TOP+.016, 14, 14, .38, .32))
    add('chip', rounded(27, 31.5, TOP+.396, 13.45, 13.45, 1.12, .35))
    add('mark', cyl(21.3, 37.2, TOP+1.516, .37, .025))
    label('BROADCOM', 27, 33, 1.24, TOP+1.516, 'mark')
    label('BCM2837' if wireless else 'BCM2836', 27, 30.75, 1.15, TOP+1.516, 'mark')
    add('substrate', rounded(27, 31.5, -.28, 14, 14, .26, .25))
    add('chip', rounded(27, 31.5, -1.2, 13.55, 13.55, .92, .35))
    label('LPDDR2', 27, 30.4, 1.32, 1.2, 'mark', back=True)
    label('1 GB', 27, 32.8, 1.18, 1.2, 'mark', back=True)

    # USB hub / Ethernet controller, its exposed lead ends and clock crystal.
    add('chip', rounded(60, 34.5, TOP+.09, 10, 10, 1.18, .28))
    for i in range(16):
        for side in (-1, 1):
            add('metal', box(60+side*5, 34.5+(i-7.5)*.55, TOP, .62, .28, .23))
            add('metal', box(60+(i-7.5)*.55, 34.5+side*5, TOP, .28, .62, .23))
    add('mark', cyl(56.1, 38.4, TOP+1.27, .33, .02))
    label('LAN9514', 60, 34.5, 1.09, TOP+1.27, 'mark')
    add('substrate', rounded(60, 24.7, TOP, 4.8, 3.4, .45, .35))
    add('shield', rounded(60, 24.7, TOP+.45, 4.4, 3, .64, .48))
    label('25', 60, 24.7, .85, TOP+1.09, 'mark')

    # Switching regulator and shielded inductors beside the power inlet.
    add('chip', rounded(13.7, 12.4, TOP, 4.4, 4.4, 1.1, .22))
    for i in range(7):
        for sign in (-1, 1):
            add('metal', box(13.7+sign*2.2, 10.9+.5*i, TOP, .7, .27, .2))
    for x in (9.5, 14.2):
        add('metal', box(x, 17.8, TOP, 4, 2.45, .16))
        add('ferrite', rounded(x, 17.8, TOP+.16, 3.45, 3.7, 1.84, .4))
        label('4R7' if wireless else '2R2', x, 17.8, .78, TOP+2, 'mark')
    for x, y in [(20.9, 8), (51.5, 24.7), (50.1, 36.3), (63.8, 45)]:
        add('chip', box(x, y, TOP+.09, 2.25, 3, .92))
        for offset in (-1, 0, 1):
            add('metal', box(x, y+offset, TOP+.016, 3.3, .4, .22))

    for x, y, count in [(8, 8, 6), (18.2, 6, 11), (20.7, 11.6, 5), (11.4, 23.6, 8),
                        (17.7, 25.5, 10), (36.2, 26, 10), (39, 26, 6), (48.85, 10.1, 6),
                        (48, 23, 5), (52.7, 30.2, 8), (56, 22, 5), (67.1, 28.5, 10),
                        (60.3, 42, 3 if wireless else 4), (13.7, 41.7, 4), (39.7, 40.1, 3)]:
        for i in range(count):
            smd(x, y+i*1.25, 'chip' if i%4 == 2 else 'ceramic')
    for i in range(6):
        smd(22.5+i*2.45, 22.5)
        smd(22.5+i*2.45, 40.35, 'chip')
    if wireless:
        # Ceramic aerial and feed by the DSI socket. LEDs move to the power end.
        add('plastic', rounded(1.3, 45, TOP+.12, 1.55, 4.65, 1.08, .13))
        for y in (42.54, 47.46):
            add('metal', box(1.3, y, TOP, 1.8, .68, .12))
            add('shield', box(1.3, y, TOP+.12, 1.57, .27, 1.1))
        trace([(1.3, 42.54), (3, 42.54), (4.8, 44.34), (6.2, 44.34)], width=.32)
        smd(5.2, 44.34, 'chip')
        for y in (43.15, 45.53):
            smd(5.2, y)
        add('pads', cyl(6.7, 44.34, TOP, .52, .035))
        label('ANT', 4.9, 47.2, .95)

        # The unshielded radio package and its oscillator sit above the card slot
        # on the reverse. Keep the antenna corner clear of the mounting land.
        trace([(6.7, 44.34), (6.7, 43), (8.5, 41.2), (10.4, 41.2)], back=True, width=.32)
        add('substrate', rounded(10.4, 41.2, -.34, 5.2, 5.2, .32, .21))
        add('metal', rounded(10.4, 41.2, -.92, 4.8, 4.8, .58, .2))
        add('chip', cyl(8.55, 39.37, -.95, .18, .03))
        label('BCM', 10.4, 40.55, .81, .92, 'chip', back=True)
        label('43438', 10.4, 41.9, .71, .92, 'chip', back=True)
        add('substrate', rounded(10.4, 46.8, -.23, 3.65, 2.6, .23, .25))
        add('shield', rounded(10.4, 46.8, -.86, 3.22, 2.26, .63, .37))
        for x, y in [(6.4, 38), (6.4, 39.3), (6.4, 40.6), (14.9, 37.6),
                     (14.9, 38.9), (14.9, 43.1), (14.9, 44.4), (14.9, 45.7)]:
            smd(x, y, back=True)
        label('WLAN BT', 19.8, 46.4, .98, .018, back=True)
        label('J8', 54.8, 48, 1)
        label('J2', 56.9, 46.5, .95)
        for i in range(6):
            trace([(32, 27+i*.47), (37+i*.4, 27+i*.47), (41+i*.4, 23+i*.47),
                   (51, 23+i*.47)], width=.15)
            smd(41.8+i*2.15, 38, 'chip' if i%2 else 'ceramic', back=True)
        for i in range(3):
            smd(9.8+i*2.54, 36.35)
            smd(14.5, 23.6+i*1.25, 'chip')
        for x in (35.5, 37.8, 40.1, 42.4):
            smd(x, 19.6)
        for x in (20, 34):
            for y in (24, 39):
                dx, dy = (.76 if x>27 else -.76), (.75 if y<31 else -.75)
                add('silk', box(x, y, TOP+.018, 1.7, .19, .025) +
                    box(x+dx, y+dy, TOP+.018, .19, 1.5, .025))

    act, pwr = (11, 7.9) if wireless else (46.5, 43.8)
    for y, color, name in [(act, 'led', 'ACT'), (pwr, 'red', 'PWR')]:
        smd(1.8, y, 'plastic')
        add(color, box(1.8, y, TOP+.506, .95, .77, .36))
        label(name, 5, y, 1.02)

    label(model + ' MODEL B', 30, 45.7, 1.33)
    label('V1 2' if wireless else 'V1 1', 47.7, 45.7, 1.05)
    add('silk', cyl(48.2, 45.23, TOP+.018, .12, .025))
    label('GPIO', 10.6, 48, 1.12)
    label('RUN', 60.2 if wireless else 53.8, 48.5 if wireless else 43.6, .98)
    label('DISPLAY', 7.6, 29, 1.12, angle=0)
    label('CAMERA', 41.4, 8.3, 1.1, angle=0)
    label('HDMI', 31.7, 15.66, 1.48)
    label('PWR IN', 11.6, 7.12, .98)
    label('AUDIO', 53.5, 16.25, 1.14)
    label('ETHERNET', 63.5, 13.7, 1.1, angle=0)
    label('USB', 67, 47, 1.15, angle=0)

    # Underside test points, terminal solder joints and microSD spring cover.
    for x, y, count in [(17.7, 23, 7), (36.5, 24, 11), (48, 11, 6), (54.4, 30, 7), (65, 26, 9)]:
        for i in range(count):
            smd(x, y+i*1.4, 'chip' if i%3 == 1 else 'ceramic', back=True)
    for x, y in [(8, 9), (12, 9), (14, 13), (19, 9), (25, 17), (30, 17), (47, 30),
                 (51, 33), (57, 16), (66, 43), (64 if wireless else 63, 47), (15, 41), (21, 43), (33, 44)]:
        add('pads', cyl(x, y, -.04, .8, .04))


def board(version, diameter):
    # Drawing dimensions govern the outline, mounting pattern and edge port centers.
    # Small packages and connector internals are visual approximations.
    classic = version in ('2b', '3b')
    four = version == '4b'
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
        # Two unpopulated pairs along the front edge, J2 power and J7 video.
        for start in (17.13, 43.7):
            for x in (start, start+2.54):
                drill = cyl(x, 1.15, -.2, .5, TOP+.4)
                pcb -= drill
                for z in (-.02, TOP):
                    add('metal', cyl(x, 1.15, z, .92, .02) - drill)
    else:
        # The Pi 4 has three unpopulated J2 positions to the left of PoE.
        run_x, y = {'2b': (52.53, 46), '3b': (58.96, 46.5), '4b': (48, 46.5)}[version]
        for i in range(3 if four else 2):
            x = run_x + i*2.54
            drill = cyl(x, y, -.2, .5, TOP+.4)
            pcb -= drill
            for z in (-.02, TOP):
                land = box(x, y, z, 1.9, 1.9, .02) if x == run_x else cyl(x, y, z, .95, .02)
                add('metal', land - drill)
    add('pcb', pcb)
    # microSD opening faces -X.
    sd = box(7, 28, -1.6, 14, 14, 1.6) - box(5, 28, -1.4, 12, 12, 1.2)
    for y in (23, 33):
        sd -= (box(6.1, y, -1.7, 5.6, 1.12, .4) if version != '2b' else
               box(8, y, -1.7, 7.5, .82, .4))
    sd -= cyl(-.5, 28, -1.7, 3.5 if version != '2b' else 2.4, .45)
    if version != '2b':
        for i in range(8):
            sd -= box(11.9, 24.15+i*1.1, -1.7, 2.28, .75, .2)
    for i in range(8):
        component('contacts', 7.5, 24.15+i*1.1, 5, .58, .12, -.32)
    add('metal', sd)
    component('socket', 10.5, 28, 1, 12, 1.2, -1.4)

    def header(x, y, columns):
        for i in range(columns):
            for row in (-1.27, 1.27):
                px = x+(i-(columns-1)/2)*2.54
                cell = CrossSection.square((1.98, 1.98), center=True).offset(.27, quality=8)
                add('socket', cell.extrude(2.5).translate((px, y+row, TOP)))
                add('contacts', Solid.batch_hull([box(px, y+row, TOP+2.5, .64, .64, 5.6),
                                                  box(px, y+row, TOP+8.45, .29, .29, .05)]))
                add('pads', cyl(px, y+row, -.04, .91, .04))
                component('metal', px, y+row, .58, .58, .45, -1.15)
                add('metal', cyl(px, y+row, -.7, .65, .66))
    header(32.5, 52.5, 20)
    if not classic:
        header(61.5, 9.5 if five else 46.5, 2)

    # Recessed port faces on the +X edge.
    edge = 87.1 if classic else 88
    usb = [(29, False), (47, False)] if classic else (
        [(29.1, True), (47, False)] if five else [(9, False), (27, True)])
    for y, high_speed in usb:
        shell = box(edge-8.75, y, TOP, 17.5, 13.3, 16)
        for z in (TOP+3.85, TOP+12.15):
            shell -= box(edge-5, y, z-2.7, 12, 12.35, 5.4)
            component('usb3' if high_speed else 'socket', edge-5.8, y, 10.4, 11.6, 1.55, z+.35)
            for offset in (-3.5, -1, 1, 3.5):
                component('contacts', edge-5, y+offset, 6, .6, .13, z+.22)
            if high_speed:
                for offset in (-4, -2, 0, 2, 4):
                    component('contacts', edge-9.46, y+offset, 2.2, .53, .13, z+.22)
        for offset in (-3, 3):
            shell -= box(edge-4, y+offset, TOP+14.5, 6, 2, 2)
            component('metal', edge-4.5, y+offset, 5, 1.5, .45, TOP+15.35)
        # Stamped retention tabs and a folded seam on each dual USB shield.
        for dy in (-3, 3):
            shell -= box(edge-12, y+dy, TOP+15.2, 3.5, 1.7, 1.2)
            component('tab', edge-12.25, y+dy, 3, 1.55, .28, TOP+15.28)
            component('tab', edge-4.5, y+dy, 5, 1.5, .1, TOP+15.8)
        shell -= box(edge-8.75, y, TOP+15.81, 17.6, .18, .3)
        for sign in (-1, 1):
            for z in (3.85, 12.15):
                shell -= box(edge-6, y+sign*6.4, TOP+z-.78, 4.7, 1.3, 1.56)
                component('tab', edge-6.25, y+sign*6.26, 4.2, .32, 1.36, TOP+z-.68)
        add('metal', shell)
    y = 10.25 if classic else 10.2 if five else 45.75
    jack = box(edge-10.75, y, TOP, 21.5, 15.6, 13.5)
    jack -= box(edge-6, y, TOP+3.5, 14, 12, 8.5)
    jack -= box(edge-6, y, TOP+1, 14, 6, 3)
    component('socket', edge-12.5, y, 1, 12, 8.5, TOP+3.5)
    for i in range(8):
        spring = box(0, 0, 0, 9.5, .42, .3).rotate((0, -13, 0))
        add('contacts', spring.translate((edge-7.25, y+i-3.5, TOP+10.27)))
    for side, color in [(-5.4, 'led'), (5.4, 'contacts')]:
        jack -= box(edge, y+side, TOP+1, 2, 2.7, 1.55)
        component(color, edge-.5, y+side, 1, 2.7, 1.55, TOP+1)
    for side in (-1, 1):
        jack -= box(edge-12, y+side*5, TOP+13.22, 7.5, 1.7, .4)
        component('tab', edge-12.25, y+side*5, 6.9, 1.4, .21, TOP+13.22)
        component('tab', edge-9, y+side*7.86, 15, .12, 1.15, TOP+9.85)
    component('tab', edge-3.1, y, 1.5, 13.5, .06, TOP+13.5)
    component('socket', edge-6, y, 12, 11.9, .35, TOP+11.65)
    add('metal', jack)

    def front_port(x, w, depth, h, lip):
        if not classic and w > 8:
            # Rotate the shared USB-C shell from its -X opening to the front edge.
            port = defaultdict(list)
            usb_c(port, -lip, TOP)
            colors = {'steel': 'tab', 'black': 'socket', 'gold': 'contacts'}
            for color, pieces in port.items():
                for piece in pieces:
                    add(colors.get(color, color), piece.rotate((0, 0, 90)).translate((x, 0, 0)))
            return
        # Full-size HDMI, micro-HDMI and micro-B openings.
        inset = 1.6 if w > 10 else .88
        def profile(a, b, chamfer, length):
            corners = [(-a+chamfer, 0), (a-chamfer, 0), (a, chamfer),
                       (a, b), (-a, b), (-a, chamfer)]
            return CrossSection([corners]).extrude(length).rotate((90, 0, 0))
        shell = profile(w/2, h, inset, depth).translate((x, depth-lip, TOP))
        shell -= profile(w/2-.35, h-.7, inset-.2, depth).translate((x, depth-lip-1, TOP+.35))
        for sign in (-1, 1):
            shell -= box(x+sign*w*.24, 1.3, TOP+h-.5, w*.12, 1.7, .65)
            component('tab', x+sign*w*.24, 1.42, w*.1, 1.46, .22, TOP+h-.35)
        add('metal', shell)
        micro_hdmi = not classic
        count = 10 if w > 10 or micro_hdmi else 5
        contact_pitch = .5 if micro_hdmi else .98 if count == 10 else .65
        component('socket', x, depth/2-lip, w*.77, depth-2, h*.18, TOP+h*.43)
        for i in range(count):
            px = x+(i-(count-1)/2)*contact_pitch
            component('contacts', px, 1, .34, 2.5, .08, TOP+h*.61)
        pitch = .32 if micro_hdmi else .55
        for i in range(19 if count == 10 else 5):
            component('metal', x+(i-(9 if count == 10 else 2))*pitch, depth-lip+.56,
                      .19 if micro_hdmi else .28, 1.12, .23)

    if classic:
        front_port(10.6, 7.5, 6, 3, 1)
        front_port(32, 14.5, 12, 6.5, 1.5)
    else:
        front_port(11.2, 9.2, 7.5, 3.2, 1.5)
        for x in ([25.8, 39.2] if five else [26, 39.5]):
            front_port(x, 6.8, 8, 3, 1.5)
    if not five:
        bore = cyl(0, 0, 0, 1.75, 10).rotate((-90, 0, 0)).translate((53.5, 0, TOP+3))
        add('socket', box(53.5, 5.75, TOP, 6, 11.5, 6) - bore)
        rim = cyl(0, 0, 0, 2.37, .22) - cyl(0, 0, -.1, 1.75, .5)
        add('tab', rim.rotate((90, 0, 0)).translate((53.5, -2.53, TOP+3)))
        for side in (-1, 1):
            for y in (1, 4, 8.5):
                component('metal', 53.5+side*3.6, y, 1.2, 1.3, .32)
        barrel = cyl(0, 0, 0, 3, 2.75) - cyl(0, 0, -1, 1.75, 5)
        barrel -= cyl(0, 0, 2.53, 2.37, .3)
        add('socket', barrel.rotate((90, 0, 0)).translate((53.5, 0, TOP+3)))

    def ribbon(x, y, length, height, count=15, pitch=1):
        latch = box(x, y, TOP+height-.8, 2.95, length, .8)
        channel = box(x, y, TOP+1.5, .85, (count+2)*pitch, height)
        add('plastic', box(x, y, TOP, 2.75, length, height-.8) - channel)
        add('socket', latch - channel)
        for i in range(count):
            py = y+(i-(count-1)/2)*pitch
            component('metal', x+1.95, py, 1.15, .48*pitch, .27)
            component('contacts', x+.28, py, .28, .42*pitch, height-1.95, TOP+1.5)

    if five:
        ribbon(3, 29, 11, 3.5, 16, .5)
        for x in (48.8, 55):
            ribbon(x, 8.5, 15.5, 4.1, 22, .5)
    else:
        ribbon(45 if classic else 45.5, 11.5, 22.5, 5.5)
        ribbon(4, 28, 22, 5.5)
    populate(groups, version)
    return groups


def micro_b(add, top, center):
    # Micro-B shell, flared lip, spring windows, insulated tongue and five tails.
    def shell_section(w, h, bevel):
        return CrossSection([(-w+bevel, 0), (w-bevel, 0), (w, bevel),
                             (w, h), (-w, h), (-w, bevel)])

    section = shell_section(3.75, 2.8, .78)
    shell = section.extrude(6) + shell_section(4, 2.8, .87).extrude(.44).translate((0, 0, 5.56))
    shell -= section.offset(-.24).extrude(5.6).translate((0, 0, .54))
    shell = shell.rotate((90, 0, -90)).translate((4.7, center, top))
    for sign in (-1, 1):
        y = center+sign*2.35
        shell -= rounded(.93, y, top+2.44, 1.98, .83, .52, .23)
        add('tab', rounded(1.12, y, top+2.4, 1.54, .62, .15, .16))
        add('metal', box(3.94, center+sign*3.99, top, 1.56, .48, .24))
    add('metal', shell)
    add('socket', box(4, center, top+.34, .32, 5.75, 2.03))
    add('socket', rounded(1.51, center, top+1.34, 4.66, 4.55, .54, .22))
    for i in range(-2, 3):
        add('contacts', box(1.6, center+i*.65, top+1.27, 4.44, .29, .07))
        add('metal', box(5.22, center+i*.65, top, 1.04, .31, .23))


def zero_components(add, label, trace, smd):
    """Zero 2 W. The Mini HDMI and Micro-B sockets open toward -Y."""
    def front_usb(x):
        def place(color, part):
            add(color, part.rotate((0, 0, 90)).translate((x, 0, 0)))
        micro_b(place, TOP, center=0)

    for x, name in [(41.4, 'USB'), (54, 'PWR IN')]:
        front_usb(x)
        label(name, x, 6.66, .97)

    # Type C Mini HDMI shell with a stepped opening and two rows of contacts.
    profile = CrossSection([(-4.3, 0), (4.3, 0), (5.45, 1.15),
                            (5.45, 3.3), (-5.45, 3.3), (-5.45, 1.15)])
    shell = profile.extrude(7.5) - profile.offset(-.28).extrude(7).translate((0, 0, .63))
    shell = shell.rotate((90, 0, 0)).translate((12.4, 6.95, TOP))
    for sign in (-1, 1):
        x = 12.4+sign*2.83
        shell -= rounded(x, 2.12, TOP+2.9, 1.43, 2.9, .54, .22)
        add('tab', rounded(x, 2.47, TOP+2.96, 1.15, 2.16, .19, .16))
        add('metal', box(12.4+sign*5.65, 4.65, TOP, .4, 2.26, .24))
    add('metal', shell)
    add('socket', rounded(12.4, 3.42, TOP+1.23, 8.44, 5.8, .72, .24))
    for row, count in enumerate((10, 9)):
        for i in range(count):
            add('contacts', box(12.4+(i-(count-1)/2)*.8, 2.51, TOP+1.16+row*.79, .37, 3.34, .07))
    for i in range(19):
        add('metal', box(12.4+(i-9)*.5, 7.46, TOP, .25, 1.02, .22))
    label('HDMI', 12.4, 9, 1.16)

    # Top-side microSD socket, open card mouth at the left edge.
    sd = box(7.4, 16.9, TOP, 11.5, 12, 1.6) - box(6.6, 16.9, TOP+.15, 11.5, 11.4, 1.2)
    sd -= cyl(1, 16.9, TOP+1.3, 3.35, .43)
    for sign in (-1, 1):
        y = 16.9+sign*4.29
        sd -= rounded(6.7, y, TOP+1.3, 5.63, 1.2, .44, .23)
        add('tab', rounded(6.97, y, TOP+1.36, 5.09, .93, .12, .23))
        add('shield', box(6.64, y, TOP+1.48, 3.75, .6, .09))
    for i in range(8):
        y = 16.9+(i-3.5)*1.1
        sd -= box(11.25, y, TOP+1.3, 1.6, .61, .44)
        add('contacts', box(9.48, y, TOP+.15, 5.72, .55, .14))
        add('metal', box(13.71, y, TOP, 1.12, .53, .24))
    add('metal', sd)
    label('MICRO SD', 7.39, 16.9, .8, TOP+1.6, 'ferrite')

    # 22-way CSI connector. Keep the 0.5 mm pitch exposed along the latch.
    slot = box(63.87, 15, TOP+.34, 3, 12, .39)
    add('socket', box(62.975, 15, TOP, 2.85, 16.2, 1.3) - slot)
    add('plastic', box(64.7, 15, TOP+.73, .6, 15, .57))
    for sign in (-1, 1):
        add('tab', box(61.02, 15+sign*7.15, TOP, 1.06, 1.2, .28))
    for i in range(22):
        y = 15+(i-10.5)*.5
        add('metal', box(60.99, y, TOP, 1.12, .24, .2))
        add('contacts', box(63.38, y, TOP+.34, 2, .24, .09))
    label('CAMERA', 59.53, 14.89, .95, angle=0)

    # RP3A0 integrates processor and memory. The adjacent can shields the radio.
    add('substrate', rounded(27.35, 14.05, TOP+.016, 15, 15, .384, .32))
    add('chip', Solid.batch_hull([
        rounded(27.35, 14.05, TOP+.4, 14.6, 14.6, .65, .35),
        rounded(27.35, 14.05, TOP+1.21, 14.2, 14.2, .04, .35)]))
    add('mark', cyl(21.3, 8, TOP+1.25, .35, .025))
    label('RP3A0-AU', 27.35, 15.43, 1.4, TOP+1.25, 'mark')
    label('512MB', 27.35, 12.78, 1.04, TOP+1.25, 'mark')
    add('tab', rounded(43.8, 13.65, TOP+.016, 12.2, 12.2, .23, .6))
    add('metal', rounded(43.8, 13.65, TOP+.246, 11.86, 11.86, 1.004, .63))
    add('shield', rounded(43.8, 13.65, TOP+1.25, 11.4, 11.4, .25, .7))
    for sign in (-1, 1):
        for offset in (-3.82, 0, 3.82):
            add('tab', box(43.8+sign*6, 13.65+offset, TOP+.246, .14, 1.9, .83))
            add('tab', box(43.8+offset, 13.65+sign*6, TOP+.246, 1.9, .14, .83))
    label('WLAN', 43.8, 14.78, 1.23, TOP+1.5, 'ferrite')
    label('BT', 43.8, 12.54, 1.05, TOP+1.5, 'ferrite')
    trace([(30.8, 4.7), (25, .84), (36.65, .84), (31.22, 4.7)], width=.42, color='ceramic')
    trace([(31, 4.8), (34, 4.8), (38.3, 9.1)], width=.23)
    for x in (29.95, 32.05):
        smd(x, 5.68, 'chip')

    # Power section, crystal, activity LED and local decoupling.
    add('chip', rounded(55.5, 13.5, TOP+.12, 3, 3, .88, .16))
    add('mark', cyl(54.65, 12.65, TOP+1, .2, .022))
    for sign in (-1, 1):
        for i in range(6):
            add('metal', box(55.5+sign*1.63, 12.25+i*.5, TOP+.016, .57, .25, .104))
    add('metal', box(52.73, 9.52, TOP+.016, 4, 3.42, .24))
    add('ferrite', rounded(52.73, 9.52, TOP+.256, 3.64, 3.64, 1.344, .44))
    label('2R2', 52.73, 9.52, .81, TOP+1.6, 'mark')
    add('tab', rounded(16.52, 16.2, TOP+.016, 2.48, 3.3, .24, .3))
    add('shield', rounded(16.52, 16.2, TOP+.256, 2.21, 3.01, .64, .37))
    smd(53.2, 22.7, 'plastic')
    add('led', rounded(53.2, 22.7, TOP+.506, .95, .76, .25, .12))
    label('ACT', 56.4, 22.7, .91)
    label('ZERO 2 W', 27.35, 23.03, 1.23)
    label('GPIO', 16.3, 23.24, .93)
    for x, y, n in [(18.68, 11.6, 8), (36.25, 9.44, 9), (51.37, 12.5, 7),
                    (58.07, 8.25, 3), (58.07, 16, 5), (15.64, 11.2, 3),
                    (21.16, 2.13, 4), (23.6, 2.13, 4)]:
        for i in range(n):
            smd(x, y+i*1.18, 'chip' if i%4 == 2 else 'ceramic')
    for x, y, n in [(15.27, 21.06, 2), (38.96, 21.42, 6), (53.35, 17.72, 2),
                    (53.35, 19.46, 2), (55.95, 9.35, 1)]:
        for i in range(n):
            smd(x+i*1.94, y, 'ceramic' if i%3 else 'chip')
    for i in range(7):
        trace([(14, 13+i), (16, 13+i), (18.6, 15.6+i), (21, 15.6+i)], width=.15)
        trace([(11+i*.84, 7.9), (11+i*.84, 9+i*.44), (14+i*.84, 12+i*.44), (20, 12+i*.44)])
        trace([(35, 11+i*.94), (45, 11+i*.94), (49, 15+i*.94), (61, 15+i*.94)])
    for i in range(5):
        trace([(26+i*1.3, 21), (26+i*1.3, 22.3), (27+i*1.3, 23.3), (27+i*1.3, 24.36)])
    for x, y in [(14.86, 18.61), (38.92, 23.21), (45.09, 23.21), (52.64, 16.17)]:
        for i in range(4):
            add('substrate', cyl(x+i*.87, y, TOP+.016, .25, .02))
            add('via', cyl(x+i*.87, y, TOP+.036, .12, .022))

    # RP-008361-DS gives X from the left in the underside view, with GPIO at the top.
    # Mirror only X to map the 23 pad centres into component-side coordinates.
    for x, y, name in [(5.15, 8.8, 'ACT'), (6.3, 18.98, 'CORE'), (8.37, 22.69, 'RUN'),
                       (8.75, 11.05, '5V'), (11.21, 6.3, '5V'), (10.9, 3.69, 'GND'),
                       (17.29, 2.41, 'GND'), (22.55, 1.92, 'DP'), (24.68, 1.92, 'DM'),
                       (39.9, 7.42, 'OTG'), (42.03, 8.42, '1V8'), (45.58, 3.17, 'TV'),
                       (49.38, 3.05, 'GND'), (55.99, 22.87, 'GND'), (48.55, 22.44, '3V3'),
                       (25.13, 19.55, 'BT'), (27.7, 19.2, 'WL')]:
        add('pads', cyl(65-x, y, -.02, .82, .02))
        # On the underside, offset the legend toward free space beside each land.
        dx = -1 if name in ('OTG', 'BT', '3V3') or x == 55.99 else 1
        if name in ('DP', 'DM'):
            label(name, 65-x, y+1.63, .78, 0, angle=90, back=True)
        else:
            label(name, 65-x-dx*(1.12+len(name)*.42), y, .84, 0, angle=90, back=True)
    for x, y in [(60.95, 18.45), (58.2, 16.42), (58.13, 20.42),
                 (60.65, 21.1), (57.78, 13.57), (60.8, 15.22)]:
        add('pads', cyl(65-x, y, -.02, .76, .02))
    label('RASPBERRY PI', 33.65, 14.23, 1.52, 0, angle=90, back=True)
    label('ZERO 2 W', 33.65, 11.22, 1.34, 0, angle=90, back=True)
    label('HDMI', 12.4, 1.25, 1.03, 0, angle=90, back=True)
    label('SD', 5.7, 11.55, .91, 0, angle=90, back=True)
    for i in range(6):
        trace([(8.5, 14+i), (12, 14+i), (16, 10+i), (21, 10+i)], back=True, width=.14)
        trace([(42, 16+i*.72), (45, 16+i*.72), (49, 12+i*.72),
               (54, 12+i*.72)], back=True, width=.13)


def pico_components(add, label, trace, top):
    """Pico 2 in the mounting frame used by PIP, USB to the left."""
    micro_b(add, top, center=10.5)

    # Side contacts and pin-one witness on the RP2350A QFN-60.
    add('chip', rounded(26, 10.5, top+.09, 7, 7, .81, .16))
    for i in range(15):
        offset = (i-7)*.4
        for sign in (-1, 1):
            add('metal', box(26+3.56*sign, 10.5+offset, top+.016, .46, .21, .074))
            add('metal', box(26+offset, 10.5+3.56*sign, top+.016, .21, .46, .074))
    add('mark', cyl(23.1, 7.6, top+.9, .22, .02))
    label('RP2350A', 26, 10.5, .82, top+.9, 'mark')

    # Serial flash, 12 MHz crystal, regulator and power inductor.
    add('chip', rounded(33, 7.6, top+.09, 2.5, 3.3, .71, .14))
    for i in range(4):
        for sign in (-1, 1):
            add('metal', box(33+1.39*sign, 7.6+(i-1.5)*.65, top+.016, .51, .32, .074))
    add('mark', cyl(32.16, 6.35, top+.8, .15, .02))
    label('4MB', 33, 7.6, .61, top+.8, 'mark')
    add('tab', rounded(19.1, 6.3, top+.016, 3.2, 2.5, .26, .21))
    add('shield', rounded(19.1, 6.3, top+.276, 2.91, 2.22, .52, .36))
    label('12', 19.1, 6.3, .87, top+.796, 'ferrite')
    add('chip', rounded(10.8, 13.4, top+.09, 2.5, 2.5, .76, .12))
    for i in range(5):
        for sign in (-1, 1):
            add('metal', box(10.8+(i-2)*.45, 13.4+sign*1.35, top+.016, .23, .46, .074))
    add('mark', cyl(10.03, 12.62, top+.85, .15, .02))
    add('metal', box(6.32, 16.4, top+.016, 2.85, 1.86, .22))
    add('ferrite', rounded(6.32, 16.4, top+.236, 2.6, 2, .86, .22))
    label('2R2', 6.32, 16.4, .58, top+1.096, 'mark')

    # GP25 LED and tactile switch with a stamped bezel, four tabs and white cap.
    add('plastic', rounded(4.86, 4.8, top, .85, 1.65, .56, .12))
    for sign in (-1, 1):
        add('metal', box(4.86, 4.8+sign*.99, top, .88, .33, .28))
    add('led', rounded(4.86, 4.8, top+.56, .72, .96, .18, .16))
    label('LED', 6.12, 4.8, .77, angle=0)
    add('socket', rounded(12, 7, top+.02, 4.5, 3.5, .67, .28))
    add('metal', rounded(12, 7, top+.69, 4.45, 3.45, .21, .28) -
        cyl(12, 7, top+.67, 1.45, .26))
    add('plastic', cyl(12, 7, top+.69, 1.35, .81))
    add('silk', Solid.cylinder(.15, 1.35, 1.21, quality=32).translate((12, 7, top+1.5)))
    for dx in (-1.79, 1.79):
        for dy in (-1.18, 1.18):
            add('tab', cyl(12+dx, 7+dy, top+.9, .18, .07))
            add('metal', box(12+dx, 7+dy*1.77, top+.016, .84, .68, .21))
    label('BOOTSEL', 12, 3.58, .91)
    label('PICO 2', 41.06, 10.5, 1.78)
    label('DEBUG', 47.36, 10.5, .97, angle=0)

    # Representative masked traces and local bypass capacitors.
    for sign in (-1, 1):
        for i in range(6):
            y = 10.5+sign*(.45+i*.67)
            trace([(29.5, y), (34+i*.52, y), (37+i*.52, y+sign*3),
                   (39+i*.52, y+sign*3)], width=.14)
            trace([(22.5, y), (17-i*.46, y), (15-i*.46, y+sign*2)], width=.14)
        for i in range(4):
            x = 25.5+(i+4.5)*2.54
            trace([(x, 10.5+sign*8), (x, 10.5+sign*(7-i*.5)),
                   (x-2.4, 10.5+sign*(4.6-i*.5))], width=.16)
    for x, y, count in [(7.6, 13.4, 3), (10.7, 16.5, 5), (14, 13.4, 2),
                        (18.7, 13.2, 5), (23, 5.45, 3), (27, 5.45, 3),
                        (32.6, 10.8, 4), (26, 15.58, 6), (19.15, 8.86, 3),
                        (7.5, 7.5, 2), (31, 14.3, 2), (16, 5.34, 1)]:
        for i in range(count):
            px = x+(i-(count-1)/2)*1.12
            add('chip' if i == 2 else 'ceramic', box(px, y, top+.016, .6, .82, .46))
            for end in (-.55, .55):
                add('metal', box(px, y+end, top+.016, .65, .28, .5))
    for x, y in [(15, 10.2), (16, 15.5), (30.7, 4.28), (32.8, 16.8), (39, 6.6), (42, 14.9)]:
        for i in range(3):
            add('substrate', cyl(x+i*.93, y, top+.016, .24, .02))
            add('via', cyl(x+i*.93, y, top+.036, .12, .02))

    # Back-side ink stays within the 0.02 mm pad depth used as the PIP seat.
    rows = ['GP0 GP1 GND GP2 GP3 GP4 GP5 GND GP6 GP7 GP8 GP9 GND GP10 GP11 GP12 GP13 GND GP14 GP15',
            'VBUS VSYS GND EN 3V3 VREF GP28 AGND GP27 GP26 RUN GP22 GND GP21 GP20 GP19 GP18 GND GP17 GP16']
    for side, row in zip((-1, 1), rows):
        for i, name in enumerate(row.split()):
            # Pull the first and last legends inward to clear the mounting rings.
            x = 25.5+(i-9.5)*2.54
            x = min(max(x, 4.42+1.25*i), 46.58-1.25*(19-i))
            label(name, x, 10.5+side*5.42, .78, 0, angle=0, back=True)
    for i, name in enumerate(('SWCLK', 'GND', 'SWDIO')):
        label(name, 46, 7.96+i*2.54, .81, 0, back=True)
    label('RASPBERRY PI PICO 2', 32.2, 10.5, 1.06, 0, back=True)
    # USB shell lands and test points, following the footprint in Figure 5.
    for sign in (-1, 1):
        add('metal', rounded(1.5, 10.5+sign*2.725, -.02, 1.8, 1.1, .02, .54))
        add('metal', rounded(4.53, 10.5+sign*2.425, -.02, 1.45, 1.05, .02, .51))
    for x, y in [(1.2, 9.5), (1.2, 11.5), (4.5, 10.5), (8, 8), (10.5, 8), (13, 8), (20.5, 11.5)]:
        add('pads', rounded(x, y, -.02, 1.5, 1.5, .02, .3))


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

    def drill(x, y, radius):
        tool = cyl(x, y, -1, radius, top+2)
        drills.append(tool)
        return tool

    for x, y in holes:
        tool = drill(x, y, diameter/2)
        for z in (-.02, top):
            add('pads', cyl(x, y, z, 1.85 if pico else 3, .02) - tool)

    # The Pico also has a plated half hole at each castellated edge.
    def pad(x, y, dx=0, dy=0, square=False):
        # Keep a 1 mm finished bore after plating the barrel and edge half-hole.
        def plated(px, py):
            drill(px, py, .55)
            tool = cyl(px, py, -1, .5, top+2)
            barrel = cyl(px, py, 0, .55, top) - tool
            add('pads', barrel ^ outline if pico else barrel)
            return tool
        bore = plated(x, y)
        notch = plated(x+dx, y+dy) if dx or dy else None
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

    populate(groups, version, top)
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
        revision = {'2b': '1.1', '3b': '1.2'}.get(version)
        layout = {'4b': 'Pi 4 B', '5': 'Pi 5', 'pico2': 'Pico 2', 'zero2w': 'Zero 2 W'}.get(version)
        entries[key] = dict(
            name=name, facet='controllers', facetName='Controllers & Computers',
            spec=f'PCB {length} × {width} mm · 4 × {fastener}',
            description=description + f' Mounting pitch {pitch_x:g} × {pitch_y:g} mm.',
            credit='Deck2000 · Original layout mesh based on Raspberry Pi mechanical drawings',
            source=source, license='Mesh notes', licenseId=FAMILY,
            changes=(f'Revision {revision} layout with simplified traces, connector internals and package markings. '
                     'Component heights and small device positions are approximate.' if revision else
                     f'Representative {layout} layout. Traces, chip markings, small component positions and connector '
                     'internals are approximate. Check clearance on the actual revision.'),
            placement=dict(kind='pcb', holes=[[round(x-cx, 5), round(y-cy, 5)] for x, y in holes],
                           bottom=round(-cz, 5), diameter=diameter, fastener=fastener))
        deck9_layout.register(key, entries[key]['placement'])
        register_chick(key, entries[key]['placement'])
        register_duo(key, entries[key]['placement'])
    path.write_text(json.dumps(entries, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
