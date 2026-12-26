"""Verify the RAT-01 ground contacts, motor mounts, service paths and captive lid screws.

Run with the same manifold3d and numpy environment used by rat01.py.
No strength, cable flex or manufacturing tolerance is inferred.
"""
from collections import Counter
import csv
from functools import lru_cache
import json
from pathlib import Path
import subprocess

from variant_mesh import DOCS, Manifold, Mesh, np
from rat_hardware import CAP, GUARD, MASK, TAIL, STROKE, FEET, box, cyl
from rat_display import POD, BEZEL, BLANK, OLED
import brand
from rat_decor import COLORS, TILES, designs, apertures


@lru_cache(None)
def solid(path):
    points, faces = [], []
    for line in path.read_text().splitlines():
        if line.startswith('v '):
            points.append(list(map(float,line.split()[1:4])))
        if line.startswith('f '):
            faces.append(line.split()[1:4])
    v = np.array(points,dtype='f')
    v -= (v.max(0)+v.min(0))/2
    body = Manifold(Mesh(v,np.array(faces,dtype=np.uint32)-1))
    assert not body.is_empty(), path
    return body


def check_frame_equipment(lid, chassis, mini):
    """Check all edge fasteners, the underside screw lands and the two frame downloads."""
    prefix, floor, width, top = ('shell','floor',120,50) if mini else ('lid','base',80,80)
    for face,installed in [('t',lid[prefix]),('b',chassis[floor])]:
        path = DOCS/'parts'/f'frame-{face}_holes-a_{width:03}_150_10.stl'
        # Stock files carry the rim and center skin as two shells.
        download = read_stl(path)
        assert len(download.decompose()) == len(installed.decompose()) == 2, path
        assert np.allclose(np.ptp(np.reshape(download.bounding_box(),(2,3)),axis=0),[width,150,13])
        assert np.allclose(sorted(m.volume() for m in installed.decompose()),
                           sorted(m.volume() for m in download.decompose())), path
    for side,s in [('left',-1),('right',1)]:
        for label,y,x,device in [('instrument',0 if mini else -30,18,'pod'),('grip',10,20,'handle')]:
            if mini and label=='grip':
                continue
            connector = f'{prefix}-{label}-{side}'
            center = y + (0 if mini else s*10)
            tab = lid[connector]
            assert (tab.translate((-s*.05,0,0)) ^ lid[prefix]).volume()>5
            assert (tab.translate((0,0,-.05)) ^ lid[prefix]).volume()>5
            for tag,offset in [('a',-10),('b',10)]:
                joint = connector+'-'+tag
                check_bolt(lid,joint+'/screw',s,width/2+2,center+offset,top-5,6,3,
                           connector,joint+'/insert')
            # Assemble the accessory before lowering both flanges onto the rim.
            name = prefix+'-'+device
            screw = lid[name+'-'+side+'-screw']
            assert np.allclose(np.reshape(screw.bounding_box(),(2,3)).mean(axis=0),
                               [x*s,y,top+1.5])
            assert (screw.translate((0,0,.05)) ^ tab).volume() > .4
            assert (lid[name].translate((0,0,-.05)) ^ tab).volume() > 2
            assert (cyl(x*s,y,top-4,1.65,7) ^ tab).volume() < .001


def check_sprint(lid, chassis, bodies):
    """Test the narrow layout with the full motor pack and both tires."""
    chassis['AA envelope'] = box(0,-42.5,11,57,48,17)
    assert sum(b['asset'] == 'handle_bridge_020_084_032' for b in bodies) == 1
    assembly = {**lid, **chassis}
    for include_wheels,width in [(False,100),(True,141)]:
        boxes = np.array([m.bounding_box() for k,m in assembly.items()
                          if include_wheels or not k.endswith('-wheel')])
        assert np.allclose([boxes[:,0].min(),boxes[:,3].max()], [-width/2,width/2])
    check_pairs(assembly, {b['id'] for b in bodies if b['asset'].startswith('insert_m3_')})
    for end in ('front','rear'):
        for side in ('left','right'):
            post = chassis[f'tray-{end}-{side}']
            # The 65 mm tray overlaps each front post by 3.5 mm and each
            # rear post by 8.5 mm. Measure actual contact excluding bores.
            for face,dz,area in [('base',-.01,60),('service-tray',.01,30 if end=='front' else 50)]:
                contact = (post.translate((0,0,dz)) ^ chassis[face]).volume()/abs(dz)
                assert contact > area, (end,side,face,contact)
    # Include the switch tabs and the complete 55 mm service path.
    moving = {k:o for k,o in chassis.items() if k.startswith('service-') or k in ('logic-supply','controller')}
    assert len(moving)==9
    for key,m in moving.items():
        if key.startswith('service-') and key!='service-tray':
            assert (m.translate((0,0,-.01)) ^ moving['service-tray']).volume() > 1
        sweep = Manifold.batch_hull([m,m.translate((0,0,55))])
        for fixed,o in chassis.items():
            if fixed not in moving:
                assert (sweep ^ o).volume()<.001,(key,fixed,'tray removal')


def check_bolt(parts,key,s,seat,y,z,length,head,bearing,target):
    """Check under-head contact, bearing axis, insertion and driver access with wheel off."""
    screw = parts[key]
    lo,hi = np.reshape(screw.bounding_box(),(2,3))
    assert np.allclose((lo+hi)[1:]/2,[y,z]),key
    assert np.allclose(sorted([lo[0]*s,hi[0]*s]),[seat-length,seat+head]),key
    assert (screw.translate((-.05*s,0,0)) ^ parts[bearing]).volume() > .05,key
    # All threaded counterparts are smooth clearance envelopes in these models.
    # A probe just wider than the screw should encounter the target around the axis.
    r = (hi[1]-lo[1])/2
    probe = cyl(0,0,0,r*.76,length).rotate((0,-90*s,0)).translate((seat*s,y,z))
    assert (probe ^ parts[target]).volume() > .1,key
    bit = cyl(0,0,0,min(1.45,r-.1),45).rotate((0,90*s,0)).translate(((seat+head)*s,y,z))
    for other,m in parts.items():
        if not other.endswith(('-wheel','-tire','-rim')):
            assert (bit ^ m).volume() < .001,(key,other,'tool access')


