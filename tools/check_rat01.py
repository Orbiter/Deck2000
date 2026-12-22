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


def check_sprint(lid, chassis, bodies):
    """Test the narrow layout with the full motor pack and both tires."""
    chassis['AA envelope'] = box(0,-42.5,11,57,48,17)
    assert sum(b['asset'] == 'strut_holes-a_nut-f_100_10_10' for b in bodies) == 1
    assembly = {**lid, **chassis}
    for include_wheels,width in [(False,110),(True,141)]:
        boxes = np.array([m.bounding_box() for k,m in assembly.items()
                          if include_wheels or not k.endswith('-wheel')])
        assert np.allclose([boxes[:,0].min(),boxes[:,3].max()], [-width/2,width/2])
    check_pairs(assembly, {b['id'] for b in bodies if b['asset'].startswith('insert_m3_')})
    # Sweep the inside screw heads downward relative to the loaded service tray.
    for side in ('left','right'):
        for i in range(3):
            bolt = chassis[f'{side}-rail-{i}-bolt']
            path = Manifold.batch_hull([bolt,bolt.translate((0,0,-38))])
            for item in ('service-tray','logic-supply','controller'):
                assert (path ^ chassis[item]).volume() < .001,(side,i,item,'tray removal')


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


def check_removal(parts,key,s,mini=False,sprint=False):
    """Check a straight withdrawal with the wheel and chassis screws removed."""
    moving = {k for k in parts if k.startswith((key+'-face-',key+'-gear-'))}
    moving.update([key+'-motor',key+'-mount' if mini else key+'-saddle'])
    if not mini:
        moving.add(key+'-wall')
        travelling = ('wall-vent-', 'wall-stripe', 'wall-warning', 'rail-')
        moving.update(k for k in parts if k.startswith(tuple(key+'-'+item for item in travelling)))
        moving.add(key+'-wall-rail')
    removed = {key+'-rim',key+'-tire',key+'-wheel'}
    removed.update(k for k in parts if k.startswith((key+'-foot-',key+'-wall-')) and k.endswith('-bolt'))
    for name in moving:
        # Keep the two inward shelf ledges separate from the outside wall.
        # A single hull would fill in their entire gap above the floor.
        part = parts[name]
        sections = part.split_by_plane((s,0,0),40) if sprint and name==key+'-wall' else [part]
        for piece in sections:
            sweep = Manifold.batch_hull([piece,piece.translate((50*s,0,0))])
            for other,obj in parts.items():
                if other not in moving and other not in removed:
                    assert (sweep ^ obj).volume() < .001,(name,other,'removal')


