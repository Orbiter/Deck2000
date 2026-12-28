"""Prototyping PCB references and printable fit samples in mm. See README for the assumed dimensions."""
from collections import defaultdict

import numpy as np
from manifold3d import CrossSection, Manifold, Mesh, OpType, triangulate

from pcb import GLYPHS
from variant_mesh import DOCS, save_stl

THICKNESS = 1.6
MASK, PAD, INK = '057554', 'd4d7cf', 'c5e1cf'


def union(shapes):
    return CrossSection.batch_boolean(list(shapes), OpType.Add)


def marking(legend, x):
    """The size legend reads from top to bottom along the right margin."""
    dot = CrossSection.circle(.078, quality=8)
    strokes = []
    for i, char in enumerate(legend):
        def point(code):
            row, col = divmod(int(code, 16), 3)
            return dot.translate((x + (2-row)*.32, ((len(legend)-1)/2-i)*1.23 + (1-col)*.36))
        for path in GLYPHS[char].split():
            for a, b in zip(path, path[1:]):
                strokes.append(CrossSection.batch_hull([point(a), point(b)]))
    return union(strokes)


def centered(count, pitch):
    return [(i - (count-1)/2)*pitch for i in range(count)]


def board(width, length, columns, rows, end_count, end_pitch, legend):
    # Keep all finishes flush. The two exports share the same open bores
    # and outside faces, with no overlapping shells or stacked pad solids.
    grid = [(x,y) for y in centered(rows, 2.54) for x in centered(columns, 2.54)]
    holes = union(CrossSection.circle(.5, quality=24).translate(p) for p in grid)
    ends = centered(2, length-4)
    corners = union(CrossSection.circle(1, quality=40).translate((x,y))
                    for x in centered(2, width-4) for y in ends)
    outline = CrossSection.square((width,length), center=True)
    sheet = outline - corners - holes
    pads = union(CrossSection.circle(.91, quality=24).translate(p) for p in grid) - holes
    end = CrossSection.square((.34, .94), center=True).offset(.78, quality=24)
    pads += union(end.translate((x,y)) for x in centered(end_count, end_pitch) for y in ends)
    assert (pads - sheet).is_empty(), 'Pad layout extends beyond the board or across an opening'

    vertices, faces = {}, defaultdict(list)

    def vertex(xy, z):
        key = (round(float(xy[0]), 6), round(float(xy[1]), 6), z)
        return vertices.setdefault(key, len(vertices))

    def surface(section, z, color):
        loops = section.to_polygons()
        indices = np.array([vertex(p, z) for loop in loops for p in loop])
        # Sweep at an angle to the repeated pad centers. An axis-aligned
        # sweep can select three collinear vertices between adjacent rows.
        triangles = indices[triangulate([p @ [[3, 1], [-1, 3]] for p in loops])]
        faces[color].extend(triangles if z else triangles[:,::-1])

    def walls(section, color, inward=False):
        for loop in section.to_polygons():
            if inward:
                loop = loop[::-1]
            for a, b in zip(loop, np.roll(loop, -1, axis=0)):
                i, j = vertex(a, 0), vertex(b, 0)
                k, l = vertex(a, THICKNESS), vertex(b, THICKNESS)
                faces[color].extend([(i, j, l), (i, l, k)])

    mask = sheet - pads
    if legend:
        ink = marking(legend, width/2 - 1.35)
        surface(mask - ink, THICKNESS, MASK)
        surface(ink, THICKNESS, INK)
    else:
        surface(mask, THICKNESS, MASK)
    surface(mask, 0, MASK)
    for z in (0, THICKNESS):
        surface(pads, z, PAD)
    walls(outline - corners, MASK)
    walls(holes, PAD, inward=True)

    triangles = np.array([t for group in faces.values() for t in group], dtype=np.uint32)
    points = np.array(list(vertices), dtype=np.float32)
    a, b, c = points[triangles].transpose(1, 0, 2)
    assert np.all(np.linalg.norm(np.cross(b-a, c-a), axis=1) > 1e-8)
    solid = Manifold(Mesh(points, triangles))
    assert not solid.is_empty() and len(solid.decompose()) == 1, solid.status()
    assert solid.genus() == columns*rows + 4
    assert abs(solid.volume() - sheet.area()*THICKNESS) < .001
    return solid, vertices, faces


def export(width, length, columns, rows, end_count, end_pitch, weight_note, legend=None):
    solid, vertices, faces = board(width, length, columns, rows, end_count, end_pitch, legend)
    part = f'pcb_perfboard_{width:03}_{length:03}_01p6'
    note = (f'Use this {width/10:g} × {length/10:g} cm perfboard replica to check clearance and hole alignment. '
            f'The {columns} × {rows} grid has {columns*rows} holes on a 2.54 mm pitch. The model assumes a '
            f'{THICKNESS} mm thickness, Ø1 mm grid holes and Ø2 mm corner holes on {width-4} × {length-4} mm '
            f'centers. Check these dimensions against your board. The pads are visual details. {weight_note}')
    path = DOCS / 'components' / (part + '.obj')
    with path.open('w', encoding='utf-8', newline='\n') as obj:
        print('#', note, file=obj)
        for xyz in vertices:
            print('v %.6f %.6f %.6f' % xyz, file=obj)
        for color, group in faces.items():
            print('g finish_' + color, file=obj)
            for i,j,k in group:
                print('f %d %d %d' % (i+1, j+1, k+1), file=obj)
    samples = path.parent / 'fit'
    samples.mkdir(exist_ok=True)
    save_stl(samples / (part + '.stl'), solid, part)


if __name__ == '__main__':
    export(20, 80, 6, 28, 4, 2.8, 'The weight estimate applies to the plastic print.', '20X80MM')
    weighed = 'The measured weight is for one bare PCB.'
    export(30, 70, 10, 24, 8, 2.54, weighed)
    # The photographed 18 columns span 43.18 mm and fit the 50 mm board.
    export(40, 60, 14, 20, 12, 2.54, 'The grid and pad layout are provisional. ' + weighed)
    export(50, 70, 18, 24, 16, 2.54, weighed)
