'use strict';

// Occupancy belongs to the circuit. Screen positions of plugged-in parts
// are derived from complete sets of seat links, never the other way round
// except during an explicit drop or placement operation.
const DeckPlacement=(()=>{
  const B=DeckBoard, lib=DeckCircuitCatalog, K=B.positionKey, key=B.key;
  const pos=(d,id)=>d.layout.positions[K(id)];
  const part=(d,id)=>d.circuit.instances.find(p=>p.id===id);
  const boards=d=>d.circuit.instances.filter(B.socket);
  const seats=(d,id)=>d.circuit.links.filter(l=>l.kind==='seat' && (!id || l.a[0]===id));
  const owner=(d,id)=>seats(d).find(l=>l.through?.[0]===id)?.a[0];
  const add=([x,y],[a,b])=>[x+a,y+b], sub=([x,y],[a,b])=>[x-a,y-b];
  const near=([x,y],[a,b])=>Math.abs(x-a)+Math.abs(y-b)<.001;
  const board={definition:B.board};
  const sockets=Object.fromEntries(Object.keys(lib.definitions[B.board].contacts).map(k=>[k,B.point(board,k,lib)]));
  const clips=B.clipMap(lib), locations=new Map();
  for (const hole of clips.keys()) locations.set(sockets[hole].join(','),hole);
  function connectedPosts(d,[id,no]) {
    const clip=clips.get(no);
    return clip?seats(d).filter(l=>l.b[0]===id && clip.includes(l.b[1])).map(l=>l.a):[];
  }
  const cache=new Map();
  function geometry(d,p,angle) {
    if (B.socket(p)) return {w:680,h:460,pins:sockets,posts:[],transform:''};
    const art=DeckFootprints[p.definition], {w,h}=art;
    const turn=angle??d.layout.turns?.[K(p.id)]??art.turn;
    if (![0,1,2,3].includes(turn)) throw Error('Invalid rotation for '+p.id);
    const id=p.definition+':'+turn;
    if (cache.has(id)) return cache.get(id);
    const rotate=([x,y])=>[[x,y],[h-y,x],[w-x,h-y],[y,w-x]][turn];
    const pins=Object.fromEntries(Object.entries(art.pins).map(([k,v])=>[k,rotate(v)]));
    const posts=[...art.posts].sort((a,b)=>pins[a][1]-pins[b][1] || pins[a][0]-pins[b][0]);
    const g={art,turn,pins,posts,w:turn%2?h:w,h:turn%2?w:h,
      transform:['',`translate(${h} 0) rotate(90)`,`translate(${w} ${h}) rotate(180)`,`translate(0 ${w}) rotate(-90)`][turn]};
    cache.set(id,g);
    return g;
  }
  const size=(d,p)=>{const {w,h}=geometry(d,p);return [w,h];};
  const overlaps=([x,y],g,[a,b],other,gap=0)=>x<a+other.w+gap && a<x+g.w+gap && y<b+other.h+gap && b<y+g.h+gap;
  const absolute=(d,[id,hole])=>add(pos(d,id),sockets[hole]);
  function bodies(d,except) {
    return d.circuit.instances.filter(p=>p.id!==except && !B.socket(p) && pos(d,p.id) && !owner(d,p.id))
      .map(p=>({p,xy:pos(d,p.id),g:geometry(d,p)}));
  }
  const covers=(xy,g,point)=>overlaps(xy,g,point,{w:0,h:0},2);
  function covered(d,ref) {
    const point=absolute(d,ref);
    return bodies(d).some(({xy,g})=>covers(xy,g,point));
  }
  function fit(d,p,b,hole,turn,ignore=[]) {
    const g=geometry(d,p,turn);
    if (!g.posts.length || !clips.has(hole)) throw Error('Choose a terminal hole from A1 to J30.');
    const xy=sub(absolute(d,[b.id,hole]),g.pins[g.posts[0]]);
    const taken=new Set(), targets=new Map();
    for (const no of g.posts) {
      const offset=sub(add(xy,g.pins[no]),pos(d,b.id));
      const name=locations.get(offset.map(Math.round).join(','));
      if (!name || !near(offset,sockets[name])) throw Error('All pins must fit the terminal rows. Check the center gap.');
      const clip=clips.get(name);
      if (taken.has(clip)) throw Error('Two pins would share one metal clip. Rotate or cross the center gap.');
      taken.add(clip);
      targets.set(no,[b.id,name]);
    }
    for (const {p:other,xy:start,g:body} of bodies(d,p.id)) {
      if (overlaps(xy,g,start,body)) throw Error('Leave room for '+other.id+'.');
    }
    if (boards(d).some(other=>other!==b && overlaps(xy,g,pos(d,other.id),geometry(d,other))))
      throw Error('Keep each part on a single board.');
    for (const l of d.circuit.links) {
      if (l.kind==='rail' || l.kind==='seat' && l.a[0]===p.id || ignore.includes(l)) continue;
      for (const ref of [l.a,l.b]) if (ref[0]===b.id && covers(xy,g,absolute(d,ref)))
        throw Error('Blocked by '+key(ref)+'. Move the plug first.');
    }
    return {xy,g,targets};
  }
  function available(d,[id,no],used) {
    return clips.get(no).map(n=>[id,n]).filter(r=>!used.has(key(r)) && !covered(d,r))
      .sort((a,b)=>Math.abs(sockets[a[1]][1]-sockets[no][1])-Math.abs(sockets[b[1]][1]-sockets[no][1]));
  }
  const occupied=d=>new Set(d.circuit.links.filter(l=>l.kind!=='rail').flatMap(l=>[key(l.a),key(l.b)]));
  // Positions are in drawing coordinates. Include the rail holes, even
  // where continuity between them has not been established.
  const holes=Object.entries(sockets);
  function socketAt(d,[x,y]) {
    let best, distance=11*11;
    for (const board of boards(d)) {
      const [left,top]=pos(d,board.id);
      for (const [no,[dx,dy]] of holes) {
        const r=(x-left-dx)**2+(y-top-dy)**2;
        if (r<distance) {distance=r;best=[board.id,no];}
      }
    }
    return best;
  }
  function checkClip(d,a,b) {
    if (a[0]===b[0] && B.socket(part(d,a[0])) && clips.has(a[1]) && clips.get(a[1])===clips.get(b[1]))
      throw Error('Those holes already share a metal clip.');
  }
  function movable(d,link,end) {
    return ['wire','jumper'].includes(link?.kind) && ['a','b'].includes(end) &&
      part(d,link[end][0])?.definition===B.board;
  }
  // An endpoint edit keeps the other end, link ID, state mask and color.
  // Never redirect a drop to a neighboring hole as for a new lead on a post.
  function rewire(d,id,end,target) {
    const {circuit}=d, link=circuit.links.find(l=>l.id===id);
    if (!movable(d,link,end)) throw Error('Choose a wire end on a breadboard.');
    const board=target && part(d,target[0]);
    if (board?.definition!==B.board || !Object.hasOwn(sockets,target[1])) throw Error('Drop on a breadboard hole.');
    if (key(target)===key(link[end])) return circuit;
    const fixed=link[end==='a'?'b':'a'];
    if (key(target)===key(fixed)) throw Error('Choose a different contact.');
    checkClip(d,target,fixed);
    if (covered(d,target)) throw Error('That hole is under a component.');
    for (const state of circuit.states) {
      if (!B.active(link,state)) continue;
      if (board.disconnectedIn?.includes(state)) throw Error('Board disconnected in '+state+'.');
      if (circuit.links.some(l=>l!==link && l.kind!=='rail' && B.active(l,state) &&
          (key(l.a)===key(target) || key(l.b)===key(target))))
        throw Error(key(target)+' is occupied in '+state+'.');
    }
    return {...circuit,links:circuit.links.map(l=>l===link?{...l,[end]:[...target]}:l)};
  }
  function connect(d,a,b,opts) {
    const used=occupied(d);
    function lead(ref) {
      const seat=seats(d).find(l=>[l.a,l.b,l.through].some(end=>end && key(end)===key(ref)));
      if (seat) {
        const free=available(d,seat.b,used)[0];
        if (!free) throw Error('No exposed hole left at '+key(seat.b)+'. Move a plug or lift the part to use leads.');
        used.add(key(free));
        return free;
      }
      if (B.socket(part(d,ref[0])) && covered(d,ref)) throw Error('That hole is under a component.');
      return ref;
    }
    const from=lead(a),to=lead(b);
    checkClip(d,from,to);
    return B.connect(d,lib,from,to,opts);
  }
  // An existing jumper stays in its socket when a part moves. Only loose
  // leads on a newly inserted part need to move to adjacent exposed holes.
  function insert(d,p,{xy,g,targets},direct=[]) {
    const links=d.circuit.links;
    d.layout.positions[K(p.id)]=xy;
    d.layout.turns[K(p.id)]=g.turn;
    for (const [no,ref] of targets) {
      const seat=seats(d,p.id).find(l=>l.a[1]===no) || direct.find(l=>[l.a,l.b].some(r=>r[0]===p.id && r[1]===no));
      if (seat) Object.assign(seat,{kind:'seat',a:[p.id,no],b:ref});
      else B.connect(d,lib,[p.id,no],ref,{kind:'seat'});
    }
    for (const l of seats(d,p.id)) if (l.through) d.layout.positions[K(l.through[0])]=xy;
    const used=occupied(d);
    for (const [no,ref] of targets) {
      const attached=[];
      for (const l of links) if (l.kind!=='seat') for (const end of ['a','b'])
        if (l[end][0]===p.id && l[end][1]===no) attached.push([l,end]);
      if (!attached.length) continue;
      let free=available(d,ref,used);
      for (const [i,[l,end]] of attached.entries()) {
        if (!['wire','jumper'].includes(l.kind) || !free.length) throw Error('No exposed socket for '+p.id+'/'+no+'.');
        // Break out a busy post onto a spare, isolated five-hole clip.
        if (free.length===1 && i<attached.length-1) {
          const spare=freeClips(d).find(([a])=>a[0]===ref[0] && available(d,a,used).length>=3);
          if (!spare) throw Error('No spare clip for '+p.id+'/'+no+'.');
          const start=free.shift();
          free=available(d,spare[0],used);
          const next=free.shift();
          B.connect(d,lib,start,next,{color:d.layout.colors[K(l.id)]});
          used.add(key(start)); used.add(key(next));
        }
        l[end]=free.shift();
        used.add(key(l[end]));
        l.kind=[l.a,l.b].every(r=>B.socket(part(d,r[0])))?'jumper':'wire';
      }
    }
  }
  function freeClips(d) {
    return B.freeClips(d,lib).filter(pair=>pair.every(r=>!covered(d,r)));
  }
  function mount(d,id,boardId,hole,turn) {
    if (owner(d,id)) throw Error('Move the component attached to this header.');
    const p=part(d,id);
    insert(d,p,fit(d,p,part(d,boardId),hole,turn));
  }
  function align(d,p) {
    const links=seats(d,p.id);
    if (!links.length) return;
    const g=geometry(d,p);
    if (links.length!==g.posts.length) throw Error('Incomplete footprint for '+p.id);
    const anchor=links[0].b[0];
    const start=sub(absolute(d,links[0].b),g.pins[links[0].a[1]]);
    for (const l of links) {
      if (l.states || anchor!==l.b[0] || !g.posts.includes(l.a[1]) || !near(add(start,g.pins[l.a[1]]),absolute(d,l.b)))
        throw Error('Misaligned footprint for '+p.id);
    }
    d.layout.positions[K(p.id)]=start;
    for (const l of links) if (l.through) d.layout.positions[K(l.through[0])]=start;
  }
  function outside(d,p) {
    const g=geometry(d,p), other=bodies(d,p.id);
    const all=boards(d).filter(b=>b!==p).map(b=>({xy:pos(d,b.id),g:geometry(d,b)}));
    const left=Math.min(0,...all.map(b=>b.xy[0])),right=Math.max(0,...all.map(b=>b.xy[0]+b.g.w));
    const middle=pos(d,boards(d)[0].id)[1]+230;
    const leftSide=p.definition==='usb' || !!lib.definitions[p.definition].routes;
    const spread=d.circuit.instances.length>10;
    for (let i=0;;i++) {
      const row=spread?Math.floor(i/2):i, rightSide=(!spread || i%2===0)!==leftSide;
      const xy=[rightSide?right+40:left-g.w-40,middle-g.h/2+Math.ceil(row/2)*(row%2?25:-25)];
      if (![...other,...all].some(o=>overlaps(xy,g,o.xy,o.g,18))) {
        d.layout.positions[K(p.id)]=xy; return;
      }
    }
  }
  function arrange(d) {
    const parts=d.circuit.instances;
    d.layout.positions={};
    boards(d).forEach((p,i)=>{d.layout.positions[K(p.id)]=[0,i*660];});
    for (const p of parts) if (!B.socket(p)) align(d,p);
    const loose=parts.filter(p=>!B.socket(p) && !seats(d,p.id).length && !owner(d,p.id));
    const priority=p=>p.definition==='usb'?0:p.definition==='power'?2:1;
    for (const p of loose.sort((a,b)=>priority(a)-priority(b))) outside(d,p);
  }
  function exact(d,p) {
    // Older breadboard examples described an inserted lead as a short wire.
    const g=geometry(d,p);
    if (!g.posts.length) return false;
    const direct=d.circuit.links.filter(l=>[l.a,l.b].some(r=>r[0]===p.id));
    if (direct.length!==g.posts.length || direct.some(l=>l.states || !['wire','jumper'].includes(l.kind))) return false;
    const map=new Map(direct.map(l=>l.a[0]===p.id?[l.a[1],l.b]:[l.b[1],l.a]));
    const anchor=map.get(g.posts[0]);
    if (!anchor || !B.socket(part(d,anchor[0]))) return false;
    let hit;
    try { hit=fit(d,p,part(d,anchor[0]),anchor[1],g.turn,direct); } catch { return false; }
    if (!g.posts.every(no=>map.has(no) && key(map.get(no))===key(hit.targets.get(no)))) return false;
    insert(d,p,hit,direct);
    return true;
  }
  function automatic(d,p) {
    const g=geometry(d,p);
    if (!g.posts.length || p.disconnectedIn?.length || owner(d,p.id) || seats(d,p.id).length) return false;
    const free=new Set(B.freeClips(d,lib).map(([a])=>key(a)));
    const height=Math.round((g.pins[g.posts.at(-1)][1]-g.pins[g.posts[0]][1])/20);
    const start=height?Math.floor((11-height)/2):g.pins[g.posts[0]][1]<g.h/2?4:7;
    const rows=[...'JIHGF  EDCBA'].map((letter,i)=>({letter,dist:Math.abs(i-start)}))
      .filter(r=>r.letter!==' ').sort((a,b)=>a.dist-b.dist);
    for (const b of boards(d)) {
      if (b.disconnectedIn?.length) continue;
      const isolated=no=>free.has(key([b.id,clips.get(no)[0]]));
      const first=Math.max(1,Math.round((g.pins[g.posts[0]][0]-10)/20));
      for (const {letter} of rows) for (let n=0;n<30;n++) {
        const hole=letter+((n+first-1)%30+1);
        if (!isolated(hole)) continue;
        let hit;
        try { hit=fit(d,p,b,hole); } catch { continue; }
        if (![...hit.targets.values()].every(([,no])=>isolated(no))) continue;
        // A failed fan-out must never leave half a header installed.
        const before=structuredClone(d.circuit.links),colors={...d.layout.colors},xy=pos(d,p.id);
        try { insert(d,p,hit); return true; }
        catch {
          d.circuit.links=before;
          d.layout.colors=colors;
          d.layout.positions[K(p.id)]=xy;
          delete d.layout.turns[K(p.id)];
        }
      }
    }
    return false;
  }
  function equivalent(before,after,original) {
    const retain=new Set(original.instances.filter(p=>!B.socket(p)).map(p=>p.id));
    const refs=new Set(original.links.flatMap(l=>[key(l.a),key(l.b)]));
    return before.every((r,i)=>{
      const next=after[i],forward=new Map(),reverse=new Map();
      if (JSON.stringify(r.diagnostics)!==JSON.stringify(next.diagnostics)) return false;
      for (const [k,v] of r.index) {
        if (!retain.has(k.split('/')[0]) && !refs.has(k)) continue;
        const w=next.index.get(k);
        if (w===undefined || forward.has(v) && forward.get(v)!==w || reverse.has(w) && reverse.get(w)!==v) return false;
        forward.set(v,w); reverse.set(w,v);
      }
      return true;
    });
  }
  function prepare(original) {
    if (original.layout.breadboard===1) return original;
    const d=structuredClone(original);
    d.layout.breadboard=1;
    d.layout.turns={};
    const loose=new Set(d.circuit.links.filter(l=>l.kind!=='seat').flatMap(l=>[key(l.a),key(l.b)]));
    // An individually wired, partial or state-specific seat in an old
    // drawing is a loose lead. Preserve its circuit instead of fabricating
    // a full header. Installed headers on DUO are already specified.
    for (const p of d.circuit.instances) {
      const links=seats(d,p.id);
      if (!links.length) continue;
      if (!links.some(l=>loose.has(key(l.a)) || l.through && loose.has(key(l.through)))) {
        try { align(d,p); continue; } catch { /* Preserve individually placed pins as leads below. */ }
      }
      for (const l of links) B.loosen(d,l);
    }
    arrange(d);
    let changed=false;
    // Older drawings allowed overlapping bodies or a jumper underneath
    // an otherwise complete header. Keep those paths as explicit leads.
    for (const p of d.circuit.instances) {
      const at=anchor(d,p);
      if (!at) continue;
      try { fit(d,p,part(d,at[0]),at[1]); }
      catch {
        for (const l of seats(d,p.id)) B.loosen(d,l);
        changed=true;
      }
    }
    if (changed) arrange(d);
    const initial=structuredClone(d);
    const parts=d.circuit.instances.filter(p=>!B.socket(p) && !seats(d,p.id).length && !owner(d,p.id));
    for (const p of parts) exact(d,p);
    // Keep power converters and motor drivers with their external harness.
    const external=new Set(['electronics_drv8833','electronics_tb6612fng','electronics_l9110s','electronics_d24v50f5','electronics_ina219']);
    for (const p of parts) if (!external.has(p.definition)) automatic(d,p);
    if (!seats(d).length) {
      // External controllers with no pluggable header still have signal
      // leads. Leave supplies, returns and cables on their original path.
      for (const l of [...d.circuit.links]) if (l.kind==='wire' && [l.a,l.b].some(([id,no])=>{
        const r=lib.definitions[part(d,id).definition].routes;
        return r && ['a','b','c','d','sda','scl','tx','rx'].some(k=>r[k]===no);
      }) && ![l.a,l.b].some(([id])=>B.socket(part(d,id)))) {
        const spare=freeClips(d)[0];
        if (spare) B.route(d,lib,l.id,spare[0]);
      }
    }
    arrange(d);
    if (!equivalent(B.check(original,lib,DeckCircuit),B.check(d,lib,DeckCircuit),original.circuit)) return initial;
    return d;
  }
  function addPart(d,definition) {
    const id=B.add(d,lib,definition), p=part(d,id);
    if (B.socket(p)) {
      d.layout.positions[K(id)]=[0,Math.max(...boards(d).filter(b=>b!==p).map(b=>pos(d,b.id)[1]))+660];
    } else if (!automatic(d,p)) outside(d,p);
    return id;
  }
  function anchor(d,p) {
    const no=geometry(d,p).posts[0];
    return seats(d,p.id).find(l=>l.a[1]===no)?.b;
  }
  function preview(d,id,xy) {
    const p=part(d,id),g=geometry(d,p);
    if (B.socket(p)) return {xy};
    if (g.posts.length) for (const b of boards(d)) {
      const [x,y]=sub(add(xy,g.pins[g.posts[0]]),pos(d,b.id));
      const hole=locations.get([Math.round((x-10)/20)*20+10,Math.round(y/20)*20].join(','));
      if (hole) {
        try { return fit(d,p,b,hole); } catch(e) { return {xy,error:e.message}; }
      }
    }
    if (anchor(d,p)) return {xy,error:'Drop the pins on the terminal rows or use Lift to unplug the part.'};
    if (boards(d).some(b=>overlaps(xy,g,pos(d,b.id),geometry(d,b))))
      return {xy,error:g.posts.length?'Align the pins with the terminal rows.':'This part needs external leads.'};
    return {xy};
  }
  function move(d,id,xy) {
    const p=part(d,id);
    if (near(xy,pos(d,id))) return;
    if (owner(d,id)) throw Error('Move the attached component.');
    const hit=preview(d,id,xy);
    if (hit.error) throw Error(hit.error);
    if (hit.targets) insert(d,p,hit);
    else {
      d.layout.positions[K(id)]=xy;
      if (B.socket(p)) for (const other of d.circuit.instances) align(d,other);
    }
  }
  function rotate(d,id) {
    const p=part(d,id),g=geometry(d,p),at=anchor(d,p);
    const turn=(g.turn+(at?2:1))%4;
    if (at) mount(d,id,...at,turn);
    else d.layout.turns[K(id)]=turn;
  }
  function lift(d,id) {
    const links=seats(d,id);
    if (links.some(l=>l.through)) throw Error('Move the complete installed header using its anchor socket.');
    for (const l of links) B.eraseLink(d,l.id);
    outside(d,part(d,id));
  }
  function remove(d,id) {
    if (owner(d,id)) throw Error('Remove the attached component first.');
    if (seats(d).some(l=>l.b[0]===id)) throw Error('Move the mounted components first.');
    const headers=new Set(seats(d,id).map(l=>l.through?.[0]).filter(Boolean));
    const removed=new Set([id,...headers]);
    for (const k of removed) { B.remove(d,k); delete d.layout.turns[K(k)]; }
    const settings=d.layout.simulation;
    for (const key of ['sources','loads']) if (Array.isArray(settings?.power?.[key]))
      settings.power[key]=settings.power[key].filter(row=>typeof row?.id==='string' && !removed.has(row.id.split('/')[0]));
    if (Array.isArray(settings?.drives)) settings.drives=settings.drives.filter(s=>!removed.has(s.id));
    if (Array.isArray(settings?.drivetrain?.motors)) settings.drivetrain.motors=
      settings.drivetrain.motors.filter(m=>!removed.has(m.key.split('/')[0]));
    if (Array.isArray(settings?.followers)) settings.followers=settings.followers.filter(
      s=>!removed.has(s.id) && !removed.has(s.servo) && !removed.has(s.motor?.split('/')[0]));
    const model=settings?.assembly;
    if (Array.isArray(model?.bindings)) model.bindings=model.bindings.filter(b=>!removed.has(b.device));
  }
  function validate(d) {
    if (d.layout.breadboard==null) return;
    if (d.layout.breadboard!==1 || !d.layout.turns || typeof d.layout.turns!=='object')
      throw Error('Invalid breadboard layout.');
    const loose=new Set(d.circuit.links.filter(l=>l.kind!=='seat').flatMap(l=>[key(l.a),key(l.b)]));
    for (const l of seats(d)) if (loose.has(key(l.a)) || l.through && loose.has(key(l.through)))
      throw Error('Wire to an exposed socket beside '+key(l.a)+'.');
    for (const p of d.circuit.instances) {
      if (owner(d,p.id)) continue;
      const at=anchor(d,p),g=geometry(d,p),xy=pos(d,p.id);
      if (at) {
        const hit=fit(d,p,part(d,at[0]),at[1]);
        const links=seats(d,p.id);
        if (!near(xy,hit.xy) || links.length!==g.posts.length || links.some(l=>l.states || !hit.targets.has(l.a[1]) ||
          key(hit.targets.get(l.a[1]))!==key(l.b))) throw Error('Check the seating of '+p.id+'.');
      } else if (seats(d,p.id).length) throw Error('Incomplete seat for '+p.id+'.');
      else if (boards(d).some(b=>b!==p && overlaps(xy,g,pos(d,b.id),geometry(d,b))) ||
        !B.socket(p) && bodies(d,p.id).some(o=>overlaps(xy,g,o.xy,o.g)))
        throw Error('Keep external components and boards separate.');
    }
  }
  return {prepare,geometry,anchor,owner,connectedPosts,seats,size,add:addPart,connect,movable,rewire,socketAt,absolute,arrange,move,mount,preview,rotate,lift,remove,validate,freeClips,covered};
})();
