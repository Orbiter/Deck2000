'use strict';

// Contributor-side only. Browsers read the finished weights from DeckPages.
const fs=require('node:fs'),path=require('node:path');

function volumeCm3(bytes,id) {
  const count=bytes.length>=84 && bytes.readUInt32LE(80);
  if (!count || 84+50*count!==bytes.length) throw Error(id+': expected a binary STL');
  // STL repeats vertices. Weld identical coordinates and require balanced
  // edge directions. Some legacy solids touch along a shared edge.
  const vertices=new Map(),edges=new Map();
  function point(offset) {
    const xyz=[0,4,8].map(n=>bytes.readFloatLE(offset+n));
    if (!xyz.every(Number.isFinite)) throw Error(id+': invalid coordinate');
    const key=xyz.join(',');
    if (!vertices.has(key)) vertices.set(key,{xyz,index:vertices.size});
    return vertices.get(key);
  }
  function edge(a,b) {
    const key=Math.min(a,b)*3*count+Math.max(a,b);
    edges.set(key,(edges.get(key)||0)+(a<b?1:-1));
  }
  // Translate to the first vertex to avoid large offsets from the origin.
  const origin=point(96).xyz;
  const relative=p=>p.xyz.map((x,i)=>x-origin[i]);
  let sum=0;
  for (let offset=96;offset<bytes.length;offset+=50) {
    const a=point(offset),b=point(offset+12),c=point(offset+24);
    if (a===b || b===c || a===c) continue; // Zero-area export artifact.
    edge(a.index,b.index); edge(b.index,c.index); edge(c.index,a.index);
    const [x,y,z]=relative(a),[u,v,w]=relative(b),[i,j,k]=relative(c);
    sum+=x*(v*k-w*j)+y*(w*i-u*k)+z*(u*j-v*i);
  }
  for (const balance of edges.values()) if (balance) throw Error(id+': open or inconsistently wound surface');
  if (!(sum>0) || !Number.isFinite(sum)) throw Error(id+': expected positive enclosed volume');
  return sum/6000; // determinant / 6 in mm³, then convert to cm³
}

function median(values) {
  values.sort((a,b)=>a-b);
  const mid=Math.floor(values.length/2);
  return values.length%2 ? values[mid] : (values[mid-1]+values[mid])/2;
}

function estimate(data,volumes) {
  // Only individually weighed printable parts calibrate the common density.
  // Keep unusual measurements on their own parts, outside the pooled fit.
  const ids=Object.keys(volumes);
  const samples=ids.filter(id=>data.items[id]?.status==='measured' && data.items[id].printed!==false);
  if (!samples.length) throw Error('No measured prints for density calibration');
  const density=id=>data.items[id].grams/volumes[id];
  const center=median(samples.map(density));
  const deviation=id=>Math.abs(density(id)-center);
  const mad=median(samples.map(deviation));
  const used=samples.filter(id=>deviation(id)<=3*mad);
  const excluded=samples.filter(id=>!used.includes(id));
  const grams=used.reduce((sum,id)=>sum+data.items[id].grams,0);
  const volume=used.reduce((sum,id)=>sum+volumes[id],0);
  const densityGPerCm3=grams/volume;
  const items={...data.items},allocated=new Map();
  const estimated=g=>({grams:Number(g.toFixed(2)),status:'estimated'});

  // Opt in only for sets of printed pieces. Respect any later individual
  // measurements and apportion just the unassigned remainder of the set.
  for (const group of data.combinations) {
    if (!group.allocateByVolume) continue;
    const members=group.members;
    if (group.status!=='measured' || new Set(members).size!==members.length ||
        members.some(id=>!Object.hasOwn(volumes,id) || allocated.has(id)))
      throw Error('Expected distinct printed pieces in one measured set: '+group.name);
    const missing=members.filter(id=>!data.items[id]);
    if (!missing.length) continue;
    let remaining=group.grams-members.reduce((sum,id)=>sum+(data.items[id]?.grams??0),0);
    let size=missing.reduce((sum,id)=>sum+volumes[id],0);
    for (const id of missing) {
      items[id]=estimated(remaining*volumes[id]/size);
      if (items[id].grams<=0) throw Error('Check the combined weight of '+group.name);
      remaining-=items[id].grams;
      size-=volumes[id];
      allocated.set(id,group);
    }
  }
  const modeled=new Set(ids.filter(id=>!items[id]));
  for (const id of modeled) items[id]=estimated(volumes[id]*densityGPerCm3);
  return {items,volumes,allocated,modeled,calibration:{used,excluded,grams,volume,densityGPerCm3}};
}

function calculate(data) {
  const folder=path.resolve(__dirname,'../docs/parts');
  const volumes={};
  for (const file of fs.readdirSync(folder).sort()) {
    if (!file.endsWith('.stl')) continue;
    const id=path.basename(file,'.stl');
    volumes[id]=volumeCm3(fs.readFileSync(path.join(folder,file)),id);
  }
  return estimate(data,volumes);
}

module.exports={volumeCm3,estimate,calculate};
