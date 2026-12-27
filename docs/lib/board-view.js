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
  const pinText = (no,pin)=>no+(no===pin.label?'':' · '+pin.label);

  function breadboard(node,part) {
    box(node,0,0,680,460,'#f9f8f2',16,'#a5a9ae');
    box(node,12,216,656,28,'#e1e3df',4,'#c4c7c5');
    for (const x of [36,644]) box(node,x-8,220,16,20,'#c6ccc9',4);
    for (const span of lib.definitions[B.board].conductors) {
      const [x,y] = B.point(part,span.at(-1),lib);
      box(node,x-8,y-9,16,98,'#e4e6e2',6).setAttribute('class','metal-clip');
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
      const edge = y+(sign==='+'?12:-12);
      // Dashed paint denotes rail markings, never assumed continuity.
      line(node,37,edge,643,edge,color,2).setAttribute('stroke-dasharray','9 5');
      for (const xx of [20,660]) text(node,xx,y+5,sign==='+'?'+':'−',18,color,'middle');
      text(node,x-20,y+4,side,10,color,'middle');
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
      if (Math.abs(p[along]-q[along])<44) continue;
      const board=boards.find(([a,b])=>Math.min(p[0],q[0])<a+660 && Math.max(p[0],q[0])>a+20 &&
        Math.min(p[1],q[1])<b+430 && Math.max(p[1],q[1])>b+30);
      if (!board) continue;
      const offset=p[axis]-board[axis];
      if (offset<40 || offset>(axis?425:645)) continue;
      const grid=axis===0?10:offset<95?5:offset>365?15:0;
      if (Math.abs(offset-grid-Math.round((offset-grid)/20)*20)>3) continue;
      const displaced=n=>{const out=[...n];out[axis]+=offset>(axis?230:340)?9:-9;return out;};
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
  // The host owns history and persistence. A drag is only a preview until
  // pointerup, and any redraw cancels it before replacing the SVG contents.
  const editors=new WeakMap();
  function editWires(svg,{apply,tap,disabled}) {
    const editor={start};
    editors.set(svg,editor);
    let hint,timer;
    function message(value,error=false) {
      if (!hint) {
        hint=document.createElement('div');
        hint.className='wire-hint';
        hint.setAttribute('role','status');
        svg.parentElement.append(hint);
      }
      clearTimeout(timer);
      hint.hidden=!value;
      hint.textContent=value;
      hint.toggleAttribute('data-error',error);
      if (error) timer=setTimeout(()=>{hint.hidden=true;},3000);
    }
    function start(event,{data,link,end,plug,tip,group,color,fixed}) {
      if (event.button!==0 || !event.isPrimary || editor.cancel) return;
      event.stopPropagation();
      svg.focus({preventScroll:true});
      const {pointerId,clientX,clientY}=event;
      // Even at fit-to-screen scale a one-hole move must exceed the tap threshold.
      const threshold=Math.min(4,plug.getBoundingClientRect().width*.4);
      const listeners=new AbortController(), options={signal:listeners.signal};
      let preview,outline,lead,ring,circuit,problem,previous;
      const cancel=()=>{
        listeners.abort();
        editor.cancel=null;
        if (svg.hasPointerCapture(pointerId)) svg.releasePointerCapture(pointerId);
        preview?.remove();
        group.removeAttribute('visibility');
        plug.removeAttribute('visibility');
        tip.removeAttribute('visibility');
        if (hint) message('');
      };
      function update(e) {
        if (!preview) {
          if (Math.hypot(e.clientX-clientX,e.clientY-clientY)<threshold) return;
          const reason=disabled?.();
          if (reason) {cancel();message(reason,true);return;}
          svg.onpointerleave?.();
          group.setAttribute('visibility','hidden');
          plug.setAttribute('visibility','hidden');
          tip.setAttribute('visibility','hidden');
          preview=shape(svg,'g',{'pointer-events':'none',fill:'none','stroke-linecap':'round'});
          outline=shape(preview,'path',{stroke:'#fafafae0','stroke-width':7});
          lead=shape(preview,'path',{stroke:color,'stroke-width':4});
          ring=shape(preview,'circle',{r:9,fill:'#fff9','stroke-width':3});
        }
        const point=svg.createSVGPoint(), rect=svg.getBoundingClientRect();
        point.x=e.clientX; point.y=e.clientY;
        const {x,y}=point.matrixTransform(svg.getScreenCTM().inverse());
        const inside=point.x>=rect.left && point.y>=rect.top && point.x<=rect.right && point.y<=rect.bottom;
        const target=inside && P.socketAt(data,[x,y]);
        const xy=target?P.absolute(data,target):[x,y];
        const d=wire(fixed(),xy,0,link.kind,[],[],[]);
        outline.setAttribute('d',d);
        lead.setAttribute('d',d);
        ring.setAttribute('cx',xy[0]);
        ring.setAttribute('cy',xy[1]);
        const key=target?B.key(target):'';
        if (previous===key) return;
        previous=key;
        circuit=problem=null;
        try {circuit=P.rewire(data,link.id,end,target);}
        catch (error) {problem=error.message;}
        if (problem) message(problem);
        else {
          const posts=P.connectedPosts(data,target).map(([id,no])=>{
            const part=data.circuit.instances.find(p=>p.id===id);
            return id+'/'+pinText(no,lib.definitions[part.definition].contacts[no]);
          });
          message([key,...posts].join(' · '));
        }
        hint.toggleAttribute('data-low',point.y-rect.top<60);
        ring.setAttribute('stroke',problem?'#c23933':'#00866c');
      }
      function finish(e) {
        if (e.pointerId!==pointerId) return;
        update(e);
        if (!editor.cancel) return;
        cancel();
        if (!preview) tap(link.id,B.key(link[end]));
        else if (problem) message(problem,true);
        else if (circuit!==data.circuit) {
          const reason=disabled?.();
          if (reason) message(reason,true);
          else apply(circuit);
        }
      }
      svg.setPointerCapture(pointerId);
      editor.cancel=cancel;
      svg.addEventListener('pointermove',e=>{if (e.pointerId===pointerId) update(e);},options);
      svg.addEventListener('pointerup',finish,options);
      for (const type of ['pointercancel','lostpointercapture'])
        svg.addEventListener(type,e=>{if (e.pointerId===pointerId) cancel();},options);
      window.addEventListener('blur',cancel,options);
      document.addEventListener('keydown',e=>{
        if (e.key==='Escape') {e.stopPropagation();e.preventDefault();cancel();}
      },{...options,capture:true});
    }
  }

  function draw(svg,data,result,selection,name,mini=false) {
    const editor=editors.get(svg);
    editor?.cancel?.();
    const {layout,circuit} = data;
    const groups=new Map(), points=new Map(), lines=[], nets=new Map();
    const selected=selection.pin || selection.probe || result.links.find(l=>l.id===selection.link)?.a;
    const net=selected && result.net(selected);
    const hot=ref=>net!==undefined && result.net(ref)===net;
    const main=document.createDocumentFragment();
    const bodies=shape(main,'g',{}), paths=shape(main,'g',{}), tips=shape(main,'g',{});
    const parts=[...circuit.instances].sort((a,b)=>Number(B.socket(b))-Number(B.socket(a)));
    const installed=new Map(P.seats(data).map(l=>[B.key(l.a),l]));
    const positions=new Map(parts.map(p=>[p.id,layout.positions[B.positionKey(p.id)]]));
    const partById=new Map(parts.map(p=>[p.id,p]));
    const position=(id,xy)=>{
      positions.set(id,xy);
      for (const g of groups.get(id)||[]) place(g,xy);
    };
    for (const p of parts) {
      const board=B.socket(p), attached=P.owner(data,p.id);
      const {art,w,h,pins,transform}=P.geometry(data,p);
      const root=shape(bodies,'g',attached?{display:'none'}:{});
      const body=shape(root,'g',{'data-part':p.id,class:'part-body',transform});
      const top=shape(root,'g',board?{}:{'data-grip':p.id});
      groups.set(p.id,[root]);
      position(p.id,positions.get(p.id));
      if (!mini) shape(body,'title',{},[p.label||name(p.definition),p.id,selection.readOnly?'Select to inspect':'Drag to move'].join(' · '));
      if (board) breadboard(body,p);
      else if (!attached) {
        box(body,0,0,art.w,art.h,'transparent');
        // Only static, generator-owned artwork is markup. All personal
        // labels, values and connection names are inserted as text.
        shape(body,'svg',{width:art.w,height:art.h,overflow:'hidden','pointer-events':'none'}).innerHTML=art.svg;
        if (p.definition==='resistor') {
          const value=p.parameters?.resistanceOhm;
          text(body,50,12,value?(value>=1000?value/1000+'k':value+'Ω'):'R',9,'#432d21','middle');
        }
      }
      if (selection.part===p.id) {
        const border=box(root,-3,-3,w+6,h+6,'none',7,'#edac00');
        border.setAttribute('stroke-width',3); border.setAttribute('pointer-events','none');
      }
      let extra=0;
      for (const [no,pin] of Object.entries(lib.definitions[p.definition].contacts)) {
        const ref=[p.id,no], key=B.key(ref);
        const focus=hot(ref),connected=result.connections(key).length>0,seat=installed.get(key);
        if (attached || !pins[no] && !connected) {
          if (!mini) shape(top,'g',{'data-end':key,display:'none'});
          continue;
        }
        // Unillustrated auxiliary sockets are identified by name, never
        // shown as a guessed physical position on the PCB.
        const [x,y]=pins[no]||[w+10,12+extra++*14];
        points.set(key,[x,y]);
        if (!pins[no]) text(top,x-7,y+3,no,9,'#788591','end');
        const fill=focus?'#ffcf24':seat?'#f4c655':connected?'#21bdac':board?'#3c454b':'#c3cfd5';
        if (mini) {
          shape(top,'circle',{cx:x,cy:y,r:board?4:3,fill});
          continue;
        }
        const g=shape(top,'g',{'data-end':key,class:'contact'});
        const label=[p.id,pinText(no,pin),seat && 'in '+B.key(seat.b),pin.description,pin.note];
        shape(g,'title',{},label.filter(Boolean).join(' · '));
        if (seat) g.setAttribute('data-seat',seat.id);
        const n=result.net(key);
        if (!nets.has(n)) nets.set(n,[]);
        nets.get(n).push(g);
        const radius=board?9:art.posts.includes(no)?8:5;
        box(g,x-radius,y-radius,radius*2,radius*2,'transparent');
        const ring=shape(g,'circle',{class:'terminal',cx:x,cy:y,r:board?5:seat?4.7:connected?4:3,
          fill,stroke:focus?'#6a4900':board?'#b7bdbd':seat?'#453310':'#273740','stroke-width':1.3});
        if (selected && key===B.key(selected)) ring.setAttribute('r',7);
        if (board && !connected && !focus) box(g,x-2,y-2,4,4,'#141a21',1);
        if (seat) box(g,x-1.9,y-1.9,3.8,3.8,'#fff0a2',.4,'#865c19');
      }
    }
    function absolute([id,no]) {
      const xy=positions.get(id), delta=points.get(B.key([id,no]));
      return [xy[0]+delta[0],xy[1]+delta[1]];
    }
    const outlines=parts.filter(p=>!B.socket(p) && !P.owner(data,p.id)).map(p=>({p,...P.geometry(data,p)}));
    function redraw() {
      const tracks=[];
      const boxes=outlines.map(({p,w,h})=>{
        const [left,top]=positions.get(p.id);
        return {left,top,right:left+w,bottom:top+h};
      });
      const boards=parts.filter(B.socket).map(p=>positions.get(p.id));
      lines.forEach(update=>update(boxes,tracks,boards));
    }
    const highlighted=[];
    result.links.forEach((l,i)=>{
      if (l.kind==='seat') return;
      const color=layout.colors[B.positionKey(l.id)] || B.colors[i%B.colors.length];
      const focus=selection.link===l.id || hot(l.a);
      const group=shape(paths,'g',{'data-link':l.id,class:'patch-wire',fill:'none','stroke-linecap':'round'});
      if (focus) highlighted.push(group);
      else if (selected) group.setAttribute('opacity',.28);
      if (!mini) shape(group,'title',{},l.kind+' · '+B.key(l.a)+' ↔ '+B.key(l.b));
      const outline=shape(group,'path',{stroke:focus?'#ffcf24':'#fafafae0','stroke-width':focus?9:6.5});
      const stroke=shape(group,'path',{stroke:color,'stroke-width':focus?5:4});
      if (l.kind==='rail'||l.kind==='switch') stroke.setAttribute('stroke-dasharray','4 4');
      const hit=mini?null:shape(group,'path',{stroke:'transparent','stroke-width':10});
      const ends=['a','b'].map(end=>{
        const ref=l[end];
        const tip=shape(tips,'circle',{r:4.7,fill:color,stroke:'#293440','stroke-width':1.4,'pointer-events':'none'});
        let plug;
        if (!mini && editor && P.movable(data,l,end)) {
          plug=shape(tips,'circle',{class:'wire-plug','data-plug':l.id,'data-plug-end':end,'data-socket':B.key(ref),r:9.5,fill:'transparent'});
          const other=l[end==='a'?'b':'a'];
          shape(plug,'title',{},'Drag to move '+B.key(ref)+' · Other end '+B.key(other));
          const fixed=()=>absolute(other);
          plug.onpointerdown=e=>editor.start(e,{data,link:l,end,plug,tip,group,color,fixed});
        }
        return ()=>{
          const [x,y]=absolute(ref);
          tip.setAttribute('cx',x);tip.setAttribute('cy',y);
          if (plug) {plug.setAttribute('cx',x);plug.setAttribute('cy',y);}
        };
      });
      lines.push((boxes,tracks,boards)=>{
        const d=wire(absolute(l.a),absolute(l.b),i,l.kind,boxes,tracks,boards);
        for (const path of [outline,stroke,hit]) path?.setAttribute('d',d);
        ends.forEach(update=>update());
      });
    });
    paths.append(...highlighted);
    redraw();
    svg.replaceChildren(main);
    if (!mini) {
      let hover;
      const highlight=n=>{
        if (n===hover) return;
        for (const node of nets.get(hover)||[]) node.removeAttribute('data-hover');
        hover=n;
        for (const node of nets.get(n)||[]) node.setAttribute('data-hover','true');
      };
      svg.onpointerover=e=>{
        const target=e.target.closest('[data-end],[data-socket]')?.dataset;
        highlight(result.net(target?.end || target?.socket));
      };
      svg.onpointerleave=()=>highlight();
    }
    return (id,hit)=>{
      const xy=hit.xy;
      const p=partById.get(id);
      if (B.socket(p)) {
        const [x,y]=positions.get(id);
        for (const owner of new Set(P.seats(data).filter(l=>l.b[0]===id).map(l=>l.a[0]))) {
          const [a,b]=positions.get(owner);
          position(owner,[a+xy[0]-x,b+xy[1]-y]);
        }
      }
      position(id,xy);
      groups.get(id)[0].setAttribute('data-drop',hit.error?'blocked':hit.targets?'ready':'free');
      redraw();
    };
  }
  return {draw,bounds,pinText,editWires};
})();
