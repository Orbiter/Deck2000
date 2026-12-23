"""Run the offline viewer's STRIDE motion on the exported meshes. Requires Node and manifold3d."""
import json
from math import pi
import subprocess

import numpy as np
from manifold3d import Manifold, Mesh

from check_robot_joints import check
from stride import DOCS, MODEL, model

# Capture real Three.js placements, including the ramp to full travel.
SCRIPT = """
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const context=vm.createContext({});
for (const path of ['lib/three.min','lib/assembly','lib/mounts','models/robot-stride/motion']) {
  vm.runInContext(fs.readFileSync(path+'.js','utf8'),context);
}
const {THREE,placeInstance,strideMotion,DeckMounts}=vm.runInContext('({THREE,placeInstance,strideMotion,DeckMounts})',context);
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const {instances}=read('models/robot-stride/model.json');
const refs=read('helpers/library.json'), ports=read('parts/mechanics.json');
const group=new THREE.Group();
assert.equal(DeckMounts.analyze(instances,null,ports,refs).issues.length,0);
const loose=instances.map(i=>i.id==='brow-l' ? {...i,position:[i.position[0]-.2,...i.position.slice(1)]} : i);
assert.ok(DeckMounts.analyze(loose,null,ports,refs).issues.some(i=>i.id==='brow-l'));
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


def main():
    data = json.loads((DOCS/'models'/MODEL/'model.json').read_text())
    assert data == json.loads(json.dumps(model())), 'Regenerate STRIDE'
    poses = json.loads(subprocess.check_output(['node','-e',SCRIPT],cwd=DOCS))
    parts = {item['id']:load(item) for item in data['instances']}
    for i,pose in enumerate(poses):
        bodies = {key:solid.rotate(np.degrees(rot)).translate(pos)
                  for (key,solid),(pos,rot) in zip(parts.items(),pose)}
        # The nominal M3 screws overlap the thread cores only. Verify each
        # mate independently, then check every remaining pair for interference.
        for beam in ('brow','chin','tail'):
            for end in ('-l','-r'):
                screw = beam+end
                overlap = (bodies[beam]^bodies[screw]).volume()
                # Three millimeters of engagement, 3 mm shank and 2.5 mm core.
                assert abs(overlap - 3*pi*(1.5**2-1.25**2)) < .05, (screw,overlap)
                bodies[beam] -= bodies[screw]
        check(bodies,i)
        feet = [b.bounding_box()[2] for key,b in bodies.items() if key.endswith('-lever')]
        assert min(feet) > -.001 and max(feet) < 7.04, (i,feet)
        assert sum(z<.04 for z in feet)>=2, (i,feet)
    print(f'Checked {len(poses)} poses, all horn mates and neutral reset.')


if __name__ == '__main__':
    main()