def check_anchor(parts,key,body,s,diameter):
    """Check for supporting material around the screw engagement zone."""
    lo,hi = np.reshape(parts[key].bounding_box(),(2,3))
    x,y,z = (lo+hi)/2
    assert np.isclose(hi[0]-lo[0],5.7),key
    ring = cyl(0,0,-2.85,diameter/2+.2,4).rotate((0,90*s,0)).translate((x,y,z))
    assert (parts[body] ^ ring).volume() > 9.5,(key,body)


def check_removal(parts,key,s,mini=False):
    """Check a straight withdrawal with the wheel and chassis screws removed."""
    moving = {k for k in parts if k.startswith((key+'-face-',key+'-gear-'))}
    moving.update([key+'-motor',key+'-mount' if mini else key+'-saddle'])
    if mini:
        moving.add(key+'-stripe')
    else:
        moving.add(key+'-wall')
        travelling = ('wall-vent-', 'wall-stripe', 'wall-warning', 'rail-')
        moving.update(k for k in parts if k.startswith(tuple(key+'-'+item for item in travelling)))
        moving.add(key+'-wall-rail')
    removed = {key+'-rim',key+'-tire',key+'-wheel'}
    removed.update(k for k in parts if k.startswith((key+'-foot-',key+'-wall-')) and k.endswith('-bolt'))
    for name in moving:
        part = parts[name]
        # A hull around both legs of a corner would fill the frame interior.
        legs = part.split_by_plane((s,0,0),60) if mini and name==key+'-mount' else [part]
        for leg in legs:
            sweep = Manifold.batch_hull([leg,leg.translate((50*s,0,0))])
            for other,obj in parts.items():
                if other not in moving and other not in removed:
                    assert (sweep ^ obj).volume() < .001,(name,other,'removal')


def check_glide(parts,packed,sprint=False):
    """Check the shared front pads, the driving contact and the travel position."""
    glide = parts['front-glide']
    bounds = {k:m.bounding_box() for k,m in parts.items()}
    ground = min(b[2] for b in bounds.values())
    offset = 0 if sprint else 3
    contacts = {k for k,b in bounds.items() if np.isclose(b[2],ground)}
    if packed:
        assert np.isclose(ground,-3) and contacts == {'base'}
        assert np.allclose(glide.bounding_box(),[-40,-90-offset,0,40,-77-offset,18])
    else:
        assert np.isclose(ground,-8) and contacts == {'left-wheel','right-wheel','front-glide'}
        assert np.allclose(glide.bounding_box(),[-40,-90-offset,-8,40,-77-offset,10])
        tip = glide.slice(ground+.1)
        assert 4 < tip.area() < 4.5
        assert np.allclose(np.mean(tip.to_polygons()[0],axis=0),[0,-83-offset],atol=.01)
    # Both pads bear on the end face. The installed glide can slide straight
    # off the front after removing its two screws, even in the packed pose.
    panel = parts['front-extension' if sprint else 'front']
    # Require at least 90% of each Ø5.7 / Ø3.6 annulus on the assembled face,
    # including the flush outer edge of the inlay.
    if not sprint:
        panel += parts['front-inlay']
    for x in (-35,35):
        pad = box(x,-77-offset,0,6,6,10)
        area = (glide.translate((0,.02,0)) ^ panel ^ pad).volume()/.02
        assert area > .9*np.pi*(2.85**2-1.8**2)
    screws = {'front-'+side+'-screw-5' if sprint else 'glide-'+side+'-screw'
              for side in ('left','right')}
    for key in screws:
        assert (parts[key].translate((0,.02,0)) ^ glide).volume() > .25
    # Sweep the beam and dome separately. A single convex hull would fill
    # the open space above the wings occupied by the two sensor mounts.
    halves = glide.split_by_plane((0,0,1),10 if packed else 0)
    sweeps = [Manifold.batch_hull([piece,piece.translate((0,-20,0))]) for piece in halves]
    for key,body in parts.items():
        if key not in screws and key not in ('front-glide','front','front-extension'):
            assert all((sweep ^ body).volume() < .001 for sweep in sweeps),(key,'glide removal')
    print(f'Glide: {", ".join(sorted(contacts))} at Z {ground:g} mm')


def check_glide_pocket(body,tube):
    """Check the Ø4 × 6 stock bore for a flush 3 mm insert and 3 mm screw reach."""
    # Allow for polygonal approximation at the Ø4 bore and the depth transition.
    assert (body ^ tube(0,5.98,1.96)).volume() < .001
    assert (tube(6.01,1,1.96) - body).volume() < .001
    assert (tube(0,6,3.6) - tube(0,6,2.04) - body).volume() < .001


