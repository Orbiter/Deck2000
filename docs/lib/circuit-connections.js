'use strict';

// Physical editing rules. The resolver owns electrical nets and diagnostics.
// Build occupancy from the current revision, including provisional edits.
// Only the immutable catalog's clip membership can be reused across edits.
const DeckCircuitConnections=(()=>{
  const {key,linkActive:active,exclusive,linkContact,checkTerminals}=typeof module==='undefined'?DeckCircuit:require('./circuit.js');
  const {geometry,isBoard}=typeof module==='undefined'?DeckBoardGeometry:require('./board-geometry.js');
  const part=(d,id)=>d.circuit.instances.find(p=>p.id===id);
  const boards=(d,lib)=>d.circuit.instances.filter(p=>isBoard(lib,p));
  const seats=(d,id)=>d.circuit.links.filter(l=>l.kind==='seat' && (!id || l.a[0]===id));
  const owner=(d,id)=>seats(d).find(l=>l.through?.[0]===id)?.a[0];
  const isLead=l=>l?.kind==='wire' || l?.kind==='jumper';
  const sharedState=(states,link)=>states.find(s=>active(link,s));
  const ends=l=>l.through?[l.a,l.b,l.through]:[l.a,l.b];
  const looseContacts=d=>new Set(d.circuit.links.filter(l=>l.kind!=='seat').flatMap(l=>ends(l).map(key)));
  function connectedPosts(d,lib,[id,no]) {
    const b=part(d,id);
    if (!isBoard(lib,b)) return [];
    const clip=geometry(lib,b).clip(no);
    return clip?seats(d).filter(l=>l.b[0]===id && clip.includes(l.b[1])).map(l=>l.a):[];
  }
  function contact(d,lib,ref) {
    const p=part(d,ref[0]);
    return linkContact(lib.definitions[p?.definition],ref);
  }
  function checkBoard(p,states) {
    const state=states.find(s=>p.disconnectedIn?.includes(s));
    if (state) throw Error('Board disconnected in '+state+'.');
  }

  // A socket is unavailable if an existing plug and the proposed one are
  // both present in ANY state. Report the first conflicting state by name.
  function occupancy(d,lib,states=d.circuit.states,ignore=[]) {
    const used=new Map();
    for (const link of d.circuit.links) {
      if (ignore.includes(link)) continue;
      const state=sharedState(states,link);
      if (!state) continue;
      for (const ref of ends(link)) {
        const id=key(ref);
        if (!used.has(id) && exclusive(link.kind,contact(d,lib,ref).role)) used.set(id,{ref,state});
      }
    }
    return used;
  }
  function available(d,lib,[id,no],layout,used) {
    const board=geometry(lib,part(d,id));
    return board.clip(no).map(n=>[id,n]).filter(r=>!used.has(key(r)) && !layout.covered(d,r))
      .sort((a,b)=>board.distance(a[1],no)-board.distance(b[1],no));
  }
  // An isolated strip for routing or automatic insertion has stricter
  // requirements than an individual hole. Reserve even inactive paths,
  // explicit open contacts, requirements and bus lines in every state.
  function freeClips(d,lib,layout) {
    const {links,open,requirements,buses}=d.circuit;
    const used=new Set(open.map(key));
    for (const link of [...links,...requirements]) for (const ref of ends(link)) used.add(key(ref));
    for (const bus of buses) for (const line of bus.lines)
      for (const pin of line.contacts) used.add(key(pin));
    const free=[];
    for (const p of boards(d,lib)) {
      if (p.disconnectedIn?.length) continue;
      for (const pins of lib.definitions[p.definition].conductors) {
        if (pins.some(no=>used.has(key([p.id,no])))) continue;
        const pair=[[p.id,pins[0]],[p.id,pins.at(-1)]];
        if (!layout || pair.every(ref=>!layout.covered(d,ref))) free.push(pair);
      }
    }
    return free;
  }
  // Fit the leads of one newly seated pin. State-specific leads may reuse
  // a hole. A permanent breakout jumper needs an unreserved strip and
  // must still pass the ordinary all-state connection checks.
  function seatLeads(d,lib,post,ref,layout,bridge) {
    const leads=[];
    for (const link of d.circuit.links) if (link.kind!=='seat') for (const end of ['a','b'])
      if (key(link[end])===key(post)) leads.push([link,end]);
    for (const [i,[link,end]] of leads.entries()) {
      const states=link.states||d.circuit.states;
      const used=occupancy(d,lib,states);
      const free=available(d,lib,ref,layout,used);
      if (!isLead(link) || !free.length) throw Error('No exposed socket for '+key(post)+'.');
      let target=free[0];
      if (free.length===1 && leads.slice(i+1).some(([other])=>sharedState(states,other))) {
        const spare=freeClips(d,lib,layout).find(([a])=>a[0]===ref[0] && available(d,lib,a,layout,used).length>=3);
        if (!spare) throw Error('No spare clip for '+key(post)+'.');
        ref=spare[0];
        bridge(target,ref,link);
        target=available(d,lib,ref,layout,occupancy(d,lib,states))[0];
      }
      const next={...link,[end]:target};
      next.kind=[next.a,next.b].every(r=>isBoard(lib,part(d,r[0])))?'jumper':'wire';
      Object.assign(link,propose(d,lib,next,layout,link));
    }
  }
  function checkFootprint(d,lib,p,b,targets,covers,ignore) {
    checkBoard(b,d.circuit.states);
    if (p.disconnectedIn?.length) throw Error('An inserted part must be present in every state.');
    const taken=new Set(),holes=new Set();
    for (const [,no] of targets.values()) {
      const clip=geometry(lib,b).clip(no);
      if (!clip) throw Error('Choose a terminal socket.');
      if (taken.has(clip)) throw Error('Two pins would share one metal clip. Rotate or cross the center gap.');
      taken.add(clip);
      holes.add(no);
    }
    const used=occupancy(d,lib,d.circuit.states,[...ignore,...seats(d,p.id)]);
    for (const {ref} of used.values()) if (ref[0]===b.id && (covers(ref) || holes.has(ref[1])))
      throw Error('Blocked by '+key(ref)+'. Move the plug first.');
  }

  // Only an individual conductor has detachable ends. A mounted post is
  // part of a footprint, including any intermediate header it sits on.
  function movable(d,lib,link,end) {
    if (!isLead(link) || !['a','b'].includes(end)) return false;
    const ref=link[end],p=part(d,ref[0]),def=lib.definitions[p?.definition];
    const pin=def?.contacts[ref[1]];
    return !!pin && !def.isolated && pin.role!=='connector' &&
      (isBoard(lib,p) || !owner(d,p.id) && !seats(d,p.id).some(l=>l.a[1]===ref[1]));
  }

  function checkLeadTarget(d,lib,p,ref,states) {
    if (owner(d,p.id)) throw Error('This header is installed. Use an exposed socket on its clip.');
    const board=isBoard(lib,p);
    // Choosing an exposed hole beside an inserted reserved pin would
    // otherwise bypass the same restriction on the component itself.
    for (const pin of board?connectedPosts(d,lib,ref):[ref]) {
      const {role}=contact(d,lib,pin);
      if (role==='reserved' || role==='nc') throw Error('Leave '+key(pin)+' disconnected.');
    }
    if (!board) {
      const absent=states.find(s=>p.disconnectedIn?.includes(s));
      if (absent) throw Error(p.id+' is disconnected in '+absent+'.');
    }
  }

  // Both new leads and endpoint changes pass through this operation. Only
  // a new lead selected through an installed pin may pick a neighboring hole.
  function propose(d,lib,link,layout,previous) {
    const {circuit}=d,states=link.states||circuit.states;
    for (const s of states) if (!circuit.states.includes(s)) throw Error('Unknown state '+s);
    const used=occupancy(d,lib,states,previous?[previous]:[]);
    function lead(ref) {
      if (!layout || previous || link.kind==='rail') return ref;
      const seat=seats(d).find(l=>ends(l).some(r=>key(r)===key(ref)));
      if (!seat) return ref;
      const free=available(d,lib,seat.b,layout,used)[0];
      if (!free) throw Error('No exposed hole left at '+key(seat.b)+'. Move a plug or lift the part to use leads.');
      return free;
    }
    let a=lead(link.a), b=lead(link.b), kind=link.kind;
    if (key(link.a)===key(link.b)) throw Error('Choose a different contact.');
    const contacts=[contact(d,lib,a),contact(d,lib,b)];
    const roles=contacts.map(c=>c.role);
    if (kind==='auto') kind=roles.includes('connector')?'cable':roles.includes('socket')?'jumper':'wire';
    if (kind==='seat' && roles[0]==='socket') { [a,b]=[b,a];contacts.reverse(); }
    const next={...link,kind,a,b};
    const first=part(d,a[0]);
    if (a[0]===b[0] && isBoard(lib,first) && geometry(lib,first).clip(a[1])?.includes(b[1]))
      throw Error('Those holes already share a metal clip.');
    checkTerminals(next,contacts);
    for (const [i,ref] of [a,b].entries()) {
      const p=part(d,ref[0]);
      if (isLead(next) && (!previous || key(ref)!==key(i?previous.b:previous.a)))
        checkLeadTarget(d,lib,p,ref,states);
      if (isBoard(lib,p)) {
        checkBoard(p,states);
        if (layout && layout.covered(d,ref)) throw Error('That hole is under a component.');
      }
      const conflict=used.get(key(ref));
      if (conflict && exclusive(kind,contacts[i].role)) throw Error(key(ref)+' is occupied in '+conflict.state+'.');
    }
    if (circuit.links.some(l=>l!==previous && sharedState(states,l) &&
        [l.a,l.b].every(r=>key(r)===key(a)||key(r)===key(b)))) throw Error('These contacts are already linked.');
    return next;
  }
  function rewire(d,lib,id,end,target,layout) {
    const {circuit}=d,link=circuit.links.find(l=>l.id===id);
    if (!movable(d,lib,link,end)) throw Error('Choose a wire end or jumper plug.');
    const p=Array.isArray(target) && target.length===2 && target.every(v=>typeof v==='string') && part(d,target[0]);
    if (!p || !Object.hasOwn(lib.definitions[p.definition].contacts,target[1]))
      throw Error('Drop on a breadboard hole or a component terminal.');
    if (key(target)===key(link[end])) return circuit;
    const seat=seats(d,p.id).find(l=>l.a[1]===target[1]);
    if (seat) throw Error('Pin inserted at '+key(seat.b)+'. Choose a free hole on its clip or lift the part.');
    const next=propose(d,lib,{...link,[end]:[...target]},layout,link);
    return {...circuit,links:circuit.links.map(l=>l===link?next:l)};
  }
  return {geometry,isBoard,key,active,part,boards,seats,owner,ends,isLead,looseContacts,connectedPosts,
    freeClips,seatLeads,checkFootprint,movable,propose,rewire};
})();
if (typeof module!=='undefined') module.exports=DeckCircuitConnections;
