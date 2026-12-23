"""Generate the Daier KCD1-101 and its mounting frame with manifold3d 4.0.0."""
from collections import defaultdict
import json

from manifold3d import CrossSection, Manifold as Solid

from pcb import ROOT, box, cyl, export, legend
from variant_mesh import DOCS, save_obj, save_stl

ID = 'electronics_kcd1'
MOUNT = 'mount_kcd1_030_040_03'
PLATE = 3
NAME = 'KCD1-101 · Rocker switch'
SOURCE = 'https://www.ecbazis.hu/pdf/switchkcd1-101.pdf'
COLORS = dict(body='202328', inset='181a1e', bezel='383b40', spring='32353a',
              rocker='272a30', ink='f5f6ef', metal='c4c6c7', brass='c29049')
# Z = 0 is the panel face before centering. The long axis is X.
BODY_BASE = -11.2
TAB_X = (-7, 0)


def rounded(width, depth, radius, z, height):
    rect = CrossSection.square((width-2*radius, depth-2*radius), center=True)
    return rect.offset(radius, quality=48).extrude(height).translate((0, 0, z))


def housing(g):
    lower = rounded(21, 15, .95, 0, 1.2)
    upper = rounded(17.5, 11.6, .66, 1.9, .1)
    rim = Solid.batch_hull([lower, upper])
    g['bezel'].append(rim-rounded(15.7, 10.1, .7, -.1, 2.2))
    case = rounded(18.8, 12.7, .52, -10, 10)
    pivot = cyl(0, 0, -7, 1.12, 14).rotate((90, 0, 0)).translate((0, 0, -2.25))
    case -= pivot
    g['spring'].append(cyl(0, 0, -6.25, 1.03, 12.5).rotate((90, 0, 0)).translate((0, 0, -2.25)))
    for side in (-1, 1):
        # Relief behind the flexible end clip and recessed side label panel.
        case -= box(side*9.3, 0, -8.45, 1.65, 6.35, 8.55)
        case -= box(0, side*6.34, -8.9, 14.1, .35, 4.5)
        g['inset'].append(box(0, side*6.18, -8.87, 14.04, .03, 4.44))
    g['body'].append(case)
    # Serrated ramps drawn in the XZ plane and extruded across the switch.
    profile = [(8.475,-8.4),(9.23,-8.4),(10.47,-3.22),(10.47,-2.95),
               (10.13,-2.95),(10.13,-2.47),(9.85,-2.47),(9.85,-2.0),
               (9.6,-2.0),(9.6,-1.52),(8.97,-1.52),(9.68,-3.31),(8.475,-7.72)]
    clip = CrossSection([profile]).extrude(5.85).rotate((90, 0, 0)).translate((0, 2.925, 0))
    g['spring'].extend([clip, clip.mirror((1, 0, 0))])
    marks = defaultdict(list)
    legend(marks, 'KCD1-101', 0, 0, 0, 1.24, 'ink')
    for s in marks['ink']:
        label = s.rotate((0, 0, -90)).rotate((90, 0, 0)).translate((0, -6.195, -6.65))
        g['spring'].extend([label, label.rotate((0, 0, 180))])


def actuator(g):
    g['inset'].append(rounded(15.6, 10, .7, 0, .55))
    # A shallow cylindrical finger recess. The O end is depressed.
    def cutter(lift):
        return Solid.cylinder(14, 31.7, quality=160).translate((0, 0, -7)).rotate((90, 0, 0)).translate((-6.15, 0, 34.08+lift))
    cap = rounded(14.55, 9.28, .74, .55, 5.2)
    g['rocker'].append(cap-cutter(0))
    paint = cutter(0)-cutter(.045)
    ring = cyl(-4.4, 0, 1.9, 1.6, 4)-cyl(-4.4, 0, 1.8, 1.1, 4.2)
    g['ink'].extend([ring ^ paint, box(4.4, 0, 1.9, 3.25, .53, 4) ^ paint])


def terminals(g):
    # The blades are asymmetric and sit 7 mm apart. Their holes face X.
    for x in TAB_X:
        g['body'].append(box(x, 0, BODY_BASE, 2.75, 5.8, 1.2))
        g['brass'].append(box(x, 0, BODY_BASE-.32, 1.16, 5.22, .32))
        blade = Solid.batch_hull([box(x, 0, BODY_BASE-7.45, .6, 4.8, 7.13),
                                  box(x, 0, BODY_BASE-8.2, .4, 3.25, .1)])
        hole = cyl(0, 0, -1, 1.03, 2).rotate((0, 90, 0)).translate((x, 0, BODY_BASE-5.3))
        g['metal'].append(blade-hole)
    for x in (5.9, 7.8):
        g['body'].append(box(x, 0, BODY_BASE, 1.16, 5.8, 1.2))


def mounting_frame():
    frame = rounded(30, 40, 2.5, 0, PLATE)
    frame -= rounded(19.2, 13.2, .4, -1, PLATE+2)
    # Keep the effective panel thickness within 1–1.5 mm at both snap arms.
    recess = rounded(4.2, 9, 1, -1, PLATE-1.4+1)
    for side in (-1, 1):
        frame -= recess.translate((side*10.5, 0, 0))
        for x in (-10, 0, 10):
            frame -= cyl(x, side*15, -1, 1.8, PLATE+2)
    return frame


def generate():
    g = defaultdict(list)
    housing(g)
    actuator(g)
    terminals(g)
    frame = mounting_frame()
    for solids in g.values():
        for solid in solids:
            if (frame ^ solid.translate((0, 0, PLATE))).volume() > 1e-6:
                raise ValueError('KCD1-101 intersects mounting frame')
    save_obj(DOCS/'parts'/(MOUNT+'.obj'), frame,
             'KCD1-101 rocker switch frame. Print with the flat face down. Snap the switch into the 19.2 x 13.2 mm opening from the flat side. The rear recesses leave 1.4 mm lips for the clips. Use M3 screws on the 10 mm grid.')
    save_stl(DOCS/'parts'/(MOUNT+'.stl'), frame, 'Deck2000 KCD1-101 mounting frame in mm')
    text, (_, _, cz) = export(NAME, g, COLORS)
    (ROOT/(ID+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='connector', facetName='Connector', spec='Cutout 19.2 × 13.2 mm · SPST',
        description='Snap into a 1–1.5 mm panel from the front. The 21 × 15 mm bezel covers the opening. Leave 19.4 mm behind the panel face for the switch, plus room for insulated connectors and wiring.',
        source=SOURCE, credit='Deck2000 · Original geometry based on the Daier KCD1-101 drawing',
        license='Mesh notes', previewRotation=[-18, -16, 1],
        changes='Shown in the OFF position. Clip shape, actuator profile and terminal holes are approximate. Verify the panel fit on your switch.',
        placement=dict(kind='switch', seat=[0, 0, round(-cz, 5)],
                       mount=MOUNT, mountSeat=[0, 0, PLATE/2],
                       relatedParts={'plate_switch_080_050_008':'80 mm switch panel'}))
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
