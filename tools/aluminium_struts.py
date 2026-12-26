"""Generate original aluminium-struts layout helpers. Requires manifold3d 4.0.0."""
import json
from chick_layout import register as register_chick
from math import cos, pi
from pathlib import Path

from manifold3d import CrossSection, Manifold as Solid

ROOT = Path(__file__).resolve().parents[1] / 'docs/components'
FAMILY = 'aluminium-struts_10x10'
STEEL, BLACK, CLEAR = '#8898ab', '#343e4a', '#b0bcca'
DRAWING, NOMINAL, APPROX = 'Drawing', 'Nominal', 'Approximate'


def box(x, y, z, at=(0, 0, 0)):
    return Solid.cube((x, y, z), center=True).translate(at)


def cyl(r, h, at=(0, 0, 0), sides=32):
    return Solid.cylinder(h, r, quality=sides, center=True).translate(at)


def hexagon(flats, h):
    return cyl(flats / (2*cos(pi/6)), h, sides=6)


def m3_standoff(length):
    """Hex body with a 5 mm stud at -Z and an illustrative 5 mm blind bore at +Z."""
    spacer = hexagon(5.5, length) - cyl(1.5, 6, (0, 0, length/2 - 2))
    return spacer + cyl(1.5, 5, (0, 0, -length/2 - 2.5))


def ring(outer, inner, h):
    return cyl(outer/2, h) - cyl(inner/2, h+2)


def prism(points, depth):
    return CrossSection([points]).extrude(depth).translate((0, 0, -depth/2))


def drill(solid, holes, r=1.5):
    for x, y in holes:
        solid -= cyl(r, 50, (x, y, 0), 24)
    return solid


def extrusion(length):
    # Local +X is the long axis. Repeat the nominal open slot on four faces.
    beam = box(10, 10, length) - cyl(1.25, length+1)
    slot = prism([(-1, 2), (1, 2), (3, 4), (1.5, 4), (1.5, 6),
                  (-1.5, 6), (-1.5, 4), (-3, 4)], length+1)
    for angle in range(0, 360, 90):
        beam -= slot.rotate((0, 0, angle))
    return beam.rotate((0, 90, 0))


def cube():
    # Circumscribe the nominal diameters so the polygon flats clear the shank and head.
    sides = 96
    scale = 1 / cos(pi / sides)
    # Leave an estimated 1.5 mm flat seat at the beam end of each bore.
    tool = cyl(1.5 * scale, 12, sides=sides) + cyl(3 * scale, 9, (0, 0, 1), sides)
    return box(10, 10, 10) - tool - tool.rotate((90, 0, 0)) - tool.rotate((0, 90, 0))


def flat_plate(plate, holes, thickness=1.5):
    x0, y0, _, x1, y1, _ = plate.bounding_box()
    coords = [[round(x-(x0+x1)/2, 4), round(y-(y0+y1)/2, 4)] for x, y in holes]
    return drill(plate, holes), dict(kind='plate', holes=coords, thickness=thickness)


