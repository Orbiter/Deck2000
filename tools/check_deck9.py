"""Check both Deck 9 assemblies and the enclosed electronics (manifold3d 4)."""
import json
import subprocess

import numpy as np
from manifold3d import CrossSection

from check_rat01 import check_pairs, read_stl, solid
from check_robot_joints import assembly, check
from deck9_layout import PANELS, PIS, location, holes, OFFSET
from pcb import box, cyl
from inlays import PCB, POST
from variant_mesh import DOCS


def check_case(parts):
    # Check layout hardware against its intended host and screw. The stock
    # pockets need revision before the heat-set inserts can be installed.
    path = DOCS/'models/deck9-case/model.json'
    report = json.loads(subprocess.check_output(['node', 'tools/check_mechanics.cjs', path], cwd=DOCS.parent))
    inserts = set()
    for item in report['bodies']:
        key = item['id']
        if key in parts:
            continue
        hardware = solid(DOCS/'helpers'/(item['asset']+'.obj'))
        parts[key] = hardware.rotate(item['rotation']).translate(item['position'])
        if key.endswith('/insert'):
            inserts.add(key)
    for side,sign in [('left',-1),('right',1)]:
        for end,axis in [('bottom',-50*sign),('top',50*sign)]:
            link = f'{side}-link-{end}'
            # The pad bears against both faces. Slide it out sideways after
            # releasing its two screws, without disturbing the display.
            inward = (-.05*sign,0,0)
            for i,target in enumerate((side,side+'-wall'),1):
                screw = parts[f'{link}-zp-{i}/screw']
                assert (parts[link].translate(inward) ^ parts[target]).volume() > .1
                assert (screw.translate(inward) ^ parts[link]).volume() > .1
                x,y,z,u,v,w = screw.bounding_box()
                assert abs(max(abs(x),abs(u))-118) < .001
                assert abs((y+v)/2-axis) < .001
                assert abs((z+w)/2+15*(i-1)) < .001
                driver = cyl(0,0,0,1.5,30).rotate((0,90*sign,0))
                parts[f'{link}-driver-{i}'] = driver.translate((118*sign,(y+v)/2,(z+w)/2))
            for step in (1,2,3,4):
                outward = parts[link].translate((step*sign,0,0))
                assert (outward ^ parts[side]).volume() < .001
    check_pairs(parts, inserts)


def check_sockets(rail):
    # Sweep a loose sliding gauge through the full entry path in the bare
    # rail. The two lips should prevent extraction normal to the side.
    gauge = CrossSection([[(112.3,-7.6),(112.9,-7.6),(115.1,-5.4),(117,-5.4),
                           (117,5.4),(115.1,5.4),(112.9,7.6),(112.3,7.6)]]).extrude(16)
    for y in (-50,50):
        slide = gauge.translate((0,y,-11))
        assert (slide ^ rail).volume() < .001
        assert (slide.translate((1,0,0)) ^ rail).volume() > 1
        # A pawl can extend behind the shoe and bear against the ledge.
        pawl = box(111.6,y,-5.6,2,9,1.6)
        assert (pawl ^ rail).volume() < .001
        assert (pawl.translate((0,0,.4)) ^ rail).volume() > 1


def check_shelf():
    for key,size in [(PANELS['shelf'],(150,40,18)),(PCB,(65,129,3)),(POST,(6,6,7))]:
        part = read_stl(DOCS/'parts'/(key+'.stl'))
        assert len(part.decompose()) == 1
        bounds = np.reshape(part.bounding_box(), (2,3))
        assert np.allclose(bounds[1]-bounds[0],size) and bounds[0,2]==0
        part = part.translate(-bounds.mean(axis=0))
        if key == PANELS['shelf']:
            wall = part.rotate((180,0,0))
            assert (wall-wall.mirror((1,0,0))).volume() < .001
            part = wall
        reference = solid(DOCS/'parts'/(key+'.obj'))
        assert abs(part.volume()-reference.volume()) < .01
        assert (part-reference).volume() < .01

    # Check pilot, 1.6 mm radial wall and 1 mm backing on all three axes.
    rotations = {(0,0,-1):(180,0,0), (1,0,0):(0,90,0), (-1,0,0):(0,-90,0), (0,-1,0):(90,0,0)}
    groups = json.loads((DOCS/'parts/mechanics.json').read_text())['parts'][PANELS['shelf']]
    for group in groups:
        if group['profile'] != 'seat-m3-6p8':
            continue
        rotation = rotations[tuple(group['inward'])]
        for port,position in group['ports'].items():
            core = cyl(0,0,0,2,6.8).rotate(rotation).translate(position)
            surround = cyl(0,0,0,3.6,6.8) + cyl(0,0,6.8,2,1)
            assert (core ^ wall).volume() < .001,port
            assert (surround.rotate(rotation).translate(position)-core-wall).volume() < .001,port


