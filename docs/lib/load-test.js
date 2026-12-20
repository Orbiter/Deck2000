'use strict';

// Static, small-motion comparison of joint compliance. Only the resolver's
// accepted connections participate. All calculations use N, mm and radians.
const DeckLoadTest = (() => {
  const vec = a => new THREE.Vector3(...a);
  const ends = j => [j.through.instance,j.seat.instance];

  const {connected} = DeckMechanics;

  // Diagonal-pivoted elimination of a positive semidefinite stiffness matrix.
  // A residual force on a free mode means there is no static equilibrium.
  // Back-substitute that mode alone for a qualitative mechanism preview.
  function solve(K,f) {
    const n = f.length, order = Array.from(f,(_,i)=>i);
    const tolerance = Math.max(...K.map((row,i)=>row[i]))*1e-11;
    const loadTolerance = Math.max(...f.map(Math.abs))*1e-8;
    let rank = 0;
    for (;rank<n;rank++) {
      let best = rank;
      for (let i=rank+1;i<n;i++) {
        if (K[order[i]][order[i]] > K[order[best]][order[best]]) best=i;
      }
      const p = order[best];
      if (K[p][p] <= tolerance) break;
      [order[rank],order[best]] = [p,order[rank]];
      for (let i=rank+1;i<n;i++) {
        const a = order[i], factor = K[a][p]/K[p][p];
        if (!factor) continue;
        f[a] -= factor*f[p];
        for (let j=rank+1;j<n;j++) K[a][order[j]] -= factor*K[p][order[j]];
      }
    }
    const x = new Float64Array(n);
    const free = order.slice(rank).some(i=>Math.abs(f[i])>loadTolerance);
    if (free) for (const i of order.slice(rank)) x[i] = f[i];
    for (let i=rank-1;i>=0;i--) {
      const p = order[i];
      let value = free ? 0 : f[p];
      for (let j=i+1;j<n;j++) value -= K[p][order[j]]*x[order[j]];
      x[p] = value/K[p][p];
    }
    return {x,free,nullity:n-rank};
  }

  function analyze(instances,connections,pull,hold,load) {
    const ids = connected(pull.id,connections);
    if (!ids.has(hold.id)) return {error:'No fastened path between these parts.'};
    if (pull.id === hold.id) return {error:'Pick two different parts. This test measures joint flex.'};
    const arm = pull.point.clone().sub(hold.point);
    if (arm.length()<1e-6) return {error:'Choose two distinct points.'};
    const direction = arm.clone().normalize();
    const force = new THREE.Vector3(0,0,load.force);
    const torque = direction.clone().multiplyScalar(load.torque);
    const moment = arm.clone().cross(force).add(torque);
    const bodies = instances.filter(item=>ids.has(item.id));
    const joints = connections.filter(j=>ids.has(j.through.instance));
    if (bodies.length>100) return {error:'Choose a smaller assembly for the joint solver (100 connected parts maximum).'};
    const centers = new Map(bodies.map(item=>[item.id,vec(item.position)]));
    const offsets = new Map(bodies.filter(b=>b.id!==hold.id).map((b,i)=>[b.id,i*6]));
    const n = offsets.size*6, K = Array.from({length:n},()=>new Float64Array(n));
    const f = new Float64Array(n);
    // Scale rotation coordinates to roughly the same magnitude as translations.
    const scale = Math.max(1,...bodies.map(b=>centers.get(b.id).distanceTo(hold.point)));
    const offset = offsets.get(pull.id);
    f.set(force.toArray(),offset);
    f.set(pull.point.clone().sub(centers.get(pull.id)).cross(force).add(torque).divideScalar(scale).toArray(),offset+3);
    const relative = joints.some(j=>!j.properties && !load.stiffness);
    // Relative mode compares equal point springs. Never report physical travel
    // or mix normalized and measured spring constants in the same solve.
    const axes = [[1,0,0],[0,1,0],[0,0,1]].map(vec);
    const rows = [];
    for (const joint of joints) {
      const p = joint.properties;
      const axis = vec(joint.axis).normalize();
      const t = axis.clone().cross(Math.abs(axis.x)<.8 ? axes[0] : axes[1]).normalize();
      const origin = vec(joint.origin);
      const axial = relative ? 1 : p?.axialNPerMm ?? load.stiffness;
      const shear = relative ? 1 : p?.shearNPerMm ?? load.stiffness;
      function spring(unit,k,rotation=false) {
        const row = [];
        for (const [i,id] of ends(joint).entries()) {
          if (!offsets.has(id)) continue;
          const sign = i ? -1 : 1;
          const spin = rotation ? unit : origin.clone().sub(centers.get(id)).cross(unit);
          const components = [...(rotation ? [0,0,0] : unit.toArray()),...spin.toArray().map(v=>v/scale)];
          components.forEach((v,a)=>{ if (v) row.push([offsets.get(id)+a,sign*v]); });
        }
        for (const [i,a] of row) for (const [j,b] of row) K[i][j]+=k*a*b;
        return x => k*row.reduce((sum,[i,a])=>sum+a*x[i],0);
      }
      rows.push({joint,axial:spring(axis,axial),sides:[spring(t,shear),spring(axis.clone().cross(t),shear)],
        turns:!relative && load.rotational ? axes.map(u=>spring(u,load.rotational,true)) : []});
    }
    const {x,free,nullity} = solve(K,f);
    if (!x.every(Number.isFinite)) return {error:'Could not resolve this stiffness range.'};
    const motion = new Map();
    for (const [id,i] of offsets) {
      motion.set(id,{center:centers.get(id),shift:vec(x.slice(i,i+3)),spin:vec(x.slice(i+3,i+6)).divideScalar(scale)});
    }
    const result = {motion,relative,free,nullity,moment,span:arm.length(),rows:[]};
    if (free) return result;
    for (const row of rows) {
      // Through relative to seat along the insertion direction is compression.
      const tension = Math.max(0,-row.axial(x)), shear = Math.hypot(...row.sides.map(fn=>fn(x)));
      const twist = Math.hypot(...row.turns.map(fn=>fn(x)));
      const p = row.joint.properties;
      const pullout = p?.pulloutN ?? load.pullout, side = p?.shearLimitN ?? load.shearLimit;
      const pullRatio = pullout ? tension/pullout : -1;
      const shearRatio = side ? shear/side : -1;
      const ratio = Math.max(pullRatio,shearRatio);
      result.rows.push({id:row.joint.id,tension,shear,twist,ratio:ratio<0 ? null : ratio,
        governing:pullRatio>=shearRatio ? 'pullout' : 'shear'});
    }
    if (!relative && !nullity) {
      const {center,shift,spin} = motion.get(pull.id);
      result.travel = spin.clone().cross(pull.point.clone().sub(center)).add(shift).z;
      result.angle = spin.dot(direction)*180/Math.PI;
    }
    return result;
  }

  return {connected,analyze};
})();
