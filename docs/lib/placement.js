'use strict';

// Occupancy belongs to the circuit. Screen positions of plugged-in parts
// are derived from complete sets of seat links, never the other way round
// except during an explicit drop or placement operation.
const DeckPlacement=(()=>{
  const B=DeckBoard, C=B.connections, lib=DeckCircuitCatalog, K=B.positionKey;
  const {key,part,seats,owner}=C;
  const isBoard=p=>B.isBoard(lib,p);
  const boards=d=>C.boards(d,lib);
  const board=p=>B.geometry(lib,p);
  const movable=(d,link,end)=>C.movable(d,lib,link,end);
  const pos=(d,id)=>d.layout.positions[K(id)];
  const add=([x,y],[a,b])=>[x+a,y+b], sub=([x,y],[a,b])=>[x-a,y-b];
  const near=([x,y],[a,b])=>Math.abs(x-a)+Math.abs(y-b)<.001;
  const connectedPosts=(d,ref)=>C.connectedPosts(d,lib,ref);
  const cache=new Map();
  function geometry(d,p,angle) {
    if (isBoard(p)) return board(p);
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
  const absolute=(d,[id,no])=>add(pos(d,id),geometry(d,part(d,id)).pins[no]);
  function bodies(d,except) {
    return d.circuit.instances.filter(p=>p.id!==except && !isBoard(p) && pos(d,p.id) && !owner(d,p.id))
      .map(p=>({p,xy:pos(d,p.id),g:geometry(d,p)}));
  }
  const covers=(xy,g,point)=>overlaps(xy,g,point,{w:0,h:0},2);
  function covered(d,ref) {
    const point=absolute(d,ref);
    return bodies(d).some(({xy,g})=>covers(xy,g,point));
  }
  function fit(d,p,b,hole,turn,ignore=[]) {
    const g=geometry(d,p,turn);
    const grid=board(b);
    if (!g.posts.length || !grid.clip(hole)) throw Error('Choose a terminal socket on '+b.id+'.');
    const xy=sub(absolute(d,[b.id,hole]),g.pins[g.posts[0]]);
    const targets=new Map();
    for (const no of g.posts) {
      const offset=sub(add(xy,g.pins[no]),pos(d,b.id));
      const name=grid.terminalAt(offset);
      if (!name) throw Error('All pins must fit the terminal rows. Check the center gap.');
      targets.set(no,[b.id,name]);
    }
    for (const {p:other,xy:start,g:body} of bodies(d,p.id)) {
      if (overlaps(xy,g,start,body)) throw Error('Leave room for '+other.id+'.');
    }
    if (boards(d).some(other=>other!==b && overlaps(xy,g,pos(d,other.id),geometry(d,other))))
      throw Error('Keep each part on a single board.');
    C.checkFootprint(d,lib,p,b,targets,ref=>covers(xy,g,absolute(d,ref)),ignore);
    return {xy,g,targets};
  }
  const layout={covered};
  const connect=(d,a,b,opts)=>B.connect(d,lib,a,b,opts,layout);
  const rewire=(d,id,end,target)=>C.rewire(d,lib,id,end,target,layout);
  // The drawing and named picker both preview the exact same command.
  // The session revalidates it against the current revision when committed.
  function previewWire(d,id,end,target) {
    try {return {changed:rewire(d,id,end,target)!==d.circuit};}
    catch (error) {return {changed:false,error:error.message};}
  }
  const freeClips=d=>C.freeClips(d,lib,layout);
  function route(d,id,first) {
    if (first) return B.route(d,lib,id,first,layout);
    // An automatic route may take a new strip. An explicitly selected
    // strip above must still be free when the edit is committed.
    const spare=freeClips(d)[0];
    if (spare) return B.route(d,lib,id,spare[0],layout);
    return expand(d,trial=>{
      const next=freeClips(trial)[0];
      if (!next) return false;
      B.route(trial,lib,id,next[0],layout);
      return true;
    });
  }
  // Positions are in drawing coordinates. Include the rail holes, even
  // where continuity between them has not been established.
  function socketAt(d,xy) {
    for (const b of boards(d)) {
      const no=board(b).nearest(sub(xy,pos(d,b.id)));
      if (no) return [b.id,no];
    }
  }
  // An existing jumper stays in its socket when a part moves. Only loose
  // leads on a newly inserted part need to move to adjacent exposed holes.
  function insert(d,p,hit,direct=[]) {
    // A footprint can fit while a lead has nowhere to go. Undo only the
    // fields changed by seating, for both manual and automatic insertion.
    const links=d.circuit.links.map(l=>({...l}));
    const {positions,turns,colors}=d.layout;
    const before={positions:{...positions},turns:{...turns},colors:{...colors}};
    try {seatPart(d,p,hit,direct);}
    catch (error) {
      d.circuit.links=links;
      Object.assign(d.layout,before);
      throw error;
    }
  }
  function seatPart(d,p,{xy,g,targets},direct) {
    d.layout.positions[K(p.id)]=xy;
    d.layout.turns[K(p.id)]=g.turn;
    for (const [no,ref] of targets) {
      const seat=seats(d,p.id).find(l=>l.a[1]===no) || direct.find(l=>[l.a,l.b].some(r=>r[0]===p.id && r[1]===no));
      if (seat) Object.assign(seat,{kind:'seat',a:[p.id,no],b:ref});
      else B.connect(d,lib,[p.id,no],ref,{kind:'seat'});
    }
    for (const l of seats(d,p.id)) if (l.through) d.layout.positions[K(l.through[0])]=xy;
    const bridge=(a,b,link)=>connect(d,a,b,{color:d.layout.colors[K(link.id)]});
    for (const [no,ref] of targets) C.seatLeads(d,lib,[p.id,no],ref,layout,bridge);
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
    const middle=all[0].xy[1]+all[0].g.h/2;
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
  const nextBoardY=(d,b)=>pos(d,b.id)[1]+board(b).h+200;
  function arrange(d) {
    const parts=d.circuit.instances;
    d.layout.positions={};
    let y=0;
    for (const b of boards(d)) {
      d.layout.positions[K(b.id)]=[0,y];
      y=nextBoardY(d,b);
    }
    for (const p of parts) if (!isBoard(p)) align(d,p);
    const loose=parts.filter(p=>!isBoard(p) && !seats(d,p.id).length && !owner(d,p.id));
    const priority=p=>p.definition==='usb'?0:p.definition==='power'?2:1;
    for (const p of loose.sort((a,b)=>priority(a)-priority(b))) outside(d,p);
  }
  function exact(d,p) {
    // Older breadboard examples described an inserted lead as a short wire.
    const g=geometry(d,p);
    if (!g.posts.length) return false;
    const direct=d.circuit.links.filter(l=>[l.a,l.b].some(r=>r[0]===p.id));
    if (direct.length!==g.posts.length || direct.some(l=>l.states || !C.isLead(l))) return false;
    const map=new Map(direct.map(l=>l.a[0]===p.id?[l.a[1],l.b]:[l.b[1],l.a]));
    const anchor=map.get(g.posts[0]);
    if (!anchor || !isBoard(part(d,anchor[0]))) return false;
    let hit;
    try { hit=fit(d,p,part(d,anchor[0]),anchor[1],g.turn,direct); } catch { return false; }
    if (!g.posts.every(no=>map.has(no) && key(map.get(no))===key(hit.targets.get(no)))) return false;
    insert(d,p,hit,direct);
    return true;
  }
  function insertable(d,p) {
    return geometry(d,p).posts.length && !p.disconnectedIn?.length && !owner(d,p.id) && !seats(d,p.id).length;
  }
  function automatic(d,p) {
    const g=geometry(d,p);
    const free=new Set(B.freeClips(d,lib).map(([a])=>key(a)));
    for (const b of boards(d)) {
      if (b.disconnectedIn?.length) continue;
      const grid=board(b);
      const isolated=no=>free.has(key([b.id,grid.clip(no)[0]]));
      for (const hole of grid.candidates(g)) {
        if (!isolated(hole)) continue;
        let hit;
        try { hit=fit(d,p,b,hole); } catch { continue; }
        if (![...hit.targets.values()].every(([,no])=>isolated(no))) continue;
        try { insert(d,p,hit); return true; }
        catch { continue; }
      }
    }
    return false;
  }
  // Test actual footprints and usable lead sockets, not a component count.
  // Keep the smaller layout intact if extra columns cannot help (for
  // example, a wide module may cover the entire depth of a terminal bank).
  function canExpand(d,id=d.layout.autoBoard) {
    if (!id || boards(d).length!==1) return false;
    const b=part(d,id);
    return b?.definition===B.board && !b.disconnectedIn?.length;
  }
  function expand(d,attempt,id=d.layout.autoBoard) {
    if (!canExpand(d,id)) return false;
    const trial=structuredClone(d);
    resizeBoard(trial,id,'electronics_breadboard_830');
    if (!attempt(trial)) return false;
    validate(trial);
    d.circuit=trial.circuit;
    d.layout=trial.layout;
    return true;
  }
  function placeParts(d,parts,boardId) {
    const pending=[];
    let placed=0;
    for (const p of parts) {
      if (!insertable(d,p)) continue;
      if (automatic(d,p)) placed++;
      else pending.push(p.id);
    }
    if (pending.length) expand(d,trial=>{
      const before=placed;
      for (const id of pending) if (automatic(trial,part(trial,id))) placed++;
      return placed>before;
    },boardId);
    return placed;
  }
  // Keep power converters and motor drivers with their external harness.
  const external=new Set(['electronics_drv8833','electronics_tb6612fng','electronics_l9110s','electronics_d24v50f5','electronics_ina219']);
  const placeable=p=>!isBoard(p) && !external.has(p.definition);
  const canFitLoose=(d,id)=>canExpand(d,id) && d.circuit.instances.some(p=>placeable(p) && insertable(d,p));
  // Previously saved layouts may deliberately have loose components.
  // Retry those only on an explicit edit, preserving every existing net.
  function fitLoose(d,id) {
    if (!canFitLoose(d,id)) throw Error('Choose a board with loose parts.');
    const original=structuredClone(d.circuit),before=B.check(d,lib,DeckCircuit);
    const placed=placeParts(d,d.circuit.instances.filter(placeable),id);
    if (!placed) throw Error('No more parts fit on either board. Check pin spacing and access to the wired pins.');
    if (!equivalent(before,B.check(d,lib,DeckCircuit),original))
      throw Error('Fitting these parts would change the circuit.');
    return placed;
  }
  function equivalent(before,after,original) {
    const retain=new Set(original.instances.filter(p=>!isBoard(p)).map(p=>p.id));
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
    const loose=C.looseContacts(d);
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
    const parts=d.circuit.instances.filter(p=>!isBoard(p) && !seats(d,p.id).length && !owner(d,p.id));
    for (const p of parts) exact(d,p);
    placeParts(d,parts.filter(placeable));
    if (!seats(d).length) {
      // External controllers with no pluggable header still have signal
      // leads. Leave supplies, returns and cables on their original path.
      for (const l of [...d.circuit.links]) if (l.kind==='wire' && [l.a,l.b].some(([id,no])=>{
        const r=lib.definitions[part(d,id).definition].routes;
        return r && ['a','b','c','d','sda','scl','tx','rx'].some(k=>r[k]===no);
      }) && ![l.a,l.b].some(([id])=>isBoard(part(d,id)))) {
        route(d,l.id);
      }
    }
    arrange(d);
    if (!equivalent(B.check(original,lib,DeckCircuit),B.check(d,lib,DeckCircuit),original.circuit)) return initial;
    return d;
  }
  function addPart(d,definition,parameters) {
    const id=B.add(d,lib,definition,parameters), p=part(d,id);
    if (isBoard(p)) {
      // The wider board can reach under peripherals beside the board above.
      // Scan down for space without moving anything in the existing layout.
      const grid=board(p);
      let y=Math.max(...boards(d).filter(b=>b!==p).map(b=>nextBoardY(d,b)));
      for (const item of bodies(d).sort((a,b)=>a.xy[1]-b.xy[1])) {
        if (overlaps([0,y],grid,item.xy,item.g,18)) y=item.xy[1]+item.g.h+18;
      }
      d.layout.positions[K(id)]=[0,y];
    } else if (!placeParts(d,[p])) outside(d,p);
    return id;
  }
  function anchor(d,p) {
    const no=geometry(d,p).posts[0];
    return seats(d,p.id).find(l=>l.a[1]===no)?.b;
  }
  function preview(d,id,xy) {
    const p=part(d,id),g=geometry(d,p);
    if (isBoard(p)) return {xy};
    if (g.posts.length) for (const b of boards(d)) {
      const offset=sub(add(xy,g.pins[g.posts[0]]),pos(d,b.id));
      const hole=board(b).nearest(offset,true);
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
      if (isBoard(p)) for (const other of d.circuit.instances) align(d,other);
    }
  }
  // Keep the board instance, socket IDs and installed footprints. The
  // session validates the complete edit (including all states) before save.
  function resizeBoard(d,id,definition) {
    const p=part(d,id),next=lib.definitions[definition];
    if (!isBoard(p) || !next?.breadboard) throw Error('Choose a breadboard size.');
    if (p.definition===definition) return;
    const original=board(p),grid=board({definition});
    for (const link of d.circuit.links) for (const [component,no] of C.ends(link)) {
      if (component!==id) continue;
      if (!grid.pins[no]) throw Error('Move the connection at '+id+'/'+no+' before choosing a smaller board.');
      if (original.clip(no)?.join('/')!==grid.clip(no)?.join('/'))
        throw Error('The new board has a different terminal clip at '+no+'.');
    }
    if (d.circuit.pairing?.device===p.definition && id==='breadboard') {
      // The LED guides supply a board-specific caption. Fall back to the
      // new catalog title while keeping labels assigned by the user.
      if (p.label==='MB-102' || p.label==='830-point breadboard') delete p.label;
      d.circuit.pairing.device=definition;
    }
    if (d.layout.autoBoard===id) delete d.layout.autoBoard;
    p.definition=definition;
    for (const other of d.circuit.instances) if (anchor(d,other)?.[0]===id) align(d,other);
    // A longer board can extend under loose peripherals in a saved layout.
    // Relocate only the obstructing ones, never unplug a part or another board.
    for (const item of bodies(d)) {
      if (!anchor(d,item.p) && overlaps(pos(d,id),grid,item.xy,item.g)) outside(d,item.p);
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
    for (const k of removed) { B.remove(d,lib,k); delete d.layout.turns[K(k)]; }
    const settings=d.layout.simulation;
    for (const key of ['sources','loads']) if (Array.isArray(settings?.power?.[key]))
      settings.power[key]=settings.power[key].filter(row=>typeof row?.id==='string' && !removed.has(row.id.split('/')[0]));
    if (Array.isArray(settings?.drives)) settings.drives=settings.drives.filter(s=>!removed.has(s.id));
    if (Array.isArray(settings?.drivetrain?.motors)) settings.drivetrain.motors=
      settings.drivetrain.motors.filter(m=>!removed.has(m.key.split('/')[0]));
    if (Array.isArray(settings?.followers)) settings.followers=settings.followers.filter(
      s=>!removed.has(s.id) && !removed.has(s.servo) && !removed.has(s.motor?.split('/')[0]));
  }
  function validate(d) {
    if (d.layout.breadboard==null) return;
    if (d.layout.breadboard!==1 || !d.layout.turns || typeof d.layout.turns!=='object')
      throw Error('Invalid breadboard layout.');
    const loose=C.looseContacts(d);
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
        !isBoard(p) && bodies(d,p.id).some(o=>overlaps(xy,g,o.xy,o.g)))
        throw Error('Keep external components and boards separate.');
    }
  }
  function nudge(d,p,fine) {
    const at=anchor(d,p);
    return at?board(part(d,at[0])).pitch:fine?1:10;
  }
  return {isBoard,prepare,geometry,anchor,nudge,owner,connectedPosts,seats,size,add:addPart,connect,movable,rewire,previewWire,route,socketAt,absolute,arrange,move,mount,preview,rotate,lift,remove,resizeBoard,canExpand,canFitLoose,fitLoose,validate,freeClips,covered};
})();