def check_glide(parts,packed):
    """Test the support plane and the two real underside mountings in both poses."""
    floor = parts['base']
    glide = parts['front-glide']
    bounds = {k:m.bounding_box() for k,m in parts.items()}
    ground = min(b[2] for b in bounds.values())
    contacts = {k for k,b in bounds.items() if np.isclose(b[2],ground)}
    if packed:
        assert np.isclose(ground,-3) and contacts == {'base'}
        assert np.allclose(glide.bounding_box(),[-15,-75,-2,15,-53,6])
    else:
        assert np.isclose(ground,-8) and contacts == {'left-wheel','right-wheel','front-glide'}
        assert np.allclose(glide.bounding_box(),[-15,-89.8,-8,15,-67.8,0])
        # Only the spherical tip touches, well forward of the powered axle.
        tip = glide.slice(ground+.1)
        assert 4 < tip.area() < 4.5
        assert np.allclose(np.mean(tip.to_polygons()[0],axis=0),[0,-82.8],atol=.01)
    assert (glide.translate((0,0,.05)) ^ floor).volume() > 8
    for side,x in [('left',-10),('right',10)]:
        screw = parts['glide-'+side+'-screw']
        insert = parts['glide-'+side+'-insert']
        assert np.allclose(screw.bounding_box(),[x-3,-74.4,-2.8,x+3,-68.4,4])
        assert np.allclose(insert.bounding_box(),[x-2.3,-73.7,0,x+2.3,-69.1,5.7],atol=1e-5)
        assert (screw.translate((0,0,.05)) ^ glide).volume() > .5
        assert (cyl(x,-71.4,0,2.1,4) ^ floor).volume() > 9.5
        assert (cyl(x,-71.4,0,1.85,4.8) ^ floor).volume() < .001
        driver = cyl(x,-71.4,-40,1.5,37.2)
        for key,body in parts.items():
            assert (driver ^ body).volume() < .001,(side,key,'glide access')
    print(f'Glide: {", ".join(sorted(contacts))} at Z {ground:g} mm')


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
        assert insert not in used and screw not in used, screw
        used.update((insert,screw))
        assert assets[insert]=='insert_m3_5p7',insert
        head = {'screw_m3_06':3, 'screw_m3_06_slim':.8, 'screw_m3_10':3}[assets[screw]]
        for key,lo,hi in [(screw,-depth-head,4),(insert,0,5.7)]:
            bounds = np.reshape(chassis[key].bounding_box(),(2,3))
            assert np.allclose(bounds.mean(axis=0),start+direction*(lo+hi)/2),key
            assert np.allclose(np.sort((bounds-start)@direction),[lo,hi],atol=1e-5),key
        offset = -depth
        for layer,thickness in stack:
            # 3.3 mm clear all the way through, surrounded by continuous material.
            plate = chassis[layer]
            assert (tube(offset,thickness,1.65) ^ plate).volume()<.001,(screw,layer,'blocked')
            land = tube(offset,thickness,2.7) - tube(offset,thickness,2)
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
                for z in (5,25):
                    fix(35,z,end,'floor',f'{key}-fix-{z}',f'{key}-nut-{z}')
                continue
            post = key+'-post'
            if sprint:
                for z in (5,25):
                    fix(35,z,end+'-extension','base' if z==5 else post,
                        f'{key}-screw-{z}',f'{key}-insert-{z}')
                for z in (55,65):
                    j = post+'-'+str(z)
                    fix(35,z,end,post,j+'/screw',j+'/insert')
            else:
                fix(105,5,key,'base',key+'-foot',key+'-foot-insert')
                for z,label in [(15,'bottom'),(65,'top')]:
                    j = key+'-'+label
                    fix(105,z,key,post,j+'/screw',j+'/insert')
                for x in (45,55):
                    j = key+'-base-'+str(x)
                    fix(x,5,end if x==45 else key,'base',j+'-bolt',j+'-insert',4)
                tie = key+'-tie'
                for x,label in [(45,'center'),(55,'outer'),(95,'corner')]:
                    if x==45 and f<0:
                        fix(x,65,end,tie,tie+'-bolt',tie+'-insert')
                    else:
                        j = tie+'-'+label
                        fix(x,65,end if x==45 else key,tie,j+'/screw',j+'/insert')
        if mini: continue
        x = s*(40 if sprint else 110)
        wall = side+'-wall'
        rail = wall+'-rail'
        for i,y in enumerate((-40,0,40)):
            k = f'{side}-rail-{i}'
            clamp((x+2*s,y,66),(s,0,0),[(wall,2)],rail,k+'-bolt',k+'-seat',bench=True)
        for i,y in enumerate((-60,0,60)):
            k = f'{wall}-rim-{i}'
            clamp((x,y,5),(-s,0,0),[(wall,2)],'base',k+'-bolt',k+'-seat',4)
        for label,y,end in [('nose',-70,'front'),('tail',70,'rear')]:
            for z in (20,60):
                k = f'{wall}-{label}-{z}'
                stack = [(rail,4),(wall,2)] if z==60 else [(wall,2)]
                clamp((x,y,z),(-s,0,0),stack,end+'-'+side+'-post',k+'-bolt',k+'-seat',4)
    assert len(used)//2 == (8 if mini else 36 if sprint else 52)
    print(f'{name}: {len(used)//2} wall screws, head seats, 4 mm engagement and driver access clear')


def check_tt(parts,sprint,packed):
    """Check the actual 25 mm through bolts, both wall anchors and rotating wheel."""
    face = 42 if sprint else 112
    station = 18 if sprint else 15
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
        check_removal(parts,side,s,sprint=sprint)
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


