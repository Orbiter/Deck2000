"""Generate the printable C018 joint and its neutral pose (manifold3d 4)."""
import json

from manifold3d import Manifold as Solid
from feetech import AXIS, DRIVE_FACE, IDLER_FACE, LENGTH, PATTERN, ID as SERVO
from pcb import box, cyl, rounded
from variant_mesh import DOCS, save_obj, save_stl

MODEL = 'feetech-st3215'
CRADLE = 'mount_feetech_cradle_050_044_020'
YOKE = 'mount_feetech_yoke_030_046_040'
PIVOT = 40
FACE = (DRIVE_FACE - IDLER_FACE) / 2
CHEEK = 4


def across(x, y, z, radius, depth):
    """Cylinder parallel to the disc axis, starting at y."""
    return cyl(0, 0, 0, radius, depth).rotate((-90, 0, 0)).translate((x, y, z))


def cradle():
    foot = rounded(0, 0, 0, 50, 44, 3, 4)
    for x in (-20, 20):
        for y in (-10, 0, 10):
            foot -= cyl(x, y, -1, 1.8, 5)
    # Locate the case bottom between two guides. Keep both socket mouths
    # completely above the rear stop, including the latch side of the plugs.
    floor = PIVOT - AXIS - LENGTH/2
    foot += box(0, 0, 3, 28, 32, floor-3)
    for sign in (-1, 1):
        foot += box(sign*14.25, 0, 3, 3.5, 33, 6)
    rear = rounded(0, 11, 0, 28, 18, 3.3, 3).rotate((90, 0, 0)).translate((0, -18.7, 0))
    rear -= across(0, -23, 14.4, 2.6, 6)
    foot += rear
    # Split the front wall around the label. Only the raised rails bear on
    # these towers. Lower case pilot locations are estimates, not thread data.
    for x in (-10.35, 10.35):
        tower = box(x, 17.2, 2, 7.6, 3.6, 14.2)
        tower += across(x, 15.4, 16.2, 3.8, 3.6)
        foot += tower - across(x, 15, PIVOT-AXIS-16.45, 1.65, 5)
    return foot


def yoke():
    # Build on the attachment face. Both cheeks use the same four holes
    # so the bridge can be fitted either way round on the supplied discs.
    bridge = rounded(0, 0, 0, 30, 46, 8, 4)
    for x in (-10, 0, 10):
        for y in (-10, 0, 10):
            bridge -= cyl(x, y, -1, 2, 7.8)
    arm = box(0, FACE+CHEEK/2, 7, 20, CHEEK, 23)
    arm += across(0, FACE, 30, 10, CHEEK)
    arm -= across(0, FACE-1, 30, 3.8, CHEEK+2)
    for x, z in PATTERN:
        arm -= across(x, FACE-1, 30+z, 1.8, CHEEK+2)
    # Lightening slot and a flared root at the inside of each bend.
    arm -= Solid.batch_hull([across(x, FACE-1, 14, 2.6, CHEEK+2) for x in (-4, 4)])
    arm += Solid.batch_hull([box(0, FACE-1, 8, 20, 4, .1),
                             box(0, FACE+.5, 11, 20, 1, .1)])
    return bridge + arm + arm.mirror((0, 1, 0))


def assembly():
    items = [
        dict(id='servo', helper=SERVO, position=[0, -.25, PIVOT-AXIS], rotation=[0, -90, -90]),
        dict(id='cradle', part=CRADLE, position=[0, 0, 10], rotation=[0, 0, 0], color='#297b91'),
        dict(id='yoke', part=YOKE, position=[0, 0, PIVOT+10], rotation=[180, 0, 0], color='#ff751e')]
    joints = []
    for side, x in [('left', -20), ('right', 20)]:
        items.append(dict(id=side, part='rail_m3_060_010_010', position=[x, 0, -5],
                          rotation=[180, 0, 90], color='#394651'))
        for label, port in [('front', 'zp-2'), ('rear', 'zp-4')]:
            key = side+'-'+label
            joints.append(dict(id=key, kind='insertScrew', through=dict(instance='cradle', port=key),
                               seat=dict(instance=side, port=port), insert='insert_m3_5p7', screw='screw_m3_06'))
    # M3 x 6 nominal screw centers are 1.5 mm inboard of the bearing face.
    for side, sign in [('drive', 1), ('idler', -1)]:
        for i, (x, z) in enumerate(PATTERN):
            items.append(dict(id=f'{side}-{i}', helper='screw_m3_06', color='#bbc6d0',
                              position=[x, sign*(FACE+CHEEK-1.5), PIVOT+z], rotation=[sign*90, 0, 0]))
    model = {'$schema':'../../../tools/model.schema.json', 'version':1, 'id':MODEL, 'units':'mm',
             'name':'Feetech ST-3215-C018 Robot joint',
             'description':('The fixed U-cradle bolts to two rails. Slide the servo in from above and secure the two '
                            'front tabs with matching case screws (omitted). Before printing, verify the 20.7 mm '
                            'pilot spacing, 6.165 mm above the case base, and the 37.3 mm span across the fitted discs. '
                            'Center the servo. Seat the free rear disc first and locate the countershaft in the rear cheek before sliding the other cheek over the 25T disc. '
                            'Use four M3 × 6 screws per side. Check engagement and free rotation. '
                            'The bridge accepts M3 inserts on a 10 mm grid. Read the internal encoder over the TTL bus. '
                            'Swing previews ±55°. Check plug and cable clearance by hand before powering the joint.'),
             'instances':items, 'mechanics':dict(version=1, joints=joints)}
    path = DOCS/'models'/MODEL
    path.mkdir(exist_ok=True)
    (path/'model.json').write_text(json.dumps(model, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    for name, solid, text in [
        (CRADLE, cradle(), 'Fixed Feetech ST-3215-C018 cradle. Print flat on the foot. Check case screw spacing before printing. The two rows of three M3 clearance holes sit 40 mm apart.'),
        (YOKE, yoke(), 'Reversible U for two Feetech discs 37.3 mm apart. Print bridge down. Each cheek has four M3 holes on a 14 mm bolt circle. Fit M3 × 5.7 mm inserts where needed on the bridge.')]:
        save_obj(DOCS/'parts'/(name+'.obj'), solid, text)
        save_stl(DOCS/'parts'/(name+'.stl'), solid, name+' in mm')
    assembly()
