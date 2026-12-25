'use strict';

// SVG projection of a circuit. No geometric overlap creates a connection.
const DeckBoardView = (() => {
  const B = DeckBoard, lib = DeckCircuitCatalog;
  function shape(parent, tag, attrs, content) {
    const node = document.createElementNS('http://www.w3.org/2000/svg',tag);
    for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
    if (content!=null) node.textContent = content;
    parent.append(node);
    return node;
  }
  const line = (p,x1,y1,x2,y2,stroke,width)=>shape(p,'line',{x1,y1,x2,y2,stroke,'stroke-width':width});
  const box = (p,x,y,width,height,fill,rx=0,stroke='none')=>shape(p,'rect',{x,y,width,height,rx,fill,stroke});
  const text = (p,x,y,label,size,fill,anchor='start')=>shape(p,'text',{x,y,'font-size':size,fill,'text-anchor':anchor},label);
  const clip = (label,n)=>label.length>n?label.slice(0,n-1)+'…':label;
  const place = (node,[x,y])=>node.setAttribute('transform','translate('+x+' '+y+')');
  const pinText = (no,pin)=>no+(no===pin.label?'':' · '+pin.label);

  function breadboard(node,part) {
    box(node,0,0,680,460,'#f9f8f2',16,'#a5a9ae');
    box(node,12,216,656,28,'#e1e3df',4,'#c4c7c5');
    text(node,340,235,'MB-102    ·    '+clip(part.label || part.id,30),13,'#525e63','middle');
    for (const span of lib.definitions[B.board].conductors) {
      const [x,y] = B.point(part,span[0],lib);
      box(node,x-8,y-9,16,98,'#e4e6e2',6);
    }
    for (const c of 'ABCDEFGHIJ') {
      const y = B.point(part,c+'1',lib)[1]+4;
      for (const x of [22,658]) text(node,x,y,c,12,'#4e5e68','middle');
    }
    for (let i=1;i<=30;i++) {
      const x = B.point(part,'A'+i,lib)[0];
      for (const y of [100,368]) text(node,x,y,i,11,'#525c63','middle');
    }
    for (const side of ['L','R']) for (const sign of ['+','-']) {
      const [x,y] = B.point(part,side+sign+'1',lib);
      const color = sign==='+'?'#bd443c':'#285cb7';
      const edge = y+(sign==='+'?-12:12);
      // Dashed paint denotes rail markings, never assumed continuity.
      line(node,37,edge,643,edge,color,2).setAttribute('stroke-dasharray','9 5');
      for (const xx of [20,660]) text(node,xx,y+5,sign==='+'?'+':'−',18,color,'middle');
      text(node,x-20,y+4,side,10,color,'middle');
    }
  }

  function component(node,p,name) {
    const [w,h] = B.size(p,lib);
    const def = lib.definitions[p.definition];
    box(node,0,0,w,h,'#233342',10,'#192430');
    box(node,1,1,w-2,57,def.routes?'#105c57':'#32495a',9);
    const src = DeckPages.previews[p.definition]?.image;
    if (src) {
      box(node,10,8,42,42,'#e8eff2',5);
      shape(node,'image',{href:src,x:10,y:8,width:42,height:42});
    }
    text(node,src?62:14,24,clip(p.label||name,src?23:29),14,'white');
    text(node,src?62:14,44,clip(p.id,src?25:32),12,'#b4d8e6');
    line(node,w/2,67,w/2,h-10,'#475761',1);
  }

  function bounds(data) {
    let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
    for (const p of data.circuit.instances) {
      const [x,y]=data.layout.positions[B.positionKey(p.id)], [w,h]=B.size(p,lib);
      l=Math.min(l,x); r=Math.max(r,x+w); t=Math.min(t,y); b=Math.max(b,y+h);
    }
    return {x:l-46,y:t-46,w:r-l+92,h:b-t+92};
  }

  // Leave each part on the same side as its terminal. Use a clear channel
  // between the cards when a lead has to wrap around the body of a part.
  function pathBetween([x,y],[u,v],sideA,sideB,i,boxes) {
    const d='M'+x+' '+y, bend=14+(i%6)*5;
    if (!sideA && !sideB) {
      return d+(Math.abs(u-x)>Math.abs(v-y)?
        ' C'+(x+(u-x)*.35)+' '+(y-bend)+' '+(u-(u-x)*.35)+' '+(v-bend)+' '+u+' '+v:
        ' C'+(x+bend)+' '+(y+(v-y)*.35)+' '+(u+bend)+' '+(v-(v-y)*.35)+' '+u+' '+v);
    }
    const a=x+sideA*bend, b=u+sideB*bend;
    const crossing=boxes.filter(box=>box.left<Math.max(a,b) && box.right>Math.min(a,b));
    const mid=(y+v)/2;
    const gap=10+(i%5)*4;
    const lanes=[mid,...crossing.flatMap(box=>[box.top-gap,box.bottom+gap])];
    const lane=lanes.filter(t=>crossing.every(box=>t<=box.top-7 || t>=box.bottom+7))
      .sort((l,r)=>Math.abs(l-mid)-Math.abs(r-mid))[0] ?? mid;
    // Use small rounded corners. Keep the actual endpoints on the contacts.
    const pts=[[x,y],[a,y],[a,lane],[b,lane],[b,v],[u,v]];
    let path=d;
    const toward=(p,q)=>p.map((n,k)=>n+Math.sign(q[k]-n)*Math.min(7,Math.abs(q[k]-n)/2)).join(' ');
    for (let j=1;j<pts.length-1;j++) {
      const p=pts[j];
      path+=' L'+toward(p,pts[j-1])+' Q'+p.join(' ')+' '+toward(p,pts[j+1]);
    }
    return path+' L'+u+' '+v;
  }

  function draw(svg,data,result,selection,name,mini=false) {
    const {layout,circuit} = data;
    const groups = new Map(), points = new Map(), lines = [], sides = new Map();
    const boxes = circuit.instances.filter(p=>!B.socket(p)).map(p=>{
      const [w,h]=B.size(p,lib);
      return {id:p.id,w,h};
    });
    function updatePaths() {
      for (const box of boxes) {
        const [x,y]=layout.positions[B.positionKey(box.id)];
        Object.assign(box,{left:x,right:x+box.w,top:y,bottom:y+box.h});
      }
      lines.forEach(fn=>fn());
    }
    const selected = selection.pin || selection.probe || result.links.find(l=>l.id===selection.link)?.a;
    const net = selected && result.index.get(B.key(selected));
    const hot = ref=>net!==undefined && result.index.get(B.key(ref))===net;
    const used = new Set(result.links.flatMap(l=>[l.a,l.b,l.through].filter(Boolean).map(B.key)));
    const main = document.createDocumentFragment();
    const bodies = shape(main,'g',{}), paths = shape(main,'g',{}), pins = shape(main,'g',{});
    const parts = [...circuit.instances].sort((a,b)=>Number(B.socket(b))-Number(B.socket(a)));
    for (const p of parts) {
      const xy = layout.positions[B.positionKey(p.id)];
      const body = shape(bodies,'g',{'data-part':p.id,class:'part-body'});
      const top = shape(pins,'g',{});
      groups.set(p.id,[body,top]);
      place(body,xy); place(top,xy);
      const [w,h] = B.size(p,lib);
      const board = B.socket(p);
      if (board) breadboard(body,p);
      else component(body,p,name(p.definition));
      const title = p.id+' · '+name(p.definition);
      if (!mini) shape(body,'title',{},title+' · Drag to move');
      if (selection.part===p.id) box(body,-3,-3,w+6,h+6,'none',12,'#edac00').setAttribute('stroke-width',4);
      for (const [no,pin] of Object.entries(lib.definitions[p.definition].contacts)) {
        const [x,y] = B.point(p,no,lib), ref = [p.id,no], key = B.key(ref);
        points.set(key,[x,y]);
        sides.set(key,board?0:x===0?-1:1);
        const label = pinText(no,pin);
        const focus = hot(ref), connected = used.has(key);
        if (mini) {
          shape(top,'circle',{cx:x,cy:y,r:board?4:5,fill:connected?'#efa817':board?'#737977':'#c6d6d8'});
          continue;
        }
        const g = shape(top,'g',{'data-end':key,class:'contact'});
        shape(g,'title',{},[p.id,label,pin.description,pin.note].filter(Boolean).join(' · '));
        if (!board) {
          text(g,x===0?13:w-13,y+4,clip(label,15),12,focus?'#ffdc60':'#f0f3f5',x===0?'start':'end');
          box(g,x===0?-10:w-124,y-11,134,22,'transparent');
        } else box(g,x-9,y-9,18,18,'transparent');
        const fill = focus?'#ffcf24':connected?'#12b8a4':board?'#3c454b':'#a2b3bf';
        const ring = shape(g,'circle',{class:'terminal',cx:x,cy:y,r:board?5:6.5,fill,
          stroke:focus?'#6a4900':board?'#b7bdbd':'#fff','stroke-width':1.5});
        if (selected && key===B.key(selected)) ring.setAttribute('r',8);
        if (board && !connected && !focus) box(g,x-2,y-2,4,4,'#141a21',1);
      }
    }
    function absolute([id,no]) {
      const xy = layout.positions[B.positionKey(id)], delta=points.get(B.key([id,no]));
      return [xy[0]+delta[0],xy[1]+delta[1]];
    }
    const highlighted=[];
    result.links.forEach((l,i)=>{
      const color = layout.colors[B.positionKey(l.id)] || B.colors[i%B.colors.length];
      const focus = selection.link===l.id || hot(l.a);
      const group = shape(paths,'g',{'data-link':l.id,class:'patch-wire'});
      if (focus) highlighted.push(group);
      else if (selected) group.setAttribute('opacity',.28);
      if (!mini) shape(group,'title',{},l.kind+' · '+B.key(l.a)+' ↔ '+B.key(l.b));
      const route = [l.a,l.through,l.b].filter(Boolean);
      for (let j=1;j<route.length;j++) {
        const a=route[j-1], b=route[j];
        const outline = shape(group,'path',{stroke:focus?'#ffcf24':'#fafafae0','stroke-width':focus?9:5.5});
        const stroke = shape(group,'path',{stroke:color,'stroke-width':focus?4.5:3.4});
        if (l.kind==='cable'||l.kind==='switch') stroke.setAttribute('stroke-dasharray','8 5');
        const hit = mini?null:shape(group,'path',{stroke:'transparent','stroke-width':11});
        lines.push(()=>{
          const start=absolute(a), end=absolute(b);
          const d = l.kind==='rail' ? 'M'+start.join(' ')+' L'+end.join(' ') :
            pathBetween(start,end,sides.get(B.key(a)),sides.get(B.key(b)),i,boxes);
          for (const path of [outline,stroke,hit]) path?.setAttribute('d',d);
        });
      }
    });
    paths.append(...highlighted);
    updatePaths();
    svg.replaceChildren(main);
    return id=>{
      for (const g of groups.get(id)) place(g,layout.positions[B.positionKey(id)]);
      updatePaths();
    };
  }
  return {draw,bounds,pinText};
})();
