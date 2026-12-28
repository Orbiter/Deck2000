'use strict';

// Solderless terminal banks in model coordinates, from -X to +X.
// Rail segments describe markings and which spans can be confirmed by
// the user. No holes on a rail are electrically joined by this generator.
const {project}=require('../docs/lib/board-geometry.js');
function define({columns,banks,gap=2,pitchMm=2.54,rails=[],leads}) {
  if (!Number.isInteger(columns) || columns<1 || !Number.isInteger(gap) || gap<0 ||
      !banks.length || banks.some(b=>b.length<2)) throw Error('Invalid breadboard dimensions.');
  const rows=banks.flatMap(b=>[...b]),span=rows.length+(banks.length-1)*gap;
  const breadboard={pitchMm,rows:rows.slice().reverse(),rails:[],leads};
  const contacts=Object.create(null),conductors=[];
  const def={breadboard,contacts,conductors};
  function hole(id,x,y,rail) {
    if (contacts[id]) throw Error('Duplicate socket '+id);
    contacts[id]={id,label:id,role:'socket',xyMm:[x,y].map(n=>+n.toFixed(4))};
    if (rail) contacts[id].rail=rail;
    return id;
  }
  for (let n=1;n<=columns;n++) {
    let i=0;
    for (const bank of banks) {
      conductors.push([...bank].map(letter=>
        hole(letter+n,(i++-(span-1)/2)*pitchMm,((columns+1)/2-n)*pitchMm)));
      i+=gap;
    }
  }
  for (const {side,sign,xMm,slots,breaks=[]} of rails) {
    const prefix=side+sign;
    if (!side || !['+','-'].includes(sign) || !slots.length ||
        breaks.some(n=>!Number.isInteger(n) || n<=1 || n>slots.length))
      throw Error('Invalid rail '+prefix);
    let id;
    for (const [i,slot] of slots.entries()) {
      if (!i || breaks.includes(i+1)) {
        id=prefix+':'+(i+1);
        breadboard.rails.push({id,side,sign});
      }
      hole(prefix+(i+1),xMm,slot*pitchMm,id);
    }
  }
  project(def);
  return def;
}

// MB-102 reference dimensions and local axes match tools/mb102.py.
// The repeated gaps in the paint are not evidence of electrical breaks.
const slots=Array.from({length:25},(_,i)=>14-i-Math.floor(i/5));
function standard(columns,centers) {
  return define({
    columns,banks:['ABCDE','FGHIJ'],leads:['A1','A6'],
    rails:['L','R'].flatMap(side=>['+','-'].map(sign=>({
      side,sign,xMm:(side==='L'?-22.25:22.25)+(sign==='+'?-1.27:1.27),
      slots:centers.flatMap(center=>slots.map(slot=>center+slot)),
      breaks:centers.slice(1).map((_,i)=>(i+1)*slots.length+1)
    })))
  });
}
const mb102=standard(30,[0]),full=standard(63,[16,-16]);
module.exports={define,mb102,full};
