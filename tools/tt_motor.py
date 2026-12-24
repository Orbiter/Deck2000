"""Rebuild the dual-shaft TT layout reference and flat mount with manifold3d 4.0.0."""
from collections import defaultdict
import json

from manifold3d import CrossSection, Manifold as Solid

from pcb import box, cyl, export
from variant_mesh import DOCS, save_obj, save_stl

MOTOR = 'motor_tt_dual_shaft'
DRIVE = 'tt-double-flat-5.4x3.6'
MOUNT = 'mount_tt_030_038_03'
SADDLE = 'mount_tt_saddle_036_027_007'
TT_PANEL = 'plate_tt_070_150_02'
SOURCE = 'https://www.electronicoscaldas.com/datasheet/TGP01D-A130_TT-Motor.pdf'
COLORS = dict(case='ffcf0a', seam='e2a510', shaft='fff4d9', steel='aeb7c2',
              cap='252733', clip='e0e5e9', brass='dda447', dark='504f4a')
# Drawing datum at the gearbox nose. The motor can extends toward -X.
HALF = 18.8 / 2
PITCH = 17.5
HOLE_X = -31.8
AXLE_X = -11.2
ENDS = (-HALF-9.5, 36.8-HALF-9.5)
SEAT_Y = 5
PLATE = 3


def along_x(x, r, length):
    return Solid.cylinder(length, r, quality=48).rotate((0, 90, 0)).translate((x, 0, 0))


def motor():
    groups = defaultdict(list)
    # Molded housing split at the midplane, radius 2.7 at the nose.
    side = CrossSection.square((34.3, 17.1), center=True).offset(2.7, quality=32)
    outline = side.translate((-19.85, 0)) ^ CrossSection.square((37, 22.5)).translate((-37, -11.25))
    tab = box(2.5, 0, -1.5, 5, 5, 3) - cyl(2.6, 0, -2, 1.4, 4)
    groups['case'].append(tab)
    for sign in (-1, 1):
        half = outline.extrude(HALF-.09).translate((0, 0, .09 if sign > 0 else -HALF))
        for y in (-PITCH/2, PITCH/2):
            half -= cyl(HOLE_X, y, -10, 1.5, 20)
            # Recessed case screws next to the chassis holes.
            z = HALF-1.6 if sign > 0 else -HALF
            half -= cyl(-35, y, z, 1.5, 1.6)
            face = sign*(HALF-.55)
            head = cyl(-35, y, face-1 if sign > 0 else face, 1.35, 1)
            for w,h in [(1.9,.35),(.35,1.9)]:
                head -= box(-35, y, face-.35, w, h, .7)
            groups['steel'].append(head)
        half -= cyl(AXLE_X, 0, -10, 2.78, 20)
        groups['case'].append(half)
    seam = outline.offset(-.18, quality=24).extrude(.18).translate((0, 0, -.09))
    for y in (-PITCH/2, PITCH/2):
        seam -= cyl(HOLE_X, y, -1, 1.5, 2)
    groups['seam'].append(seam - cyl(AXLE_X, 0, -1, 2.78, 2))
    groups['case'].append(cyl(-22.2, 0, HALF, 2.1, 2))
    # One continuous axle. Both ends have opposed flats and an axial pilot bore.
    shaft = cyl(AXLE_X, 0, ENDS[0], 2.7, 36.8)
    for sign, tip in zip((-1, 1), ENDS):
        collar = abs(tip)-HALF-7.9
        z = HALF if sign > 0 else -HALF-collar
        groups['case'].append(cyl(AXLE_X, 0, z, 3.6, collar) - cyl(AXLE_X, 0, z-1, 2.78, collar+2))
        start = tip-7.9 if sign > 0 else tip
        for offset in (-2.8, 2.8):
            shaft -= box(AXLE_X+offset, 0, start, 2, 7, 7.9)
        shaft -= cyl(AXLE_X, 0, tip-8 if sign > 0 else tip, .95, 8)
    groups['shaft'].append(shaft)

    # The collar, motor can and end cap are simplified from the reference photo.
    def can(x, length, radius, thickness):
        return along_x(x, radius, length) ^ box(x+length/2, 0, -thickness/2, length, 23, thickness)
    groups['case'].append(can(-46.5, 9.5, 11.25, 16.8))
    shell = can(-57.7, 11.2, 10.1, 15.6)
    for sign in (-1, 1):
        for z in (-1.6, 1.6):
            shell -= box(-56.7, 9.9*sign, z-.55, 2.5, 2.2, 1.1)
    groups['steel'].append(shell)
    cap = can(-62.5, 4.8, 9.9, 15.5)
    for side in (-1, 1):
        cap -= box(-60.2, side*9, -1.5, 5, 3, 3)
        terminal = box(-60, side*9.1, -.28, 4.6, 3, .56)
        groups['brass'].append(terminal - cyl(-60.3, side*9.4, -1, .77, 2))
    groups['cap'].extend([cap, along_x(-63.7, 4.6, 1.2)])
    groups['steel'].append(along_x(-64.2, 1.1, .5))
    # Wrap-around retaining clip with windows over the yellow latch blocks.
    clip = along_x(-63.55, 5.7, 1.05) - along_x(-64, 4.65, 2)
    for sign in (-1, 1):
        z = 8.4 if sign > 0 else -9.45
        arm = box(-52.15, 0, z, 21.3, 10, 1.05)
        arm -= box(-45.2, 0, z-.5, 5, 6, 2)
        clip += arm
        groups['case'].append(box(-44.5, 0, 8.4 if sign > 0 else -10, 3.3, 5.5, 1.6))
        clip += box(-63.025, 0, 4.7 if sign > 0 else -9.45, 1.05, 10, 4.75)
    groups['clip'].append(clip)
    return groups


