'use strict';

// Project catalog millimeters into the same drawing units as component
// footprints. Coordinates are local to one board, independent of placement.
const DeckBoardGeometry=(()=>{
  const standardPitch=20,unitsPerMm=standardPitch/2.54;
  const cache=new WeakMap();
  const isBoard=(lib,p)=>!!lib.definitions[p?.definition]?.breadboard;
  const round=n=>Math.round(n*1e4)/1e4;
  function geometry(lib,p) {
    const def=lib.definitions[p?.definition];
    if (!def?.breadboard) throw Error('Expected a breadboard.');
    if (!cache.has(def)) cache.set(def,project(def));
    return cache.get(def);
  }
  function project({breadboard,contacts,conductors}) {
    const {pitchMm,rows,rails,leads}=breadboard;
    if (!(Number.isFinite(pitchMm) && pitchMm>0)) throw Error('Invalid breadboard pitch.');
    const pitch=round(pitchMm*unitsPerMm);
    const pins=Object.create(null),clips=new Map(),locations=new Map();
    const columns=new Map(),bands=new Map(),markings=new Map();
    const axes=[new Map(),new Map()];
    for (const rail of rails) markings.set(rail.id,{...rail,holes:[]});
    for (const span of conductors) {
      const group=Object.freeze(span.slice());
      for (const no of group) {
        if (group.length<2 || !Object.hasOwn(contacts,no) || clips.has(no)) throw Error('Invalid terminal clip at '+no);
        clips.set(no,group);
      }
    }
    // Looking down on the board, local +X points up and +Y points left.
    // Label margins are in pitches. Round the outside frame up to a pitch.
    let halfW=0,halfH=0;
    for (const [no,c] of Object.entries(contacts)) {
      const [x,y]=c.xyMm||[];
      if (c.role!=='socket' || !Number.isFinite(x) || !Number.isFinite(y) ||
          clips.has(no)===!!c.rail || c.rail && !markings.has(c.rail))
        throw Error('Invalid breadboard contact '+no);
      const u=round(-y*unitsPerMm),v=round(-x*unitsPerMm);
      pins[no]=[u,v];
      halfW=Math.max(halfW,Math.abs(u)+2.5*pitch);
      halfH=Math.max(halfH,Math.abs(v)+(c.rail?2:3)*pitch);
      if (c.rail) markings.get(c.rail).holes.push(no);
      else {
        if (!bands.has(v)) bands.set(v,[]);
        bands.get(v).push(no);
        if (!columns.has(u)) columns.set(u,[]);
        columns.get(u).push(no);
      }
    }
    const width=n=>round(Math.ceil(2*n/pitch-1e-6)*pitch);
    const w=width(halfW),h=width(halfH);
    const holes=Object.entries(pins);
    for (const [no,xy] of holes) {
      xy[0]=round(xy[0]+w/2);xy[1]=round(xy[1]+h/2);
      const key=xy.join(',');
      if (locations.has(key)) throw Error('Coincident sockets at '+no);
      locations.set(key,no);
      for (const [i,axis] of axes.entries()) {
        if (!axis.has(xy[i])) axis.set(xy[i],[]);
        axis.get(xy[i]).push(no);
      }
      Object.freeze(xy);
    }
    const byX=(a,b)=>pins[a][0]-pins[b][0];
    const byY=(a,b)=>pins[a][1]-pins[b][1];
    const lines=[...bands.values()].sort((a,b)=>byY(a[0],b[0])).map((ids,i)=>{
      ids.sort(byX);
      return {label:rows[i],y:pins[ids[0]][1],ids:Object.freeze(ids)};
    });
    const numbers=[...columns.values()].sort((a,b)=>byX(a[0],b[0])).map((ids,i)=>
      ({label:i+1,x:pins[ids[0]][0]}));
    if (!lines.length || rows.length!==lines.length || leads.length!==2 ||
        leads.some(no=>!clips.has(no)) || clips.get(leads[0])===clips.get(leads[1]))
      throw Error('Invalid breadboard labels or test leads.');
    const strips=conductors.map(ids=>{
      const sorted=ids.slice().sort(byY);
      const [x,y]=pins[sorted[0]],bottom=pins[sorted.at(-1)][1];
      if (sorted.some((no,i)=>pins[no][0]!==x || Math.abs(pins[no][1]-y-i*pitch)>.001))
        throw Error('Invalid terminal strip at '+ids[0]);
      return {x,y,bottom};
    });
    const gaps=[];
    for (let i=1;i<lines.length;i++) {
      const a=lines[i-1].y,b=lines[i].y;
      if (b-a>pitch*1.5) gaps.push({y:(a+b)/2,height:b-a-1.6*pitch});
    }
    const tracks=[...markings.values()].map(({holes,side,sign})=>{
      holes.sort(byX);
      const [x,y]=pins[holes[0]];
      if (holes.some(no=>pins[no][1]!==y)) throw Error('Misaligned rail '+side);
      return {x,y,right:pins[holes.at(-1)][0],side,sign};
    });
    // Exact footprint alignment is distinct from pointer snapping. Only
    // terminal sockets accept an inserted part. A wire may also use a rail.
    function terminalAt([x,y]) {
      const no=locations.get([round(x),round(y)].join(','));
      return clips.has(no)?no:undefined;
    }
    function nearest([x,y],terminal=false) {
      let best,limit=terminal?Infinity:(pitch*.55)**2;
      for (const [v,ids] of axes[1]) {
        const dy=Math.abs(v-y);
        if (dy>pitch*(terminal ? .5 : .55)) continue;
        for (const no of ids) {
          const dx=Math.abs(pins[no][0]-x);
          if (terminal && (!clips.has(no) || dx>pitch/2)) continue;
          const d=dx*dx+dy*dy;
          if (d<limit) {best=no;limit=d;}
        }
      }
      return best;
    }
    function distance(a,b) {
      return Math.hypot(pins[a][0]-pins[b][0],pins[a][1]-pins[b][1]);
    }
    // Prefer a footprint centered across the trench. For a single row,
    // start at the inner edge of the bank facing the component body.
    function* candidates(g) {
      const [x,y]=g.pins[g.posts[0]],span=g.pins[g.posts.at(-1)][1]-y;
      const center=h/2;
      const ideal=span?center-span/2:lines.filter(l=>y<g.h/2?l.y<center:l.y>=center)
        .sort((a,b)=>Math.abs(a.y-center)-Math.abs(b.y-center))[0]?.y??center;
      for (const {ids} of lines.slice().sort((a,b)=>Math.abs(a.y-ideal)-Math.abs(b.y-ideal))) {
        const first=Math.max(0,Math.round((x-pitch/2)/pitch)-1);
        for (let i=0;i<ids.length;i++) yield ids[(i+first)%ids.length];
      }
    }
    // Displace a long wire only where it would obscure real sockets.
    function channel(axis,offset,from,to) {
      if (to-from<2.2*pitch) return 0;
      for (const [n,ids] of axes[axis]) {
        if (Math.abs(n-offset)>pitch*.16) continue;
        if (ids.some(no=>pins[no][1-axis]>=from && pins[no][1-axis]<=to))
          return (offset>(axis?h:w)/2?1:-1)*pitch*.45;
      }
      return 0;
    }
    const readonly=list=>Object.freeze(list.map(item=>Object.freeze(item)));
    return Object.freeze({w,h,pitch,scale:pitch/standardPitch,pins:Object.freeze(pins),
      clip:no=>clips.get(no),lines:readonly(lines),numbers:readonly(numbers),strips:readonly(strips),
      gaps:readonly(gaps),tracks:readonly(tracks),count:holes.length,leads:Object.freeze(leads.slice()),
      terminalAt,nearest,distance,candidates,channel,posts:Object.freeze([]),transform:''});
  }
  return {isBoard,geometry,project,unitsPerMm};
})();
if (typeof module!=='undefined') module.exports=DeckBoardGeometry;
