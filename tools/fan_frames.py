"""Rebuild the four small side frames with manifold3d 4 and NumPy."""
from itertools import product

from manifold3d import Manifold as Solid

from variant_mesh import DOCS, save_obj, save_stl

# Square fan pitches, not fan widths. The 100 mm frame also takes 92 mm fans.
PITCHES = {40: (32,), 60: (50,), 80: (71.5,), 100: (90, 82.5)}


def frame(size):
    # Match the 120 mm original's local axes. Fan at +X, panel grooves at -X.
    half = size / 2
    rim = max(7.5, size / 12)
    span = half - rim
    body = Solid.cube((10, size, size), center=True)
    # The original opening is a 100 mm square clipped by a 110 mm circle.
    opening = Solid.cube((12, 2*span, 2*span), center=True)
    opening ^= Solid.cylinder(12, 1.1*span, quality=96, center=True).rotate((0, 90, 0))
    body -= opening

    def drill(center, axis, diameter):
        # Six millimeters of blind depth, with the tool starting 1 mm outside.
        return Solid.cylinder(7, diameter/2, quality=32).rotate(axis).translate(center)

    for pitch in PITCHES[size]:
        for y, z in product((-pitch/2, pitch/2), repeat=2):
            body -= drill((6, y, z), (0, -90, 0), 4)

    for sign in (-1, 1):
        # Keep the original 3.2 wide × 3 deep panel grooves. Shift the top
        # and bottom bores toward +X to leave 1.1 mm behind the groove.
        body -= Solid.cube((4, size-14, 3.2), center=True).translate((-4, 0, sign*(half-5)))
        stations = {side * (half-inset) for side in (-1, 1) for inset in (20, 30)}
        for y in sorted(stations):
            body -= drill((1, y, sign*(half+1)), (180 if sign > 0 else 0, 0, 0), 3.8)
        # Move the panel seats one 10 mm station inward from the original
        # to keep the smaller fans' corner holes independent of the side bores.
        for side in (-1, 1):
            body -= drill((0, side*(half+1), sign*(half-15)), (side*90, 0, 0), 3.8)
        if size >= 60:
            body -= drill((0, -half-1, sign*(half-25)), (-90, 0, 0), 4)

    # Only the air opening should go through. Intersecting blind bores or
    # a breakthrough into the grooves would create another tunnel.
    if body.genus() != 1 or body.bounding_box() != (-5, -half, -half, 5, half, half):
        raise ValueError(f'Check the {size} mm frame and bore clearances')
    return body


def generate():
    for size, pitches in PITCHES.items():
        name = f'frame-s_fan_{size:03}_{size:03}_10'
        pitch = ' or '.join(map(str, pitches))
        description = (f'{size} x {size} x 10 mm side fan frame. Square mounting pitch {pitch} mm. '
                       'Fan holes Ø4 mm, 6 mm deep. Two rear grooves accept 3 mm panels. '
                       'Top and bottom holes sit 1 mm toward the fan face.')
        if size == 100:
            description += ' Check the pitch of your 100 mm fan. The inner pattern fits the 92 mm helpers.'
        solid = frame(size)
        save_obj(DOCS/'parts'/(name+'.obj'), solid, description)
        save_stl(DOCS/'parts'/(name+'.stl'), solid, 'Deck2000 '+name+' in mm')


if __name__ == '__main__':
    generate()
