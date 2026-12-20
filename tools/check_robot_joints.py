"""Check the robot examples for interference at sampled poses (manifold3d 4)."""
import json
from itertools import combinations

import numpy as np
from manifold3d import Manifold, Mesh
from variant_mesh import DOCS


def assembly(name):
    parts = {}
    model = json.loads((DOCS/'models'/name/'model.json').read_text())
    for item in model['instances']:
        kind = 'part' if 'part' in item else 'helper'
        lines = (DOCS/(kind+'s')/(item[kind]+'.obj')).read_text().splitlines()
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


if __name__ == '__main__':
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
    print('Checked three robot assemblies and 70 sampled poses.')
