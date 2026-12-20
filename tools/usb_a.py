"""Generate the snap-in USB-A power socket, fit model and plate with manifold3d 4.0.0."""
from collections import defaultdict
import json

from manifold3d import CrossSection, Manifold as Solid

from pcb import ROOT, box, cyl, export
from variant_mesh import DOCS, save_obj, save_stl

ID = 'electronics_usb_a_2_wire'
NAME = 'USB 2.0 Type-A · Snap-in power socket'
SOURCE = 'https://www.adafruit.com/product/6072'
FIT = 'connector_usb-a_024_015_018'
MOUNT = 'mount_usb-a_030_040_03'
COLORS = dict(case='25272c', metal='ced0ca', tongue='35363b', contact='d2ad64',
              red='d52f3a', black='242329')
PLATE = 3
# Z=0 at the back of the bezel. The port opens toward +Z.
BACK, FRONT = -15.8, 2.2


def rounded(w, d, radius, z, h):
    rect = CrossSection.square((w-2*radius, d-2*radius), center=True)
    return rect.offset(radius, quality=48).extrude(h).translate((0, 0, z))


def housing():
    bezel = Solid.batch_hull([rounded(24, 15, 3.1, 0, 1.48),
                              rounded(22.8, 13.8, 2.5, FRONT-.1, .1)])
    body = rounded(19.6, 9.6, 1.15, BACK, -BACK) + bezel
    # Leave space for each cantilever to deflect into the shell during insertion.
    profile = [(8.1,-13.6), (9.78,-13.6), (11.32,-5.1), (11.32,-4.75),
               (11.05,-4.75), (11.05,-4.15), (10.77,-4.15), (10.77,-3.6),
               (10.5,-3.6), (10.5,-3.1), (9.1,-3.1), (9.62,-5.25), (8.1,-12.1)]
    clip = CrossSection([profile]).extrude(5.4).rotate((90,0,0)).translate((0,2.7,0))
    for sign in (-1, 1):
        body -= box(sign*9.5, 0, -13.6, 2.8, 6.4, 13.6)
        body += clip if sign == 1 else clip.mirror((1,0,0))
    return body-rounded(14.55, 7.15, .66, -10.5, 14)


def socket():
    groups = defaultdict(list)
    groups['case'].append(housing())
    sleeve = rounded(14.55, 7.15, .66, -10.5, 12.22)
    mouth = rounded(13.45, 5.94, .46, -9.8, 12)
    groups['metal'].append(sleeve-mouth)
    groups['tongue'].append(box(0, -.99, -9.8, 11.25, 1.62, 10.77))
    for x in (-3.5, -1, 1, 3.5):
        length = 8.44 if abs(x)>2 else 7.65
        groups['contact'].append(box(x, -.09, -9.8, .83, .18, length))
    # Shorten both leads to keep the socket visible in layout previews.
    for y, color in [(-.86,'red'), (.86,'black')]:
        bend = CrossSection.circle(.72, quality=20).translate((9, 0))
        elbow = Solid.revolve(bend, quality=80, revolve_degrees=90).rotate((-90,0,180))
        elbow = elbow.translate((9, y, BACK-2))
        tail = cyl(0, 0, 0, .72, 6).rotate((0,90,0)).translate((9, y, BACK-11))
        groups[color].append(cyl(0, y, BACK-2, .72, 2)+elbow+tail)
    return groups


def mounting_plate():
    # Nominal 20 x 10 mm aperture plus 0.1 mm per side for the printed plate.
    plate = rounded(30, 40, 2.5, 0, PLATE)-rounded(20.2, 10.2, .65, -1, PLATE+2)
    for y in (-15, 15):
        for x in (-10, 0, 10):
            plate -= cyl(x, y, -1, 1.8, PLATE+2)
    return plate


def generate():
    groups = socket()
    frame = mounting_plate()
    # The printable socket has the same exterior with a solid liner and no leads.
    replica = groups['case'][0] + groups['metal'][0] + groups['tongue'][0]
    for solid in [replica, *(s for solids in groups.values() for s in solids)]:
        if (frame ^ solid.translate((0, 0, PLATE))).volume() > 1e-6:
            raise ValueError('USB-A socket intersects plate')
    for folder, name, solid, text in [
            (ROOT, FIT, replica, 'USB 2.0 Type-A snap-in socket. Print this unpowered replica to check panel fit. For the wired socket and pinout, open the Power helper.'),
            (DOCS/'parts', MOUNT, frame, 'USB 2.0 Type-A mounting plate. Feed the wires through the 20.2 x 10.2 mm opening and press the bezel flat until both clips catch. Use M3 screws on the 10 mm grid.')]:
        save_obj(folder/(name+'.obj'), solid, text)
        save_stl(folder/(name+'.stl'), solid, 'Deck2000 '+name+' in mm')
    text, center = export(NAME, groups, COLORS)
    (ROOT/(ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='power', facetName='Power', spec='USB-A female · 5 V · 2 wires',
        description='Snap the socket into the plate from the front. Check both side clips and leave room for the leads behind the panel.',
        source=SOURCE, credit='Deck2000 · Original geometry based on the supplied photo and Adafruit #6072',
        license='Mesh notes', previewRotation=[62, -10, -5],
        changes='Approximate 20 × 10 mm cutout. The bezel, body and clips are estimates. Leads shown shortened. Check your socket before printing.',
        placement=dict(kind='panelSocket', seat=[round(-v, 5) or 0 for v in center],
                       mount=MOUNT, mountSeat=[0, 0, PLATE/2], label='Mounting plate'))
    entries[FIT] = dict(
        name='USB 2.0 Type-A · Snap-in socket fit model', facet='power', facetName='Power',
        spec='24 × 15 × 18 mm · USB-A · Unpowered',
        description='Print this replica to test the panel opening and side clips. Use the wired socket helper for cable clearance and wiring.',
        source=SOURCE, credit=entries[ID]['credit'], license='Mesh notes', licenseId=ID,
        previewRotation=entries[ID]['previewRotation'],
        changes='Mechanical fit only. The replica omits the leads and contacts.',
        placement=dict(kind='panelSocket', fitFor=ID, seat=[0, 0, round(-(BACK+FRONT)/2, 5)],
                       mount=MOUNT, mountSeat=[0, 0, PLATE/2], label='Mounting plate'))
    path.write_text(json.dumps(entries, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