def plates():
    # Nominal outline and bore centers in the drawing plane.
    for angle, sku, outer, inner, holes in [
        (45, 100281, [(19, 23), (13, 29)], [(9, 12)], [(6.7, 17), (13.8, 24)]),
        (60, 100292, [(20, 26), (11.4, 31)], [(11.5, 12)], [(9.3, 17), (13.2, 24)])]:
        outline = [(0, 0), (20, 0), (20, 10), (12, 10)] + inner + outer + [(0, 16 if angle == 45 else 11)]
        yield sku, str(angle), f'{angle}° bracket', flat_plate(prism(outline, 1.5), [(5, 5), (15, 5)] + holes)
    for w, sku, name in [(20, 100304, '90° L bracket'), (30, 100326, 'Right-angle bracket')]:
        plate = prism([(0, 0), (w, 0), (w, 10), (10, 10), (10, 30), (0, 30)], 1.5)
        yield sku, 'l_'+str(w), name, flat_plate(plate, [(5, 15), (5, 25)] + [(x, 5) for x in range(5, w, 10)])
    straight = flat_plate(box(50, 10, 1.5), [(x, 0) for x in range(-20, 21, 10)])
    yield 100269, 'straight', 'Straight bracket', straight
    tee = box(50, 10, 1.5) + box(10, 30, 1.5, (0, 20, 0))
    yield 100337, 'tee', 'T bracket', flat_plate(tee, [(x, 0) for x in range(-20, 21, 10)] + [(0, y) for y in [10, 20, 30]])
    wing = drill(box(32.6, 10, 1.5, (16.3, 0, .75)), [(17.6, 0), (27.6, 0)])
    yield 100315, 'inside', 'Inside corner bracket', wing + wing.rotate((0, -90, 0)).translate((1.5, 0, 0))
    nema = box(63, 41, 2) - cyl(11.25, 4)
    yield 100225, 'nema17', 'NEMA 17 motor bracket', flat_plate(nema, [(x, y) for x in [-26.5, -15.5, 15.5, 26.5] for y in [-15.5, 15.5]], 2)
    servo = box(80, 43, 1.5) - box(42, 22, 4)
    yield 101114, 'servo', 'Servo bracket', flat_plate(servo, [(x, y) for x in [-35, 0, 35] for y in [-16.5, 16.5]] +
                                                  [(x, y) for x in [-24.5, 24.5] for y in [-4, 4]])
    for flat, sku in [(True, 100236), (False, 100247)]:
        thick, height, radius = (3.3, 28.2, 5.25) if flat else (10, 18.7, 5.3)
        face = box(36, height, thick, (0, height/2, 0))
        for x in [-17.5, 17.5]:
            face += cyl(radius, thick, (x, height, 0))
        face -= cyl(14.2, thick+2, (0, height, 0))
        face = drill(face, [(x, height) for x in [-17.5, 17.5]], 1.6 if flat else 1.5)
        if flat:
            yield sku, 'stepper_flat', 'Flat stepper bracket', drill(face, [(-11, 5), (11, 5)], 1.6)
        else:
            base = drill(box(68, 10, 3.5, (0, 0, 1.75)), [(-27, 0), (27, 0)], 1.6)
            yield sku, 'stepper_micro', 'Micro stepper bracket', face.rotate((90, 0, 0)) + base


def bolt(length, style='square'):
    shank = cyl(1.5, length, (0, 0, length/2))
    if style == 'square':
        # Round the four corners and taper the back toward the hex socket.
        head = box(2.8, 2.8, 1.5, (0, 0, -.75))
        for x in (-1.4, 1.4):
            for y in (-1.4, 1.4):
                head += cyl(1.3, 1.5, (x, y, -.75))
        head = head.hull()
        head = head ^ Solid.cylinder(1.5, 1.5, 5, 40).translate((0, 0, -1.5))
        return (shank + head) - hexagon(2, 2).translate((0, 0, -1.5))
    if style == 'wing':
        return shank + box(5.4, 2.8, 1.5, (0, 0, -.75))
    if style == 'set':
        return shank - hexagon(1.5, 2.4)
    if style == 'countersunk':
        return (shank + Solid.cylinder(1.5, 3, 1.5, 32)) - hexagon(2, 2)
    if style == 'axis':
        return shank + hexagon(5.5, 2).translate((0, 0, -1))
    head = Solid.cylinder(1.6, 1.9, 2.8, 32).translate((0, 0, -1.6))
    return (shank + head) - hexagon(2, 2).translate((0, 0, -1.6))


def slot_nut_blank():
    """Unbored sliding nut with its narrow face at Z = 0."""
    section = prism([(-1.45, 0), (1.45, 0), (1.45, .9), (2.75, .9), (2.75, 1.7),
                     (1.65, 2.8), (-1.65, 2.8), (-2.75, 1.7), (-2.75, .9), (-1.45, .9)], 9.5)
    return section.rotate((90, 0, 90))


