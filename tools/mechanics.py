"""Audit declared local interfaces against OBJ data, independently of the viewer."""
import json
import math
import re
import subprocess
from pathlib import Path

if __package__:
    from .fasteners import mesh
else:
    from fasteners import mesh


def require(condition, message):
    if not condition:
        raise ValueError(message)


def identifier(name):
    return isinstance(name, str) and re.fullmatch(r'[a-z0-9][a-z0-9_-]*', name)


def number(n):
    return type(n) in (float, int) and math.isfinite(n)


def vector(v):
    return isinstance(v, list) and len(v) == 3 and all(map(number, v))


def valid_inertia(values):
    # A finite-volume body has a positive definite second moment about its
    # center of mass. This also enforces the principal inertia inequalities.
    if not isinstance(values, list) or len(values) != 6 or not all(map(number, values)):
        return False
    x, y, z, xy, xz, yz = values
    half_trace = (x+y+z)/2
    a, b, c = half_trace-x, half_trace-y, half_trace-z
    determinant = a*b*c - 2*xy*xz*yz - a*yz*yz - b*xz*xz - c*xy*xy
    return a > 0 and a*b > xy*xy and determinant > 0


def check_port(vertices, triangles, entry, direction, profile, label):
    """Check circumdiameter, both rim centers and center-line opening/termination."""
    axis = next(i for i, d in enumerate(direction) if d)
    i, j = (axis+1) % 3, (axis+2) % 3
    radius, depth = profile['diameter']/2, profile['depth']
    local = [(v[i]-entry[i], v[j]-entry[j], (v[axis]-entry[axis])*direction[axis]) for v in vertices]
    for station in (0, depth):
        angles = sorted(math.atan2(y, x) for x, y, z in local
                        if abs(z-station) <= .01 and abs(math.hypot(x, y)-radius) <= .01)
        require(len(angles) >= 16 and max(b-a for a, b in zip(angles, angles[1:]+[angles[0]+math.tau])) < .4,
                f'{label} missing circular rim at {station} mm')
    # A solid disk with the right outline must not pass as an open entrance.
    bottom = False
    for face in triangles:
        (x, y, z), (x1, y1, z1), (x2, y2, z2) = (local[k] for k in face)
        det = (x1-x)*(y2-y) - (x2-x)*(y1-y)
        if abs(det) < 1e-10:
            continue
        u, v = (y*x2-x*y2)/det, (x*y1-y*x1)/det
        if min(u, v, 1-u-v) < -1e-8:
            continue
        hit = z + u*(z1-z) + v*(z2-z)
        require(hit < -.01 or hit > depth-.01, f'{label} blocked axis at {hit:.3f} mm')
        bottom |= abs(hit-depth) <= .01
    require(bottom == (profile['kind'] == 'insertSeat'), f'{label} wrong bore termination')


