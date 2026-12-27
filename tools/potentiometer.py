"""Generate the illustrative, single-gang 0.1-inch breadboard potentiometer."""
import json
from math import cos, sin, pi
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / 'docs/components'
ID = 'electronics_potentiometer'
NAME = 'Linear Rotary Potentiometer'
PITCH = 2.54


def generate():
    lines = [f'# {NAME} | Deck2000 generic layout reference in mm']
    index = 1

    def extrude(name, color, outline, bottom, top):
        nonlocal index
        lines.append('o ' + name)
        rgb = ' '.join(f'{v/255:.4f}' for v in bytes.fromhex(color))
        n = len(outline)
        for z in [bottom, top]:
            for x, y in outline:
                lines.append(f'v {x:.5f} {y:.5f} {z:.5f} {rgb}')
        # Fan from the centre so the fluted grip has no overlapping faces.
        center = index+2*n
        x, y = (sum(axis)/n for axis in zip(*outline))
        for z in [bottom, top]:
            lines.append(f'v {x:.5f} {y:.5f} {z:.5f} {rgb}')
        for i in range(n):
            a, b = index+i, index+(i+1) % n
            lines.extend([f'f {center} {b} {a}', f'f {center+1} {a+n} {b+n}'])
            lines.extend([f'f {a} {b} {b+n}', f'f {a} {b+n} {a+n}'])
        index += 2*n+2

    def box(name, color, x, y, w, d, z, top):
        extrude(name, color, [(x+i*w/2, y+j*d/2) for i, j in
                              [(-1,-1), (1,-1), (1,1), (-1,1)]], z, top)

    def disc(name, color, radius, z, top, knurl=0):
        points = []
        for i in range(72):
            angle = i*pi/36
            r = radius - (i % 2)*knurl
            points.append((r*cos(angle), 1+r*sin(angle)))
        extrude(name, color, points, z, top)

    # Body underside at -2 mm. Pin 1 is on the left looking at the knob.
    for i, x in enumerate([-PITCH, 0, PITCH], 1):
        box(f'lead_{i}', 'b9c2c9', x, -4.8, .60, .50, -8, .4)
        box(f'contact_{i}', 'e7bb67', x, -4.8, 1.3, 1.3, .4, .58)
    box('carrier', '126ca8', 0, 0, 10, 12, -2, .4)
    disc('case', '9ca7ac', 4.9, .4, 2.4)
    disc('rim', 'd4d9dd', 4.65, 2.4, 2.75)
    disc('collar', '232931', 4.35, 2.75, 3.25)
    disc('grip', '343d49', 4.15, 3.25, 7.6, .33)
    disc('cap', '1d2835', 3.8, 7.6, 7.92)
    box('pointer', 'ffcf24', 0, 1+1.9, .65, 3.4, 7.92, 8)
    (ROOT / (ID+'.obj')).write_text('\n'.join(lines)+'\n', encoding='utf-8')
    path = ROOT/'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries[ID] = dict(
        name=NAME, facet='electronics', facetName='Sensors',
        spec='Configurable · linear taper · 3 pins at 2.54 mm pitch',
        description='A generic single-turn rotary control. In My Circuits, choose the total resistance and set the wiper from 0% at terminal 1 to 100% at terminal 3. Terminal 2 is the wiper. Check your actual part with a meter before wiring.',
        source='https://learn.adafruit.com/make-it-change-potentiometers/types-of-potentiometers-avalable',
        credit='Deck2000 · Original generic geometry. Adafruit’s guide describes linear taper and breadboard spacing.',
        license='Mesh notes', previewRotation=[-14, -18, 0],
        changes='Illustrative 10 × 12 mm carrier, 270° dial and straight leads. Shown at mid-travel. Dimensions, pin order, travel and electrical ratings vary by part.',
        placement=dict(kind='pcb', bottom=-2, holes=[], pitch=PITCH,
                       pins=[dict(name=str(i), x=x, y=-4.8) for i, x in enumerate([-PITCH, 0, PITCH], 1)]))
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    generate()
