"""Generate nominal, unbranded axial fan references with manifold3d 4.0.0."""
import json
from itertools import product
from math import cos, radians, sin

from manifold3d import CrossSection, Manifold as Solid, OpType

from fan_frames import PITCHES
from variant_mesh import DOCS, save_obj

ROOT = DOCS / 'components'
# Width, height, depth and mounting patterns in mm. One record per form factor.
# The path identifies a representative dimensional reference, not a CAD source.
SIZES = {
    (40, 40, 10): ([(32, 32)], 'nf-a4x10-pwm'),
    (40, 40, 20): ([(32, 32)], 'nf-a4x20-pwm'),
    (60, 60, 15): ([(50, 50)], 'nf-a6x15-pwm'),
    (60, 60, 25): ([(50, 50)], 'nf-a6x25-pwm'),
    (80, 80, 25): ([(71.5, 71.5)], 'nf-a8-pwm'),
    (92, 92, 14): ([(82.5, 82.5)], 'nf-a9x14-pwm'),
    (92, 92, 25): ([(82.5, 82.5)], 'nf-a9-pwm'),
    (120, 120, 15): ([(105, 105)], 'nf-a12x15-pwm'),
    (120, 120, 25): ([(105, 105)], 'nf-a12x25-pwm'),
    (140, 140, 25): ([(124.5, 124.5)], 'nf-a14-pwm'),
    (140, 150, 25): ([(105, 105)], 'nf-a15-pwm'),
    (200, 200, 30): ([(170, 170), (154, 154), (110, 180)], 'nf-a20-pwm'),
}
# Preserve both published assembly references and their own mesh credits.
EXISTING = {(60, 60, 10), (120, 120, 25)}
BORE = 4.3


def centers(patterns):
    return [(sx*dx/2, sy*dy/2) for dx, dy in patterns for sx, sy in product((-1, 1), repeat=2)]


def fan(width, height, depth, patterns):
    size = min(width, height)
    radius = size*.46
    corner = size*(.24 if width != height else .075)
    lip = min(depth*.19, size*.047)
    outline = CrossSection.square((width-2*corner, height-2*corner), center=True).offset(corner, quality=32)
    flange = outline.extrude(lip)
    # A thin barrel joins the flanges. Sleeves carry the through holes.
    pieces = [flange, flange.translate((0, 0, depth-lip)),
              Solid.cylinder(depth, size*.49, quality=96)]
    drills = []
    for x, y in centers(patterns):
        boss = min(width/2-abs(x), height/2-abs(y), 5.2) - .35
        pieces.append(Solid.cylinder(depth, boss, quality=32).translate((x, y, 0)))
        drills.append(Solid.cylinder(depth+2, BORE/2, quality=32).translate((x, y, -1)))
    frame = Solid.batch_boolean(pieces, OpType.Add)
    # Flared opening on the intake face at +Z.
    bevel = min(size*.017, lip*.75)
    throat = CrossSection([(0, -1), (radius, -1), (radius, depth-bevel),
                           (radius+bevel, depth), (radius+bevel, depth+1), (0, depth+1)])
    frame = Solid.batch_boolean([frame, throat.revolve(quality=96), *drills], OpType.Subtract)

    hub = size*.17
    motor = Solid.cylinder(depth*.92, hub, quality=64)
    motor += Solid.cylinder(depth*.035, hub*.79, quality=64).translate((0, 0, depth*.92))
    arm = Solid.cube((size*.36, size*.035, lip*.83)).translate((size*.12, -size*.0175, 0))
    pieces = [frame, motor]
    for angle in range(0, 360, 90):
        pieces.append(arm.rotate((0, 0, angle+45)))

    # Sweep the blade outward and twist its section from outlet to inlet.
    def point(t, trailing):
        r = hub*.93 + (radius*.972-hub*.93)*t
        theta = radians(28*t*t + (13-8*t if trailing else 0))
        return r*cos(theta), r*sin(theta)

    blade = CrossSection([point(i/16, False) for i in range(17)] +
                         [point(i/16, True) for i in range(16, -1, -1)])
    vane = blade.extrude(depth*.62, n_divisions=4, twist_degrees=26).translate((0, 0, depth*.25))
    for i in range(8):
        pieces.append(vane.rotate((0, 0, 45*i)))
    return Solid.batch_boolean(pieces, OpType.Add)


def generate():
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    for size, (patterns, slug) in {**SIZES, (60, 60, 10): ([(50, 50)], None)}.items():
        width, height, depth = size
        key = f'fan_{width:03}_{height:03}_{depth:02}'
        name = f'Fan {width} × {height} × {depth} mm'
        if size in EXISTING:
            entry = entries[key]
        else:
            save_obj(ROOT/(key+'.obj'), fan(*size, patterns), name + '. Airflow toward local -Z.')
            entry = entries[key] = dict(
                credit='Deck2000 · Original parametric fan mesh',
                source=f'https://www.noctua.at/en/products/{slug}/specifications',
                license='Mesh notes', licenseId='fan',
                changes='Nominal form factor. Rotor, corner shape and hole diameter are illustrative. Check clearances on the actual fan.')
        pitches = ', '.join(f'{x} × {y}' for x, y in patterns)
        entry.update(name=name, facetName='Fans', spec=f'Mounting pitch · {pitches} mm',
                     description='Axial fan with Ø4.3 mm reference holes. Airflow toward local −Z.',
                     placement=dict(kind='fan', size=size, patterns=patterns, diameter=BORE))
        if width == height and (width == 92 or width in PITCHES):
            span = 100 if width == 92 else width
            if not any((pitch, pitch) in patterns for pitch in PITCHES[span]):
                raise ValueError(f'No matching pitch on the {span} mm frame for {name}')
            entry['placement']['relatedParts'] = {
                f'frame-s_fan_{span:03}_{span:03}_10': f'{span} mm fan frame'}
        elif width == height == 120:
            entry['placement']['relatedParts'] = {
                'frame-s_fan_120_120_10': 'Fan frame', 'plate_vent_120_120_10': 'Fan grille'}
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