def check_mini(parts, bodies):
    """Check all four swept wheel envelopes, full packs and service access."""
    def bounds(objects):
        limits = np.array([m.bounding_box() for m in objects])
        return limits[:,:3].min(axis=0), limits[:,3:].max(axis=0)

    low, high = bounds(parts.values())
    assert np.allclose(high-low,(141,172,64.5))
    assert np.isclose(low[2],-4)
    a,b = bounds([parts[k] for k in ('floor','front','rear')])
    assert np.allclose([a[0],b[0],a[2],b[2]],[-55,55,0,50])
    for body in bodies:
        if body['variant'] or body['asset'].startswith(('wheel_', 'tire_', 'mount_ssd1306_')):
            mesh = parts[body['id']]
            assert len(mesh.decompose()) == 1, body['id']
            if not body['variant']:
                local = solid(DOCS/'parts'/(body['asset']+'.obj'))
                lo,hi = bounds([local])
                nominal = list(map(int, body['asset'].split('_')[-3:]))
                assert np.allclose(hi-lo, nominal), body['asset']

    parts['AAA holder'] = box(28.75,0,11,37,52,13)
    parts['cell'] = Manifold.cylinder(65,9,quality=96,center=True).rotate((90,0,0)).translate((-5.5,8,26.7))
    check_pairs(parts, {b['id'] for b in bodies if b['asset'].startswith('insert_m3_')})

    for end,y in [('front',-50),('rear',50)]:
        for side,s in [('left',-1),('right',1)]:
            k = f'{end}-{side}'
            def radial(x,r,h,z=20,offset=0):
                return cyl(0,0,0,r/np.cos(np.pi/32),h).rotate((0,90*s,0)).translate((s*x,y+offset,z))
            sweep = radial(55.5,2.85,1) + radial(56.5,24,14)
            for name,part in parts.items():
                if name in (k+'-rim',k+'-tire'):
                    assert (part-sweep).volume() < .001, name
                elif name != k+'-motor':  # the shaft turns with the hub
                    assert (sweep ^ part).volume() < .001, (k,name)
            for i,offset in enumerate((-1,1)):
                seat = k+'-foot-'+str(i*20)
                check_anchor(parts,seat,'floor',s,3.8)
                check_bolt(parts,seat+'-bolt',s,55,y+10*offset,5,6,.8,k+'-mount',seat)
                check_bolt(parts,k+'-face-'+str(i*2),s,55,y,20+4.5*offset,4,.85,k+'-mount',k+'-motor')
            check_removal(parts,k,s,mini=True)
            for key,contact in [(k+'-mount','floor'),(k+'-motor',k+'-mount')]:
                # Translate toward the mounting face to test for a real bearing land.
                direction = -s if contact=='floor' else s
                assert (parts[key].translate((.05*direction,0,0)) ^ parts[contact]).volume() > 2, key

    print('rat01-mini: 64.5 mm high, 4 N20 mounts, wheel sweeps, motor removal and both packs clear')


@lru_cache(None)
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
        # A straight key must reach every head, including under the test deck.
        for dx in (-10,0,10):
            driver = radial(81 if not dx else 86,1.5,50).translate((dx,0,0))
            for other,obj in {**chassis,**lid}.items():
                assert (driver ^ obj).volume() < .001, (name,key,other,'key access')
        # Compare actual sample volumes with every assembly, in both orientations.
        face = (90,0,180 if sign>0 else 0)
        origin = (x,75*sign,z)
        pocket = wall_sample.rotate(face).translate(origin)
        clamp = cap_sample.rotate(face).translate((x,81*sign,z))
        seat = seat_sample.rotate((0,0,180 if sign<0 else 0)).translate((x,0,z-5))
        for test,installed in [(pocket,wall),(clamp,cap),(seat,roof)]:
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


def check_pairs(assembly, inserts):
    if inserts:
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
        # The second plate belongs to the removable deck, listed separately.
        if key != 'deck-nameplate':
            by_color.setdefault(COLORS[item.get('color')].lower(),[]).append(plate.volume())
        # Measure a 25 micron slice of the printed plate against its neighbor.
        # The whole back should land on one part, including under raised lettering.
        axis = 0 if '-wall-' in key else 2 if key.startswith(('lid-','shell-','deck-')) else 1
        shift = np.zeros(3)
        shift[axis] = -.025*np.sign(item['position'][axis])
        probe = part.translate(shift)
        expected = .025*plate.slice(.01).area()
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
        # Probe each slot in the working vents, including the Sprint shelf ledge.
        if '-wall-vent-' in key or key.startswith(('shell-fin-','shell-vent-')):
            slots = apertures(asset,.32).translate((0,0,-7)).scale((1,1,2.4))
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


