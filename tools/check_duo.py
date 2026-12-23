"""Run the offline viewer's DUO motion on the exported meshes. Requires Node and manifold3d."""
import json
from math import degrees
from runpy import run_path
from struct import pack
import subprocess

import numpy as np
from manifold3d import Manifold, Mesh
from pcb import cyl

from check_robot_joints import check
from duo import DOCS, MODEL, model

# Capture real Three.js placements, including the ramp to full travel.
SCRIPT = """
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const context=vm.createContext({});
for (const path of ['lib/three.min','lib/assembly','lib/mounts','models/robot-duo/motion']) {
  vm.runInContext(fs.readFileSync(path+'.js','utf8'),context);
}
const {THREE,placeInstance,duoMotion,duoGait,DeckMounts}=vm.runInContext('({THREE,placeInstance,duoMotion,duoGait,DeckMounts})',context);
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'));
const {instances}=read('models/robot-duo/model.json');
const refs=read('helpers/library.json'), ports=read('parts/mechanics.json');
const group=new THREE.Group();
assert.equal(DeckMounts.analyze(instances,null,ports,refs).issues.length,0);
for (const item of instances) {
  const part=new THREE.Group();
  placeInstance(part,item);
  group.add(part);
  if (item.helper==='motor_sg90' || ['imu','pico','breadboard','battery','range'].includes(item.id)) {
    const {matches}=DeckMounts.analyze(instances,item.id,ports,refs);
    assert.ok(matches.some(m=>m.distance<1e-4 && m.source.kind==='deviceSeat'),item.id);
  }
  if (!item.id.endsWith('-horn')) continue;
  const {matches}=DeckMounts.analyze(instances,item.id,ports,refs);
  assert.equal(matches.filter(m=>m.distance<1e-4).length,2,item.id);
}
// The V3 envelope includes the projecting USB socket. Verify each physical
// hole against a boss independently of the shared snap point.
const shield=DeckMounts.analyze(instances,'battery',ports,refs);
const holes=shield.points.filter(p=>p.kind==='pcb' && p.label.startsWith('Hole '));
assert.equal(holes.length,4);
const bosses=DeckMounts.analyze(instances,'expansion',ports,refs).points.filter(p=>p.kind==='mountReference' && p.label.startsWith('V3 '));
assert.equal(bosses.length,4);
for (const hole of holes) assert.ok(bosses.some(b=>b.position.distanceTo(hole.position)<1e-4));
const pose=duoMotion({group});
// Compare the actual endpoints in world space, independently of IK.
const nodes=new Map(group.children.map(node=>[node.name,node]));
function verify(side) {
  function point(name,y=0,z=0) {
    const node=nodes.get(side+'-'+name);
    return new THREE.Vector3(0,y,z).applyQuaternion(node.quaternion).add(node.position);
  }
  for(const [stage,start,finish] of [['upper','hip','top'],['lower','base','toe']]) {
    const crank=stage+'-crank', rod=stage+'-rod';
    const pivot=point(stage+'-horn',0,3.6);
    assert.ok(point(crank,-18.5).distanceTo(pivot)<1e-4);
    for(const [name,y,pin] of [[crank,33.5,finish+'-drive'],[rod,-26,start+'-idler'],[rod,26,finish+'-idler']]) {
      const pinOffset=(finish==='toe' && y>0) ? -3.75 : -10.25;
      assert.ok(point(name,y).distanceTo(point(pin+'-bolt',0,pinOffset))<1e-4,side+' '+pin);
    }
  }
  assert.ok(point('roll',5.2,14.5).distanceTo(point('roll-horn',0,.1))<1e-4);
}
const result=[];
for (const trim of [0,-2,2]) for (let i=-12;i<=80;i++) {
  const phase=i<0 ? (i+12)/48 : i/80, scale=i<0 ? (i+12)/12 : 1;
  pose(phase,scale,trim);
  verify('left'); verify('right');
  const gait=duoGait(phase,scale,trim);
  const rest=Math.acos(46/52);
  const commands=[gait.left,gait.right].flatMap(leg=>[leg.upper+rest,leg.lower-rest,-gait.roll]);
  result.push([phase,scale,trim,commands,group.children.map(obj=>[obj.position.toArray(),obj.rotation.toArray().slice(0,3)])]);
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


def check_sensor(fw):
    class Bus:
        raw = (0,0,16384,0,-131,0,0)

        def readfrom_mem(self,address,reg,n):
            assert address==0x68
            return bytes([0x68]) if reg==0x75 else pack('>7h',*self.raw)

        def writeto_mem(self,address,reg,data):
            assert address==0x68 and len(data)==1

    bus = Bus()
    bias = fw['calibrate'](bus,lambda ms: None)
    assert bias==1
    feedback = fw['feedback']
    for sign in (-1,1):
        bus.raw = (0,-sign*1000,16350,0,-131-sign*1310,0,0)
        tilt,trim = feedback(bus,0,bias,.02,0,0)
        assert tilt*sign>0 and -2<=trim*sign<0
    for bus.raw in [(0,)*7,(9000,0,14000,0,0,0,0),(0,0,16384,0,18000,0,0)]:
        try:
            feedback(bus,0,bias,.02,0,0)
        except ValueError:
            continue
        raise AssertionError('Expected IMU shutdown')


def tapped_deck(deck):
    # The print has pilot holes. Only the tapped length accepts the
    # nominal Ø2.5 thread envelope. Verify the pilot first.
    for x in (-46.25,46.25):
        for y in (10.3,35.7):
            assert (deck ^ cyl(x,y,190,1,5)).volume()<.001
            deck -= cyl(x,y,190,1.26,5.1)
    for x in (-10,10):
        def tap(radius):
            return cyl(0,0,0,radius,4.6).rotate((-90,0,0)).translate((x,-53,190))
        assert (deck ^ tap(1)).volume()<.001
        deck -= tap(1.26)
    return deck


def check_deck(bodies):
    report = json.loads(subprocess.check_output(
        ['node',DOCS.parent/'tools/check_mechanics.cjs',DOCS/'models'/MODEL/'model.json']))
    assert not report['warnings'] and len(report['connections']) == 4
    screws = {b['id']:load(dict(helper=b['asset'],id=b['id'])).rotate(b['rotation']).translate(b['position'])
              for b in report['bodies'] if b['id'].endswith('/screw')}
    assert len(screws) == 4
    check({**bodies,**screws},'installed')
    # Straight access for a 6 mm diameter driver from outside the deck.
    for joint in report['connections']:
        assert joint['seat']['instance']=='hips' and joint['through']['instance']=='expansion'
        assert joint['engagement']==3
        sign = joint['axis'][1]
        tool = cyl(0,0,joint["grip"],3,55).rotate((90*sign,0,0)).translate(joint['origin'])
        check({**bodies,'driver':tool},joint['id'],{'driver'})
    moving = {'pico','pico-front','pico-rear','imu','imu-header','breadboard','range','expansion','battery'}
    bolts = {key for key in bodies if key.startswith(('battery-bolt-', 'range-bolt-'))}
    assert len(bolts)==6
    moving.update(bolts)
    for z in range(1,21):
        raised = {key:bodies[key].translate((0,0,z)) for key in moving}
        check({**bodies,**raised},f'lift {z}',moving)


def main():
    data = json.loads((DOCS/'models'/MODEL/'model.json').read_text())
    assert data == json.loads(json.dumps(model())), 'Regenerate DUO'
    poses = json.loads(subprocess.check_output(['node','-e',SCRIPT],cwd=DOCS))
    parts = {item['id']:load(item) for item in data['instances']}
    origin = next(i['position'] for i in data['instances'] if i['id']=='expansion')
    parts['expansion'] = tapped_deck(parts['expansion'].translate(origin)).translate(-np.array(origin))
    fw = run_path(str(DOCS/'models'/MODEL/'duo.py'))
    check_sensor(fw)
    check_deck({item['id']:parts[item['id']].rotate(item['rotation']).translate(item['position'])
                for item in data['instances']})
    for i,(phase,scale,trim,commands,pose) in enumerate(poses):
        _,angles = fw['targets'](phase,scale,trim)
        assert np.allclose([degrees(a) for a in commands],angles,atol=1e-7)
        pulses = [c+a*g for c,a,g in zip(fw['CENTERS'],angles,fw['GAINS'])]
        assert min(pulses)>=1250 and max(pulses)<=1750
        bodies = {key:solid.rotate(np.degrees(rot)).translate(pos)
                  for (key,solid),(pos,rot) in zip(parts.items(),pose)}
        check(bodies,i)
        feet = [b.bounding_box()[2] for key,b in bodies.items() if key.endswith('-foot')]
        assert abs(min(feet)) < .001 and max(feet)<6.001, (i,feet)
    print(f'Checked {len(poses)} poses, all horn mates and neutral reset.')


if __name__ == '__main__':
    main()
