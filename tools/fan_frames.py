"""Rebuild the four small side frames and 100 mm handle with manifold3d 4 and NumPy."""
from itertools import product

from manifold3d import Manifold as Solid

from variant_mesh import DOCS, blank, save_obj, save_stl

# Square fan pitches, not fan widths. The 100 mm frame also takes 92 mm fans.
PITCHES = {40: (32,), 60: (50,), 80: (71.5,), 100: (90, 82.5)}
HANDLE_SIZES = (80, 100)


def handle_100():
    # The 120 mm grip is straight across the middle, with no vertices in the
    # central 74 mm. Move each end in 10 mm, preserving the feet and counterbores.
    grip = blank('handle_120_25_10').translate((-5, -12.5, -60))
    grip = grip.warp(lambda p: (p[0], p[1], p[2] + (10 if p[2] < 0 else -10)))
    if grip.genus() != 7 or grip.bounding_box() != (-5, -12.5, -50, 5, 12.5, 50):
        raise ValueError('Check the 100 mm grip and its source handle')
    return grip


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
        # Six millimeters of cut, with the tool starting 1 mm outside.
        return Solid.cylinder(7, diameter/2, quality=32).rotate(axis).translate(center)

    for pitch in PITCHES[size]:
        for y, z in product((-pitch/2, pitch/2), repeat=2):
            body -= drill((6, y, z), (0, -90, 0), 4)

    # Match the 120 mm handle offsets on the smooth front (−Y) only.
    outer, inner = (5, 20) if size in HANDLE_SIZES else (15, 25)
    for sign in (-1, 1):
        # Keep the original 3.2 wide × 3 deep panel grooves. Shift the top
        # and bottom bores toward +X to leave 1.1 mm behind the groove.
        body -= Solid.cube((4, size-14, 3.2), center=True).translate((-4, 0, sign*(half-5)))
        stations = {side * (half-inset) for side in (-1, 1) for inset in (20, 30)}
        for y in sorted(stations):
            body -= drill((1, y, sign*(half+1)), (180 if sign > 0 else 0, 0, 0), 3.8)
        for side, inset in ((-1, outer), (1, 15)):
            body -= drill((0, side*(half+1), sign*(half-inset)), (side*90, 0, 0), 3.8)
        if size in (40, 60):
            # Complete the 10 mm row without moving the existing front holes.
            body -= drill((0, -half-1, sign*(half-5)), (-90, 0, 0), 3.8)
        if size >= 60:
            body -= drill((0, -half-1, sign*(half-inner)), (-90, 0, 0), 4)

    # The two front holes 5 mm from the ends cross the widest fan pattern.
    # All other bores must remain independent of each other and the grooves.
    if body.genus() != 3 or body.bounding_box() != (-5, -half, -half, 5, half, half):
        raise ValueError(f'Check the {size} mm frame and bore clearances')
    return body


def generate():
    for size, pitches in PITCHES.items():
        name = f'frame-s_fan_{size:03}_{size:03}_10'
        pitch = ' or '.join(map(str, pitches))
        description = (f'{size} x {size} x 10 mm side fan frame. Square mounting pitch {pitch} mm. '
                       'Fan holes Ø4 mm, 6 mm deep. Two rear grooves accept 3 mm panels. '
                       'Top and bottom holes sit 1 mm toward the fan face.')
        if size in (40, 60):
            total, free = ('Four', 'two') if size == 40 else ('Six', 'four')
            description += (f' {total} holes on the smooth front at 10 mm intervals, 5 to {size-5} mm from the bottom.'
                            f' With a fan fitted, use the {free} inner holes. The outer pair crosses the fan bores.')
        if size in HANDLE_SIZES:
            description += (f' The smooth front fits handle_{size:03}_25_10 at '
                            f'5, 20, {size-20} and {size-5} mm from the bottom.')
        if size == 80:
            description += ' With a fan fitted, use the inner pair for the handle. The outer holes cross the fan bores.'
        if size == 100:
            description += (' The outer handle holes cross the 90 mm fan pattern. Use the inner pair with that pattern.'
                            ' The 82.5 mm pattern for 92 mm fans clears all four handle holes.')
        solid = frame(size)
        save_obj(DOCS/'parts'/(name+'.obj'), solid, description)
        save_stl(DOCS/'parts'/(name+'.stl'), solid, 'Deck2000 '+name+' in mm')

    grip = handle_100()
    name = 'handle_100_25_10'
    save_obj(DOCS/'parts'/(name+'.obj'), grip,
             '100 x 25 x 10 mm rack handle for the smooth front of frame-s_fan_100_100_10. '
             'Mount at 5, 20, 80 and 95 mm from the bottom. With a 90 mm fan pitch, use only the 20 and 80 mm holes.')
    save_stl(DOCS/'parts'/(name+'.stl'), grip, 'Deck2000 '+name+' in mm')


if __name__ == '__main__':
    generate()