def check_walls(name, bodies, chassis):
    """Check each fastener against the actual printed stack with the lid off."""
    mini, sprint = name=='rat01-mini', name=='rat01-sprint'
    assets = {item['id']:item['asset'] for item in bodies}
    used = set()
    def clamp(point, axis, stack, target, screw, insert, pilot=3.8, bench=False):
        # Point is the surface where the back of the last plate meets its support.
        start, direction = np.array(point), np.array(axis)
        rotation = (0,90*axis[0],0) if axis[0] else (-90*axis[1],0,0)
        def tube(z,h,r):
            return cyl(0,0,z,r,h).rotate(rotation).translate(point)
        depth = sum(thickness for _,thickness in stack)
        assert screw not in used, screw
        used.add(screw)
        head = {'screw_m3_06':3, 'screw_m3_06_slim':.8, 'screw_m3_10':3, 'screw_m3_12':3}[assets[screw]]
        fitted = [(screw,-depth-head,3 if insert is None else 4)]
        if insert is None:
            # The full-size glide uses separately listed M3 short inserts.
            assert screw in ('glide-left-screw','glide-right-screw')
            assert assets[screw]=='screw_m3_12' and depth==9 and pilot==4
            check_glide_pocket(chassis[target],tube)
        else:
            assert insert not in used and assets[insert]=='insert_m3_5p7',insert
            used.add(insert)
            fitted.append((insert,0,5.7))
        for key,lo,hi in fitted:
            bounds = np.reshape(chassis[key].bounding_box(),(2,3))
            assert np.allclose(bounds.mean(axis=0),start+direction*(lo+hi)/2),key
            assert np.allclose(np.sort((bounds-start)@direction),[lo,hi],atol=1e-5),key
        offset = -depth
        for layer,thickness in stack:
            # 3.3 mm clear all the way through, surrounded by continuous material.
            plate = chassis[layer]
            assert (tube(offset,thickness,1.65) ^ plate).volume()<.001,(screw,layer,'blocked')
            land = tube(offset,thickness,2.7) - tube(offset,thickness,2)
            # The outer edge of the pad also bears on the flush inlay.
            if layer=='front' and thickness==5:
                plate += chassis['front-inlay']
                assert (land ^ plate).volume() > .93*land.volume(), (screw,layer,'bearing')
            else:
                assert (land ^ plate).volume() > .99*land.volume(),(screw,layer,'bearing')
            offset += thickness
        sleeve = tube(0,4,2.35)-tube(0,4,pilot/2+.03)
        assert (sleeve ^ chassis[target]).volume()>.95*sleeve.volume(),(screw,target,'unsupported')
        assert (tube(0,4,pilot/2-.04) ^ chassis[target]).volume()<.001,(screw,target,'pilot')
        # Assembly sequence: attach rail before loading the wall, install wheels last.
        driver = tube(-depth-head-50,50,1.7)
        low,high = np.reshape(driver.bounding_box(),(2,3))
        for k,m in chassis.items():
            if k==screw or k.endswith(('-wheel','-rim','-tire')): continue
            if bench and not k.startswith(stack[0][0]): continue
            a,b = np.reshape(m.bounding_box(),(2,3))
            if (low>=b-.0001).any() or (a>=high-.0001).any(): continue
            assert (driver ^ m).volume()<.001,(screw,k,'driver access')

    for side,s in [('left',-1),('right',1)]:
        for end,f in [('front',-1),('rear',1)]:
            key = end+'-'+side
            def fix(x,z,plate,target,bolt,seat,d=3.8):
                clamp((x*s,75*f,z),(0,-f,0),[(plate,2)],target,bolt,seat,d)
            if mini:
                fix(35,5,end,'floor',key+'-fix-5',key+'-nut-5',4)
                for z in (25,35):
                    joint = f'{key}-post-{z}'
                    fix(35,z,end,key+'-post',joint+'/screw',joint+'/insert')
                continue
            post = key+'-post'
            if sprint:
                stack = [('front-glide',4)] if end=='front' else []
                clamp((35*s,75*f,5),(0,-f,0),stack+[(end+'-extension',2)],
                      'base',key+'-screw-5',key+'-insert-5')
                fix(35,25,end+'-extension',post,key+'-screw-25',key+'-insert-25')
                for z in (55,65):
                    j = post+'-'+str(z)
                    fix(35,z,end,post,j+'/screw',j+'/insert')
            else:
                if end=='front':
                    clamp((35*s,-75,5),(0,1,0),[('front-glide',4),(end,5)],'base',
                          'glide-'+side+'-screw',None,4)
                fix(105,5,key,'base',key+'-foot',key+'-foot-insert')
                for z,label in [(15,'bottom'),(65,'top')]:
                    j = key+'-'+label
                    fix(105,z,key,post,j+'/screw',j+'/insert')
                for x in (55,65):
                    j = key+'-base-'+str(x)
                    fix(x,5,end if x==55 else key,'base',j+'-bolt',j+'-insert',4)
                tie = key+'-tie'
                for x,label in [(55,'center'),(85,'outer'),(95,'corner')]:
                    j = tie+'-'+label
                    fix(x,65,end if x==55 else key,tie,j+'/screw',j+'/insert')
        if mini:
            wall = side+'-wall'
            assert assets[wall] == 'plate_face-c_vent_040_070_02'
            for i,y in enumerate((-30,30)):
                k = f'{wall}-rim-{i}'
                clamp((60*s,y,5),(-s,0,0),[(wall,2)],'floor',k+'-bolt',k+'-seat',4)
            continue
        x = s*(40 if sprint else 110)
        wall = side+'-wall'
        rail = wall+'-rail'
        for i,y in enumerate((-40,0,40)):
            k = f'{side}-rail-{i}'
            clamp((x+2*s,y,66),(s,0,0),[(wall,2)],rail,k+'-bolt',k+'-seat',pilot=4,bench=True)
        for i,y in enumerate((-60,0,60)):
            k = f'{wall}-rim-{i}'
            clamp((x,y,5),(-s,0,0),[(wall,2)],'base',k+'-bolt',k+'-seat',4)
        for label,y,end in [('nose',-70,'front'),('tail',70,'rear')]:
            for z in (20,60):
                k = f'{wall}-{label}-{z}'
                stack = [(rail,4),(wall,2)] if z==60 else [(wall,2)]
                clamp((x,y,z),(-s,0,0),stack,end+'-'+side+'-post',k+'-bolt',k+'-seat',4)
    count = sum(assets[k].startswith('screw_') for k in used)
    assert count == (16 if mini else 36 if sprint else 54)
    print(f'{name}: {count} wall screws, head seats, screw reach and driver access clear')


