"""Check PIP's moving envelopes and the 60° test triangle. Requires manifold3d 4."""
import json
from math import ceil, cos, radians, sin, sqrt
from variant_mesh import DOCS, blank
from pcb import cyl
from check_robot_joints import assembly, check, turn
from chick import ROCKER, LAND, CAM_START, cam_radius


def triangle():
    # The rail ends sit 10 mm short of each theoretical vertex. Independently
    # compare the connector port positions with both adjacent rail patterns.
    plate = 'connector_hex-60_036_040_03'
    rail = 'strut_holes-a_nut-f_060_10_10'
    specs = json.loads((DOCS/'parts/mechanics.json').read_text())['parts']
    parts = {}
    holes, seats = set(), set()

    def point(x,y,a):
        x,y = x*cos(a)-y*sin(a), x*sin(a)+y*cos(a)
        return round(x,6),round(y,6)

    for i in range(3):
        a = i*120
        r = 80/sqrt(3)
        parts[f'corner-{i}'] = blank(plate).translate((-5,-20,5)).rotate((0,0,a+180)).translate(
            (r*cos(radians(a)),r*sin(radians(a)),0))
        for key,(x,y,z) in specs[plate][0]['ports'].items():
            if key != 'hub':
                holes.add(point(r-13-x,-y,radians(a)))
        parts[f'rail-{i}'] = blank(rail).translate((-30,-5,-5)).rotate((180,0,90)).translate(
            (r/2,0,0)).rotate((0,0,a+60))
        for x,y,z in specs[rail][0]['ports'].values():
            seats.add(point(r/2+y,x,radians(a+60)))
    assert holes == seats and len(holes) == 12
    check(parts,'triangle')


def lift(phase):
    angles = range(max(38,ceil(phase)), min(360,int(phase)+42)+1)
    heights = [cam_radius(a)*cos(radians(a-phase))-6 for a in angles]
    return max([0]+heights)


def stroke(parts):
    # The D-shaft turns with the cam. The motor can and screws are behind
    # y=-3.85. Only the rotating shaft itself occupies the cam plane.
    fixed = {k:v for k,v in parts.items() if not k.startswith(('spring-','foot-','head-','beak-'))
             and k not in ('cam','slider','drive')}
    fixed['drive'] = parts['drive'].trim_by_plane((0,1,0),-1)
    for angle in [*range(0,350,4),*range(350,361),360-CAM_START,360-CAM_START+.01]:
        travel = lift(CAM_START+angle) if angle <= 360-CAM_START else 0
        cam = turn(parts,['cam'],(0,-6.5,27),(0,angle,0))
        moving = {key:parts[key].translate((0,0,travel)) for key in ('slider','foot-left','foot-right')}
        for side in ('left','right'):
            moving['spring-'+side] = parts['spring-'+side].translate((0,0,-75)).scale(
                (1,1,1-travel/25)).translate((0,0,75))
        check({**fixed,**cam,**moving},f'wind {angle}',moving)
        check({**fixed,**cam},f'cam {angle}',cam)
        assert cam['cam'].bounding_box()[2] > travel


def face(parts):
    keys = {k for k in parts if k.startswith(('head-','beak-'))}
    swivel = keys | {k for k in parts if k.startswith('neck-')}
    for angle in range(0,15,2):
        jaw = turn(parts,['beak-jaw','beak-horn'],(0,-25,121.8),(angle,0,0))
        open_bill = {**parts,**jaw}
        check(open_bill,f'beak {angle}',jaw)
        for nod in range(-12,13,3):
            head = turn(open_bill,keys,(0,17,114),(nod,0,0))
            tilted = {**parts,**head}
            check(tilted,f'pitch {nod}, beak {angle}',head)
            if angle not in (0,14):
                continue
            for yaw in range(-25,26,5):
                pan = turn(tilted,swivel,(0,19,90.9),(0,0,yaw))
                check({**parts,**pan},f'pitch {nod}, pan {yaw}, beak {angle}',pan)


def ground_contact(parts):
    # Both soles should stay tangent at the same height throughout the
    # expected lean. Check the lowest fixed hardware at full compression.
    feet = ('foot-left','foot-right')
    lower = [key for key,body in parts.items() if key not in feet and body.bounding_box()[2] < 35]
    for lean in range(-LAND,LAND+1):
        rolled = turn(parts,feet,(0,-6.5,ROCKER),(lean,0,0))
        for foot in feet:
            assert abs(rolled[foot].bounding_box()[2]) < .02, (foot,lean)
        loaded = {k:parts[k].translate((0,0,-11)) for k in lower}
        fixed = turn(loaded,lower,(0,-6.5,ROCKER),(lean,0,0))
        for key,body in fixed.items():
            assert body.bounding_box()[2] > 0, (key,lean)


def imu_mount(parts):
    # The compact GY-521 has 15.24 mm hole spacing. Check the finished
    # meshes so a mismatched pilot or a floating sensor fails the test.
    for x in (-7.62, 7.62):
        pilot = cyl(x,-22.85,74,1.0,9)
        clearance = cyl(x,-22.85,82,1.55,2)
        assert (parts['carrier'] ^ pilot).volume() < .001
        assert (parts['imu'] ^ clearance).volume() < .001
        ring = cyl(x,-22.85,81,2,1) - cyl(x,-22.85,81,1.1,1)
        assert (ring - parts['carrier']).volume() < .001
        assert (ring ^ parts['imu'].translate((0,0,-.05))).volume() > .1


def install(parts):
    # Test the insertion paths too. The idle axle is fitted after lowering
    # the shell and the foot keys are bonded after installing the breast.
    def slide(keys,axis,steps,omit):
        fixed = {k:v for k,v in parts.items() if k not in keys|omit}
        for step in range(1,steps+1):
            moving = {k:parts[k].translate(tuple(step*x for x in axis)) for k in keys}
            check({**fixed,**moving},f'assembly step {step}',moving)
    cover = {k for k in parts if k.startswith('head-cover')}
    slide(cover,(0,1,0),12,set())
    hardware = {'head-nut','head-axle'}
    hood = {k for k in parts if k.startswith(('head-','beak-'))}
    later = hardware|cover
    slide(hood-later-{'head-bearing','head-pitch-horn'},(0,0,1),24,later)
    slide({'breast','controller','range','buck','bridge','wing-left','wing-right'},
          (0,0,-2),30,{'foot-left','foot-right'})


if __name__ == '__main__':
    triangle()
    chick = assembly('chick')
    imu_mount(chick)
    ground_contact(chick)
    install(chick)
    face(chick)
    stroke(chick)
    print('Checked triangle closure, PIP assembly, ground contact, insertion, pan, pitch, jaw and cam travel including release.')
