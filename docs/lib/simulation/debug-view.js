'use strict';

// The inspector owns presentation only. All execution and breakpoint
// decisions belong to the same worker as the board, instruments and clock.
function DeckDebugPanel(el,add,programs,begin,send,paired=false) {
  const part=id=>el('debug-'+id),panel=el('debug'),code=part('code');
  const watch=part('watch'),stack=part('frame'),line=part('line');
  let state,source=[],first=0,last=0,available=new Set(),rows=new Map(),paused=false,attached;
  function lineActions() {
    const n=Number(line.value),button=part('toggle');
    part('go').disabled=!Number.isInteger(n) || n<1 || n>source.length;
    button.disabled=!paused || !available.has(n);
    button.textContent=state?.breakpoints?.includes(n)?'Remove breakpoint':'Add breakpoint';
    button.title=available.has(n)?'Toggle the breakpoint on line '+n:'Choose a line with an executable statement.';
  }
  function show(n,follow=false) {
    if (!Number.isInteger(n) || n<1 || n>source.length) return;
    line.value=n;
    lineActions();
    if (follow && (paused || state?.fault)) programs.locate(n,n===state.point?.line?state.point.col:1);
    if (code.hidden) return;
    if (n<first || n>last) {
      // Keep the DOM bounded even for a long sketch. Go and Current line
      // center a fresh window without recompiling or moving the VM.
      first=Math.max(1,n-100);
      last=Math.min(source.length,first+219);
      first=Math.max(1,last-219);
      code.replaceChildren();
      rows.clear();
      for (let i=first;i<=last;i++) {
        const node=add(code,'div','debug-row');
        const b=add(node,'button','',i);
        b.disabled=!available.has(i);
        b.title=b.disabled?'No statement on this line':'Toggle breakpoint on line '+i;
        b.setAttribute('aria-label',b.title);
        b.onclick=()=>toggle(i);
        add(node,'span','',source[i-1]);
        rows.set(i,{node,b});
      }
    }
    const breaks=new Set(state.breakpoints);
    for (const [i,{node,b}] of rows) {
      node.dataset.current=String(i===state.point?.line);
      b.setAttribute('aria-pressed',String(breaks.has(i)));
      b.disabled=!paused || !available.has(i);
    }
    const current=rows.get(n).node;
    code.scrollTop=Math.max(0,current.offsetTop-code.clientHeight/2);
  }
  function toggle(n) {
    if (!paused || !available.has(n)) return;
    const next=new Set(state.breakpoints);
    if (!next.delete(n)) {
      if (next.size>=128) {part('breaks').textContent='Remove a breakpoint first. The limit is 128.';return;}
      next.add(n);
    }
    send('breakpoints',[...next].sort((a,b)=>a-b));
  }
  function values() {
    const table=part('values');
    table.replaceChildren();
    const names=new Set(watch.value.split(/[,\s]+/).filter(Boolean));
    const frame=state?.calls?.[+stack.value];
    const found=new Set();
    function list(scope,items) {
      for (const {name,type,value,length} of items||[]) {
        if (names.size && !names.has(name)) continue;
        found.add(name);
        const row=add(table,'tr');
        const text=Array.isArray(value)?'['+value.join(', ')+(length>value.length?', …':'')+']':
          type==='bool'?String(!!value):String(value);
        for (const label of [scope,name,type+(length?'['+length+']':''),text]) add(row,'td','',label);
      }
    }
    if (frame) list(frame.name,frame.values);
    list('Global',state?.globals);
    const missing=[...names].filter(name=>!found.has(name));
    part('note').textContent=state?.limited?'Showing up to 256 variables.':missing.length?
      'Out of scope or uninitialized · '+missing.join(', '):found.size?'':'No variables in scope yet.';
  }
  function draw(plan,frame,active,review,loading) {
    const profile=DeckCapabilities.firmware(plan.mode),d=frame?.debug;
    panel.hidden=!plan.controller || !profile || !!plan.routing.leg?.playback;
    if (panel.hidden) return;
    const running=active && !!d;
    const wasPaused=paused;
    paused=running && frame.paused && !review;
    const canRun=profile.python || profile.component || plan.program || programs.draft;
    const floating=plan.mode==='motion' && plan.routing.inputNet!==plan.routing.outputNet;
    part('start').hidden=running;
    part('start').disabled=active || review || loading || !canRun || floating;
    for (const id of ['resume','into','over','out','stop']) {
      const button=part(id);
      button.hidden=!running || profile.python && (id==='over'||id==='out');
      button.disabled=review || (id!=='resume' && id!=='stop' && !paused) ||
        id==='out' && !(d?.calls?.length>1);
    }
    part('resume').textContent=paused?'Continue':'Pause';
    part('into').textContent=profile.python?'Next sleep':'Step into';
    code.hidden=paired && !!programs.draft;
    part('help').textContent=profile.python?
      'MicroPython pauses at virtual sleep requests. Inspect the board and serial output between wake-ups. Python locals and source breakpoints are unavailable.':
      'While paused, click an executable line number or enter it in Line and choose Add breakpoint. Select a caller to inspect its variables. Separate watch names with commas.';
    part('inspector').hidden=!d?.point || !d.calls;
    if (!d) {
      if (state) {
        programs.draft?.breakpoints?.();
        programs.draft?.execution?.();
      }
      attached=null;
      state=null;
      first=last=0;
      available.clear();
      part('status').textContent=floating?'Restore the sensor signal to debug this sketch.':
        !canRun?'Open Program to debug the Arduino source for this bundled example.':
        'Debug sessions are temporary. Use a normal run to make a recording.';
      return;
    }
    const status=d.fault?'Fault':frame.done?'Stopped':review?'Review':d.reason;
    const time=n=>Number((n/1000).toFixed(6))+' ms';
    part('status').textContent=status+' · '+time(frame.now*1000)+' · '+d.count+
      (d.kind==='sleep'?' sleep requests':' statements')+(d.wake && !frame.done?
        ' · Last sleep '+time(d.wake.duration)+' · Wake at '+time(d.wake.us+d.wake.duration):'')+
      (d.fault?' · '+d.fault:'');
    if (d===state && wasPaused===paused && attached===programs.draft) return;
    // An acknowledgement changes the gutter, not the program counter.
    // Keep the selected line and stack frame when toggling a breakpoint.
    const samePoint=paused && wasPaused && state?.count===d.count && state.point?.line===d.point?.line &&
      attached===programs.draft && !d.lines;
    attached=programs.draft;
    programs.draft?.breakpoints?.(running?d.breakpoints:null,paused?toggle:null);
    programs.draft?.execution?.(paused || review || d.fault?d.point?.line:undefined);
    if (d.lines) {
      available=new Set(d.lines);
      source=(plan.program?.source??plan.routing.source??'').split('\n');
      line.max=source.length;
      first=last=0;
    }
    state=d;
    if (part('inspector').hidden) return;
    part('location').textContent=(d.calls[0]?.name||'Sketch')+' · Line '+d.point.line+', column '+d.point.col;
    part('breaks').textContent=d.breakpoints.length?'Breakpoints · '+d.breakpoints.join(', '):'No breakpoints';
    part('clear').disabled=!paused || !d.breakpoints.length;
    if (samePoint) {
      show(Number(line.value));
      return;
    }
    stack.replaceChildren();
    for (const [i,c] of d.calls.entries())
      add(stack,'option','',c.name+'()'+(c.line?' · '+c.line:'')).value=i;
    stack.value='0';
    show(d.point.line,true);
    values();
  }
  part('start').onclick=begin;
  part('resume').onclick=()=>send(paused?'resume':'pause');
  part('stop').onclick=()=>el('stop').click();
  for (const id of ['into','over','out']) part(id).onclick=()=>send('debugStep',id);
  part('current').onclick=()=>show(state.point.line,true);
  line.oninput=lineActions;
  part('toggle').onclick=()=>toggle(Number(line.value));
  part('go').onclick=()=>show(Number(line.value),true);
  part('clear').onclick=()=>send('breakpoints',[]);
  watch.oninput=values;
  stack.onchange=()=>{
    values();
    show(state.calls[+stack.value]?.line,true);
  };
  return {draw};
}
