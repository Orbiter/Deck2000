'use strict';

// SVG projection of a circuit. No geometric overlap creates a connection.
const DeckBoardView = (() => {
  const B = DeckBoard, P = DeckPlacement, lib = DeckCircuitCatalog;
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
  const place = (node,[x,y])=>node.setAttribute('transform','translate('+x+' '+y+')');
  function breadboard(node,grid) {
    const {w,h,pitch,lines,numbers,strips,gaps,tracks}=grid;
    const u=grid.scale;
    box(node,0,0,w,h,'#f9f8f2',16*u,'#a5a9ae');
    for (const {y,height} of gaps) {
      box(node,12*u,y-height/2,w-24*u,height,'#e1e3df',4*u,'#c4c7c5');
      if (height>8*u) for (const x of [36*u,w-36*u])
        box(node,x-8*u,y-height/2+4*u,16*u,height-8*u,'#c6ccc9',4*u);
    }
    for (const {x,y,bottom} of strips)
      box(node,x-8*u,y-9*u,16*u,bottom-y+18*u,'#e4e6e2',6*u).setAttribute('class','metal-clip');
    for (const {label,y} of lines)
      for (const x of [22*u,w-22*u]) text(node,x,y+4*u,label,12*u,'#4e5e68','middle');
    for (const {label,x} of numbers)
      for (const y of [lines[0].y-pitch,lines.at(-1).y+28*u]) text(node,x,y,label,11*u,'#525c63','middle');
    const marked=new Set();
    for (const {side,sign,x,y,right} of tracks) {
      const positive=sign==='+',color=positive?'#bd443c':'#285cb7';
      const edge=y+(positive?12:-12)*u;
      // Separate markings for each segment. Paint never joins two sockets.
      line(node,x-7*u,edge,right+7*u,edge,color,2*u).setAttribute('stroke-dasharray','9 5');
      if (!marked.has(y)) for (const xx of [20*u,w-20*u]) text(node,xx,y+5*u,positive?'+':'−',18*u,color,'middle');
      marked.add(y);
      text(node,x-pitch,y+4*u,side,10*u,color,'middle');
    }
  }

  function bounds(data) {
    let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
    for (const p of data.circuit.instances) {
      if (P.owner(data,p.id)) continue;
      const [x,y]=data.layout.positions[B.positionKey(p.id)], [w,h]=P.size(data,p);
      l=Math.min(l,x); r=Math.max(r,x+w); t=Math.min(t,y); b=Math.max(b,y+h);
    }
    return {x:l-32,y:t-32,w:r-l+64,h:b-t+64};
  }

  // Try short horizontal and vertical channels around the actual board
  // outlines. A bend is cosmetic and never becomes another contact.
  function wire(start,end,i,kind,boxes,tracks,boards) {
    const [x,y]=start,[u,v]=end,first='M'+start.join(' ');
    if (kind==='rail') return first+' L'+end.join(' ');
    const gap=10+(i%4)*6;
    const xs=new Set([x,u,(x+u)/2]),ys=new Set([y,v,(y+v)/2]);
    for (const {left,right,top,bottom} of boxes) {
      xs.add(left-gap); xs.add(right+gap);
      ys.add(top-gap); ys.add(bottom+gap);
    }
    let best=Infinity,chosen=[];
    function candidate(points) {
      const corners=[start,...points,end].filter((p,j,list)=>!j || p[0]!==list[j-1][0] || p[1]!==list[j-1][1]);
      corners[corners.length-1]=end;
      let score=corners.length*13;
      for (let j=1;j<corners.length;j++) {
        const [a,b]=corners[j-1],[c,d]=corners[j];
        const left=Math.min(a,c),right=Math.max(a,c),top=Math.min(b,d),bottom=Math.max(b,d);
        score+=right-left+bottom-top;
        if (score>=best) return;
        for (const box of boxes) {
          if (left>box.right+3 || top>box.bottom+3 || right<box.left-3 || bottom<box.top-3) continue;
          const depth=Math.min(box.right,right)-Math.max(box.left,left)+Math.min(box.bottom,bottom)-Math.max(box.top,top);
          score+=12*Math.max(0,depth+4);
        }
        for (const [a,b,c,d] of tracks) {
          if (left===right && a===c && Math.abs(left-a)<5 && top<d && bottom>b ||
              top===bottom && b===d && Math.abs(top-b)<5 && left<c && right>a) score+=160;
        }
      }
      if (score<best) { best=score; chosen=corners; }
    }
    for (const a of xs) candidate([[a,y],[a,v]]);
    for (const b of ys) candidate([[x,b],[u,b]]);
    for (let j=1;j<chosen.length;j++) {
      const p=chosen[j],q=chosen[j-1];
      tracks.push([Math.min(p[0],q[0]),Math.min(p[1],q[1]),Math.max(p[0],q[0]),Math.max(p[1],q[1])]);
    }
    // Center long runs between the holes so users can still click sockets
    // under a jumper. The first and last points stay on the actual plugs.
    for (let j=chosen.length-1;j>0;j--) {
      const p=chosen[j],q=chosen[j-1];
      const axis=p[0]===q[0]?0:1,along=1-axis;
      const from=Math.min(p[along],q[along]),to=Math.max(p[along],q[along]);
      let shift=0;
      for (const {xy,grid} of boards) {
        shift=grid.channel(axis,p[axis]-xy[axis],from-xy[along],to-xy[along]);
        if (shift) break;
      }
      if (!shift) continue;
      const displaced=n=>{const out=[...n];out[axis]+=shift;return out;};
      chosen.splice(j-1,2,...(q===start?[q]:[]),displaced(q),displaced(p),...(p===end?[p]:[]));
    }
    let path=first;
    const toward=(p,q)=>p.map((n,k)=>n+Math.sign(q[k]-n)*Math.min(11,Math.abs(q[k]-n)/2)).join(' ');
    for (let j=1;j<chosen.length;j++) {
      const p=chosen[j],q=chosen[j-1];
      if (j<chosen.length-1) path+=' L'+toward(p,q)+' Q'+p.join(' ')+' '+toward(p,chosen[j+1]);
      else path+=' L'+p.join(' ');
    }
    return path;
  }
  // The temporary path is visual only. Keep the original SVG and live
  // simulation markers intact until the editing session accepts the move.
  function previewWire(svg,link,color,fixed,nodes) {
    for (const n of nodes) n.setAttribute('visibility','hidden');
    const preview=shape(svg,'g',{'pointer-events':'none',fill:'none','stroke-linecap':'round'});
    const outline=shape(preview,'path',{stroke:'#fafafae0','stroke-width':7});
    const lead=shape(preview,'path',{stroke:color,'stroke-width':4});
    const ring=shape(preview,'circle',{r:9,fill:'#fff9','stroke-width':3});
    return {
      move(xy,blocked,scale=1) {
        const d=wire(fixed,xy,0,link.kind,[],[],[]);
        outline.setAttribute('d',d);
        lead.setAttribute('d',d);
        ring.setAttribute('r',9*scale);
        ring.setAttribute('cx',xy[0]);
        ring.setAttribute('cy',xy[1]);
        ring.setAttribute('stroke',blocked?'#c23933':'#00866c');
      },
      remove() {
        preview.remove();
        for (const n of nodes) n.removeAttribute('visibility');
      }
    };
  }
  function thumbnail(svg,data,result,name) {
    const {x,y,w,h}=bounds(data);
    svg.setAttribute('viewBox',[x,y,w,h].join(' '));
    draw(svg,data,result,{},name,{mini:true});
  }
  function draw(svg,data,result,selection,name,{mini=false,wireEnds=false}={}) {
    const plugs=new Map(),handles=new Map(),pads=[],radii=new Map();
    const {layout,circuit} = data;
    const groups=new Map(), points=new Map(), lines=[], terminals=new Map(), wires=new Map();
    const contacts=DeckBoardContacts.forResult(result);
    const partsById=new Map();
    const main=document.createDocumentFragment();
    let generators;
    const bodies=shape(main,'g',{}), paths=shape(main,'g',{}), tips=shape(main,'g',{});
    // Keep the selected ring visible even under a later wire's shared tip.
    const plugLayer=wireEnds && !mini && shape(main,'g',{});
    const parts=[...circuit.instances].sort((a,b)=>Number(P.isBoard(b))-Number(P.isBoard(a)));
    const positions=new Map(parts.map(p=>[p.id,layout.positions[B.positionKey(p.id)]]));
    const partById=new Map(parts.map(p=>[p.id,p]));
    const grids=new Map(parts.filter(P.isBoard).map(p=>[p.id,P.geometry(data,p)]));
    const position=(id,xy)=>{
      positions.set(id,xy);
      for (const g of groups.get(id)||[]) place(g,xy);
    };
    for (const p of parts) {
      const board=P.isBoard(p), attached=P.owner(data,p.id);
      const geometry=P.geometry(data,p);
      const {art,w,h,pins,transform,scale=1}=geometry;
      const root=shape(bodies,'g',attached?{display:'none'}:{});
      const body=shape(root,'g',{'data-part':p.id,class:'part-body',transform});
      const top=shape(root,'g',board?{}:{'data-grip':p.id});
      groups.set(p.id,[root]);
      position(p.id,positions.get(p.id));
      let visual;
      if (lib.definitions[p.definition].generator) {
        generators??=B.generators(lib);
        visual=generators.preview(p.definition,p.parameters);
        if (visual) body.setAttribute('aria-label',p.id+' · '+visual.description);
      }
      if (!mini) shape(body,'title',{},[p.label||name(p.definition),p.id,visual?.description,
        selection.readOnly?'Select to inspect':'Drag in Select to move'].filter(Boolean).join(' · '));
      if (board) breadboard(body,geometry);
      else if (!attached) {
        box(body,0,0,art.w,art.h,'transparent');
        // Generator-owned artwork uses the original footprint and pin anchors.
        // Keep user text and electrical values out of the markup.
        shape(body,'svg',{width:art.w,height:art.h,overflow:'hidden','pointer-events':'none'}).innerHTML=visual?.svg??art.svg;
        if (visual?.caption) text(body,art.w/2,art.h/2+3,visual.caption,9,'#432d21','middle');
      }
      if (!mini) partsById.set(p.id,body);
      let extra=0;
      const localPads=[];
      for (const no of Object.keys(lib.definitions[p.definition].contacts)) {
        const ref=[p.id,no], key=B.key(ref);
        const contact=contacts.get(ref);
        const connected=board?contact.occupied:contact.direct.length>0;
        const seat=!board && contact.seat;
        if (attached || !pins[no] && !connected) {
          if (!mini) shape(top,'g',{'data-end':key,display:'none'});
          continue;
        }
        // Unillustrated auxiliary sockets are identified by name, never
        // shown as a guessed physical position on the PCB.
        const [x,y]=pins[no]||[w+10,12+extra++*14];
        points.set(key,[x,y]);
        if (!pins[no]) text(top,x-7,y+3,no,9,'#788591','end');
        const fill=seat?'#f4c655':connected?'#21bdac':board?'#3c454b':'#c3cfd5';
        if (mini) {
          shape(top,'circle',{cx:x,cy:y,r:board?4*scale:3,fill});
          continue;
        }
        const g=shape(top,'g',{'data-end':key,class:'contact'});
        g.setAttribute('role','img');
        g.setAttribute('aria-label',contacts.describe(key));
        if (seat) g.setAttribute('data-seat',seat.id);
        terminals.set(key,g);
        const radius=board?9*scale:art.posts.includes(no)?8:5;
        if (wireEnds && !board) localPads.push({ref,key,x,y,radius});
        box(g,x-radius,y-radius,radius*2,radius*2,'transparent');
        shape(g,'circle',{class:'terminal',cx:x,cy:y,r:board?5*scale:seat?4.7:connected?4:3,
          fill,stroke:board?'#b7bdbd':seat?'#453310':'#273740','stroke-width':1.3*scale});
        if (board && !connected) box(g,x-2*scale,y-2*scale,4*scale,4*scale,'#141a21',scale);
        if (seat) box(g,x-1.9,y-1.9,3.8,3.8,'#fff0a2',.4,'#865c19');
      }
      // Dense external headers need smaller handles. Compare only the
      // visible contacts on this component, including labelled auxiliaries.
      for (const pad of localPads) {
        let radius=8;
        for (const other of localPads) if (other!==pad)
          radius=Math.min(radius,Math.hypot(pad.x-other.x,pad.y-other.y)*.48);
        radii.set(pad.key,Math.max(3,radius));
        pads.push(pad);
      }
    }
    function absolute([id,no]) {
      const xy=positions.get(id), delta=points.get(B.key([id,no]));
      return [xy[0]+delta[0],xy[1]+delta[1]];
    }
    function wireTarget(xy) {
      let best,nearest=Infinity;
      for (const pad of pads) {
        const [x,y]=positions.get(pad.ref[0]);
        const distance=Math.hypot(x+pad.x-xy[0],y+pad.y-xy[1]);
        if (distance<=pad.radius && distance<nearest) {nearest=distance;best=pad.ref;}
      }
      const ref=best||P.socketAt(data,xy);
      if (ref) return {ref,xy:absolute(ref),scale:grids.get(ref[0])?.scale??1};
    }
    const outlines=parts.filter(p=>!P.isBoard(p) && !P.owner(data,p.id)).map(p=>({p,...P.geometry(data,p)}));
    function redraw() {
      const tracks=[];
      const boxes=outlines.map(({p,w,h})=>{
        const [left,top]=positions.get(p.id);
        return {left,top,right:left+w,bottom:top+h};
      });
      const boards=Array.from(grids,([id,grid])=>({xy:positions.get(id),grid}));
      lines.forEach(update=>update(boxes,tracks,boards));
    }
    result.links.forEach((l,i)=>{
      if (l.kind==='seat') return;
      const color=contacts.color(layout,l);
      const group=shape(paths,'g',{'data-link':l.id,class:'patch-wire',fill:'none','stroke-linecap':'round'});
      if (!mini) {
        group.setAttribute('role','img');
        group.setAttribute('aria-label',contacts.wireTitle(l));
        wires.set(l.id,group);
      }
      const outline=shape(group,'path',{stroke:'#fafafae0','stroke-width':6.5});
      const stroke=shape(group,'path',{stroke:color,'stroke-width':4});
      if (l.kind==='rail'||l.kind==='switch') stroke.setAttribute('stroke-dasharray','4 4');
      const hit=mini?null:shape(group,'path',{stroke:'transparent','stroke-width':10});
      const ends=['a','b'].map(end=>{
        const ref=l[end],scale=grids.get(ref[0])?.scale??1;
        const tip=l.kind!=='rail' && shape(tips,'circle',{r:4.7*scale,fill:color,stroke:'#293440','stroke-width':1.4*scale,'pointer-events':'none'});
        let plug;
        if (!mini && wireEnds && P.movable(data,l,end)) {
          const key=B.key(ref);
          plug=shape(plugLayer,'circle',{class:'wire-plug','data-plug':l.id,'data-plug-end':end,
            'data-contact':key,r:radii.get(key)??9.5*scale,fill:'transparent'});
          if (grids.has(ref[0])) plug.setAttribute('data-socket',key);
          const other=l[end==='a'?'b':'a'];
          plug.setAttribute('role','img');
          plug.setAttribute('aria-label',contacts.plugTitle(l,end));
          if (!handles.has(key)) handles.set(key,[]);
          const peers=handles.get(key);
          const handle={node:plug,link:l,end,peers,preview:()=>previewWire(svg,l,color,absolute(other),[group,plug,tip])};
          peers.push(handle);
          plugs.set(plug,handle);
        }
        return ()=>{
          const [x,y]=absolute(ref);
          if (tip) {tip.setAttribute('cx',x);tip.setAttribute('cy',y);}
          if (plug) {plug.setAttribute('cx',x);plug.setAttribute('cy',y);}
        };
      });
      lines.push((boxes,tracks,boards)=>{
        const d=wire(absolute(l.a),absolute(l.b),i,l.kind,boxes,tracks,boards);
        for (const path of [outline,stroke,hit]) path?.setAttribute('d',d);
        ends.forEach(update=>update());
      });
    });
    redraw();
    svg.replaceChildren(main);
    if (mini) return;
    // A simulated open contact changes continuity without moving a plug.
    // Highlight only the current resolved group. Cable ends are separate nets.
    let hovered,source,marked=[];
    function hover(key,active=result) {
      const n=key && active.net(key);
      if (source===active && n===hovered) return;
      for (const node of marked) node.removeAttribute('data-hover');
      source=active;
      hovered=n;
      const group=active.group(n);
      marked=group?[...group.pins.map(k=>terminals.get(k)),...group.wires.map(id=>wires.get(id))].filter(Boolean):[];
      for (const node of marked) node.setAttribute('data-hover','true');
    }
    // Change the selection without replacing SVG targets, hover state,
    // simulation overlays or the DOM target of a second click.
    let chosen=[],inspected=[],focused;
    const ring=shape(svg,'circle',{class:'inspect-ring','pointer-events':'none',fill:'none',display:'none'});
    function focusContact() {
      const xy=focused && location(focused);
      if (!xy) return ring.setAttribute('display','none');
      ring.removeAttribute('display');
      ring.setAttribute('cx',xy[0]);
      ring.setAttribute('cy',xy[1]);
      ring.setAttribute('r',8*(grids.get(focused[0])?.scale??1));
    }
    function select({part,link,end,pin,contact,probe}) {
      for (const n of chosen) n.removeAttribute('data-current');
      for (const n of inspected) n.removeAttribute('data-inspected');
      focused=contact;
      focusContact();
      inspected=contact?result.group(result.net(contact)).wires.map(id=>wires.get(id)).filter(Boolean):[];
      for (const n of inspected) n.setAttribute('data-inspected','');
      const target=pin||contact||probe;
      chosen=[partsById.get(part),wires.get(link),target && terminals.get(B.key(target))].filter(Boolean);
      if (link) for (const [node,handle] of plugs) if (handle.link.id===link) chosen.push(node);
      for (const n of chosen) n.setAttribute('data-current',end && plugs.get(n)?.end===end?'end':'');
    }
    select(selection);
    let markers=[];
    function mark(signals) {
      for (const [node] of markers) {
        delete node.dataset.signal;
        delete node.dataset.probed;
      }
      markers=[];
      if (!signals) return;
      function add(nodes,values) {
        for (const [key,net] of values) {
          const node=nodes.get(key);
          if (!node) continue;
          if (net===signals.focus) node.dataset.probed='true';
          markers.push([node,net]);
        }
      }
      add(terminals,signals.pins);
      add(wires,signals.wires);
    }
    function refresh(read) {
      for (const [node,net] of markers) {
        // Idle wiring retains its chosen color until there is an actual frame.
        if (!read) {delete node.dataset.signal;continue;}
        const signal=DeckBoardContacts.level(read(net));
        if (node.dataset.signal!==signal) node.dataset.signal=signal;
      }
    }
    const instruments=new Map();
    function probes(assignments) {
      for (const node of instruments.keys()) {
        node.removeAttribute('data-lab-pin');
        node.style.removeProperty('--probe');
      }
      instruments.clear();
      for (const {id,label,color} of assignments) {
        const node=terminals.get(id);
        if (!node) continue;
        if (!instruments.has(node)) {
          instruments.set(node,[]);
          node.style.setProperty('--probe',color);
        }
        const names=instruments.get(node);
        names.push(label);
        node.setAttribute('data-lab-pin',names.join(' '));
      }
    }
    function move(id,hit) {
      const xy=hit?.xy || layout.positions[B.positionKey(id)];
      const p=partById.get(id);
      if (P.isBoard(p)) {
        const [x,y]=positions.get(id);
        for (const owner of new Set(P.seats(data).filter(l=>l.b[0]===id).map(l=>l.a[0]))) {
          const [a,b]=positions.get(owner);
          position(owner,[a+xy[0]-x,b+xy[1]-y]);
        }
      }
      position(id,xy);
      const root=groups.get(id)[0];
      if (hit) root.setAttribute('data-drop',hit.error?'blocked':hit.targets?'ready':'free');
      else root.removeAttribute('data-drop');
      redraw();
      focusContact();
    }
    function location(ref) {
      const seat=contacts.get(ref).seat;
      const visible=seat?.through && B.key(seat.through)===B.key(ref)?seat.a:ref;
      if (points.has(B.key(visible))) return absolute(visible);
    }
    return {plugs,wireTarget,location,select,hover,move,mark,refresh,probes};
  }
  return {draw,thumbnail,bounds};
})();