def check_tt(parts,sprint,packed):
    """Check the actual 25 mm through bolts, both wall anchors and rotating wheel."""
    face = 42 if sprint else 112
    station = 18
    for side,s in [('left',-1),('right',1)]:
        wall,motor,saddle = (side+'-'+p for p in ('wall','motor','saddle'))
        assert (parts[saddle].translate((s*.05,0,0)) ^ parts[wall]).volume() > 10
        assert (parts[saddle].translate((-s*.05,0,0)) ^ parts[motor]).volume() > 10
        for label,z in [('lower',15.75),('upper',33.25)]:
            k = side+'-gear-'+label
            check_bolt(parts,k+'-bolt',s,face,station,z,25,1.5,wall,k+'-nut')
            nut = parts[k+'-nut']
            assert (nut.translate((s*.05,0,0)) ^ parts[motor]).volume() > .4
            x = np.array(nut.bounding_box())[::3]*s
            assert np.isclose(min(x)-(face-25),.7)
            # Verify that both drilled parts surround the shank, not just empty space.
            ring = cyl(0,0,0,2.2,22.3).rotate((0,-90*s,0)).translate((s*face,station,z))
            for key,land in [(wall,12),(saddle,9),(motor,100)]:
                assert (ring ^ parts[key]).volume() > land,(k,key)
        for label,y in [('nose',-70),('tail',70)]:
            for z in (20,60):
                k = side+'-wall-'+label+'-'+str(z)
                if z==60:
                    check_bolt(parts,k+'-bolt',s,face+4,y,z,10,3,side+'-wall-rail',k+'-seat')
                else:
                    check_bolt(parts,k+'-bolt',s,face,y,z,6,.8,wall,k+'-seat')
                post = 'front' if label=='nose' else 'rear'
                check_anchor(parts,k+'-seat',post+'-'+side+'-post',s,4)
        for i,y in enumerate((-60,0,60)):
            k = side+'-wall-rim-'+str(i)
            check_bolt(parts,k+'-bolt',s,face,y,5,6,.8,wall,k+'-seat')
            check_anchor(parts,k+'-seat','base',s,4)
        check_removal(parts,side,s)
        if packed:
            continue
        wheel = parts[side+'-wheel']
        x,y,z = np.reshape(wheel.bounding_box(),(2,3)).mean(axis=0)
        # Enclose the full circle swept by the tread and the protruding hub.
        tire = cyl(0,0,-11.1,32.5/np.cos(np.pi/32),26.6)
        hub = cyl(0,0,-15.5,6.9/np.cos(np.pi/32),4.4)
        sweep = (hub+tire).rotate((0,90*s,0)).translate((x,y,z))
        assert (wheel-sweep).volume() < .001
        for other,m in parts.items():
            if other not in (side+'-wheel',motor):
                assert (sweep ^ m).volume() < .001,(side,other)
        assert abs(x)-11.1-face-1.5 >= .399


def mini_batteries():
    return {'AAA holder': box(28.75,0,4,37,52,13),
            'cell': Manifold.cylinder(65,9,quality=96,center=True).rotate((90,0,0)).translate((-5.5,8,19.7))}


def check_mini(parts, bodies):
    """Check all four swept wheel envelopes, full packs and service access."""
    def bounds(objects):
        limits = np.array([m.bounding_box() for m in objects])
        return limits[:,:3].min(axis=0), limits[:,3:].max(axis=0)

    low, high = bounds(parts.values())
    assert np.allclose(high-low,(157,176,77))
    assert np.isclose(low[2],-4)
    for k,obj in parts.items():
        assert obj.bounding_box()[2] >= (-4.0001 if k.endswith('-tire') else -.0001), k
    a,b = bounds([parts[k] for k in ('floor','front','rear')])
    assert np.allclose([a[0],b[0],a[2],b[2]],[-60,60,0,50])
    # Check the wall skins at mid-height above the motor cases. Both seams
    # must close all the way to the end plates without relying on trim.
    for side,s in [('left',-1),('right',1)]:
        vent = parts[side+'-wall']
        assert np.allclose(vent.bounding_box(), (61*s-1,-35,0,61*s+1,35,40))
        # A 2.6 mm gauge crosses the second slot from the rear on either side.
        lead = cyl(0,0,-8,1.3,18).rotate((0,90*s,0)).translate((61*s,18,20))
        assert all((lead ^ item).volume() < .001 for item in parts.values()),side
        for end,f in [('front',-1),('rear',1)]:
            corner = parts[f'{end}-{side}-mount']
            side_strip = box(61*s,55*f,30,1,40,2)
            end_strip = box(50*s,76.5*f,30,20,1,2)
            assert ((side_strip+end_strip)-corner).volume() < .001,(end,side,'open corner')
    for body in bodies:
        if body['asset'].startswith(('wheel_', 'tire_', 'mount_ssd1306_', 'connector_edge_', 'strut_holes-b_',
                                     'mount_n20_corner_', 'plate_face-c_vent_')):
            assert not body['variant'], body['id']
            mesh = parts[body['id']]
            assert len(mesh.decompose()) == 1, body['id']
            path = DOCS/'parts'/(body['asset']+'.obj')
            local = solid(path)
            lo,hi = bounds([local])
            nominal = list(map(int, body['asset'].split('_')[-3:]))
            if body['asset'].startswith('strut_holes-b_'):
                nominal = nominal[1:]+nominal[:1]  # The upright length runs along Z.
            if body['asset'].startswith('plate_face-c_vent_'):
                nominal = [nominal[1],nominal[0],nominal[2]]
            assert np.allclose(hi-lo, nominal), body['asset']
            download = read_stl(path.with_suffix('.stl'))
            assert len(download.decompose()) == 1 and np.isclose(download.volume(),local.volume()), path

    parts.update(mini_batteries())
    check_pairs(parts, {b['id'] for b in bodies if b['asset'].startswith('insert_m3_')})

    for end,y in [('front',-50),('rear',50)]:
        for side,s in [('left',-1),('right',1)]:
            k = f'{end}-{side}'
            def radial(x,r,h,z=20,offset=0):
                return cyl(0,0,0,r/np.cos(np.pi/32),h).rotate((0,90*s,0)).translate((s*x,y+offset,z))
            sweep = radial(63.5,2.85,1) + radial(64.5,24,14)
            for name,part in parts.items():
                if name in (k+'-rim',k+'-tire'):
                    assert (part-sweep).volume() < .001, name
                elif name != k+'-motor':  # the shaft turns with the hub
                    assert (sweep ^ part).volume() < .001, (k,name)
            for i,station in enumerate(sorted((y,y*.8))):
                offset = 2*i-1
                seat = k+'-foot-'+str(i*20)
                check_anchor(parts,seat,'floor',s,4)
                check_bolt(parts,seat+'-bolt',s,63,station,5,6,.8,k+'-mount',seat)
                check_bolt(parts,k+'-face-'+str(i*2),s,63,y,20+4.5*offset,4,.85,k+'-mount',k+'-motor')
            check_removal(parts,k,s,mini=True)
            for key,contact in [(k+'-mount','floor'),(k+'-motor',k+'-mount')]:
                # Translate toward the mounting face to test for a real bearing land.
                direction = -s if contact=='floor' else s
                assert (parts[key].translate((.05*direction,0,0)) ^ parts[contact]).volume() > 2, key

    print('rat01-mini: 77 mm high, 4 N20 mounts, wheel sweeps, motor removal and both packs clear')


