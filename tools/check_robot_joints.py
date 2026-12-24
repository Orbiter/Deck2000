"""Check the robot examples for interference at sampled poses (manifold3d 4)."""
import json
import subprocess
from itertools import combinations

import numpy as np
from manifold3d import Manifold, Mesh
from variant_mesh import DOCS


def instance_obj(item):
    """Resolve the base mesh using the model's part or helper ID."""
    if 'part' in item:
        return DOCS/'parts'/(item['part']+'.obj')
    return DOCS/'components'/(item['helper']+'.obj')


def assembly(name, include_screws=False):
    parts = {}
    path = DOCS/'models'/name/'model.json'
    model = json.loads(path.read_text())
    if include_screws:
        # Resolve fasteners exactly as the editor does. Omit the knurled
        # inserts, whose press-fit envelopes intentionally overlap the seats.
        report = json.loads(subprocess.check_output(['node',DOCS.parent/'tools/check_mechanics.cjs',path]))
        assert not report['warnings']
        for body in report['bodies']:
            if body['id'].endswith('/screw'):
                model['instances'].append(dict(body,helper=body['asset']))
    for item in model['instances']:
        lines = instance_obj(item).read_text().splitlines()
        points = np.array([s.split()[1:4] for s in lines if s.startswith('v ')],float)
        faces = np.array([s.split()[1:4] for s in lines if s.startswith('f ')],np.uint32)
        center = (points.max(0)+points.min(0))/2
        solid = Manifold(Mesh((points-center).astype(np.float32),faces-1))
        assert not solid.is_empty(),item['id']
        parts[item['id']] = solid.rotate(item['rotation']).translate(item['position'])
    check(parts,name)
    return parts


def check(parts,pose,moving=None):
    bounds = {key:np.reshape(body.bounding_box(),(2,3)) for key,body in parts.items()}
    for a,b in combinations(parts,2):
        if moving and (a in moving)==(b in moving):
            continue
        low,high = bounds[a]
        other_low,other_high = bounds[b]
        if (low>=other_high-.0001).any() or (other_low>=high-.0001).any():
            continue
        overlap = (parts[a]^parts[b]).volume()
        if overlap>.001:
            raise ValueError(f'{pose} {a} intersects {b} by {overlap:.3f} mm³')


def turn(parts,ids,pivot,angles):
    origin = tuple(-x for x in pivot)
    return {key:parts[key].translate(origin).rotate(angles).translate(pivot) for key in ids}


def check_encoder():
    joint = assembly('rds3218', include_screws=True)
    def component_bounds(key, size):
        # Identify the actual component by its envelope, ignoring lettering,
        # screw heads and the cable stub in the overall OBJ bounds.
        for component in joint[key].decompose():
            bounds = np.reshape(component.bounding_box(),(2,3))
            if np.allclose(bounds[1]-bounds[0],size,atol=.0001):
                return bounds
        raise AssertionError(f'{key} missing {size} mm component')

    fixed = component_bounds('servo',[20,44.5,27])
    chip = component_bounds('encoder',[3.9,1.57,4.9])
    disc = component_bounds('servo',[19.5,2,19.5])
    axis = disc.mean(0)[[0,2]]
    assert np.allclose(chip.mean(0)[[0,2]],axis,atol=.0001)
    for angle in range(-120,121):
        moving = turn(joint,['fork','link','magnet-cap','magnet'],(0,.8,10),(0,angle-30,0))
        check({**joint,**moving},f'RDS3218 {angle}',moving)
        magnet = np.reshape(moving['magnet'].bounding_box(),(2,3))
        assert np.allclose(magnet.mean(0)[[0,2]],axis, atol=.0001)
        assert abs(magnet[0,1]-chip[1,1]-1) < .0001
        if angle == 0:
            fork = max(moving['fork'].decompose(),key=lambda s:s.volume())
            low,high = np.reshape(fork.bounding_box(),(2,3))
            assert np.allclose(high-low,[20,55.6,37],atol=.0001)
            assert abs(high[2]-fixed[0,2]-64) < .0001
            assert np.allclose(magnet[1]-magnet[0],[6,2.5,6],atol=.0001)


def check_feetech():
    joint = assembly('feetech-st3215', include_screws=True)
    # Separate the rotating aluminium discs from the stationary case. The
    # bearing post remains fixed and both rear sockets need a straight exit.
    case = []
    for component in joint.pop('servo').decompose():
        low, high = np.reshape(component.bounding_box(), (2,3))
        if np.allclose((high-low)[::2], [19.95,19.95], atol=.0001):
            assert np.allclose((high+low)[::2]/2, [0,40], atol=.0001)
            joint['drive' if low[1]>0 else 'idler'] = component
        else:
            case.append(component)
    assert 'drive' in joint and 'idler' in joint
    joint['servo'] = sum(case, Manifold())
    joint['plugs'] = Manifold.cube((21.3,25,6)).translate((-10.65,-40.05,23.4))
    ids = [key for key in joint if key.startswith(('drive','idler','yoke'))]
    for angle in range(-55,56):
        moving = turn(joint,ids,(0,0,40),(0,angle,0))
        check({**joint,**moving},f'Feetech {angle}',moving)


if __name__ == '__main__':
    check_feetech()
    check_encoder()
    swing = assembly('robot-gripper')
    for angle in range(0,31,5):
        jaw = turn(swing,['fork','finger'],(0,.8,10),(0,angle-24,0))
        check({**swing,**jaw},f'swing {angle}',jaw)

    twin = assembly('robot-twin-gripper')
    for angle in range(0,31,5):
        left = turn(twin,['horn-a','claw-a'],(-25,0,0),(0,0,angle-16))
        right = turn(twin,['horn-b','claw-b'],(25,0,0),(0,0,16-angle))
        check({**twin,**left,**right},f'twin {angle}')

    head = assembly('robot-pan-tilt')
    top = head.keys()-{'left','right','base','pan'}
    # The helper combines both bearing races. Rotate its round envelope with the
    # axle to keep the coincident 3 mm bore and shaft facets in registration.
    for tilt in range(-45,46,5):
        camera = turn(head,['cradle','camera','tilt-horn','pivot','pivot-nut','bearing'],(0,0,68),(tilt,0,0))
        check({**head,**camera},f'tilt {tilt}',camera)
    for pan in range(-90,91,5):
        swivel = turn(head,top,(0,0,0),(0,0,pan))
        check({**head,**swivel},f'pan {pan}',swivel)
    print('Checked five robot assemblies and 422 sampled poses.')
