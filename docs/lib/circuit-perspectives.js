'use strict';

// Each perspective is a projection of the panel's accepted sample. Only the
// panel can start a worker, change the review cursor or clear a run.
function DeckCircuitPerspectives(workspace,host) {
  const {bench,tools,listen}=workspace;
  const byId=id=>document.getElementById(id), $=id=>byId('wb-'+id), sim=id=>byId('sim-'+id);
  const buttons=name=>[...bench.querySelectorAll('[data-'+name+']')];
  const views=buttons('view'),tabs=buttons('dock');
  const frames=DeckWorkbenchTools.timeline(),slider=$('time');
  const selection=DeckWorkbenchTools.selection(pickBody);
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
    if (!row.part) tools.hint('Mechanical part · '+id);
  }
  function highlight(row) {
    selection.select(row?.body?.id);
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
    slider.max=Math.max(0,end);
    slider.value=Math.max(0,index);
    slider.disabled=moving || end<1;
    $('prev').disabled=moving || index<=0;
    $('next').disabled=moving || index>=end;
    $('latest').disabled=!past;
    $('span').textContent=plan.problem?'Resolve the circuit checks to run.':!frame?'Run or step to capture frames.':
      (moving?'Pause to review · ':past?'Review '+frame.now+' ms · ':'')+frames.at(0).now+' – '+latest.now+' ms';
    slider.setAttribute('aria-valuetext',frame?sim('clock').textContent:'No frames');
    byId('simulate').inert=sim('rigid-controls').inert=past;
  }

  function available() {
    return {lab:!live.plan.problem,world:!live.plan.problem && !sim('environment').hidden,mechanics:!sim('rigid').hidden};
  }
  function show(options,tab,panels) {
    const model=!sim('preview').hidden || !byId('leg-stage').hidden;
    const view=model?options.view:'board';
    const open=!!options.instruments && !!panels[tab];
    lab.present(live,open && tab==='lab');
    const key=JSON.stringify([model,view,tab,open,panels]);
    if (key===shown) return;
    shown=key;
    $('scenes').hidden=!model;
    for (const button of views) button.setAttribute('aria-pressed',button.dataset.view===view);
    $('views').dataset.layout=view;
    $('model').hidden=view==='board';
    $('board').hidden=$('zoom').hidden=byId('board-tools').hidden=view==='model';
    $('dock').hidden=!open;
    $('center').toggleAttribute('data-lab',open && ['lab','measurements','twin','world','mechanics','electrical','tolerance','opt','debug'].includes(tab));
    $('instrument-toggle').hidden=!!host || !Object.values(panels).some(Boolean);
    $('instrument-toggle').setAttribute('aria-expanded',open);
    $('close').hidden=!!host;
    for (const b of tabs) {
      const id=b.dataset.dock;
      b.hidden=!panels[id];
      b.setAttribute('aria-pressed',id===tab);
      $(id).hidden=id!==tab || !open;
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
      project=DeckWorkbenchTools.project(live.plan,workspace.session.data.layout.simulation?.assembly);
      if (!host) focus(tools.selection);
    }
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
    highlight();
    live=project=base=lastProbe=shown=undefined;
    layout={};
    dock='lab';
    $('timeline').hidden=$('dock').hidden=true;
    byId('simulate').inert=sim('rigid-controls').inert=false;
  }
  return {connect,present,selection,measurements:host?.measurements,persistDuo:!!host,
    show,valid,available,focus,highlight,revealBoard,pick:pin=>lab.pick(pin),reset};
}