def check_print():
    # Test the actual rim-down download. The only faces steeper than 45°
    # off the bed may be the short crowns of the two Ø3.8 blind bores.
    part = read_stl(DOCS/'parts/mount_deck9_side_040_160_019.stl')
    assert len(part.decompose()) == 1 and part.bounding_box() == (0,0,0,40,160,19)
    check_sockets(part.rotate((180,0,0)).translate((76,80,9)))
    mesh = part.to_mesh()
    faces = mesh.vert_properties[mesh.tri_verts]
    normals = np.cross(faces[:,1]-faces[:,0],faces[:,2]-faces[:,0])
    steep = normals[:,2] < -.708*np.linalg.norm(normals,axis=1)
    x,y,z = faces[steep & (faces[:,:,2].max(axis=1)>.001)].reshape(-1,3).T
    assert np.all((x>=31) & (x<=36) & (abs(abs(y-80)-50)<1.35) & (z>10.3) & (z<11))
    for sign in (-1,1):
        # The former counterbores must be solid on the visible face.
        land = cyl(29,80+sign*65,0,2.5,2)
        assert (land-part).volume() < .001
    for key,width in [('front',110),('outer',80),('usb',80),('center',60),('cable',60)]:
        panel = read_stl(DOCS/'parts'/(PANELS[key]+'.stl'))
        assert len(panel.decompose()) == 1
        assert panel.bounding_box() == (0,0,0,width,40,2)
        # The print orientation reverses Y. The USB window occupies one
        # corner. The 110 mm plate has an extra column on its centerline.
        for x in (5,55,105) if key == 'front' else (5,width-5):
            for y in (5,35):
                if key == 'usb' and (x,y) == (5,5):
                    continue
                assert (panel ^ cyl(x,y,0,1.79,2)).volume() < .001
                assert (panel ^ cyl(x,y,0,1.81,2)).volume() > .2
        if key == 'front':
            slots = [p for p in panel.slice(1).to_polygons() if 10 < np.ptp(p[:,1]) < 20]
            assert sorted(round(p[:,0].mean()) for p in slots) == list(range(13,98,6))
            left = min(p[:,0].min() for p in slots)
            right = width - max(p[:,0].max() for p in slots)
            assert abs(left-right) < .001


def compact_parts():
    folder = DOCS/'models/deck9-case'
    parts = {}
    for item in json.loads((folder/'model.json').read_text())['instances']:
        kind = 'part' if 'part' in item else 'helper'
        mesh = solid(DOCS/(kind+'s')/(item[kind]+'.obj'))
        parts[item['id']] = mesh.rotate(item['rotation']).translate(item['position'])
    for key in ('left-wall','right-wall'):
        assert parts[key].bounding_box()[2::3] == (-50,-10)
    assert parts['front-left'].bounding_box() == (-110,-77,-50,0,-75,-10)
    assert parts['front-right'].bounding_box() == (0,-77,-50,110,-75,-10)
    assert (parts['front-left'].mirror((1,0,0))-parts['front-right']).volume() < .001
    for side,x1,x2 in [('left',-110,-30),('center',-30,30),('right',30,110)]:
        assert parts[f'rear-{side}'].bounding_box() == (x1,75,-50,x2,77,-10)
    # Keep both openings in a single module, including the display cable exit.
    for key,x,z,w,h in [('rear-left',-66,-27,60,22),('rear-center',0,-24,24,13)]:
        assert (parts[key] ^ box(x,76,z-h/2,w,4,h)).volume() < .001
    # The reference combines glass, ribbons and three separate display boards.
    # Require disjoint PCB footprints even if boards would clear one another in Z.
    boards = [part.bounding_box() for part in parts['monitor'].decompose()
              if abs(part.bounding_box()[5]-part.bounding_box()[2]-1.6)<.001]
    assert len(boards) == 3
    for station in ('pi','battery'):
        boards.append(parts[station].bounding_box())
    for i,a in enumerate(boards):
        for b in boards[:i]:
            assert any(a[k+3] <= b[k] or b[k+3] <= a[k] for k in (0,1)), (a,b)
    # Check each printed pilot, then represent the tapped thread by its
    # clearance envelope, as on the purchased standoffs of the open model.
    for station,carrier in [('pi','left-inlay'),('battery','right-inlay')]:
        dx,dy,dz = OFFSET[station]
        for i,(x,y) in enumerate(holes(station),1):
            post = f'{station}-post-{i}'
            assert (parts[post].translate((0,0,.05)) ^ parts[carrier]).volume() > .1
            y += dy
            z = -26.5+dz
            pilot = cyl(x+dx,y,z,1.015,6)
            assert (parts[post] ^ pilot).volume() < .001
            sleeve = cyl(x+dx,y,z,2.4,5)-cyl(x+dx,y,z,1.04,5)
            assert (sleeve-parts[post]).volume() < .001
            parts[post] -= cyl(x+dx,y,z-.1,1.27,6.1)
            assert (parts[post].translate((0,0,-.05)) ^ parts[station]).volume() > .01
            cap = parts[f'{station}-cap-{i}']
            assert (cap.translate((0,0,.05)) ^ parts[station]).volume() > .01
            assert (cap ^ sleeve).volume() > 5
    return parts