@lru_cache(None)
def check_insert_seats():
    """Measure the pockets, surrounding wall and backing in the printed parts."""
    from rat_hardware import HANDLE
    from rat_drive import RAIL

    def verify(asset, xs, ys, face, direction):
        body = read_stl(DOCS/'parts'/(asset+'.stl'))
        low = min(face, face + direction*6.8)
        floor = low + 6.8 if direction > 0 else low - 1
        for x in xs:
            for y in ys:
                seat = cyl(x,y,low,2,6.8)
                wall = cyl(x,y,low,3.6,6.8) - seat
                assert (body ^ seat).volume() < .001, (asset,x,y,face,'Ø4 seat')
                assert (wall - body).volume() < .001, (asset,x,y,face,'1.6 mm wall')
                assert (cyl(x,y,floor,2,1) - body).volume() < .001, (asset,x,y,face,'backing')

    verify(HANDLE, [0], [-20,20], 0, 1)
    verify(HANDLE, [0], [-20,20], 32, -1)
    verify(RAIL, [-40,0,40], [66], 0, 1)
    verify(BLANK, [-18,18], [0], 0, 1)
    verify(GUARD, [-10,10], [75], 8, -1)
    for asset in (MASK,TAIL):
        verify(asset, [-25,-5,5,25], [45], 8, -1)
    stock = read_stl(DOCS/'parts/frame-b_holes-a_220_150_10.stl')
    center = np.reshape(stock.bounding_box(),(2,3)).mean(axis=0)
    stock = stock.translate(-center).rotate((180,0,0)).translate((0,0,3.5))
    for x in (-35,35):
        def tube(z,h,r):
            return cyl(0,0,z,r,h).rotate((-90,0,0)).translate((x,-75,5))
        check_glide_pocket(stock,tube)


def read_stl(path):
    """Read the actual binary print download and weld the triangles."""
    raw = np.frombuffer(path.read_bytes(),dtype=[('normal','<3f'),('xyz','<9f'),('flags','<u2')],offset=84)
    vertices,idx = np.unique(raw['xyz'].reshape((-1,3)),axis=0,return_inverse=True)
    return Manifold(Mesh(vertices.copy(),idx.reshape((-1,3)).astype(np.uint32)))


@lru_cache(None)
def fit_sample():
    tiles = read_stl(DOCS/'models/rat01/decor/sample.stl').decompose()
    assert len(tiles)==len(TILES) and all(t.bounding_box()[2]==0 for t in tiles)
    assert np.allclose(sorted(t.volume() for t in tiles),sorted(designs()[key][0].volume() for key in TILES))
    sample = read_stl(DOCS/'models/rat01/lock-fit.stl')
    assert not sample.is_empty() and len(sample.decompose()) == 3
    seat,wall,cap = sorted(sample.decompose(),key=lambda m:m.bounding_box()[1])
    return seat.translate((0,84,0)),wall,cap.translate((0,-14,0))


def check_wall_sample(parts):
    """Put the three downloaded test pieces back on the actual Rover corner."""
    plate = read_stl(DOCS/'parts/plate_tt_070_150_02.stl')
    assert len(plate.decompose()) == 1
    assert np.allclose(plate.bounding_box(),(-75,-35,0,75,35,2))
    for side,x in [('left',-112),('right',110)]:
        installed = parts[side+'-wall']
        printed = plate.rotate((90,0,90)).translate((x,0,35))
        assert (installed-printed).volume() + (printed-installed).volume() < .001,side
    solids = read_stl(DOCS/'models/rat01/wall-fit.stl').decompose()
    assert len(solids)==3 and all(m.bounding_box()[2]==0 for m in solids)
    wall,rail,post = sorted(solids,key=lambda m:m.bounding_box()[5])
    samples = {
        'right-wall':wall.rotate((90,0,90)).translate((110,32,34)),
        'right-wall-rail':rail.rotate((90,0,90)).translate((112,32,55)),
        'rear-right-post':post.translate((-53,-5,-10)).rotate((180,0,-90)).translate((105,70,60))
    }
    for key,piece in samples.items():
        assert (piece-parts[key]).volume()<.001,(key,'test print mismatch')
    for key in ('right-rail-2-bolt','right-rail-2-seat','right-wall-tail-60-bolt','right-wall-tail-60-seat'):
        for part in samples.values():
            assert (part ^ parts[key]).volume() < .001 or (key.endswith('-seat') and insert_contact(parts[key],part)),key


