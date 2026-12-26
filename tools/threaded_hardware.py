"""Build the standalone Screws & Nuts OBJs from the assembly envelopes.

Run python3 tools/threaded_hardware.py after fasteners.py and aluminium_struts.py,
then run python3 tools/update_models.py to bundle details for offline viewing.
The original OBJs in docs/components remain the fit and collision geometry.
Thread lengths on axles and depths in blind nuts are illustrative. Requires
manifold3d 4 and numpy. All lengths are in mm, along the original local Z.
"""

from math import cos, sin, sqrt, tau
import json

import numpy as np
from manifold3d import Manifold, Mesh64, OpType

from aluminium_struts import m3_standoff, obj, slot_nut_blank
from fasteners import DOCS, thread_surface

ROOT = DOCS / 'components'
FAMILY = 'aluminium-struts_10x10_'
M3_STANDOFFS = {FAMILY + 'spacer_m3', 'screw_standoff_m3_20'}
PITCH = {1.6: 0.35, 2.5: 0.45, 3: 0.5}
SIDES = 48


def read_obj(path):
    vertices, faces = [], []
    for line in path.read_text().splitlines():
        if line.startswith('v '):
            vertices.append(line.split()[1:4])
        elif line.startswith('f '):
            faces.append(line.split()[1:4])
    solid = Manifold(Mesh64(np.array(vertices, float), np.array(faces, np.uint64) - 1))
    if solid.is_empty() or solid.volume() <= 0:
        raise ValueError(f'Invalid mesh {path}: {solid.status()}')
    return solid


def cylinder(z, h, r, end=None, sides=SIDES):
    return Manifold.cylinder(h, r, r if end is None else end, quality=sides).translate((0, 0, z))


def helix(diameter, length, external):
    """Positive solid for a threaded shank or for cutting a female thread."""
    radius, pitch = diameter / 2, PITCH[diameter]
    vertices, faces = [], []
    half = length / 2
    tip = radius - 17 * sqrt(3) * pitch / 48 if external else radius
    for z, r in [(-half, radius), (half, tip)]:
        for i in range(SIDES):
            angle = tau * i / SIDES
            vertices.append((r * cos(angle), r * sin(angle), z))
    base = list(range(1, SIDES + 1))
    end = [i + SIDES for i in base]
    thread_surface(vertices, faces, base, end, radius, pitch, half, external=external)
    # Reverse the bore winding for the solid. Fan both planar ends.
    faces = [(a, c, b) for a, b, c in faces]
    for i in range(1, SIDES - 1):
        faces.extend([(base[0], base[i + 1], base[i]), (end[0], end[i], end[i + 1])])
    solid = Manifold(Mesh64(np.array(vertices, float), np.array(faces, np.uint64) - 1))
    if solid.is_empty() or solid.volume() <= 0:
        raise ValueError(f'Invalid thread: {solid.status()}')
    return solid.translate((0, 0, half))


def bevel(body, z, radius, depth, direction=1):
    """Turn a 45° chamfer, leaving the flats of hexagonal stock intact."""
    # Cut only the edge band so projecting collars and eyes are unaffected.
    tool = cylinder(0, depth + 1, radius + depth + 1) - cylinder(
        0, depth + 1, radius - 1, radius + depth
    )
    if direction < 0:
        tool = tool.rotate((180, 0, 0))
    return body - tool.translate((0, 0, z - direction))


def wing_head(back, seat, half_width):
    """Two low, rounded wings within the 5.4 × 2.8 mm T-slot head."""
    hub = cylinder(back, seat - back, 1.4)
    # Keep a flat bearing face. Round the tips and bevel the exposed edges.
    corners = []
    for x, y, radius in [(0.8, 0.55, 0.35), (half_width - 0.5, 0.9, 0.5)]:
        for side in (-1, 1):
            corner = cylinder(back, 0.18, radius - 0.18, radius, sides=24)
            corner += cylinder(back + 0.18, seat - back - 0.18, radius, sides=24)
            corners.append(corner.translate((x, side * y, 0)))
    wing = Manifold.batch_hull(corners)
    return hub + wing + wing.mirror((1, 0, 0))


