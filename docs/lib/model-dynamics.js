'use strict';

// Offline, circuit-independent rigid-body experiment. Integrate once from
// rest, then give the model clock deterministic, seekable absolute frames.
const DeckModelDynamics=(()=>{
  const rad=Math.PI/180,dt=.001;
  function motion(rig,mode) {
    const {joints}=rig;
    const joint=joints.find(j=>j.driver && ['drive/'+j.child,'release/'+j.child].includes(mode));
    if (!joint && !['all','hold'].includes(mode)) throw Error('Choose a supported joint or base test.');
    const drive=joint && mode==='drive/'+joint.child;
    const axes=DeckShafts(rig,id=>mode==='all' || drive || joint?.driver===id);
    const {shafts,limits}=axes;
    const driver=drive?shafts.indexOf(joint.driver):-1;
    const unbounded=shafts.filter((id,i)=>i!==driver && !limits.has(id));
    return {axes,joint,driver,unbounded};
  }

  function plan(assembly,{load,mode,travel,runMs,partial}) {
    const rig=DeckMechanism.prepare({...assembly,rigid:load},[]);
    DeckMechanism.support({mechanism:rig});
    const {test,properties,joints}=rig;
    if (!test || !Number.isInteger(runMs) || runMs<10 || runMs>3000 || test.durationMs>runMs)
      throw Error('Run for 10 to 3000 whole milliseconds. The load must end within the run.');
    if (!properties.massKg) throw Error('No mass is known. Add masses under Joints and mass.');
    if (properties.unknown.length && partial!==true)
      throw Error('Add the missing masses or explicitly allow a partial result.');
    const {axes,joint,driver,unbounded}=motion(rig,mode);
    const {shafts,limits}=axes;
    const tree=axes.tree(test,test.gravity);
    if (!tree.free) {
      if (!shafts.length) throw Error('A fixed base with no released or driven joint cannot move. Choose free flight or use Load & twist.');
      if ([...test.forceN,...test.torqueMNm].some(Boolean)) {
        const links=new Map(joints.map(j=>[j.child,j]));
        let link=links.get(test.target);
        while (link && !shafts.includes(link.driver)) link=links.get(link.parent);
        if (!link) throw Error('This load acts on a fixed link. Choose a moving part or release its joint.');
      }
    }
    let peak=0;
    if (driver>=0) {
      const [min,max]=axes.range(joint);
      if (!Number.isFinite(travel) || !travel || travel<min || travel>max)
        throw Error('Choose nonzero travel within '+min+' to '+max+(joint.kind==='prismatic'?' mm.':'°.'));
      peak=travel*Math.PI/(2*joint.travel);
    }
    const bounds=shafts.map(id=>limits.get(id)?.map(x=>x*rad));
    return {rig,tree,shafts,bounds,driver,peak,runMs,unbounded};
  }

  function integrate({rig,tree,shafts,bounds,driver,peak,runMs}) {
    const n=shafts.length;
    const system=DeckMassSystem(n+(tree.free?6:0)),{rows:M,rhs}=system;
    const q=Array(n).fill(0),v=q.slice(),gravity=new Float64Array(rhs.length);
    const stops=new Set(),hits=[],frames=[];
    const omega=2*Math.PI*1000/runMs;
    let ms=0,effort,peakEffort=0;
    function record() {
      const {mechanism,rigid}=tree.state(q,v,ms*1000);
      if (!rigid || ![...rigid.center,...rigid.speed,rigid.kinetic,rigid.potential].every(Number.isFinite))
        throw Error('Invalid motion. Check the masses, input and applied load.');
      frames.push({ms,mechanism,rigid,effort,stops:[...stops]});
    }
    // A perfectly inelastic stop removes outward speed. The mass system
    // transfers the impulse to the other shafts and the floating base.
    function bound(i,delta) {
      const limits=bounds[i];
      if (!limits || i===driver) return;
      const next=q[i]+(v[i]+.5*delta)*dt;
      if (next<limits[0] || next>limits[1]) {
        hits[i]=next<limits[0]?limits[0]:limits[1];
        return -v[i];
      }
    }
    function step() {
      system.matrix.fill(0);
      rhs.fill(0);
      gravity.fill(0);
      hits.fill(undefined);
      tree.load(q,v,M,rhs,gravity,ms*1000);
      for (let i=0;i<n;i++) {
        if (!(M[i][i]>0 && Number.isFinite(M[i][i])))
          throw Error('Singular rigid body inertia on '+shafts[i]+'. Check the moving masses and the pivot or lock this shaft.');
      }
      for (let i=0;i<rhs.length;i++) rhs[i]*=dt;
      let reaction,external;
      const phase=omega*(ms+1)*dt;
      if (driver>=0) {
        // Eliminate the prescribed coordinate before solving the remaining
        // motion. Keep its original equation for the drive reaction.
        const delta=.5*peak*omega*Math.sin(phase)-v[driver];
        reaction=M[driver].slice();
        external=rhs[driver];
        for (let i=0;i<rhs.length;i++) {
          rhs[i]-=M[i][driver]*delta;
          M[i][driver]=M[driver][i]=0;
        }
        M[driver][driver]=1;
        rhs[driver]=delta;
      }
      system.solve(bound);
      if (driver>=0) {
        effort=(reaction.reduce((sum,k,i)=>sum+k*rhs[i],0)-external)*1000/dt;
        peakEffort=Math.max(Math.abs(effort),peakEffort);
      }
      for (let i=0;i<n;i++) {
        q[i]=i===driver ? .5*peak*(1-Math.cos(phase)) : hits[i]??q[i]+(v[i]+.5*rhs[i])*dt;
        if (hits[i]!=null) stops.add(shafts[i]);
        v[i]+=rhs[i];
        if (!Number.isFinite(q[i]) || !(Math.abs(v[i])<=1000))
          throw Error('Excessive shaft speed on '+shafts[i]+'. Reduce the load or check the inertia.');
      }
      tree.advance(q,v,rhs,dt);
      ms++;
      if (ms%10===0 || ms===runMs || ms===rig.test.durationMs) record();
    }
    record();
    return {get time(){return ms;},step,frames,get peakEffort(){return peakEffort;}};
  }

  async function run(assembly,settings,checkpoint) {
    const setup=plan(assembly,settings),solver=integrate(setup);
    // Yield to input, including cancellation, between bounded batches.
    while (solver.time<setup.runMs) {
      const end=Math.min(solver.time+25,setup.runMs);
      while (solver.time<end) solver.step();
      if (checkpoint && !await checkpoint(solver.time,setup.runMs)) return;
    }
    const {rig,unbounded,driver,shafts,runMs}=setup;
    return {rig,unbounded,duration:runMs,drive:shafts[driver],peakEffort:solver.peakEffort,frames:solver.frames};
  }
  return {motion,run};
})();

// One run owner per workspace. A settings edit, a different physical revision
// or a newer request invalidates every callback from the previous request.
// Only accepted calculations enter the bounded, session-local replay list.
function DeckModelRuns(session) {
  const recent=[];
  let request,sequence=0;
  function cancel() {request=null;}
  function start(settings) {
    const {physicalRevision,resolved}=session;
    const token=request={};
    const current=()=>request===token && !session.reviewing && session.physicalRevision===physicalRevision;
    const inputs=structuredClone(settings);
    function accept(result) {
      if (!current() || !result) return;
      request=null;
      const record={number:++sequence,revision:physicalRevision,resolved,settings:inputs,result};
      recent.unshift(record);
      recent.length=Math.min(3,recent.length);
      return record;
    }
    return {current,inputs,accept};
  }
  return {start,cancel,recent,get pending(){return !!request;}};
}