def check_locks(name,lid,chassis):
    """Check travel, spring room, tool access and capture on each loaded screw."""
    seat_sample,wall_sample,cap_sample = fit_sample()
    roof = lid['shell' if 'mini' in name else 'lid']
    locks = [k for k in chassis if k.endswith('-lock')]
    assert len(locks) == 4
    for key in locks:
        prefix = key[:-5]
        part = chassis[key]
        x,y,z = np.reshape(part.bounding_box(),(2,3)).mean(axis=0)
        sign = np.sign(y)
        wall = chassis[prefix.split('-')[0] if name.endswith(('mini','sprint')) else prefix]
        cap = chassis[prefix+'-cap']
        socket = lid[('shell-' if 'mini' in name else 'lid-')+prefix+'-socket']
        def radial(start,r,h):
            return cyl(0,0,start,r,h).rotate((-90*sign,0,0)).translate((x,0,z))
        spring = radial(76.55,2.1,1.45) - radial(76,1.85,3)
        # A straight key must reach every head.
        for dx in (-10,0,10):
            driver = radial(81 if not dx else 88,1.5,50).translate((dx,0,0))
            for other,obj in {**chassis,**lid}.items():
                assert (driver ^ obj).volume() < .001, (name,key,other,'key access')
        # Compare actual sample volumes with every assembly, in both orientations.
        face = (90,0,180 if sign>0 else 0)
        origin = (x,75*sign,z)
        pocket = wall_sample.rotate(face).translate(origin)
        clamp = cap_sample.rotate(face).translate((x,83*sign,z))
        if name.endswith(('mini','sprint')):
            assert abs(x)==15
        else:
            assert abs(x)==85
            roof = lid['lid-left' if x<0 else 'lid-right']
        assert np.isclose(abs(np.reshape(socket.bounding_box(),(2,3)).mean(axis=0)[1]),72.15)
        seat = seat_sample.rotate((0,0,180 if sign<0 else 0)).translate((x,0,z-5))
        # The latch interfaces match even where the perpendicular holes
        # and the inlay ledge differ beyond the insert.
        for receiver in [seat,roof]:
            assert (radial(69.02,1.96,5.98) ^ receiver).volume() < .001
            assert (radial(68.05,1.96,.94) - receiver).volume() < .001
            assert (radial(71.8,3.6,3.2)-radial(71.8,2.04,3.2)-receiver).volume() < .001
        for test,installed in [(pocket,wall),(clamp,cap)]:
            assert (test-installed).volume() < .001, (name,key,'fit sample')
        assert (cap-clamp).volume() < .001
        assert np.isclose(abs(y),76.5)
        assert (part ^ roof.translate((0,0,2))).volume() > 1, (name,key,'no engagement')
        socket -= radial(68,1.52,7)  # Thread engagement with the smooth screw envelope.
        assert (part ^ socket).volume() < .001
        assert (spring ^ (wall+part)).volume() < .001
        assert (cap ^ part.translate((0,sign*4,0))).volume() > 2
        for offset in np.linspace(0,STROKE,15):
            screw = part.translate((0,sign*offset,0))
            coils = radial(76.55,2.1,1.45+offset) - radial(76,1.85,7)
            for other in (wall,roof,cap,socket):
                assert (coils ^ other).volume() < .001, (name,key,'spring')
                assert (screw ^ other).volume() < .001, (name,key,offset)
        chassis[key] = screw
        assert np.isclose(abs(screw.bounding_box()[1 if sign>0 else 4]),75.65)


def insert_contact(insert, other):
    """Only allow the coaxial screw or the surrounding host in a layout preview."""
    lo, hi = np.reshape(insert.bounding_box(), (2,3))
    axis = int(np.argmax(hi-lo))
    assert np.isclose(hi[axis]-lo[axis], 5.7)
    rotation = [(0,90,0),(90,0,0),(0,0,0)][axis]
    def gauge(r, z=-2.85, length=5.7):
        return cyl(0,0,z,r,length).rotate(rotation).translate((lo+hi)/2)
    # A smooth M3 shank can intersect the internal thread crests only.
    if ((insert ^ other) - gauge(1.52)).volume() < .001:
        return True
    # The uninstalled knurl interferes with its host. Check that the host
    # surrounds the bore and that the screw's path remains clear.
    # Probe 4 mm from the wide end, the longest screw reach in these layouts.
    entry = -2.85 if (insert ^ (gauge(2.3,-2.85,1)-gauge(2.1,-2.85,1))).volume() > .1 else -1.15
    ring = gauge(2.3,entry,4) - gauge(2.08,entry,4)
    return (ring ^ other).volume() > .95*ring.volume() and (gauge(1.5,entry,4) ^ other).volume() < .001


def check_pairs(assembly, inserts, layout_only=True):
    if inserts and layout_only:
        print(f'Layout only: {len(inserts)} insert locations. Seat modifications required before installation.')
    for key,part in assembly.items():
        lo,hi = np.reshape(part.bounding_box(), (2,3))
        for other,fixed in assembly.items():
            if other <= key:
                continue
            a,b = np.reshape(fixed.bounding_box(), (2,3))
            if (lo >= b-.0001).any() or (a >= hi-.0001).any():
                continue
            if (part ^ fixed).volume() <= .001:
                continue
            if key in inserts and other not in inserts:
                assert insert_contact(part,fixed), (key,other)
            elif other in inserts and key not in inserts:
                assert insert_contact(fixed,part), (key,other)
            else:
                raise AssertionError((key,other))


def check_decor(folder, root, pieces):
    """Compare every printable back to its installed land and the grouped downloads."""
    instances = json.loads((folder/'model.json').read_text())['instances']
    by_color = {}
    checked = 0
    for item in instances:
        asset = item.get('part','')
        if not asset.startswith('decor_'):
            continue
        key = item['id']
        part = pieces[key]
        plate = read_stl(DOCS/'parts'/(asset+'.stl'))
        assert not plate.is_empty() and len(plate.decompose())==1,asset
        lo,hi = np.reshape(plate.bounding_box(),(2,3))
        assert np.allclose(hi-lo,list(map(int,asset.split('_')[-3:]))) and lo[2]==0,asset
        assert np.isclose(part.volume(),plate.volume()),asset
        if asset in brand.SIZES:
            assert len(plate.slice(brand.SWAP-.01).decompose())==1,asset
            # Three diagonal stripes, eight capitals/digits and the four URL suffix marks.
            assert len(plate.slice(brand.SWAP+.01).decompose())==15,asset
            assert 'color' not in item, 'A solid override hides the raised lettering'
        by_color.setdefault(COLORS[item.get('color')].lower(),[]).append(plate.volume())
        # Measure a 25 micron slice of the printed plate against its neighbor.
        # The whole back should land on one part, including under raised lettering.
        axis = 0 if '-wall-' in key else 2 if key.startswith(('lid-','shell-')) else 1
        shift = np.zeros(3)
        shift[axis] = -.025*np.sign(item['position'][axis])
        probe = part.translate(shift)
        expected = .025*plate.slice(.01).area()
        # The upper trim bridges only the two bolt holes and cable opening.
        if key in ('front-right-upper','rear-right-upper'):
            land = pieces[key.removesuffix('-upper')]
            assert (probe ^ land).volume() > .94*expected
            checked += 1
            continue
        low,high = np.reshape(probe.bounding_box(),(2,3))
        for other,body in pieces.items():
            if other==key:
                continue
            a,b = np.reshape(body.bounding_box(),(2,3))
            if (low>=b-.0001).any() or (a>=high-.0001).any():
                continue
            if np.isclose((probe ^ body).volume(),expected,rtol=.0002):
                checked += 1
                break
        else:
            raise AssertionError((folder.name,key,'unsupported glue face'))
        # A flat back alone does not ensure the cutouts go all the way through.
        # Probe each slot in the working vents, including the panel behind each grille.
        if '-wall-vent-' in key:
            slots = apertures(asset,.32).translate((0,0,-2.1))
            slots = slots.rotate(item['rotation']).translate(item['position'])
            for body in [part,pieces[other]] + ([pieces['service-tray']] if axis==0 else []):
                assert (slots ^ body).volume() < .001,(key,'blocked vent')
    expected = designs().keys() - brand.SIZES.keys()
    if folder.name != 'rat01-mini':
        expected.add(brand.COMPACT if folder.name=='rat01-sprint' else brand.WIDE)
    assert {i['part'] for i in instances if i.get('part','').startswith('decor_')} == expected
    for color,volumes in by_color.items():
        sheet = read_stl(root/'decor'/f'{root.name}-{color}.stl')
        copies = sheet.decompose()
        assert len(copies)==len(volumes) and all(p.bounding_box()[2]==0 for p in copies),color
        assert np.allclose(sorted(volumes),sorted(p.volume() for p in copies)),color
    print(f'{folder.name}: {checked} glue faces, {len(by_color)} print sets')