def screw(name, body, diameter, length):
    x, y, back, u, v, tip = body.bounding_box()
    if name.startswith('bolt_set_'):
        shank = helix(diameter, length, True).translate((0, 0, back))
        return shank - cylinder(back - 0.1, 1.3, 1.5 / sqrt(3), sides=6)
    # Axle bolts keep a smooth journal. Shoulder screws have a threaded tip only.
    start = tip - length
    head = body.trim_by_plane((0, 0, -1), -start)
    if name == 'spacer_m3':
        head = bevel(head, back, v - 0.04, 0.55)
        head = bevel(head, start, v - 0.04, 0.55, -1)
    elif name.startswith('axle_'):
        head = bevel(head, back, 2.7, 0.55)
    elif name.startswith('bolt_square_'):
        # Preserve the rounded square and the 2 mm socket, easing its lip.
        head -= cylinder(back - 0.01, 0.26, 1.28, 1.02)
    elif name.startswith('bolt_wing_'):
        head = wing_head(back, start, u)
    elif name.startswith('screw_m3_') and not name.endswith('_slim'):
        head = bevel(head, back, 2.48, 0.3)
        head = bevel(head, start, 2.63, 0.15, -1)
        # Fine straight knurl on the cylindrical grip between the two chamfers.
        grooves = []
        for i in range(SIDES):
            angle = tau * (i + 0.5) / SIDES
            tool = cylinder(back - 0.1, start - back + 0.2, 0.095, sides=8)
            grooves.append(tool.translate((u * cos(angle), u * sin(angle), 0)))
        head = Manifold.batch_boolean([head, *grooves], OpType.Subtract)
        # Lead-in to the recessed hex drive.
        head -= cylinder(back - 0.01, 0.25, 1.53, 1.28)
    elif name in ('screw_m2p5_06_small', 'screw_shoulder_04_030'):
        head = bevel(head, back, u - 0.17, 0.2)
    elif name == 'screw_m2p5_12_button':
        head = bevel(head, back, 1.55, 0.9)
    return head + helix(diameter, length, True).translate((0, 0, start))


def tapped(name, body, diameter):
    x, y, base, u, v, top = body.bounding_box()
    blind = {'nut_cap_m3': 3.2, 'nut_eye_m3': 3, 'spacer_m3': 5}.get(name)
    if blind:
        top = base + blind
    if name in ('nut_hex_m3', 'nut_lock_m3', 'nut_cap_m3', 'nut_m2p5_02', 'screw_standoff_m2p5_20'):
        body = bevel(body, base, v - 0.04, 0.55)
        if not blind:
            body = bevel(body, top, v - 0.08, 0.55, -1)
    # Replace the clearance bore with a tapped one. Keep the cap closed.
    radius = diameter / 2
    if name == 'nut_slot_m3':
        # A cylindrical refill would bulge through the 2.9 mm neck.
        body = slot_nut_blank().translate((0, 0, base))
    else:
        body += cylinder(base, top - base, radius + 0.09)
    tap = helix(diameter, top - base + 0.2, False).translate((0, 0, base - 0.1))
    tap += cylinder(base - 0.01, 0.4, radius + 0.12, radius - 0.28)
    if blind:
        tap = tap.trim_by_plane((0, 0, -1), -top)
    else:
        tap += cylinder(top - 0.39, 0.4, radius - 0.28, radius + 0.12)
    return body - tap


def detail(key, body, hardware):
    name = key.removeprefix(FAMILY)
    if key in M3_STANDOFFS:
        # The source stud points toward -Z. Rotate both ends together so the
        # stud and the blind tap keep their right-handed winding.
        stud = screw('spacer_m3', body.rotate((180, 0, 0)), 3, 5)
        return tapped('spacer_m3', stud, 3).rotate((180, 0, 0))
    if name.startswith('nut_') or name.startswith('screw_standoff_'):
        return tapped(name, body, 2.5 if 'm2p5' in name else 3)
    if name in hardware:
        return screw(name, body, 3, hardware[name]['length'])
    if name.startswith('axle_'):
        return screw(name, body, 3, 12)
    if name.startswith('bolt_'):
        length = int(name.split('_')[-1])
        if 'countersunk' in name:
            length -= 1.5
        return screw(name, body, 3, length)
    diameter, length = {
        'screw_m1p6_04_pan': (1.6, 4),
        'screw_m3_06_slim': (3, 6),
        'screw_m2p5_06_csk': (2.5, 4.5),
        'screw_m2p5_06_small': (2.5, 6),
        'screw_m2p5_25_button': (2.5, 25),
        'screw_m2p5_12_button': (2.5, 12),
        'screw_shoulder_04_030': (3, 5),
    }[name]
    return screw(name, body, diameter, length)