def audit(data, docs, helpers):
    require(set(data) == {'version','units','threads','hardware','profiles','parts','bodies'} and
            data['version'] == 1 and type(data['version']) is int and data['units'] == 'mm', 'Invalid mechanics library')
    for section in ('threads','hardware','profiles','parts','bodies'):
        require(isinstance(data[section], dict) and all(map(identifier, data[section])), f'Invalid {section}')
    for name, thread in data['threads'].items():
        require(set(thread) == {'diameter','pitch'} and all(number(v) and v > 0 for v in thread.values()), name)
    for name, spec in data['hardware'].items():
        require(name in helpers and spec['thread'] in data['threads'], f'{name} missing helper or thread')
        screw = spec['kind'] == 'screw'
        dims = {'length','headHeight','headDiameter','hexSize','recess'} if screw else {'length','seatDiameter'}
        keys = {'kind','thread'} if screw else {'kind','thread','qualification'}
        reference = spec.get('qualification') == 'reference'
        if reference:
            dims.update({'outerDiameter','pilotDiameter','minDepth','minWall'})
        require(set(spec) == dims | keys and all(number(spec[k]) and spec[k] > 0 for k in dims), name)
        require(screw or (spec['kind'] == 'insert' and spec['qualification'] in ('concept','reference')), name)
        if reference:
            require(data['threads'][spec['thread']]['diameter'] < spec['pilotDiameter'] <=
                    spec['seatDiameter'] < spec['outerDiameter'] and spec['minDepth'] >= spec['length'], name)
        expected = mesh(spec, data['threads'][spec['thread']])
        require((docs / 'components' / (name+'.obj')).read_text() == expected, f'{name} regenerate with tools/fasteners.py')
    for name, spec in data['profiles'].items():
        seat = spec['kind'] == 'insertSeat'
        dimensions = {'diameter','depth'}
        if not seat and 'minEngagement' in spec:
            dimensions.add('minEngagement')
        if seat and 'wallThickness' in spec:
            dimensions.add('wallThickness')
        fields = {'accepts'} if seat else set()
        if seat and 'layoutInsert' in spec:
            fields.add('layoutInsert')
            part = data['hardware'].get(spec['layoutInsert'], {})
            require(part.get('kind') == 'insert' and spec.get('accepts') == [],
                    f'{name} layout insert cannot be approved for installation')
        require(set(spec) == {'kind'} | dimensions | fields and
                (seat or spec['kind'] == 'clearance') and
                all(number(spec[k]) and spec[k] > 0 for k in dimensions), name)
        if seat:
            require(isinstance(spec['accepts'], list) and (spec['accepts'] or 'layoutInsert' in spec), name)
            for insert in spec['accepts']:
                part = data['hardware'].get(insert, {})
                require(part.get('kind') == 'insert' and part['seatDiameter'] == spec['diameter'] and
                        part.get('minDepth',part['length']) <= spec['depth'] and
                        part.get('minWall',0) <= spec.get('wallThickness',0), f'{name} incompatible insert')
    count = 0
    for name, groups in data['parts'].items():
        require(name not in helpers or not (docs/'parts'/(name+'.obj')).exists(), f'Ambiguous port owner {name}')
        folder = 'components' if name in helpers else 'parts'
        lines = (docs/folder/(name+'.obj')).read_text().splitlines()
        vertices = [list(map(float, s.split()[1:4])) for s in lines if s.startswith('v ')]
        center = [(min(a)+max(a))/2 for a in zip(*vertices)]
        vertices = [[x-c for x,c in zip(v,center)] for v in vertices]
        faces = [[int(v.split('/')[0])-1 for v in s.split()[1:]] for s in lines if s.startswith('f ')]
        require(all(len(face)==3 and min(face)>=0 and max(face)<len(vertices) for face in faces), name)
        used, positions = set(), set()
        require(isinstance(groups,list) and groups, name)
        for group in groups:
            require(set(group)=={'profile','inward','ports'} and group['profile'] in data['profiles'], name)
            axis = group['inward']
            require(vector(axis) and sorted(map(abs,axis))==[0,0,1], f'{name} invalid direction')
            require(isinstance(group['ports'],dict) and group['ports'], name)
            for port, entry in group['ports'].items():
                label = name + '/' + port
                require(identifier(port) and port not in used and vector(entry) and tuple(entry) not in positions,
                        f'{label} duplicate or malformed port')
                used.add(port)
                positions.add(tuple(entry))
                check_port(vertices, faces, entry, axis, data['profiles'][group['profile']], label)
                count += 1
    for name, body in data['bodies'].items():
        require(name in helpers or (docs/'parts'/(name+'.obj')).exists(), f'Unknown body {name}')
        require(set(body)=={'massKg','centerMm','inertiaKgM2','material','source'} and number(body['massKg'])
                and body['massKg']>0 and vector(body['centerMm']) and valid_inertia(body['inertiaKgM2'])
                and all(isinstance(body[k],str) and body[k].strip() for k in ('material','source')), name)
    return count


def validate_connections(model, data):
    # The catalog and the editor share one transform and joint implementation.
    command = ['node', str(Path(__file__).with_name('check_mechanics.cjs')), '--stdin']
    result = subprocess.run(command, input=json.dumps([model, data], allow_nan=False),
                            text=True, capture_output=True, check=False)
    require(result.returncode == 0, 'mechanics: ' + result.stderr.strip())
