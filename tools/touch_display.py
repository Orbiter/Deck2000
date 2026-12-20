"""Generate Raspberry Pi Touch Display 2 layout helpers with manifold3d 4.0.0."""
from collections import defaultdict
from dataclasses import dataclass
import json

from manifold3d import CrossSection, Manifold as Solid

from pcb import ROOT, box, cyl, export


@dataclass(frozen=True)
class Display:
    inches: int
    document: str
    glass: tuple
    radius: float
    active: tuple
    border: float
    housing: tuple
    bottom_gap: float
    outer_pitch: tuple
    outer_bottom: float
    pi_bottom: float
    flex_width: float
    dsi_y: float


# Portrait front view, +Z out of the glass. Y offsets are from the lower
# edge of the glass except for dsi_y, which is relative to the center.
DISPLAYS = (
    Display(5, 'RP-010430-MM', glass=(91.46, 143.4), radius=5, active=(62.1, 110.4), border=.5,
            housing=(72.96, 122.74), bottom_gap=12.8, outer_pitch=(51, 103.7),
            outer_bottom=19.85, pi_bottom=33.91, flex_width=32.6, dsi_y=-32.84),
    # The 7-inch drawing dimensions the mounting rows from the top of the housing.
    Display(7, 'RP-010429-MM', glass=(120.24, 189.32), radius=8, active=(86.94, 154.56), border=.4,
            housing=(99.71, 168.55), bottom_gap=189.32-6.45-168.55, outer_pitch=(70.71, 140),
            outer_bottom=189.32-6.45-18.21-140, pi_bottom=189.32-6.45-68-58,
            flex_width=32.7, dsi_y=-17.34),
)
FAMILY = 'display_raspberry_pi_touch_2'
DEPTH = 14.92
BACK = -DEPTH + 8.5
COLORS = dict(glass='17191f', mask='292f38', screen='414e60', housing='34373d',
              steel='b7c1ca', foot='d4dce0', flex='c0822e', cover='24262b',
              board='147961', socket='eee8dd', gold='e4b54e')


def rounded(w, h, r):
    return CrossSection.square((w-2*r, h-2*r), center=True).offset(r, quality=48)


def bracket(x, y, angle):
    # Raised bridge with an opening through its top and sloped sides.
    cap = box(0, 0, BACK-3, 5.6, 8, .55) - cyl(0, 0, BACK-4, 1.25, 2)
    for sign in (-1, 1):
        cap += Solid.batch_hull([box(sign*2.6, 0, BACK-3, .4, 8, .55),
                                 box(sign*7.3, 0, BACK-.55, .4, 8, .55)])
    return cap.rotate((0, 0, angle)).translate((x, y, 0))


def rear(g, panel):
    w, h = panel.housing
    bottom = panel.bottom_gap - panel.glass[1]/2
    mid = bottom + h/2
    g['housing'].append(rounded(w, h, 1.2).extrude(-.7-BACK-.5).translate((0, mid, BACK+.5)))
    g['steel'].append(rounded(w-.2, h-.2, 1).extrude(.5).translate((0, mid, BACK)))
    pitch_x, pitch_y = panel.outer_pitch
    for side in (-1, 1):
        for row in (0, 1):
            y = panel.outer_bottom - panel.glass[1]/2 + row*pitch_y
            angle = 90 if row and panel.inches == 5 else 0
            g['foot'].append(bracket(side*pitch_x/2, y, angle))

    # Ribbon, DSI latch and power socket. Reverse the rear drawing's X axis.
    y = panel.dsi_y
    top = bottom + h - (3.81 if panel.inches == 5 else 7.34)
    g['flex'].append(box(0, (top+y)/2, BACK-.18, panel.flex_width, top-y, .18))
    g['cover'].append(box(0, (top+y)/2, BACK-.23, panel.flex_width-1, top-y-2, .05))
    g['board'].append(box(0, y-2, BACK-.85, 23, 12, .62))
    g['socket'].append(box(0, y-2, BACK-2.7, 21, 6, 1.85))
    g['cover'].append(box(0, y-4, BACK-3, 17, 2, .3))
    for i in range(-7, 8):
        g['gold'].append(box(i, y+1.6, BACK-1.05, .55, 1.2, .2))
    x, y = panel.flex_width/2+4, y+15
    g['board'].append(box(x, y, BACK-.75, 8, 12, .75))
    g['socket'].append(box(x, y, BACK-3, 4, 8, 2.25) - box(x+1, y, BACK-2.6, 4, 6, 1.5))
    for delta in (-1.25, 1.25):
        g['gold'].append(box(x+.5, y+delta, BACK-2, 2.8, .5, .5))


def generate(panel):
    g = defaultdict(list)
    w, h = panel.glass
    aw, ah = panel.active
    active = CrossSection.square(panel.active, center=True)
    mask = CrossSection.square((aw+2*panel.border, ah+2*panel.border), center=True)
    # Flush, separate surfaces so the active rectangle remains visible from the front.
    for name, outline in [('glass', rounded(w, h, panel.radius)-mask),
                          ('mask', mask-active), ('screen', active)]:
        g[name].append(outline.extrude(.7).translate((0, 0, -.7)))
    rear(g, panel)
    holes = [(x, round(panel.pi_bottom-h/2+dy, 3)) for dy in (0, 58) for x in (-24.5, 24.5)]
    for x, y in holes:
        g['foot'].append(cyl(x, y, -DEPTH, 2.5, 8.5) - cyl(x, y, -DEPTH-1, 1.25, 7))

    name = f'Raspberry Pi Touch Display 2 · {panel.inches}″'
    text, center = export(name, g, COLORS)
    assert all(abs(a-b) < 1e-6 for a, b in zip(center, (0, 0, -DEPTH/2)))
    key = f'{FAMILY}_{panel.inches}inch'
    (ROOT / (key+'.obj')).write_text(text, encoding='utf-8')
    px, py = panel.outer_pitch
    return key, dict(
        name=name, facet='displays', facetName='Displays', previewRotation=[8, 0, -68],
        spec=f'{w} × {h} × {DEPTH} mm · 720 × 1280 px',
        description=f'{panel.inches}-inch DSI touchscreen. Active area {aw} × {ah} mm. '
                    f'Rear mounting pattern {px} × {py} mm. Raspberry Pi posts 49 × 58 mm apart.',
        credit='Deck2000 · Original geometry based on Raspberry Pi Ltd’s physical specifications',
        source=f'https://pip.raspberrypi.com/documents/{panel.document}-touch-display-2-{panel.inches}-inch-product-brief.pdf#page=5',
        license='Mesh notes', licenseId=FAMILY,
        changes='Approximate rear housing, sockets and mounting details. Check clearances on the actual display.',
        placement=dict(kind='pcb', bottom=-DEPTH/2, holes=holes, diameter=2.5, fastener='M2.5'))


if __name__ == '__main__':
    path = ROOT / 'library.json'
    entries = json.loads(path.read_text(encoding='utf-8'))
    entries.update(generate(panel) for panel in DISPLAYS)
    path.write_text(json.dumps(dict(sorted(entries.items())), ensure_ascii=False, indent=2)+'\n', encoding='utf-8')