def check_instrument(name, bodies, pieces, folder):
    """Check the same two insert seats with the complete pod and flat plate."""
    pod = next(item for item in bodies if item['asset'] == POD)
    prefix = pod['id'].removesuffix('-pod')
    x,y,z = pod['position']
    blank = solid(DOCS/'parts'/(BLANK+'.obj')).translate((x,y,z-6))
    assert np.allclose(blank.bounding_box(), (x-22,y-17,z-10,x+22,y+17,z-2))
    panel = pieces[prefix]
    # The land must support the module and both screws must actually pass.
    if name.endswith(('mini','sprint')):
        # Each independent tongue carries one screw, with room for its head
        # below the shelf. Check both the cradle and the optional blank.
        panel = pieces[prefix+'-instrument-left'] + pieces[prefix+'-instrument-right']
        for sign in (-1,1):
            area = cyl(x+18*sign,y,z-13,4,3)
            assert (area ^ panel).volume() > 80
            for face in (blank,pieces[pod['id']]):
                assert (area ^ panel ^ face.translate((0,0,-.1))).volume() > 2
    else:
        assert (panel ^ blank.translate((0,0,-.1))).volume() > 50
    for side,sign in [('left',-1),('right',1)]:
        key = pod['id']+'-'+side
        insert = pieces[key+'-insert']
        screw = pieces[key+'-screw']
        low, high = np.reshape(insert.bounding_box(),(2,3))
        assert np.allclose((low+high)/2, [x+18*sign,y,z-7.15])
        assert (panel ^ screw).volume() < .001
        assert insert_contact(insert,blank)
    module = {prefix+suffix for suffix in ('-pod','-display','-bezel')}
    for key in module:
        part = pieces[key]
        for other,m in pieces.items():
            if key != other:
                assert (part ^ m).volume() < .001 or (other.endswith('-insert') and insert_contact(m,part)), (name,key,other)
    for key,m in pieces.items():
        if key not in module:
            assert (blank ^ m).volume() < .001 or (key.endswith('-insert') and insert_contact(m,blank)), (name,key)
    count = Counter(item['asset'] for item in bodies if item['asset'] not in (POD,BEZEL,OLED))
    count[BLANK] += 1
    with (folder/'bom-blank.csv').open() as stream:
        for row in csv.DictReader(stream):
            if row['Catalog ID']:
                count[row['Catalog ID']] -= int(row['Qty'])
    assert not any(count.values()), (name,count)
    if name == 'rat01-mini':
        height = max(m.bounding_box()[5] for key,m in pieces.items() if key not in module)
        assert np.isclose(max(height,blank.bounding_box()[5])+4,65)


def check_lidar(pieces):
    """Check the board stack and the interchangeable grille at both ends."""
    grille = solid(DOCS/'parts/decor_grille_040_020_002.obj')
    for end,sign in [('front',-1),('rear',1)]:
        key = end+'-lidar'
        wall = pieces[end+'-left']
        tile,board = pieces[key+'-tile'],pieces[key]
        def outward(distance):
            return (0,sign*distance,0)
        assert (tile.translate(outward(-.01)) ^ wall).volume()>5
        assert (board.translate(outward(-.01)) ^ tile).volume()>.1
        for side in ('left','right'):
            bolt,nut = (pieces[key+'-'+side+'-'+part] for part in ('bolt','nut'))
            assert (bolt.translate(outward(-.01)) ^ board).volume()>.05
            assert (nut.translate(outward(.01)) ^ wall).volume()>.1
            assert np.isclose(max(abs(v) for v in bolt.bounding_box()[1::3]),86.16)
        # Clear the pin row through both skins. Check the optical axis and a
        # 26 degree full cone from the actual window out past the chassis.
        cable = box(-85,78*sign,44.5,14,9,3)
        beam = Manifold.cylinder(100,2,25,quality=32).rotate((-90*sign,0,0)).translate((-85,sign*85.63,51.85))
        cover = grille.rotate((90,0,180 if sign>0 else 0)).translate((-85,81*sign,50))
        assert (cover.translate(outward(-.025)) ^ wall).volume()>.94*cover.volume()*.025/2
        for other,part in pieces.items():
            assert (beam ^ part).volume()<.001,(key,other,'optics')
            assert (cable ^ part).volume()<.001,(key,other,'header')
            if not other.startswith(key):
                assert (cover ^ part).volume()<.001,(key,other,'grille')
    print('LiDAR pair, through bolts, cable slots, sight lines and grille alternatives clear')