def mount():
    # Flat T profile. The narrow tongue stops well behind the spinning shaft.
    foot = CrossSection.square((26, 6), center=True).translate((0, -14))
    tongue = CrossSection.square((8, 29), center=True).translate((0, 2.5))
    shoulder = CrossSection([(-11, -12), (11, -12), (4, -7), (-4, -7)])
    shape = (foot + tongue + shoulder).offset(2, quality=32)
    part = shape.extrude(PLATE)
    for x in (-10, 0, 10):
        part -= cyl(x, -14, -1, 1.8, PLATE+2)
    for y in (SEAT_Y-PITCH/2, SEAT_Y+PITCH/2):
        part -= cyl(0, y, -1, 1.65, PLATE+2)
    slot = Solid.batch_hull([cyl(0, SEAT_Y+s*2, -1, 2.25, PLATE+2) for s in (-1, 1)])
    return part-slot


def saddle():
    """Local X runs toward the axle. Print flat, lips up. Reversible top to bottom."""
    # The 1.5 mm web takes the place of loose washers. Both lips clear
    # the 22.5 mm housing by .25 and stop before the Sprint shelf ledge.
    web = CrossSection.square((32,23),center=True).offset(2,quality=32)
    part = web.extrude(1.5).translate((13,0,0))
    for sign in (-1,1):
        # Relieve both rear corners for the Sprint's shelf supports.
        part -= box(23,sign*14,-1,20,5,4)
        part += box(4.5,sign*12.5,1.4,14,2,5.6)
        part -= cyl(0,sign*PITCH/2,-1,1.45,4)
    part -= cyl(-22.2-HOLE_X,0,-1,2.55,4)
    part -= cyl(AXLE_X-HOLE_X,0,-1,8.2,4)
    return part


def generate():
    components = DOCS/'components'
    text, (cx, cy, cz) = export('TT motor with dual output shaft', motor(), COLORS)
    (components/(MOTOR+'.obj')).write_text(text, encoding='utf-8')
    path = components/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))

    def local(x, y, z):
        return [round(x-cx, 5), round(y-cy, 5), round(z-cz, 5)]

    entries[MOTOR] = dict(
        name='TT motor · Dual shaft', facetName='Servos, Motors & Drivers', spec='69.2 × 22.5 × 36.8 mm',
        previewRotation=[90, 0, 60],
        description='Twin 5.4 mm output ends with 3.6 mm flats. Two Ø3 mm chassis bores on 17.5 mm centers. Use the flat strut mount or the side-panel saddle.',
        credit='Deck2000 · Original layout mesh based on the TGP01D-A130 drawing and reference photo',
        source=SOURCE, license='Mesh notes',
        changes='Simplified case details, clip, terminals and motor can. Check your motor revision before printing.',
        placement=dict(kind='motor', drive=DRIVE, shaftEnds=[local(AXLE_X, 0, z) for z in ENDS],
                       diameter=3, pitch=PITCH, seat=local(HOLE_X, 0, -HALF),
                       oppositeSeat=local(HOLE_X,0,HALF),
                       mounts=[dict(mount=MOUNT,label='Flat strut mount',mountSeat=[0,SEAT_Y,PLATE/2]),
                               dict(mount=SADDLE,label='Side-panel saddle',mountSeat=[-13,0,-2])],
                       relatedParts={TT_PANEL:'Reversible TT motor plate'},
                       mountModels=['rat01','rat01-pack','rat01-sprint']))
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')

    support = saddle()
    save_obj(DOCS/'parts'/(SADDLE+'.obj'), support,
             'TT gearbox saddle for a 2 mm panel. Print with lips up. Fit the flat web against the panel, large hole around the axle. Use two M2.5 × 25 screws on 17.5 mm centers and two nuts.')
    save_stl(DOCS/'parts'/(SADDLE+'.stl'),support,SADDLE)

    plate = mount()
    save_obj(DOCS/'parts'/(MOUNT+'.obj'), plate,
             '30 x 38 x 3 mm TT motor side mount. Use two M2.5 through bolts at 17.5 mm pitch and two M3 screws on the 10 mm strut grid.')
    save_stl(DOCS/'parts'/(MOUNT+'.stl'), plate, 'Deck2000 TT motor mount in mm')


if __name__ == '__main__':
    generate()
