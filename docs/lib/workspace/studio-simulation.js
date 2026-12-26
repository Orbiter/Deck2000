'use strict';

// The IDE always executes the active editor buffer. Saving and assigning a
// file is a separate, explicit action. My Circuits only reads saved bytes.
function DeckStudioSimulation({vfs,active,editor,openFile,refreshTree,saveFile,showExplorer}) {
  const designer=DeckCircuitDesigner, store=DeckDesignStore.open(vfs,'circuits',designer.check);
  const el=id=>document.getElementById('studio-'+id);
  const studio=document.getElementById('code-studio'), bench=document.getElementById('bench');
  const svg=document.getElementById('circuit-board'), select=el('circuit');
  const examples=[...designer.examples.filter(e=>!e.fixture),{id:designer.example,label:'Motion sensor'}];
  const choices=new Map();
  let selected,link,assigned,guide,panel,version=0,compiled,busy=false,checking=false,annotated;
  function status(message,error=false) {
    el('build').textContent=message;
    el('build').toggleAttribute('data-error',error);
  }
  function report(message) {
    status(message,true);
    const matches=[...message.matchAll(/line (\d+)(?:, column (\d+))?/ig)];
    if (!matches.length || !active()?.session) return;
    const [,line,col]=matches.at(-1), column=Number(col||1)-1;
    annotated=active().session;
    annotated.setAnnotations([{row:Number(line)-1,column,text:message.split('\n').at(-1),type:'error'}]);
    editor().gotoLine(Number(line),column,true);
  }
  function clearError() {
    annotated?.clearAnnotations();
    annotated=null;
  }
  function view(show) {
    if (show) showExplorer(false);
    else panel?.hide();
    studio.toggleAttribute('data-bench',show);
    bench.hidden=!show;
    el('view').textContent=show?'Hide bench':'Show bench';
    el('view').setAttribute('aria-expanded',String(show));
    if (show && selected) panel.inspect(selected.data.circuit,selected.state,selected.data.layout.simulation);
    editor()?.resize(true);
  }
  function controls() {
    const file=active();
    const runnable=selected && file?.session && !file.binary && DeckSources.valid(file.path,selected.plan.mode);
    select.disabled=el('refresh').disabled=busy;
    el('program').disabled=busy || !select.value;
    el('guide').hidden=!guide;
    el('guide').disabled=busy || !guide;
    el('program').textContent=!selected?'Create copy':assigned?'Open program':'Copy program';
    el('view').disabled=busy || !selected;
    el('assign').disabled=busy || !runnable;
    for (const id of ['verify','compile','run']) el(id).disabled=busy || !runnable || checking;
  }
  function describe() {
    if (!selected) return status(guide?
      'Create copy uses the simulator program. Create with guide sketch uses the original Arduino example from the wiring guide.':
      'Create a personal circuit and its source file, or choose a saved circuit.');
    const {plan}=selected;
    const file=active(), name=plan.support.controller;
    const kind=plan.mode==='duo'?'MicroPython · DUO profile':plan.mode==='pico'?'MicroPython · Pico 2':
      plan.mode==='pi'?'MicroPython · simulated Pi GPIO':
      plan.routing.softwarePWM?'Arduino-ESP8266 subset · simulation only':plan.mode==='esp32'?'Arduino-ESP32 subset · simulation only':'Arduino subset · simulation only';
    const current=file?.session && DeckSources.valid(file.path,plan.mode);
    const action=current?(file.path===assigned?'Assigned file':'Unassigned file')+
      (file.dirty?' · Run uses this draft':' · Run uses the open tab'):'Open a '+DeckSources.extension(plan.mode)+' program';
    status(name+' · '+kind+' · '+action+(assigned && file?.path!==assigned?' · Assigned to '+assigned:''));
  }
  function changed() {
    version++;
    checking=false;
    compiled=null;
    clearError();
    if (panel && selected) panel.invalidate();
    if (!busy) {controls();describe();}
  }
  async function build(action='Run') {
    const file=active(), target=selected;
    if (!target || !file?.session || file.binary) throw Error('Open an editable controller program.');
    const token=++version;
    const source=file.session.getValue().replace(/\r\n?/g,'\n'), path=file.path;
    clearError();
    checking=true;
    controls();
    status('Checking '+file.name+'…');
    try {
      const current=await store.read(target.data.id);
      if (JSON.stringify(DeckPlacement.prepare(current.data).circuit)!==JSON.stringify(target.data.circuit) ||
          JSON.stringify(current.data.layout.simulation)!==JSON.stringify(target.data.layout.simulation))
        throw Error('Circuit changed in My Circuits. Refresh the circuit list.');
      const image=compiled?.source===source && compiled.path===path ? compiled :
        await DeckSources.build(target.plan.mode,path,source);
      if (token!==version) throw Error('The active program changed.');
      if (action!=='Verify') compiled=image;
      const summary=target.plan.mode==='duo'?'MicroPython · DUO profile':target.plan.mode==='pico'?'MicroPython · Pico 2':
        target.plan.mode==='pi'?'MicroPython · simulated Pi GPIO':
        (target.plan.routing.softwarePWM?'Arduino-ESP8266':target.plan.mode==='esp32'?'Arduino-ESP32':'Arduino')+' subset · '+image.instructions.length+' simulation instructions';
      const result=action==='Verify'?'Verified':action==='Compile'?'Compiled for simulation':'Simulation program';
      status(result+' · '+file.name+(file.dirty?' (draft)':'')+' · '+summary+(path===assigned?'':' · Unassigned'));
      return image;
    } catch (error) {
      if (token===version) report(error.message);
      throw error;
    } finally {if (token===version) {checking=false;controls();}}
  }
  async function selectTarget() {
    changed();
    view(false);
    selected=choices.get(select.value);
    link=assigned=guide=null;
    if (!selected) {
      guide=await designer.guideSketch(select.value);
      return describe();
    }
    const {data,state,plan}=selected;
    const result=DeckCircuit.resolve(data.circuit,DeckCircuitCatalog,state);
    DeckBoardView.draw(svg,data,result,{},designer.title);
    const {x,y,w,h}=DeckBoardView.bounds(data);
    svg.setAttribute('viewBox',[x,y,w,h].join(' '));
    panel??=DeckSimulationPanel(svg,null,{build,error:report});
    panel.inspect(data.circuit,state,data.layout.simulation);
    link=DeckSources.open(vfs,data.id,plan);
    assigned=await link.read();
    await vfs.put('studio.circuit',select.value);
    describe();
  }
  async function refresh(id=select.value) {
    const {entries,errors}=await store.list();
    select.replaceChildren();
    choices.clear();
    const group=(name)=>{
      const node=document.createElement('optgroup');
      node.label=name;
      select.append(node);
      return node;
    };
    for (const [name,items] of designer.exampleGroups(examples)) {
      const templates=group('New · '+name);
      for (const {id,label} of items) templates.append(new Option('New · '+label,id));
    }
    const personal=group('My circuits');
    for (const entry of entries) {
      const data=DeckPlacement.prepare(entry.data);
      for (const state of data.circuit.states) {
        const plan=DeckSimulation.plan(data.circuit,DeckCircuitCatalog,state,false,data.layout.simulation);
        if (plan.problem || !plan.controller) continue;
        const key=data.id+'/'+state;
        choices.set(key,{data,state,plan});
        personal.append(new Option(data.name+(data.circuit.states.length>1?' · '+state:''),key));
      }
    }
    if (!choices.size) personal.remove();
    select.value=choices.has(id)?id:[...choices.keys()].find(key=>key.startsWith(id+'/'))||
      examples.find(e=>e.id===id)?.id||examples.find(e=>e.id.endsWith('mb102_breadboard')).id;
    await selectTarget();
    if (errors.length) status('Some circuit files could not be opened. '+errors[0],true);
  }
  async function program(source) {
    if (!selected) {
      const pick=designer.sources().find(item=>item.id===select.value);
      const label=examples.find(e=>e.id===pick.id).label+(source?' · Guide sketch':'');
      const template=await designer.clone(pick);
      // Some Nano examples default to a dedicated prebuilt demonstration.
      // Guide sketches use the editable component runtime on every board.
      if (source) template.layout.simulation={...template.layout.simulation,components:true};
      const names=new Set([...choices.values()].map(item=>item.data.name));
      let name=label;
      for (let n=2;names.has(name);n++) name=label+' ('+n+')';
      const entry=await store.create(name,template);
      await refresh(entry.data.id);
      if (!selected) throw Error('No supported controller in the selected circuit.');
    }
    if (!assigned) assigned=await link.copy(source);
    await refreshTree();
    await openFile(assigned);
    if (active()?.path!==assigned) throw Error('Cannot open '+assigned+'. Refresh or assign another file.');
    describe();
    view(true);
  }
  async function assign() {
    const file=active();
    await saveFile(file);
    if (file!==active() || file.dirty || file.error || file.saving) throw Error('Save the current file successfully before assigning it.');
    const path=file.path, saved=await link.source(path);
    if (file!==active() || file.path!==path || file.dirty || file.session.getValue().replace(/\r\n?/g,'\n')!==saved)
      throw Error('The saved file differs from this tab. Reopen it before assigning.');
    assigned=await link.assign(path);
    await refreshTree();
    describe();
  }
  async function perform(task) {
    if (busy) return;
    busy=true;
    controls();
    try { await task(); }
    catch (e) {status(e.message,true);}
    finally {busy=false;controls();}
  }
  select.onchange=()=>perform(selectTarget);
  el('refresh').onclick=()=>perform(()=>refresh());
  el('program').onclick=()=>perform(program);
  el('guide').onclick=()=>perform(()=>program(guide));
  el('assign').onclick=()=>perform(assign);
  el('view').onclick=()=>view(bench.hidden);
  el('run').onclick=()=>{view(true);return panel.run();};
  for (const action of ['Verify','Compile'])
    el(action.toLowerCase()).onclick=()=>build(action).catch(()=>{ /* The editor already displays the diagnostic. */ });
  svg.onclick=e=>{
    const pin=e.target.closest('[data-end]')?.dataset.end;
    if (pin) panel.probe(pin);
  };
  perform(async()=>{
    await designer.loadSimulator();
    const previous=await vfs.get('studio.circuit').catch(()=>undefined);
    await refresh(typeof previous==='string'?previous:'');
  });
  return {changed,showFiles(){if (!bench.hidden) view(false);}};
}
