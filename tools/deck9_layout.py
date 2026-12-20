"""Mounting patterns on the rear of the Deck 9 tray, in its centred XYZ frame."""

TRAY = 'mount_deck9_tray_192_145_03'
SPACER = 'screw_standoff_m2p5_20'
PI = 'electronics_raspberry_pi_4b'
POWER = 'electronics_18650_battery_shield_v8'
PIS = {f'electronics_raspberry_pi_{name}' for name in ('2b', '3b', '4b', '5')}
HEIGHT = 20
# Hole-pattern centre, X/Y pitch on the tray, and direction of the PCB's X axis.
# X points to the right as seen through the screen. The PCBs face towards -Z.
STATIONS = {
    'pi': (-6, -2, 49, 58, 1),
    'battery': (66, 0, 33, 94.5, -1),
}


def holes(station):
    x, y, w, h, _ = STATIONS[station]
    return [(x+dx, y+dy) for dx in (-w/2, w/2) for dy in (-h/2, h/2)]


def register(key, placement):
    """Use hole positions, not the centre of a particular board's connector envelope."""
    if key not in PIS and key != POWER:
        return
    station = 'pi' if key in PIS else 'battery'
    x, y, _, _, sign = STATIONS[station]
    xs, ys = zip(*placement['holes'])
    u, v = (round((min(a)+max(a))/2, 5) for a in (xs, ys))
    projected = [(round(x+sign*(b-v), 5), round(y+sign*(a-u), 5)) for a,b in placement['holes']]
    if sorted(projected) != sorted(holes(station)):
        raise ValueError(f'{key} no longer matches the Deck 9 {station} pattern')
    # The Pi has 0.02 mm copper lands on both faces of its PCB.
    pad = .02 if key in PIS else 0
    placement.update(mount=TRAY, mountSeat=[x, y, -1.5-HEIGHT],
                     seat=[u, v, placement['bottom']-pad], mountRotation=[180, 0, sign*90],
                     mountSite=station, mountLabel='Pi · 58 × 49 mm' if key in PIS else 'V8 · 94.5 × 33 mm',
                     label='Deck 9 tray')
    if key in (PI, POWER):
        placement['mountModels'] = [*placement.get('mountModels', []), 'deck9']


def location(placement):
    x, y, z = placement['mountSeat']
    u, v, w = placement['seat']
    sign = placement['mountRotation'][2] / 90
    return [round(a, 5) for a in (x-sign*v, y-sign*u, z+w)]

