"""Generate the printable cradle for three-cell 18650 holders."""
from manifold3d import CrossSection

from pcb import box, cyl
from variant_mesh import DOCS, save_obj, save_stl

MOUNT = 'mount_3s_18650_090_070_010'
PLATE, WALL = 3.0, 10.0


def rounded_xy(w, d, r):
    return CrossSection.square((w - 2 * r, d - 2 * r), center=True).offset(r, quality=24)


def mount():
    # Reusable 90 x 70 x 10 mm low-profile battery cradle on 10x10 M3 grid with strap slots.
    base = rounded_xy(90.0, 70.0, 3.0).extrude(PLATE)
    # Corner retaining walls (7 mm above floor, 77.8 x 61.8 mm inner pocket).
    outer_rim = rounded_xy(83.8, 67.8, 2.5).extrude(WALL - PLATE).translate((0, 0, PLATE))
    inner_cut = rounded_xy(77.8, 61.8, 1.5).extrude(WALL).translate((0, 0, PLATE - 0.5))
    # Open center of all four walls for strap routing & wire exit.
    openings = box(0, 0, PLATE - 0.5, 42.0, 72.0, WALL) + box(0, 0, PLATE - 0.5, 92.0, 30.0, WALL)
    base += (outer_rim - inner_cut - openings)
    # Strap pass-through slots in the floor.
    for sx in (-1, 1):
        base -= box(sx * 18.0, 0, -1, 14.0, 4.0, PLATE + 2)
    # Four M3 rail clearance bores on 80 x 60 mm Deck2000 grid (corners at +-40, +-30) with flat 3 mm screw lands.
    for x in (-40.0, 40.0):
        for y in (-30.0, 30.0):
            base -= cyl(x, y, PLATE, 4.5, WALL)
            base -= cyl(x, y, -1, 1.8, PLATE + 2)
    return base


def generate():
    cradle = mount()
    save_obj(DOCS / 'parts' / (MOUNT + '.obj'), cradle,
             '90 x 70 x 10 mm cradle for the 76 x 61 mm 3S 18650 holder. Secure it with '
             'a strap through the floor slots. Four M3 holes sit on an 80 x 60 mm Deck2000 grid.')
    save_stl(DOCS / 'parts' / (MOUNT + '.stl'), cradle, 'Deck2000 3S 18650 cradle in mm')


if __name__ == '__main__':
    generate()
