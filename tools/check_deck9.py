"""Check the Deck 9 assembly, including its rear mounting hardware (manifold3d 4)."""
import json

from check_rat01 import solid
from check_robot_joints import assembly, check
from deck9_layout import PIS, location
from pcb import box, cyl
from variant_mesh import DOCS


def verify():
    parts = assembly('deck9')
    for station in ('pi', 'battery'):
        for index in range(1, 5):
            post = parts[f'{station}-post-{index}']
            base = parts[f'{station}-base-{index}']
            cap = parts[f'{station}-cap-{index}']
            # No head above the tray on the display side. Check bearing
            # contact by moving each fastener slightly past its seat.
            assert base.bounding_box()[5] < -3.5
            assert (base.translate((0,0,-.05)) ^ parts['tray']).volume() > .01
            assert (post.translate((0,0,.05)) ^ parts['tray']).volume() > .01
            assert (post.translate((0,0,-.05)) ^ parts[station]).volume() > .01
            assert (cap.translate((0,0,.05)) ^ parts[station]).volume() > .01

    # Nominal bare cell volumes only. The V8 helper contains the empty cradle.
    for sign in (-1, 1):
        cell = cyl(0,0,0,9,65).rotate((90,0,0))
        parts[f'cell-{sign}'] = cell.translate((66+sign*10.5,25.25,-38.7))
    # Straight access gauges beyond the socket mouths, not cable bend models.
    parts.update({
        'hdmi-plug': box(0,40,-19,21,30,11),
        'display-power': box(-20,40,-17,12,30,9),
        'touch-plug': box(70,43,-17,12,25,6.5),
        'charge-plug': box(106,-38.25,-28,30,13,9),
        'usb-ethernet': box(-6,75,-45,60,43,22),
        'pi-display-power': box(-57,-10,-35,39,41,12),
        'sd-access': box(-6,-47,-28,15,25,5)
    })
    check(parts,'Deck 9 loaded')
    refs = json.loads((DOCS/'helpers/library.json').read_text())
    for key in sorted(PIS):
        board = refs[key]['placement']
        x,y,z = location(board)
        pi = solid(DOCS/'helpers'/(key+'.obj'))
        parts['pi'] = pi.rotate(board['mountRotation']).translate((x,y,z-5))
        check(parts,key,{'pi'})
    print('Deck 9: four Pi layouts, V8, two cells, eight screw stacks and plug access checked.')


if __name__ == '__main__':
    verify()
