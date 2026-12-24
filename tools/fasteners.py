"""Generate centered hardware meshes from the mechanical library."""

import json
import math
from pathlib import Path

DOCS = Path(__file__).resolve().parents[1] / 'docs'


def thread_surface(vertices, faces, entry, end, radius, pitch, half, *, external=False):
    """Sweep a single-start 60° right-hand helix. Faces point into the bore."""
    count = len(entry)
    depth = 5 * math.sqrt(3) * pitch / 16
    # Axial fractions of one pitch and inward offset from the major radius.
    profile = [(0, 0), (1/8, 0), (7/16, depth), (11/16, depth)]
    if external:
        # Truncated crest, deeper root and a small root land on the male thread.
        depth = 17 * math.sqrt(3) * pitch / 48
        profile = [(0, 0), (1/8, 0), (23/48, depth), (31/48, depth)]
    turns = math.ceil(2*half/pitch)

    def column(i):
        # Clip each helical strip to the two end circles, fading at the runout.
        indices = []
        angle = math.tau*i/count
        for turn in range(-1, turns+1):
            for phase, inset in profile:
                z = (turn + phase + i/count)*pitch - half
                if z <= -half + 1e-8:
                    indices.append(entry[i])
                elif z >= half - 1e-8:
                    indices.append(end[i])
                else:
                    if external:
                        # Run out under the head and taper the last turn at the tip.
                        r = radius - inset * min(1, (half+z)/pitch)
                        r = min(r, radius-depth+half-z)
                    else:
                        r = radius - inset * min(1, (half-abs(z))/(pitch*.45))
                    vertices.append((r*math.cos(angle), r*math.sin(angle), z))
                    indices.append(len(vertices))
        return indices

    first = left = column(0)
    for i in range(1, count+1):
        # Crossing the seam advances one full pitch, reusing the same vertices.
        right = column(i) if i < count else first[len(profile):]
        for a,b,c,d in zip(left,left[1:],right,right[1:]):
            if a != b:
                faces.append((a,b,c))
            if c != d:
                faces.append((c,b,d))
        left = right


def mesh(item, thread):
    # A closed path through coaxial rings, ordered from the back toward +Z.
    # Local +Z points into the joint. The pilot enters first.
    vertices, faces = [], []
    count = 48 if item['kind'] == 'screw' else 96

    def ring(z, radius, hexagon=False, twist=0, knurl=False):
        result = []
        for i in range(count):
            angle = 2 * math.pi * i / count + twist
            # Six samples per tooth give a broad land and a narrow V groove.
            r = radius * (1, 1, .982, .916, .982, 1)[i%6] if knurl else radius
            if hexagon:
                r /= math.cos((angle % (math.pi / 3)) - math.pi / 6)
            vertices.append((r * math.cos(angle), r * math.sin(angle), z))
            result.append(len(vertices))
        return result

    def bridge(a, b):
        for i in range(count):
            j = (i + 1) % count
            faces.extend([(a[i], a[j], b[j]), (a[i], b[j], b[i])])

    def cap(indices, reverse=False):
        for i in range(1, count - 1):
            tri = (indices[0], indices[i], indices[i+1])
            faces.append(tri[::-1] if reverse else tri)

    r = thread['diameter'] / 2
    length = item['length']
    if item['kind'] == 'screw':
        h, head, drive = item['headHeight'], item['headDiameter']/2, item['hexSize']/2
        back = -(length + h)/2
        seat = back + h
        rings = [ring(back + item['recess'], drive, True), ring(back, drive, True),
                 ring(back, head), ring(seat, head), ring(seat, r), ring(seat+length, r)]
        cap(rings[0], True)
        cap(rings[-1])
    else:
        # Depths follow the photographed 5.7 mm profile, scaled for the concept.
        # The installed concept stays within its pocket and clears the smooth screw.
        half = length/2
        outer = item.get('outerDiameter',item['seatDiameter'])/2
        pilot = item.get('pilotDiameter',outer*1.8)/2
        rings = []

        def section(depth, radius, **options):
            rings.append(ring(length*(depth/5.7-.5), radius, **options))

        def band(start, stop, radius, direction):
            for i in range(17):
                t = i/16
                bevel = .98 if i in (0,16) else 1
                # Keep the angular indices aligned at both relief shoulders.
                turn = t if direction == 1 else 1-t
                section(start+(stop-start)*t, radius*bevel,
                        twist=turn*math.pi/4, knurl=True)

        section(0, r+.065)
        band(0, 1.77, outer, 1)
        section(1.77, outer*.88, twist=math.pi/4)
        section(2.26, outer*.88, twist=math.pi/4)
        band(2.26, 3.84, outer*.978, -1)
        section(4.09, pilot*.985)
        section(4.09, pilot*.92)
        section(4.7, pilot*.92)
        section(4.7, pilot)
        section(5.62, pilot)
        section(5.7, pilot-.065)
        section(5.7, r+.055)
        end = ring(half-.11, r)
        entry = ring(-half+.11, r)
        rings.append(end)
        if item['qualification'] == 'reference':
            thread_surface(vertices, faces, entry, end, r, thread['pitch'], half-.11)
        else:
            bridge(end,entry)
        bridge(entry,rings[0])
    for a, b in zip(rings, rings[1:]):
        bridge(a, b)
    lines = ['# Deck2000 nominal hardware envelope in mm. Local +Z points into the joint.']
    if item['kind'] == 'insert':
        lines[0] = (f"# M{2*r:g} x {thread['pitch']:g} heat-set insert, {length:g} mm long, "
                    f"{2*outer:g} mm OD ({item['qualification']}). Pilot at +Z.")
    lines.extend('v %.7f %.7f %.7f' % v for v in vertices)
    lines.extend('f %d %d %d' % f for f in faces)
    return '\n'.join(lines) + '\n'


if __name__ == '__main__':
    data = json.loads((DOCS / 'parts/mechanics.json').read_text())
    for name, spec in data['hardware'].items():
        obj = mesh(spec, data['threads'][spec['thread']])
        (DOCS / 'components' / (name + '.obj')).write_text(obj, encoding='utf-8')
