'use strict';

// These three functions also run in the offline worker. They take plain data
// and have no dependency on the catalog, model editor or rendering library.
function DeckBodyAxes(rotation) {
  // Columns of Rz Ry Rx, the fixed-axis convention used by placeInstance.
  const [x,y,z]=rotation.map(v=>v*Math.PI/180);
  const [a,b,c]=[x,y,z].map(Math.cos),[d,e,f]=[x,y,z].map(Math.sin);
  return [[b*c,b*f,-e],[c*e*d-a*f,f*e*d+a*c,b*d],[c*e*a+f*d,f*e*a-c*d,b*a]];
}
function DeckBodyFrame(body) {
  const {shape,rotation,position,mass}=body;
  const axes=DeckBodyAxes(rotation);
  const centerMm=position.map((v,i)=>axes.reduce((s,col,k)=>s+col[i]*(shape?.[k]??0),v));
  const massKg=mass?mass.grams/1000:null;
  // A known mass with no geometry is a point at the placement origin.
  // Keep the local unit-mass tensor in mm² until after the axis shift.
  const localMm2=shape?shape.slice(3):[0,0,0,0,0,0];
  return {axes,centerMm,massKg,localMm2};
}
function DeckGroupLoad(group,grams) {
  // A calibrated group weight preserves its distribution about its center.
  if (!(Number.isFinite(grams) && grams>0 && Number.isFinite(group.massKg) && group.massKg>0))
    throw Error('Invalid group mass.');
  const massKg=grams*.001;
  return {massKg,inertiaKgM2:group.inertiaKgM2.map(v=>v*massKg/group.massKg)};
}

// Shared by the fixture compiler and the browser. The circuit stores only
// the weight snapshot. Resolve local geometry from the revisioned catalog.
const DeckPhysical=(()=>{
  // Symmetric tensor order, also used by parts/mechanics.json.
  const pairs=[[0,0],[1,1],[2,2],[0,1],[0,2],[1,2]];
  const validMass=m=>Number.isFinite(m?.grams) && m.grams>0 && ['measured','estimated'].includes(m.status);
  const groupGrams=g=>Math.round(g.massKg*1e5)/100;
  const key=b=>b.part||b.helper;
  function snapshot(b,record) {
    if (b.variant || !record) return null;
    if (!validMass(record)) throw Error('Invalid mass for '+key(b)+'.');
    return {grams:record.grams,status:record.status};
  }
  function resolve(body,catalog) {
    const id=key(body);
    const shape=!body.variant && Object.hasOwn(catalog.shapes,id)?catalog.shapes[id]:null;
    let mass=body.mass??null;
    if (!mass && !body.override && !body.variant && Object.hasOwn(catalog.nominal,id))
      mass={grams:catalog.nominal[id],status:'estimated'};
    if (mass!==null && !validMass(mass)) throw Error('Invalid mass for '+body.id+'.');
    return {...body,shape,mass};
  }
  // Weight provenance and mass distribution are independent. In particular,
  // weighing a helper does not measure its internal mass distribution.
  function distribution(body,catalog) {
    if (!body.mass) return 'omitted';
    if (!body.shape) return 'point mass';
    if (Object.hasOwn(catalog.sources,key(body))) return 'calibrated tensor';
    if (catalog.solidReferences?.includes(key(body))) return 'uniform solid';
    return body.part?'uniform printed solid':'uniform bounding box';
  }
  function summary(bodies) {
    const measured={count:0,grams:0},estimated={count:0,grams:0},unknown=[],approximate=[];
    let grams=0;
    for (const b of bodies) {
      if (!b.mass) {unknown.push(b.id);continue;}
      const subtotal=b.mass.status==='measured'?measured:estimated;
      subtotal.count++;
      subtotal.grams+=b.mass.grams;
      if (!b.shape) approximate.push(b.id);
      grams+=b.mass.grams;
    }
    return {grams,measured,estimated,unknown,approximate};
  }
  // Parallel axis term per unit mass in mm². Use the same signed products
  // for the neutral assembly, DUO groups and the rover's axle reference.
  function shift(d,i,j) {
    return (i===j?d.reduce((s,v)=>s+v*v,0):0)-d[i]*d[j];
  }
  function about(properties,pointMm) {
    const {massKg,centerMm,inertiaKgM2}=properties;
    if (!centerMm) return null;
    const d=centerMm.map((v,i)=>v-pointMm[i]);
    return pairs.map(([i,j],k)=>inertiaKgM2[k]+massKg*1e-6*shift(d,i,j));
  }
  function properties(bodies) {
    const {unknown,approximate}=summary(bodies);
    const members=bodies.filter(b=>b.mass).map(DeckBodyFrame);
    const massKg=members.reduce((s,b)=>s+b.massKg,0);
    const centerMm=massKg?[0,1,2].map(i=>members.reduce((s,b)=>s+b.massKg*b.centerMm[i],0)/massKg):null;
    const inertiaKgM2=massKg?pairs.map(([i,j])=>members.reduce((sum,b)=>{
      const d=b.centerMm.map((v,k)=>v-centerMm[k]),R=b.axes;
      const rotated=pairs.reduce((s,[u,v],k)=>s+b.localMm2[k]*
        (R[u][i]*R[v][j]+(u===v?0:R[v][i]*R[u][j])),0);
      return sum+b.massKg*(rotated+shift(d,i,j))*1e-6;
    },0)):null;
    return {massKg,centerMm,inertiaKgM2,unknown,approximate};
  }
  return {validMass,snapshot,resolve,distribution,summary,properties,about,groupGrams,pairs,
    axes:DeckBodyAxes,frame:DeckBodyFrame,groupLoad:DeckGroupLoad};
})();
if (typeof module!=='undefined') module.exports=DeckPhysical;