@lru_cache(None)
def driver_layouts():
    cmd = ['node',Path(__file__).with_name('check_mounts.cjs'),'--driver-layouts']
    return json.loads(subprocess.check_output(cmd))


def check_driver_fit(name, lid, chassis):
    """Dry fit the larger optional boards, wire entries and a small upright plug."""
    boards = driver_layouts()[name]
    fixed = {**lid, **chassis}
    mini = name == 'rat01-mini'
    if mini:
        fixed.update(mini_batteries())
    floor = fixed['floor' if mini else 'base']
    for board in boards:
        del fixed[board['id']]
    mesh = solid(DOCS/'components/electronics_l9110s.obj')
    assert np.allclose(mesh.bounding_box(),(-11.5,-14.6,-6.95,11.5,14.6,6.95))
    for board in boards:
        def place(body):
            return body.rotate(board['rotation']).translate(board['position'])
        # A 12 mm square insulating pad touches the central underside of
        # the PCB and sits on the floor, away from both rows of solder tails.
        pad = place(box(0,0,-8.65,12,12,4))
        assert (pad.translate((0,0,-.02)) ^ floor).volume() > 2.8
        assert (pad ^ place(mesh)).volume() < .001
        assert (pad.translate((0,0,.02)) ^ place(mesh)).volume() > 2.8
        # Include 0.5 mm on each face of the module, 8 mm beyond the wire
        # openings and space up to 19 mm above the board's center for a plug.
        clearance = place(box(0,0,-7.45,24,30.2,14.9) + box(0,-18.5,-3,21,8,6)
                          + box(0,13,5,16,4,14)) + pad
        for key,other in fixed.items():
            assert (clearance ^ other).volume() < .001,(name,board['id'],key,'L9110S clearance')
        fixed[board['id']] = clearance
    print(f'{name}: {len(boards)} L9110S board(s), pads and connector envelopes clear')


def check(name):
    folder = DOCS/'models'/name
    sprint = name == 'rat01-sprint'
    mini = name == 'rat01-mini'
    cmd = ['node',Path(__file__).with_name('check_mechanics.cjs'),folder/'model.json']
    bodies = json.loads(subprocess.check_output(cmd))['bodies']
    root = folder if sprint or mini else DOCS/'models/rat01'
    expected = Counter()
    with (root/'bom.csv').open() as stream:
        for row in csv.DictReader(stream):
            if row['Catalog ID']:
                expected[row['Catalog ID']] += int(row['Qty'])
    actual = Counter(item['asset'] for item in bodies)
    assert actual == expected, (actual-expected, expected-actual)
    assert actual[CAP] == 4
    if sprint or mini:
        assert actual[MASK] == actual[TAIL] == 1
        assert actual['connector_edge_050_030_013'] == (2 if mini else 4)
        width = '120' if mini else '080'
        for face in 'bt':
            assert actual[f'frame-{face}_holes-a_{width}_150_10']==1
    else:
        assert actual[GUARD] == 4
    lid, chassis = {}, {}
    for item in bodies:
        key, asset = item['id'], item['asset']
        path = DOCS/'parts'/(asset+'.obj')
        if item['variant']:
            path = folder/'variants'/(item['variant']+'.obj')
        elif not path.exists():
            path = DOCS/'components'/(asset+'.obj')
        part = solid(path).rotate(item['rotation']).translate(item['position'])
        if (key == 'lid' or key.startswith(('lid-','shell')) or
                (name == 'rat01-pack' and key.endswith('-wheel'))):
            lid[key] = part
        else:
            chassis[key] = part
    if name=='rat01':
        check_wall_sample(chassis)
    check_walls(name,bodies,chassis)
    check_decor(folder,root,{**chassis,**lid})
    check_instrument(name,bodies,{**chassis,**lid},root)
    if mini or sprint:
        check_frame_equipment(lid,chassis,mini)
    if mini:
        check_mini({**lid,**chassis},bodies)
    elif sprint:
        check_sprint(lid,chassis,bodies)
    else:
        check_lidar(chassis)
        lid['AA envelope'] = box(0,42,51,57,48,17)
        # The breadboard seats intentionally overlap the header pin envelope.
        assembly = {**lid,**chassis}
        for omit in ('controller','breadboard'):
            check_pairs({k:m for k,m in assembly.items() if k != omit},
                        {b['id'] for b in bodies if b['asset'].startswith('insert_m3_')})
    check_driver_fit(name,lid,chassis)
    if not mini:
        check_glide({**lid,**chassis},name=='rat01-pack',sprint)
        check_tt({**lid,**chassis},sprint,name=='rat01-pack')
        print(f'{name}: 2 TT saddles, 4 through bolts, 14 wall anchors and motor removal clear')
    check_locks(name,lid,chassis)
    for i,(x,y) in enumerate([] if sprint or mini else FEET):
        insert = lid['lid-'+('left' if x<0 else 'right')+'-inlay']
        assert (insert ^ lid[f'lid-screw-{i}']).volume() < .001
        assert (insert ^ cyl(x,y,74.002,3.5,1)).volume()>5
        assert (insert.translate((0,0,.01)) ^ lid['lid-left' if x<0 else 'lid-right']).volume()>6
    # Sweep a conservative box around each moving object all the way up.
    # After the first 100 mm even the tire bottoms are above the fixed parts.
    top = max(obj.bounding_box()[5] for obj in chassis.values())
    for key, part in lid.items():
        x,y,z,u,v,w = part.bounding_box()
        assert z + 100 > top
        for other, fixed in chassis.items():
            a,b,c,d,e,f = fixed.bounding_box()
            if min(u-a,d-x,v-b,e-y,f-z) <= .0001:
                continue
            sweep = box((x+u)/2,(y+v)/2,z,u-x,v-y,f-z+1)
            assert (fixed ^ sweep).volume() < .001, (name,key,other)
    print(f'{name}: 4 captive screws, blocked when locked, {len(lid)} lift envelopes clear')


if __name__ == '__main__':
    check_insert_seats()
    for model in ('rat01','rat01-pack','rat01-sprint','rat01-mini'):
        check(model)