def fasteners(add):
    uses = {
        'wing': 'Tighten by hand for panels that need frequent removal.',
        'button': 'The rounded head sits above the plate. Leave room for a hex key.',
        'set': 'Locks a hub or fitting against a shaft without a projecting head.',
        'countersunk': 'Use a matching countersink to keep the head flush with the plate.',
    }
    for length, sku in [(6, 100359), (10, 104410), (12, 100360), (20, 104432), (25, 100371)]:
        add('bolt_square_m3_'+str(length).zfill(2), sku, f'Square-head M3 × {length}', bolt(length),
            'T-slot bolt with a recessed hex drive in the square head. Based on drawing 100359.', DRAWING)
    for style, name, length, sku in [
        ('wing', 'Wing bolt', 6, 100348), ('set', 'Set screw', 3, 105972), ('set', 'Set screw', 16, 105972),
        ('button', 'Button screw', 4, 101619), ('button', 'Button screw', 5, 103666),
        ('button', 'Button screw', 14, 101147), ('countersunk', 'Countersunk screw', 4, 101619),
        ('countersunk', 'Countersunk screw', 6, 100988)]:
        add(f'bolt_{style}_m3_{length:02}', sku, f'{name} M3 × {length}', bolt(length, style),
            f'M3 × {length} mm. {uses[style]}', NOMINAL)
    nut = hexagon(5.5, 2.4) - cyl(1.5, 5)
    add('nut_hex_m3', 100416, 'M3 hex nut', nut, 'Standard hex nut for M3 screws and bolts.')
    add('nut_lock_m3', 100405, 'M3 locking nut', nut + ring(5.4, 3, 2).translate((0, 0, 1.8)), 'Self-locking nut with a raised collar.')
    add('nut_cap_m3', 100393, 'M3 cap nut', nut + (Solid.sphere(2.7, 24).translate((0, 0, 1.25)) - cyl(1.5, 4)), 'Dome cap for exposed bolt ends.')
    knob = cyl(2.5, 6) + cyl(6, 2.5, (0, 0, 1.75))
    for angle in range(0, 360, 12):
        knob -= cyl(.33, 3, (6, 0, 1.75), 8).rotate((0, 0, angle))
    add('nut_knurled_m3', 100382, 'M3 knurled nut', knob - cyl(1.5, 8), 'DIN 466 type thumb nut for tool-free adjustment.')
    add('washer_m3', 104230, 'M3 washer', ring(7, 3.2, .5), 'Washer for the M3 accessories.')
    tnut = slot_nut_blank() - cyl(1.5, 10)
    add('nut_slot_m3', 106096, 'M3 T-slot nut', tnut, 'Sliding nut for a 10 mm profile. Based on drawing 101619.', DRAWING)


def accessories(add):
    eye = ring(12, 8, 2.5).rotate((90, 0, 0))
    add('nut_eye_m3', 104230, 'M3 eye nut', eye.translate((0, 0, 7)) + ring(6, 3, 4), 'Threaded loop for an M3 bolt.')
    base = drill(box(28, 9, 2), [(-10, 0), (10, 0)], 1.7)
    add('plate_eye', 100494, 'Eye plate', base + eye.translate((0, 0, 5.8)), 'Tie point with two M3 attachment holes.')
    bearing = ring(13, 10.5, 5) + ring(10.5, 5.5, 4.3) + ring(5.5, 3, 5)
    add('bearing', 100438, 'Bearing · 3 × 13 × 5', bearing, '3 mm bore, 13 mm outside diameter, 5 mm width. Races shown schematically.', NOMINAL,
        placement=dict(kind='bearing',seat=[0,0,-2.5],mount='mount_bearing_opposed_046_040_020',
                       mountSeat=[-11,0,-9],mountModel='robot-pan-tilt'))
    for length in (30, 50, 60):
        add('axle_'+str(length), 100427, f'Hex bolt M3 × {length}', bolt(length, 'axis'),
            'Long M3 bolt used as a bearing axle. Head is approximate.', NOMINAL)
    cap = ring(14, 13, 5).rotate((90, 0, 0))
    cap -= box(16, 10, 14, (0, 0, -7))
    saddle = cap + drill(box(30, 5, 1), [(-11, 0), (11, 0)], 1.6)
    saddle -= box(13, 6, 1.1)
    add('bearing_saddle', 100427, 'Copper bearing saddle', saddle, 'Two-hole strap for a hinge bearing.', APPROX, '#c48550')
    leaf = drill(box(10, 10, 2, (5, 0, 1)), [(5, 0)])
    lug = cyl(3.5, 5).rotate((90, 0, 0)).translate((15, 2.5, 5))
    leaf += box(5, 5, 5, (12.5, 2.5, 2.5)) + lug
    leaf -= cyl(1.5, 8).rotate((90, 0, 0)).translate((15, 2.5, 5))
    add('hinge_leaf', 101147, 'Hinge leaf', leaf, 'Use two opposing leaves with a 14 mm M3 pivot bolt and a locknut.', DRAWING, CLEAR)
    add('spacer_m3', 100539, 'M3 standoff · 8 mm', m3_standoff(8),
        '8 mm hex body with an M3 × 0.5 external stud and an M3 × 0.5 internal thread at the opposite end. The 5 mm stud length and 5 mm blind hole depth are illustrative.',
        NOMINAL, '#b78c50')
    neck = cyl(2.5, 200) + cyl(1.5, 6, (0, 0, -103)) - cyl(1.5, 7, (0, 0, 98))
    add('gooseneck', 104117, 'Gooseneck · 200 mm', neck.rotate((0, 90, 0)), 'Straight reference pose. Flexible Ø5 mm arm with male and female M3 ends. End lengths estimated.', NOMINAL, BLACK)


