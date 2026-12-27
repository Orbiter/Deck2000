'use strict';

// One live debugging session per worker. Only statement addresses emitted
// by the compiler can stop the VM. Inspections copy data, never evaluate
// expressions or call back into the guest.
function DeckFirmwareDebug(python) {
  let symbols,points,breaks=new Set(),target='entry',depth=0,stopped=false,skip=false;
  let executable,previous,location,reason='',count=0,wake,scope;
  function bind(image,read) {
    if (!image.points?.length) throw Error('Add an executable statement to debug this sketch.');
    points=new Map(image.points.map(p=>[p.pc,p]));
    executable=[...new Set(image.points.map(p=>p.line))];
    symbols=image.symbols;
    scope=read;
  }
  function breakpoints(lines) {
    if (python || !points || !Array.isArray(lines) || lines.length>128)
      throw Error('Use up to 128 executable Arduino lines.');
    const available=new Set(Array.from(points.values(),p=>p.line));
    for (const n of lines) if (!available.has(n)) throw Error('Line '+n+' has no executable statement.');
    breaks=new Set(lines);
  }
  function halt(why) {
    stopped=true;
    reason=why;
    target=null;
  }
  function before(pc,level) {
    if (skip) {skip=false;return false;}
    const p=points.get(pc);
    if (!p) return false;
    const same=previous && p.line===previous.line && level===previous.level && pc>previous.pc;
    // The initializer and first test of a for loop share the same token.
    if (same && p.col===previous.col) {previous={...p,level};return false;}
    previous=location={...p,level};
    count++;
    if (target==='entry') halt('Entry');
    else if (!same && breaks.has(p.line)) halt('Breakpoint');
    else if (target==='into' || target==='over' && level<=depth || target==='out' && level<depth) halt('Step');
    skip=stopped;
    return stopped;
  }
  function sleeping(us,duration) {
    count++;
    wake={us,duration};
    if (target) halt('Sleep');
  }
  function resume(action) {
    if (!['into','over','out','continue'].includes(action) || python && !['into','continue'].includes(action))
      throw Error('Unsupported debug command.');
    depth=location?.level||0;
    if (action==='out' && depth<2) throw Error('No calling function to return to.');
    target=action==='continue'?null:action;
    stopped=false;
    reason='';
  }
  function snapshot(paused) {
    const common={kind:python?'sleep':'source',count,reason:reason||(paused?'Pause':'Running')};
    if (python) return {...common,wake};
    const state={...common,point:location,breakpoints:[...breaks]};
    if (executable) {state.lines=executable;executable=null;}
    if (!paused || !scope) return state;
    const {frames,globals,locals}=scope();
    // Bound a snapshot independently of recursion depth, array sizes and
    // the number of declarations in a single 64 KiB sketch.
    let remaining=256;
    function values(owner,pc,data) {
      const result=[];
      if (!remaining) return result;
      for (const v of symbols) {
        if (v.owner!==owner || owner && (pc<v.start || pc>=v.end)) continue;
        const x=(v.shared?globals:data)[v.slot];
        if (x===undefined) continue;
        const value=Array.isArray(x)?x.slice(0,32):v.type==='cstring'?x.text.slice(x.index,x.index+80):x;
        result.push({name:v.name,type:v.type,value,length:Array.isArray(x)?x.length:undefined});
        if (!--remaining) break;
      }
      return result;
    }
    const calls=[];
    for (let i=frames.length-1;i>=0;i--) {
      const next=frames[i+1],at=next?next.caller:location,name=frames[i].name;
      calls.push({name,line:at?.line,values:values(name,at?.pc,next?next.locals:locals)});
    }
    const globalValues=values('',0,globals);
    return {...state,calls,globals:globalValues,limited:!remaining};
  }
  return {bind,breakpoints,before,sleeping,resume,snapshot,
    get paused(){return stopped;},get point(){return location;},restore(point){location=point;}};
}