def open_parts():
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

    return parts


def verify(name):
    compact = name == 'deck9-case'
    parts = compact_parts() if compact else open_parts()
    # Nominal bare cell volumes only. The V8 helper contains the empty cradle.
    dy = OFFSET['battery'][1] if compact else 0
    for sign in (-1, 1):
        cell = cyl(0,0,0,9,65).rotate((90,0,0))
        parts[f'cell-{sign}'] = cell.translate((66+sign*10.5,25.25+dy,-38.7+(OFFSET['battery'][2] if compact else 0)))
    # Locate the 9 × 3.4 mm USB-C shell on the V8, distinct from Micro-USB.
    # Center the straight plug gauge on its actual mouth in both assemblies.
    bounds = (body.bounding_box() for body in parts['battery'].decompose())
    socket, = [b for b in bounds if abs(b[4]-b[1]-9)<.001 and abs(b[5]-b[2]-3.4)<.001]
    _,y,z,x,v,w = socket
    # Straight access gauges beyond the socket mouths, not cable bend models.
    parts['charge-plug'] = box(x+15,(y+v)/2,(z+w)/2-4.5,30,13,9)
    driver_y = 37 if compact else 40
    dx,pi_y,dz = OFFSET['pi'] if compact else (0,0,0)
    parts.update({
        'hdmi-plug': box(0,driver_y,-19,21,30,11),
        'display-power': box(-20,driver_y,-17,12,30,9),
        'touch-plug': box(-44,-38.5,-17,25,12,6.5) if compact else box(70,43,-17,12,25,6.5),
        'usb-ethernet': box(-6+dx,75+pi_y,-45+dz,60,43,22),
        'pi-display-power': box(-55+dx if compact else -57,-10+pi_y,-35+dz,39,41,12),
        'sd-access': box(-6+dx,-47+pi_y,-28+dz,15,25,5)
    })
    check(parts,name+' loaded')
    if compact:
        check_case(parts)
        assert max(p.bounding_box()[5] for p in parts.values()) == 12
        assert min(p.bounding_box()[2] for p in parts.values()) == -53
        print('Deck 9 compact: 40 mm walls, Pi 4B, V8, two cells, screw seats and plug access checked.')
        return
    # Preserve the original open frame's extra clearance for an offset plug.
    check({**parts, 'charge-plug': box(106,-38.25,-28,30,13,9)}, name+' offset plug')
    refs = json.loads((DOCS/'helpers/library.json').read_text())
    for key in sorted(PIS):
        board = refs[key]['placement']
        x,y,z = location(board)
        pi = solid(DOCS/'helpers'/(key+'.obj'))
        parts['pi'] = pi.rotate(board['mountRotation']).translate((x,y,z-5))
        check(parts,key,{'pi'})
    print(f'{name}: four Pi layouts, V8, two cells, eight screw stacks and plug access checked.')


if __name__ == '__main__':
    check_shelf()
    check_print()
    verify('deck9')
    verify('deck9-case')
