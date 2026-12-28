'use strict';

// Each perspective is a projection of the panel's accepted sample. Only the
// panel can start a worker, change the review cursor or clear a run.
function DeckCircuitPerspectives(workspace,host) {
  const {bench,tools,listen}=workspace;
  const byId=id=>document.getElementById(id), $=id=>byId('wb-'+id), sim=id=>byId('sim-'+id);
  const buttons=name=>[...bench.querySelectorAll('[data-'+name+']')];
  const views=buttons('view'),tabs=buttons('dock');
  const frames=DeckWorkbenchTools.timeline(),slider=$('time');
  const transport=host?.surface?.transport;
  const selection=DeckWorkbenchTools.selection(pickBody);
  const model=DeckModelSession.drive(host?.surface?.session,pickBody);
  selection.surface=host?.surface;
  const body=$('body'),revision=$('revision'),stamp=$('frame');
  listen(body,'change',()=>pickBody(body.value));
  let sourceLabel;
  selection.sourceChanged=(assembly,state)=>{
    if (workspace.session?.data.layout.simulation?.assembly?.model!==assembly.model) return;
    const suffix={missing:'Source unavailable',conflict:'Check source',changed:'Update available'}[state];
    revision.textContent=[sourceLabel,suffix].filter(Boolean).join(' · ');
    host?.sourceChanged?.(assembly,state);
  };
  function installModel(settings) {
    const preset=DeckRobotConfigs.forMode(live.plan.mode)?.source;
    const assembly=settings?.assembly || {model:preset||live.plan.mode,name:DeckPages.entries[preset]?.name||'Mechanism'};
    model.install(assembly,project.bodies);
    const placeholder=new Option('Select a part…','');
    placeholder.disabled=true;
    body.replaceChildren(placeholder);
    for (const [id,row] of project.bodies)
      body.add(new Option(row.part && row.part.id!==id?id+' · '+row.part.id:id,id));
    const updated=assembly?.updated && new Date(assembly.updated);
    const saved=updated && Number.isFinite(updated.getTime());
    const source=saved?(host?.surface?.temporary?'Trial':settings.followModel?'Following':'Pinned')+' · '+updated.toLocaleString():
      host?.surface?.revision || 'Snapshot';
    revision.textContent=sourceLabel=source;
    revision.title=[assembly?.name,source,saved && updated.toISOString()].filter(Boolean).join(' · ');
  }
  let live,project,base,lab,shown,lastProbe;
  // Compact layouts keep the board available alongside the program editor.
  let layout={},dock='lab';
  const valid=id=>views.some(b=>b.dataset.view===id);
  function chooseView(view) {
    if (host) return host.preferences({view});
    layout.view=view;
    compact();
  }
  function revealBoard() {
    if ($('board').hidden) chooseView('split');
  }
  function pickBody(id) {
    const row=project?.bodies.get(id);
    if (!row) return;
    if (host) return host.choose(row);
    tools.selectPart(row.part?.id);
    highlight(row);
    const target=row.part && live.plan.traces?.find(t=>t.id.startsWith(row.part.id+'/'));
    if (target) workspace.panel.probe(target.id);
    if (!row.part) tools.hint('Mechanical part · '+id);
  }
  function highlight(row) {
    const id=row?.body?.id;
    model.select(id);
    body.value=id||'';
    selection.select(id);
  }
  function focus({part,probe,contact,pin}) {
    if (!project || host) return;
    highlight(project.devices.get(part||(probe||contact||pin)?.[0]));
  }

  function review(index) {
    if (index>=0 && index<frames.length) workspace.panel.review(frames.at(index));
  }
  listen(slider,'input',()=>review(+slider.value));
  listen($('prev'),'click',()=>review(+slider.value-1));
  listen($('next'),'click',()=>review(+slider.value+1));
  listen($('latest'),'click',()=>review(frames.length-1));
  function timeline() {
    const {frame,latest,active,plan}=live;
    // Never append the reviewed frame. An empty latest marks a reset, even
    // when the next run uses exactly the same plan and time stamps.
    frames.append(latest);
    const end=frames.length-1,index=frames.index(frame);
    const past=!!frame && frame!==latest,moving=active && !latest?.paused;
    $('timeline').hidden=!host && !frame;
    const max=Math.max(0,end),value=Math.max(0,index),label=sim('clock').textContent;
    const seek=moving || end<1?null:review;
    const hint=plan.problem?'Resolve the circuit checks to run.':!frame?'Run or step to capture frames.':
      (moving?'Pause to review · ':past?'Review '+frame.now+' ms · ':'')+frames.at(0).now+' – '+latest.now+' ms';
    const actions={
      prev:!moving && index>0?()=>review(index-1):null,
      next:!moving && index>=0 && index<end?()=>review(index+1):null,
      latest:past?()=>review(end):null
    };
    transport?.timeline({max,value,label,seek,hint,actions});
    slider.max=max;
    slider.value=value;
    slider.disabled=!seek;
    for (const [id,action] of Object.entries(actions)) $(id).disabled=!action;
    $('span').textContent=hint;
    slider.setAttribute('aria-valuetext',frame?label:'No frames');
    byId('simulate').inert=sim('rigid-controls').inert=past;
  }

  function available() {
    return {lab:!live.plan.problem,world:!live.plan.problem && !sim('environment').hidden,mechanics:!sim('rigid').hidden};
  }
  // A host can reserve a permanent pane beside the active instrument.
  // Its controls stay mounted and share the same sample and history.
  function show(options,tab,panels,pinned) {
    const model=!sim('preview').hidden || !byId('leg-stage').hidden;
    const view=model?options.view:'board';
    const open=!!options.instruments && !!panels[tab];
    lab.present(live,open && tab==='lab');
    const key=JSON.stringify([model,view,tab,open,panels,pinned]);
    if (key===shown) return;
    shown=key;
    $('scenes').hidden=!model;
    for (const button of views) button.setAttribute('aria-pressed',button.dataset.view===view);
    $('views').dataset.layout=view;
    $('model').hidden=view==='board';
    $('board').hidden=$('zoom').hidden=byId('board-tools').hidden=view==='model';
    $('dock').hidden=!open || tab===pinned;
    $('instrument-toggle').hidden=!!host || !Object.values(panels).some(Boolean);
    $('instrument-toggle').setAttribute('aria-expanded',open);
    $('close').hidden=!!host;
    for (const b of tabs) {
      const id=b.dataset.dock;
      b.hidden=!panels[id] || id===pinned;
      b.setAttribute('aria-pressed',id===tab);
      $(id).hidden=!open || id!==tab && id!==pinned;
    }
  }
  function compact() {
    if (!live) return;
    const panels=available();
    if (!panels[dock] && (panels.lab || panels.mechanics)) dock=panels.lab?'lab':'mechanics';
    show({view:layout.view||'split',instruments:layout.instruments},dock,panels);
  }
  function present(snapshot) {
    const rebuild=live?.plan!==snapshot.plan || base!==snapshot.plan.base;
    live=snapshot;
    if (rebuild) {
      base=live.plan.base;
      const settings=workspace.session.data.layout.simulation;
      project=DeckWorkbenchTools.project(live.plan,settings?.assembly);
      installModel(settings);
      if (!host) focus(tools.selection);
    }
    model.present(live.frame);
    const time=model.frame?sim('clock').textContent:'';
    if (stamp.textContent!==time) stamp.textContent=time;
    if (!host && live.probeId!==lastProbe && live.probeId)
      highlight(project.devices.get(DeckBoardContacts.ref(live.probeId)[0]));
    lastProbe=live.probeId;
    timeline();
    if (host) host.present(snapshot,project);
    else compact();
  }
  function connect() {
    lab=DeckLabView(workspace,revealBoard);
    for (const b of views) listen(b,'click',()=>chooseView(b.dataset.view));
    for (const b of tabs) listen(b,'click',()=>{
      if (host) return host.switchDock(b.dataset.dock);
      dock=b.dataset.dock;
      $(dock).parentElement.scrollTop=0;
      compact();
    });
    listen($('instrument-toggle'),'click',()=>{layout.instruments=$('dock').hidden;compact();});
    listen($('close'),'click',()=>{layout.instruments=false;compact();$('instrument-toggle').focus();});
  }
  function reset() {
    lab.reset();
    frames.append(null);
    selection.select();
    host?.surface?.restore();
    model.reset();
    live=project=base=lastProbe=shown=undefined;
    layout={};
    dock='lab';
    $('timeline').hidden=$('dock').hidden=true;
    byId('simulate').inert=sim('rigid-controls').inert=false;
  }
  return {connect,present,selection,model,transport,measurements:host?.measurements,persistDuo:!!host,
    show,valid,available,focus,highlight,revealBoard,pick:pin=>lab.pick(pin),measure:pin=>lab.measure(pin),reset};
}