def slides(add):
    for length, sku in [(200, 104162), (300, 103611), (600, 103622), (750, 104397)]:
        rail = box(length, 9, 6.5)
        for side in (-1, 1):
            rail -= cyl(.8, length+1).rotate((0, 90, 0)).translate((0, 4.5*side, 1))
        for x in range(-length//2+10, length//2-5, 20):
            rail -= cyl(1.75, 9, (x, 0, 0)) + cyl(3, 4, (x, 0, 2))
        add(f'rail_{length:04}', sku, f'Linear rail · {length} mm', rail,
            '9 × 6.5 mm guide. Use the separate carriage. Raceways and mounting pattern are illustrative.', NOMINAL)
    carriage = box(29, 20, 8) - box(32, 9.2, 5, (0, 0, -2.5))
    carriage = drill(carriage, [(x, y) for x in [-7.5, 7.5] for y in [-7.5, 7.5]])
    add('rail_carriage', 103958, 'Linear carriage', carriage, 'Separate 29 × 20 × 8 mm slider. Interface and hole locations approximated.', NOMINAL, '#467c89')


def profiles(add):
    # Both finishes share a single clear profile and the same mounting points.
    for length, clear, black in [
        (40, 100146, 100056), (60, 100157, 100067), (100, 100168, 100078),
        (150, 100179, 100089), (200, 100180, 100090), (300, 100191, 100102),
        (600, 100203, 100113), (900, 100214, 100124), (1500, 101024, 100135)]:
        add(f'profile_clear_{length:04}', clear, f'Clear profile · {length} mm', extrusion(length),
            '10 × 10 mm anodized aluminium extrusion. Four T-slots, hollow core and 8 mm deep M3 end threads.',
            DRAWING, CLEAR, dict(kind='profile', length=length, endThread='M3', threadDepth=8),
            alternate_skus=(black,))
    add('cube_clear', 100270, 'Clear corner cube', cube(),
        '10 mm aluminium junction with three unthreaded Ø3 mm holes for M3 screws. '
        'Each opposite face has a straight Ø6 mm opening for the screw head. '
        'The flat seats are an estimated 1.5 mm thick.', NOMINAL, CLEAR,
        alternate_skus=(100988,))


# Shop packs and sets resolve to reusable components. The primary SKU is
# always the source of the individual component's own specifications.
PACKS = {
    106119: [100113], 106131: [100124], 106108: [100203], 106120: [100214],
    103666: [106096], 101619: [106096], 105972: [106096],
    100270: ['bolt_countersunk_m3_06'],
    100438: [104410, 'washer_m3', 100416, 100405],
    100427: ['bearing', 100359, 100416], 101147: [100405],
    100494: [100359, 100416, 'washer_m3'], 100539: [100359, 100416, 'washer_m3'],
    100393: ['washer_m3'],
    100236: [100359, 100416], 100247: [100359, 100360, 100416],
    102340: [100056, 100067, 100168, 'cube_clear', 106096, 100326, 100292, 100359, 100416],
    **{sku:['rail_carriage'] for sku in [104162, 103611, 103622, 104397]}
}
for regular, premium, beams in [
    (100012, 103318, [100056, 100067, 100078, 100089, 100090, 100102]),
    (100034, 103329, [100146, 100157, 100168, 100179, 100180, 100191])]:
    PACKS[regular] = beams + [100304, 100292, 100281, 100315, 100326, 100359, 100416]
    PACKS[premium] = PACKS[regular] + ['cube_clear']


def obj(solid, title):
    if solid.is_empty() or solid.volume() <= 0:
        raise ValueError('Empty geometry: ' + title)
    mesh = solid.to_mesh64()
    vertices = mesh.vert_properties[:, :3]
    vertices = vertices - (vertices.min(axis=0)+vertices.max(axis=0))/2
    lines = ['# ' + title + ' | Deck2000 layout reference in mm']
    lines.extend('v ' + ' '.join(f'{v:.6f}'.rstrip('0').rstrip('.') if abs(v) > 5e-7 else '0'
                                  for v in vertex) for vertex in vertices)
    lines.extend('f %d %d %d' % tuple(face+1) for face in mesh.tri_verts)
    dimensions = ' × '.join(f'{size:.2f}'.rstrip('0').rstrip('.') for size in vertices.max(axis=0)*2)
    return '\n'.join(lines)+'\n', dimensions+' mm'


def helper_facet(key):
    # Keep file IDs and pack mappings stable when moving helpers between facets.
    if key in {'bearing', 'bearing_saddle'} or key.startswith('rail_'):
        return 'moving-parts', 'Moving Parts'
    # Square and wing heads and sliding nuts depend on the 10 mm extrusion's slot.
    if key.startswith(('bolt_button_', 'bolt_countersunk_', 'bolt_set_', 'axle_')) or key in {
        'nut_hex_m3', 'nut_lock_m3', 'nut_cap_m3', 'nut_knurled_m3', 'nut_eye_m3', 'washer_m3', 'spacer_m3'
    }:
        return 'screw', 'Screws & Nuts'
    return None, 'Aluminium Struts'


def generate():
    articles = json.loads((ROOT/(FAMILY+'.json')).read_text())
    path = ROOT/'library.json'
    entries = {k:v for k,v in json.loads(path.read_text()).items() if not k.startswith(FAMILY+'_')}
    solids = {}
    basis = {
        DRAWING: 'Reconstructed from supplier drawings. Small radii, chamfers, markings and thread helices are simplified.',
        NOMINAL: 'Published dimensions with illustrative details. Verify all attachment geometry.',
        APPROX: 'Estimated envelope for layout only. Do not rely on its dimensions for fit or fabrication.'
    }

    def add(key, sku, name, solid, text, quality=APPROX, color=STEEL, placement=None, alternate_skus=()):
        key_id = FAMILY+'_'+key
        if key_id in entries:
            raise ValueError(key)
        facet, facet_name = helper_facet(key)
        title = name if facet else 'aluminium-struts · '+name
        if isinstance(solid, tuple):
            solid, placement = solid
        geometry, dimensions = obj(solid, title)
        solids[key_id] = geometry
        skus = (sku, *alternate_skus)
        numbers = [str(n) for n in skus]
        numbers.extend(str(pack) for pack, contents in PACKS.items()
                       if key in contents or any(n in contents for n in skus))
        entries[key_id] = dict(name=title, description=text, credit='Deck2000 · Original geometry based on supplier product data',
                               source=articles[str(sku)]['url'], license='Mesh notes', changes=basis[quality],
                               spec=quality+' · '+dimensions, color=color, articles=numbers,
                               facetName=facet_name,
                               licenseId=FAMILY, placement=placement or dict(kind='manual'))
        register_chick(key_id, entries[key_id]['placement'])
        if facet:
            entries[key_id]['facet'] = facet

    profiles(add)
    uses = {
        '45': 'Join a diagonal brace to a 10 mm profile at 45°.',
        '60': 'Join a diagonal brace to a 10 mm profile at 60°.',
        'l_20': 'Reinforce a right-angle joint with the short 20 mm leg across the narrower side.',
        'l_30': 'Keep two profiles square with a flat 30 × 30 mm corner plate.',
        'straight': 'Bridge two profiles end to end with five holes on 10 mm centers.',
        'tee': 'Fasten the end of a crossbar to the middle of a continuous profile.',
        'inside': 'Brace the inside of a corner while leaving the outer faces clear for panels.',
        'nema17': 'Mount a NEMA 17 stepper by its front face. The 22.5 mm opening clears the shaft boss.',
        'servo': 'Seat a servo in the 42 × 22 mm cutout and secure its tabs to the inner holes.',
        'stepper_flat': 'Hold a stepper parallel to the mounting plate with its two tabs on 35 mm centers.',
        'stepper_micro': 'Hold a small stepper upright with the shaft parallel to the base. Foot holes are 54 mm apart.',
    }
    for sku, key, label, plate in plates():
        add('bracket_'+key, sku, label, plate, uses[key], DRAWING)
    fasteners(add)
    accessories(add)
    slides(add)
    covered = {n for k in solids for n in entries[k]['articles']}
    expected = {sku for sku, product in articles.items() if 'service' not in product}
    if expected != covered:
        raise ValueError(f'Check article mapping: {expected ^ covered}')
    for key, text in solids.items():
        (ROOT/(key+'.obj')).write_text(text, encoding='utf-8')
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
    print(f'{len(solids)} aluminium-struts helpers representing {len(covered)} physical article listings')


if __name__ == '__main__':
    generate()
