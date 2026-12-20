"""Rebuild the TT wheel layout reference with manifold3d 4.0.0."""
import json

from manifold3d import CrossSection, Manifold as Solid, OpType

from pcb import ROOT, box, cyl, export
from tt_motor import DRIVE

WHEEL = 'wheel_tt_065'
SOURCE = 'https://handsontec.com/dataspecs/robotics/Yellow%2065mm-wheel.pdf'
COLORS = dict(tire='363842', rim='ffcf0a')
HUB_BACK = -17.7
ENGAGEMENT = 7.5


def turn(profile):
    """Turn a radial, axial section about the drive axis."""
    return Solid.revolve(CrossSection(profile), quality=96)


def tire():
    # The shoulders curve under the raised tread. Cut one set of blocks
    # to the outer envelope before repeating it around the circumference.
    base = turn([(25.9,-13.3),(28.3,-13.3),(29.7,-12.9),(30.8,-11.8),
                 (31.45,-9.6),(31.55,-6),(31.55,6),(31.45,9.6),
                 (30.8,11.8),(29.7,12.9),(28.3,13.3),(25.9,13.3)])
    crown = turn([(28,-12.6),(30.7,-12.6),(31.6,-11.8),(32.2,-10.2),
                  (32.5,-7),(32.5,7),(32.2,10.2),(31.6,11.8),
                  (30.7,12.6),(28,12.6)])
    # In the flat pattern X runs across the tire, Y along its circumference.
    def pad(points):
        shape = CrossSection(points).offset(.38, quality=12)
        return shape.extrude(3.8).rotate((0,90,0)).translate((29.2,0,0)) ^ crown

    center = pad([(-3.2,-2.8),(0,-1.7),(3.2,-2.8),(3.2,2),(0,3.1),(-3.2,2)])
    side = pad([(4.9,.8),(11.9,2.7),(11.9,7.3),(4.9,5.4)])
    blocks = [center, side, side.mirror((0,0,1))]
    return Solid.batch_boolean([base] + [block.rotate((0,0,a))
                               for a in range(0,360,15) for block in blocks], OpType.Add)


def rim():
    barrel = turn([(23.9,-12.8),(24.4,-13.3),(25.6,-13.3),(25.9,-13),
                   (25.9,13),(25.6,13.3),(23.9,13.3),(23.2,12.9),
                   (22.9,12.3),(22.9,10.6),(22.4,10.2),(21.7,10.2),
                   (21.4,9.8),(21.4,4),(23,3),(23.9,2)])
    # Round the corners of each tapered opening between adjacent spokes.
    opening = CrossSection([(12,0),(19,-5.7),(20.5,0),(19,5.7)]).offset(2, quality=24)
    web = Solid.cylinder(5.2,22,quality=96).translate((0,0,4))
    web -= cyl(0,0,3,7,8)
    for angle in range(0,360,72):
        web -= opening.rotate(angle+18).extrude(7).translate((0,0,3))
        web -= cyl(0,17,8.85,.56,1).rotate((0,0,angle+36))
    hub = turn([(0,HUB_BACK),(6.4,HUB_BACK),(6.9,HUB_BACK+.5),(6.9,2.5),
                (8.4,4.5),(8.4,9.6),(7.9,10),(7.2,10),(6.5,9.3),
                (6.5,7.9),(6,7.4),(4.2,7.4),(4.2,8.5),(3.8,8.9),(0,8.9)])
    # Clear the catalog motor's two flats. The blind bore extends 0.3 mm
    # beyond the layout datum to avoid seating the shaft against its end.
    socket = cyl(0,0,HUB_BACK-1,2.72,ENGAGEMENT+1.3) ^ box(0,0,HUB_BACK-1,3.66,6,10)
    return (barrel + web + hub) - socket


def generate():
    text, (_, _, cz) = export('TT wheel', dict(tire=[tire()], rim=[rim()]), COLORS)
    (ROOT/(WHEEL+'.obj')).write_text(text, encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[WHEEL] = dict(
        name='TT wheel · 65 mm', facet='moving-parts', facetName='Moving Parts',
        spec='Ø65 × 26.6 mm tire · 31 mm with hub', previewRotation=[50, 0, 77],
        description='Five-spoke wheel with a treaded rubber tire. Slide the double-flat hub onto either TT motor output shaft.',
        credit='Deck2000 · Original layout mesh based on the ASS1101 wheel guide and reference photo',
        source=SOURCE, license='Mesh notes',
        changes='Nominal diameter. Tread, spokes, hub projection and seating depth are estimates. Check clearance on your wheel.',
        placement=dict(kind='wheel', drive=DRIVE, socket=[0,0,round(HUB_BACK+ENGAGEMENT-cz,5)],
                       mountModels=['rat01','rat01-pack','rat01-sprint']))
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
