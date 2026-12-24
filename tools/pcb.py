"""Shared millimeter geometry and centered OBJ output for electronic helpers."""
from pathlib import Path

from manifold3d import CrossSection, Manifold as Solid, OpType

ROOT = Path(__file__).resolve().parents[1] / 'docs/components'


def box(x, y, z, w, d, h):
    """Box centered at x, y with its base at z."""
    return Solid.cube((w, d, h), center=True).translate((x, y, z+h/2))


def cyl(x, y, z, r, h):
    return Solid.cylinder(h, r, quality=32).translate((x, y, z))


def rounded(x, y, z, w, d, h, r):
    return Solid.batch_hull([cyl(x+sx*(w/2-r), y+sy*(d/2-r), z, r, h)
                             for sx in (-1, 1) for sy in (-1, 1)])


def header_pin(g, x, y, top, up=False):
    # The long ends point down for a breadboard, up for the ICSP plug.
    body = CrossSection([(-.96,-1.27),(.96,-1.27),(1.27,-.96),(1.27,.96),
                         (.96,1.27),(-.96,1.27),(-1.27,.96),(-1.27,-.96)])
    parts = {
        'header':body.extrude(2.5).translate((0,0,-2.5))-box(0,0,-3,.64,.64,4),
        'gold':Solid.batch_hull([box(0,0,-8.15,.64,.64,top+8.9),box(0,0,-8.5,.32,.32,.05)]),
        'metal':Solid.cylinder(.58,.86,.46,quality=16).translate((0,0,top))-box(0,0,top,.64,.64,1)
    }
    for color, part in parts.items():
        if up:
            part = part.rotate((180,0,0)).translate((0,0,top))
        g[color].append(part.translate((x,y,0)))


def esp12(groups, top):
    """24 × 16 mm radio. Antenna at X=0, centerline Y=12.5. Return shield height."""
    # ESP module with castellated contacts, a meander antenna and a shield can.
    base = top+.15
    board = box(12, 12.5, base, 24, 16, .85)
    notches = []
    for side in (-1, 1):
        for i in range(8):
            x, y = 8+2*i, 12.5+8*side
            notches.append(cyl(x, y, top, .37, 1.2))
            groups['metal'].append(box(x, y, top, 1.05, 1.15, .15))
            groups['metal'].append(box(x, y+side*.24, base, .68, .48, .55))
    for i in range(6):
        y = 7.5+2*i
        notches.append(cyl(24, y, top, .37, 1.2))
        groups['metal'].append(box(24, y, top, 1.05, 1.05, .15))
        groups['metal'].append(box(24.23, y, base, .46, .68, .55))
    groups['module'].append(Solid.batch_boolean([board, *notches], OpType.Subtract))
    z = base+.85
    copper = []
    path = [(5.9, 5.2), (.7, 5.2), (.7, 7.4), (3.3, 7.4), (3.3, 9.5),
            (.7, 9.5), (.7, 11.6), (3.3, 11.6), (3.3, 13.7), (.7, 13.7),
            (.7, 15.8), (3.3, 15.8), (3.3, 17.9), (.7, 17.9), (.7, 19.8), (5.9, 19.8)]
    for (a, b), (x, y) in zip(path, path[1:]):
        copper.append(box((a+x)/2, (b+y)/2, z, abs(x-a)+.46, abs(y-b)+.46, .045))
    copper.append(box(3.35, 7.4, z, 5.76, .46, .045))
    groups['gold'].append(Solid.batch_boolean(copper, OpType.Add))
    groups['metal'].append(rounded(14.55, 12.5, z, 16.4, 14.4, .24, .45))
    groups['shield'].append(rounded(14.55, 12.5, z+.24, 16, 14, 1.86, .4))
    return z+2.1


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
    'Q': '02EC0 AE', 'R': 'C0286 7E', 'S': '2068EC', 'T': '02 1D', 'V': '09DB2', 'X': '0E 2C',
    'B': 'C0156 67BDC', 'F': 'C02 68', 'W': '0C7E2', 'Y': '04D 24',
    'Z': '02CE', '+': '68 1D', '-': '68', ' ': '',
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


def usb_c(g, x, top):
    """USB-C opening at (x, 0), facing −X. Board surface at top."""
    # Extrude along +X. The inner profile leaves a metal lip around the tongue.
    outline = CrossSection.square((.32,5.55),center=True).offset(1.55,quality=40)
    shell = (outline-outline.offset(-.22)).extrude(7.25)
    shell = shell.rotate((0,90,0)).translate((x,0,top+1.71))
    for sign in (-1,1):
        shell -= rounded(x+4.05,sign*1.45,top+3,1.08,1.52,1,.16)
        for tab in (x+1.95,x+5.25):
            shell -= box(tab,sign*4.25,top-.1,1.32,1,1.25)
            g['metal'].append(box(tab,sign*4.26,top,1.45,1.03,.15))
            g['steel'].append(box(tab,sign*4.09,top+.15,.88,.25,.96))
    g['metal'].append(shell)
    liner = outline.offset(-.225)
    g['black'].append((liner-liner.offset(-.06)).extrude(6.08)
                      .rotate((0,90,0)).translate((x+0.05,0,top+1.71)))
    g['black'].extend([rounded(x+3.46,0,top+1.4,6.12,6.65,.62,.38),
                       box(x+6.62,0,top+.23,1.23,6,2.96)])
    for i in range(12):
        y = (i-5.5)*.5
        for z in (top+1.36,top+2.02):
            g['gold'].append(rounded(round(x+3.12, 5),y,z,3.8,.22,.04,.08))
        g['metal'].append(box(x+7.42,y,top,.7,.23,.26))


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
