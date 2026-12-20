"""Shared millimeter geometry and centered OBJ output for electronic helpers."""
from pathlib import Path

from manifold3d import Manifold as Solid, OpType

ROOT = Path(__file__).resolve().parents[1] / 'docs/helpers'


def box(x, y, z, w, d, h):
    """Box centered at x, y with its base at z."""
    return Solid.cube((w, d, h), center=True).translate((x, y, z+h/2))


def cyl(x, y, z, r, h):
    return Solid.cylinder(h, r, quality=32).translate((x, y, z))


def export(name, groups, colors):
    # The viewer centers the entire OBJ including overhangs and underside parts.
    bounds = [s.bounding_box() for solids in groups.values() for s in solids]
    center = [(min(b[i] for b in bounds)+max(b[i+3] for b in bounds))/2 for i in range(3)]
    lines = [f'# {name} | Deck2000 layout reference in mm']
    index = 1
    for group, solids in groups.items():
        lines.append('o ' + group)
        rgb = ' '.join(f'{channel/255:.4f}' for channel in bytes.fromhex(colors[group]))
        for solid in solids:
            if solid.is_empty() or solid.volume() <= 0:
                raise ValueError(f'Invalid geometry for {name} {group}')
            mesh = solid.to_mesh64()
            vertices = mesh.vert_properties[:, :3] - center
            lines.extend('v ' + ' '.join(f'{v:.5f}' for v in xyz) + ' ' + rgb for xyz in vertices)
            lines.extend('f %d %d %d' % tuple(face+index) for face in mesh.tri_verts)
            index += len(vertices)
    return '\n'.join(lines)+'\n', center


# Stroke paths on a 3 × 5 grid. Text runs along local +Y.
GLYPHS = {
    '0': '02EC0', '1': '31D CE', '2': '0286CE', '3': '02EC 68', '4': '068 2E',
    '5': '2068EC', '6': '2068EC6', '7': '02D', '8': '02EC0 68', '9': '02EC 068',
    'A': 'C315E 68', 'C': '20CE', 'D': 'C015BDC', 'E': '20CE 68',
    'G': '20CE87', 'I': '02 1D CE', 'M': 'C042E', 'N': 'C0E2', 'P': 'C0286',
    'O': '02EC0', 'H': '0C 2E 68', 'J': '02EC9', 'K': '0C 26E', 'L': '0CE', 'U': '0CE2',
    'R': 'C0286 7E', 'S': '2068EC', 'T': '02 1D', 'V': '09DB2', 'X': '0E 2C',
    'B': 'C0156 67BDC', 'F': 'C02 68', 'W': '0C7E2', 'Y': '04D 24',
    '+': '68 1D', '-': '68', ' ': '',
}


def legend(groups, text, x, y, z, height, color):
    scale = height/4
    for i, char in enumerate(text):
        mid = y+(i-(len(text)-1)/2)*4*scale
        def dot(code):
            row, col = divmod(int(code, 16), 3)
            return Solid.cylinder(.025, .38*scale, quality=8).translate(
                (x+(row-2)*scale, mid+(col-1)*scale, z))
        strokes = []
        for path in GLYPHS[char].split():
            for a, b in zip(path, path[1:]):
                strokes.append(Solid.batch_hull([dot(a), dot(b)]))
        if strokes:
            groups[color].append(Solid.batch_boolean(strokes, OpType.Add))


def stemma_qt(g, x, y, top, direction=-1):
    """Side-entry JST SH socket facing -X or +X, centered on its housing."""
    housing = box(x, y, top, 4.4, 6.6, 2.9)
    g['ink'].append(housing-box(x+direction*.52, y, top+.43, 3.9, 5.35, 2.04))
    for i in range(4):
        row = y+(i-1.5)
        g['gold'].append(box(x-direction*.11, row, top+1.18, 2.64, .25, .27))
        g['metal'].append(box(x-direction*2.6, row, top, .8, .46, .32))


def screw_terminal(g, pins, top, direction=-1):
    """Two 3.5 mm pitch terminals facing -Y or +Y, on 0.03 mm solder pads."""
    z = top+.03
    center = (pins[0][1]+pins[1][1])/2
    body = box(center, pins[0][2], z, 7.3, 7, 7.85)
    for _, x, y in pins:
        body -= cyl(x, y, z+6.05, 1.46, 2)
        body -= box(x, y+direction*2.41, z+1.21, 2.55, 3.65, 3.16)
        g['gold'].append(box(x, y+direction*.69, z+1.21, 2.44, .21, 3.1))
        screw = cyl(0, 0, z+6.05, 1.33, 1.5)-box(0, 0, z+7.13, .38, 3, .52)
        g['metal'].append(screw.rotate((0, 0, -38)).translate((x, y, 0)))
        g['metal'].append(cyl(x, y, -.62, .96, .59)+cyl(x, y, -.03, .4, z+.03))
    g['terminal'].append(body)