def write_detail(path, model, name):
    # Bevel cuts can leave several vertices at the same OBJ precision.
    # Weld them before export and drop the triangles that collapse to edges.
    mesh = model.to_mesh64()
    points, indices = np.unique(mesh.vert_properties[:, :3].round(6), axis=0, return_inverse=True)
    faces = indices.reshape(-1)[mesh.tri_verts]
    a, b, c = faces.T
    faces = faces[(a != b) & (b != c) & (c != a)]
    with path.open('w') as stream:
        print('#', name, '· Right-hand metric thread · Visual reference in mm', file=stream)
        np.savetxt(stream, points, fmt='v %.6f %.6f %.6f')
        np.savetxt(stream, faces + 1, fmt='f %d %d %d')


def check_thread(key, model, *, female):
    # A quarter turn must advance the axial profile by a quarter pitch.
    diameter = 1.6 if 'm1p6' in key else 2.5 if 'm2p5' in key else 3
    pitch = PITCH[diameter]
    z = model.bounding_box()[2] + 0.55 if female else model.bounding_box()[5] - 2.25 * pitch

    def profile(x, y, offset):
        heights = z + (np.arange(24) / 24 + offset) * pitch
        return np.array([4 * model.ray_cast((0, 0, t), (x, y, t))[0].distance for t in heights])

    section = profile(4, 0, 0)
    if np.ptp(section) < 0.5 * pitch or not np.allclose(section, profile(0, 4, 0.25), atol=0.001):
        raise ValueError(f'{key}: incorrect thread profile or lead')


def generate():
    folder = ROOT / 'details'
    folder.mkdir(exist_ok=True)
    records = json.loads((ROOT / 'library.json').read_text())
    # The generic 20 mm body shares the end geometry of the 8 mm standoff
    # but has no supplier or pack assignment.
    key = 'screw_standoff_m3_20'
    envelope, _ = obj(m3_standoff(20), records[key]['name'])
    (ROOT / (key + '.obj')).write_text(envelope, encoding='utf-8')
    spec = json.loads((DOCS / 'parts/mechanics.json').read_text())
    hardware = spec['hardware']
    for key, item in records.items():
        # Some threaded hardware also belongs to the aluminium extrusion family.
        strut_fastener = key.startswith((FAMILY + 'bolt_', FAMILY + 'nut_'))
        if item.get('facet', key.split('_')[0]) != 'screw' and not strut_fastener:
            continue
        if key in (FAMILY + 'washer_m3', 'insert_m3_5p7'):
            continue  # Smooth washer and an already threaded insert.
        original = read_obj(ROOT / (key + '.obj'))
        path = folder / (key + '.obj')
        model = detail(key, original, hardware).simplify(0.00002)
        write_detail(path, model, item['name'])
        # Validate the exported OBJ at its final precision, including both ends.
        final = read_obj(path)
        if len(final.decompose()) != 1 or not np.allclose(
            final.bounding_box(), original.bounding_box(), atol=1e-5
        ):
            raise ValueError(f'{key}: {final.bounding_box()} vs {original.bounding_box()}')
        if key in M3_STANDOFFS:
            aligned = final.rotate((180, 0, 0))
            check_thread(key, aligned, female=False)
            check_thread(key, aligned, female=True)
        else:
            female = 'nut_' in key or 'standoff_' in key
            check_thread(key, final, female=female)
        mesh = final.to_mesh64()
        points = mesh.vert_properties[:, :3]
        a, b, c = points[mesh.tri_verts].transpose(1, 0, 2)
        area = np.linalg.norm(np.cross(b - a, c - a), axis=1)
        dup = final.num_vert() - len(np.unique(points, axis=0))
        if (area < 1e-10).any() or dup:
            raise ValueError(f'{key}: degenerate faces or duplicate vertices')
        print(key, final.num_tri())


if __name__ == '__main__':
    generate()