def check_instrument(name, bodies, pieces, folder, extra):
    """Check the same two insert seats with the complete pod and flat plate."""
    pod = next(item for item in bodies if item['asset'] == POD)
    prefix = pod['id'].removesuffix('-pod')
    x,y,z = pod['position']
    blank = solid(DOCS/'parts'/(BLANK+'.obj')).translate((x,y,z-7))
    assert np.allclose(blank.bounding_box(), (x-22,y-17,z-10,x+22,y+17,z-4))
    panel = pieces['deck-tray' if prefix == 'deck' else prefix]
    # The land must support the module and both screws must actually pass.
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
    for path in [folder/'bom-blank.csv', *extra]:
        with path.open() as stream:
            for row in csv.DictReader(stream):
                if row['Catalog ID']:
                    count[row['Catalog ID']] -= int(row['Qty'])
    assert not any(count.values()), (name,count)
    if name == 'rat01-mini':
        height = max(m.bounding_box()[5] for key,m in pieces.items() if key not in module)
        assert np.isclose(height+4,54)


def check(name):
    folder = DOCS/'models'/name
    sprint = name == 'rat01-sprint'
    mini = name == 'rat01-mini'
    cmd = ['node',Path(__file__).with_name('check_mechanics.cjs'),folder/'model.json']
    bodies = json.loads(subprocess.check_output(cmd))['bodies']
    lists = ['bom.csv']
    if name == 'rat01-deck':
        lists.append('test-deck.csv')
    expected = Counter()
    for filename in lists:
        with ((folder if sprint or mini else DOCS/'models/rat01')/filename).open() as stream:
            for row in csv.DictReader(stream):
                if row['Catalog ID']:
                    expected[row['Catalog ID']] += int(row['Qty'])
    actual = Counter(item['asset'] for item in bodies)
    assert actual == expected, (actual-expected, expected-actual)
    assert actual[CAP] == 4
    if sprint or mini:
        assert actual[MASK] == actual[TAIL] == actual['strut_holes-a_nut-f_100_10_10'] == 1
    else:
        assert actual[GUARD] == 4
    lid, chassis = {}, {}
    for item in bodies:
        key, asset = item['id'], item['asset']
        path = DOCS/'parts'/(asset+'.obj')
        if item['variant']:
            path = folder/'variants'/(item['variant']+'.obj')
        elif not path.exists():
            path = DOCS/'helpers'/(asset+'.obj')
        part = solid(path).rotate(item['rotation']).translate(item['position'])
        if (key == 'lid' or key.startswith(('lid-','deck-','shell')) or
                (name == 'rat01-pack' and key.endswith('-wheel')) or
                (name == 'rat01-deck' and key in ('controller','breadboard','imu'))):
            lid[key] = part
        else:
            chassis[key] = part
    root = folder if sprint or mini else DOCS/'models/rat01'
    if name=='rat01':
        check_wall_sample(chassis)
    check_walls(name,bodies,chassis)
    check_decor(folder,root,{**chassis,**lid})
    check_instrument(name,bodies,{**chassis,**lid},root,[root/f for f in lists[1:]])
    if mini:
        check_mini({**lid,**chassis},bodies)
    elif sprint:
        check_sprint(lid,chassis,bodies)
    else:
        lid['AA envelope'] = box(0,42,51,57,48,17)
        # The breadboard seats intentionally overlap the header pin envelope.
        assembly = {**lid,**chassis}
        for omit in ('controller','breadboard'):
            check_pairs({k:m for k,m in assembly.items() if k != omit},
                        {b['id'] for b in bodies if b['asset'].startswith('insert_m3_')})
    if not mini:
        check_glide({**lid,**chassis},name=='rat01-pack')
        check_tt({**lid,**chassis},sprint,name=='rat01-pack')
        print(f'{name}: 2 TT saddles, 4 through bolts, 14 wall anchors and motor removal clear')
    check_locks(name,lid,chassis)
    for i,(x,y) in enumerate([] if sprint or mini else FEET):
        assert (lid['lid'] ^ lid[f'lid-screw-{i}']).volume() < .001
        if name == 'rat01-deck':
            tray = lid['deck-tray']
            assert (tray ^ lid[f'deck-screw-{i}']).volume() < .001
            # The washer needs solid tray under its outer edge.
            assert (tray ^ cyl(x,y,107,3.5,1)).volume() > 5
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
    for model in ('rat01','rat01-pack','rat01-deck','rat01-sprint','rat01-mini'):
        check(model)
