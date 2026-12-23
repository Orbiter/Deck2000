"""Run the offline viewer's STRIDE motion on the exported meshes. Requires Node and manifold3d."""
import json
from math import pi
import subprocess

import numpy as np
from manifold3d import Manifold, Mesh

from check_robot_joints import check
from pcb import box, cyl
from stride import DOCS, MODEL, model

# Capture real Three.js placements, including the ramp to full travel.
SCRIPT = """
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const context=vm.createContext({});
for (const path of ['lib/three.min','lib/assembly','lib/mechanics','lib/mounts','models/robot-stride/motion']) {
  vm.runInContext(fs.readFileSync(path+'.js','utf8'),context);
}
const {THREE,placeInstance,strideMotion,DeckMounts,DeckMechanics}=vm.runInContext('({THREE,placeInstance,strideMotion,DeckMounts,DeckMechanics})',context);
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const model=read('models/robot-stride/model.json'), {instances}=model;
const refs=read('helpers/library.json'), ports=read('parts/mechanics.json');
const group=new THREE.Group();
const {connections,issues,warnings}=DeckMechanics.resolve(model,ports);
assert.equal(issues.length+warnings.length,0);
assert.equal(connections.length,8);
assert.ok(connections.every(c=>c.engagement===3));
const inspect=items=>DeckMounts.analyze(items,'deck',ports,refs,connections);
const deck=inspect(instances);
assert.equal(deck.issues.length,0,JSON.stringify(deck.issues));
assert.equal(deck.matches.filter(m=>m.distance<1e-5).length,6); // Two free center seats.
assert.ok(DeckMounts.analyze(instances,'deck',ports,refs,connections.filter(c=>c.seat.instance==='brow'))
  .issues.some(i=>i.id==='deck'));
const loose=instances.map(i=>i.id==='chin-l' ? {...i,position:[i.position[0]-.2,...i.position.slice(1)]} : i);
assert.ok(inspect(loose).issues.some(i=>i.id==='chin-l'));
for (const item of instances) {
  const part=new THREE.Group();
  placeInstance(part,item);
  group.add(part);
  if (item.helper==='motor_sg90') {
    const {matches}=DeckMounts.analyze(instances,item.id,ports,refs);
    assert.ok(matches.some(m=>m.distance<1e-4 && m.source.kind==='deviceSeat'),item.id);
  }
  if (!item.id.endsWith('-horn')) continue;
  const {matches}=DeckMounts.analyze(instances,item.id,ports,refs);
  assert.equal(matches.filter(m=>m.distance<1e-4).length,2,item.id);
}
const pose=strideMotion({group});
const result=[];
for (let i=-12;i<=60;i++) {
  pose(i<0 ? (i+12)/40 : i/60,i<0 ? (i+12)/12 : 1);
  result.push(group.children.map(obj=>[obj.position.toArray(),obj.rotation.toArray().slice(0,3)]));
}
pose(0,0);
group.children.forEach((obj,i)=>{
  const home=new THREE.Group();
  placeInstance(home,instances[i]);
  assert.ok(home.position.distanceTo(obj.position)<1e-8);
  assert.ok(home.quaternion.angleTo(obj.quaternion)<1e-6);
});
console.log(JSON.stringify(result));
"""


def load(item):
    key = 'part' if 'part' in item else 'helper'
    rows = (DOCS/(key+'s')/(item[key]+'.obj')).read_text().splitlines()
    points = np.array([s.split()[1:4] for s in rows if s.startswith('v ')],float)
    faces = np.array([s.split()[1:4] for s in rows if s.startswith('f ')],np.uint32)
    center = (points.max(0)+points.min(0))/2
    solid = Manifold(Mesh((points-center).astype(np.float32),faces-1))
    assert not solid.is_empty(),item['id']
    return solid


def fasteners():
    report = json.loads(subprocess.check_output(
        ['node',DOCS.parent/'tools/check_mechanics.cjs',DOCS/'models'/MODEL/'model.json']))
    # Explicit insert joints are stationary during the gait. Omit the
    # interference-fit knurls, which overlap the pilot bores by design.
    screws = {b['id']:load(dict(helper=b['asset'],id=b['id'])).rotate(b['rotation']).translate(b['position'])
              for b in report['bodies'] if b['id'].endswith('/screw')}
    assert len(screws)==8
    return screws


def check_deck(bodies):
    # Use the sample footprints in the guide. Both ties pass below the
    # deck, clear of the servo cases and crossbars.
    sample = {**bodies,'case':box(0,0,111.2,20,70,20),'board':box(22.5,0,111.2,18,45,19)}
    check(sample,'example payload')
    for y in (-30,30):
        tie = box(0,y,106.2,26,8,2)
        for x in (-12.5,12.5):
            tie += box(x,y,106.2,1,8,26)
        tie += box(0,y,131.2,26,8,1)
        check({**sample,'tie':tie},'tie slots',{'tie'})
    for x in (-10,10):
        for y in (-40,40):
            tool = cyl(x,y,114.2,3,45)
            check({**sample,'driver':tool},'driver access',{'driver'})
    # All four top screws are accessible outside the central payload area.
    check({**bodies,'payload':box(0,0,111.2,60,72,25)},'payload space',{'payload'})


def main():
    data = json.loads((DOCS/'models'/MODEL/'model.json').read_text())
    assert data == json.loads(json.dumps(model())), 'Regenerate STRIDE'
    poses = json.loads(subprocess.check_output(['node','-e',SCRIPT],cwd=DOCS))
    parts = {item['id']:load(item) for item in data['instances']}
    screws = fasteners()
    for i,pose in enumerate(poses):
        bodies = {key:solid.rotate(np.degrees(rot)).translate(pos)
                  for (key,solid),(pos,rot) in zip(parts.items(),pose)}
        bodies.update(screws)
        # Only the lower aluminium profile still uses tapped end threads.
        for screw in ('chin-l','chin-r'):
            overlap = (bodies['chin']^bodies[screw]).volume()
            assert abs(overlap - 3*pi*(1.5**2-1.25**2)) < .05, (screw,overlap)
            bodies['chin'] -= bodies[screw]
        if i==0:
            check_deck(bodies)
        check(bodies,i)
        feet = [b.bounding_box()[2] for key,b in bodies.items() if key.endswith('-lever')]
        assert min(feet) > -.001 and max(feet) < 7.04, (i,feet)
        assert sum(z<.04 for z in feet)>=2, (i,feet)
    print(f'Checked {len(poses)} poses, all horn mates and neutral reset.')


if __name__ == '__main__':
    main()
