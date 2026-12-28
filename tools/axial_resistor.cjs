'use strict';
// Generate the single reference mesh for Electronics. Circuit instances use
// their own values and the same band encoder, independent of this example.
const fs=require('node:fs'),path=require('node:path');
const {generate}=require('../docs/lib/axial-resistor.js');
const folder=path.join(__dirname,'../docs/components');
const pitch=2.54,span=4*pitch,segments=32;
const bands=generate({resistanceOhm:10000,tolerancePercent:5}).visual.bands;
const lines=['# Deck2000 generic axial resistor, 10 kΩ ±5%, dimensions in mm'];
let index=1;
function vertex(x,y,z,color){
  const rgb=Array.from(Buffer.from(color.slice(1),'hex'),v=>v/255);
  lines.push('v '+[x,y,z,...rgb].map(n=>n.toFixed(5)).join(' '));
  return index++;
}
// Circular sections perpendicular to the local path in the XZ plane.
// Each material starts on a new ring so bands have sharp boundaries.
function sweep(name,color,sections){
  lines.push('o '+name);
  let prev;
  for (const [x,r,z=0,angle=0] of sections) {
    const ring=index;
    for(let i=0;i<segments;i++){
      const a=i*2*Math.PI/segments,d=r*Math.sin(a);
      vertex(x-d*Math.sin(angle),r*Math.cos(a),z+d*Math.cos(angle),color);
    }
    if(prev) for(let i=0;i<segments;i++){
      const j=(i+1)%segments;
      lines.push('f '+[prev+i,prev+j,ring+j].join(' '),'f '+[prev+i,ring+j,ring+i].join(' '));
    }
    prev=ring;
  }
}
const body='#edd09b';
sweep('end1',body,[[-3.2,.3],[-3.17,.77],[-3.07,1.05],[-2.9,1.17],[-2.68,1.2],[-2.52,1.2]]);
sweep('digit1',bands[0].color,[[-2.52,1.2],[-2.04,1.2]]);
sweep('shoulder1',body,[[-2.04,1.2],[-1.88,1.2],[-1.55,1.05],[-1.35,1.03],[-1.26,1.03]]);
sweep('digit2',bands[1].color,[[-1.26,1.03],[-.78,1.03]]);
sweep('center',body,[[-.78,1.03],[0,1.03]]);
sweep('multiplier',bands[2].color,[[0,1.03],[.48,1.03]]);
sweep('shoulder2',body,[[.48,1.03],[1.35,1.03],[1.55,1.05],[1.88,1.2],[2.04,1.2]]);
sweep('tolerance',bands[3].color,[[2.04,1.2],[2.52,1.2]]);
sweep('end2',body,[[2.52,1.2],[2.68,1.2],[2.9,1.17],[3.07,1.05],[3.17,.77],[3.2,.3]]);
for(const side of [-1,1]){
  const lead=[[side*3.2,.3]];
  for(let i=0;i<=10;i++){
    const a=i*Math.PI/20;
    lead.push([side*(span/2-1+Math.sin(a)),.3,Math.cos(a)-1,-side*a]);
  }
  lead.push([side*span/2,.3,-5,-side*Math.PI/2]);
  sweep(side<0?'lead1':'lead2','#bcc6d1',side<0?lead.reverse():lead);
  const start=side<0?index-segments*lead.length:index-segments;
  const center=vertex(side*span/2,0,-5,'#bcc6d1');
  for(let i=0;i<segments;i++){
    const triangle=[center,start+i,start+(i+1)%segments];
    lines.push('f '+(side<0?triangle.reverse():triangle).join(' '));
  }
}
fs.writeFileSync(path.join(folder,'resistor.obj'),lines.join('\n')+'\n');
