'use strict';
const assert=require('node:assert/strict');
// Simulation-only helper masses in grams. A catalog weighing always wins.
const nominal={motor_sg90:9,'moving-parts_sg90_double_horn':.6,
  screw_m2p5_25_button:1,screw_m2p5_12_button:.55,nut_m2p5_02:.3,
  electronics_raspberry_pi_pico2:4,
  electronics_mpu6050_gy521_compact:1.6,electronics_header_1x20:1.4,electronics_header_1x8:.6,
  electronics_18650_battery_shield_v3:28,electronics_vl53l0x:1.3,
  screw_m3_06:.6};
const pairs=[[0,0],[1,1],[2,2],[0,1],[0,2],[1,2]];

// Signed tetrahedra with one corner at the origin. Integrate first and
// second moments of the printed solid in the assembled frame, in mm.
function solid(T,group,record) {
  let volume=0;
  const first=[0,0,0], second=pairs.map(()=>0);
  group.updateMatrixWorld(true);
  group.traverse(mesh=>{
    if (!mesh.isMesh) return;
    const pos=mesh.geometry.attributes.position;
    assert.ok(!mesh.geometry.index);
    for (let i=0;i<pos.count;i+=3) {
      const vs=[0,1,2].map(j=>new T.Vector3().fromBufferAttribute(pos,i+j).applyMatrix4(mesh.matrixWorld));
      const v=vs[0].dot(vs[1].clone().cross(vs[2]))/6;
      volume+=v;
      const sum=vs[0].clone().add(vs[1]).add(vs[2]).toArray();
      const p=vs.map(x=>x.toArray());
      for (let j=0;j<3;j++) first[j]+=sum[j]*v/4;
      pairs.forEach(([a,b],k)=>{
        second[k]+=v/20*(sum[a]*sum[b]+p[0][a]*p[0][b]+p[1][a]*p[1][b]+p[2][a]*p[2][b]);
      });
    }
  });
  assert.ok(volume>0,group.name+' must enclose positive volume');
  assert.ok(record,'Missing weight for printed part '+group.name);
  const massKg=record.grams/1000;
  const centerMm=first.map(x=>x/volume);
  const moment=pairs.map(([a,b],k)=>second[k]/volume-centerMm[a]*centerMm[b]);
  const trace=moment[0]+moment[1]+moment[2];
  return {massKg,centerMm,inertiaKgM2:moment.map((x,k)=>((k<3?trace:0)-x)*massKg*1e-6),
    source:record.status+' mass · uniform printed solid'};
}
module.exports={pairs,solid,nominal};
