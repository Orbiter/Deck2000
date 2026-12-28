'use strict';

// One panel and one worker per circuit. The views below consume the panel's
// accepted frames, including replay. They never advance the experiment.
const DeckWorkbench=(()=>{
  const tools=DeckWorkbenchTools;
  let templates;
  const byId=id=>document.getElementById(id), $=id=>byId('wb-'+id), sim=id=>byId('sim-'+id);
  const buttons=group=>[...byId('bench').querySelectorAll('[data-'+group+']')];
  const params=new URLSearchParams(location.search);
  const circuitUrl=id=>'simulation.html?'+new URLSearchParams({circuit:id});
  function add(parent,tag,text) {
    const node=document.createElement(tag);
    if (text!=null) node.textContent=text;
    parent.append(node);
    return node;
  }
  function report(message='') {
    $('error').textContent=message;
    $('error').hidden=!message;
  }
  async function main(personal) {
    if (personal) {
      document.querySelector('main').classList.add('workbench');
      $('shell').hidden=false;
      $('title').setAttribute('aria-level','1');
    }
    if (typeof DeckCircuitCreation==='undefined')
      await DeckResources.script('lib/circuit-creation.js');
    templates=await DeckCircuitCreation.loadTemplates();
    if (!personal && params.has('template')) {
      DeckHeader.select('wiring');
      $('project').hidden=$('assembly').hidden=true;
      byId('circuit-done').href='wiring.html';
      byId('circuit-done').textContent='Wiring';
      $('save').textContent='Opening example…';
      try {
        const trial=await DeckCircuitCreation.trial(params.get('template'));
        await open(null,null,trial);
      } catch (error) {
        $('save').textContent='';
        report(error.message);
      }
      return;
    }
    const vfs=await window.vfsReady;
    const store=DeckDesignStore.open(vfs,'circuits',DeckCircuitSession.check);
    const {entries,errors}=await store.list();
    const id=personal||params.get('circuit');
    const entry=entries.find(e=>e.data.id===id);
    const list=$('project');
    list.replaceChildren(new Option('Choose a circuit…',''));
    for (const {data} of entries) list.add(new Option(data.name,data.id));
    list.disabled=!entries.length;
    list.value=entry?.data.id||'';
    list.onchange=()=>location.assign(list.value?circuitUrl(list.value):'simulation.html');
    if (errors.length) report('Unable to open '+errors.length+' saved circuit(s). Check My Circuits for details.');
    if (entry) {
      await templates.loadSimulator();
      if (entry.data.layout.simulation?.assembly) await templates.loadModels();
      await open(vfs,store,entry,!!personal);
      return;
    }
    $('start').hidden=false;
    if (id) report('This circuit is unavailable in this browser.');
    window.addEventListener('pageshow',event=>{if (event.persisted) location.reload();});
    $('intro').textContent=entries.length?'Open a personal circuit to inspect its wiring, firmware and simulation.':
      'Build a circuit in My Circuits or make a personal copy of an example below.';
    for (const {data} of entries) {
      const row=add($('projects'),'a');
      row.href=circuitUrl(data.id);
      add(row,'strong',data.name);
      add(row,'span',data.layout.simulation?.assembly?.name||data.circuit.instances.length+' components');
    }
    for (const {id,label,description} of templates.starters) {
      const button=add($('starters'),'button');
      add(button,'strong',label);
      add(button,'span',description);
      add(button,'b','Create and open →');
      button.onclick=async()=>{
        $('starters').inert=true;
        report();
        $('save').textContent='Creating circuit…';
        try {
          const created=await store.create(label,await templates.starter(id));
          location.assign(circuitUrl(created.data.id));
        } catch (error) {
          $('starters').inert=false;
          $('save').textContent='';
          report(error.message);
        }
      };
    }
  }

  // Bind the existing controls before distributing them between panes.
  // This keeps validation, inputs and all runtime state in the shared panel.
  function arrange() {
    const move=(slot,...ids)=>$(slot).append(...ids.map(sim));
    move('chart','observations');
    $('scope').append(sim('trace-out').closest('.sim-scope'),sim('path'));
    $('pin').prepend(sim('probe').closest('label'));
    $('source').append(byId('program-editor'));
    move('source','files','sketch');
    move('debug','debug');
    move('serial','console');
    move('power','power');
    move('study','study');
    move('tolerance','tolerance');
    move('opt','opt');
    move('electrical','electrical');
    move('runs','save','history');
    for (const id of ['observations','sketch','files','power','study','tolerance','opt','electrical','debug']) sim(id).open=true;
    byId('simulate').hidden=false;
  }

  // Give the model's existing inspector ownership of the physical setup.
  // Move the original controls before the workspace binds either tab group.
  // The simulator, circuit session and undo history still own all changes.
  function modelInstruments(openPanel) {
    const strip=byId('inspect-circuit').parentElement;
    const physical={world:'Environment',mechanics:'Mechanics'};
    for (const tab of buttons('dock')) {
      const id=tab.dataset.dock;
      if (!physical[id]) continue;
      tab.removeAttribute('data-dock');
      tab.setAttribute('data-side',id);
      tab.setAttribute('aria-controls','wb-'+id);
      tab.textContent=physical[id];
      strip.append(tab);
      $('panels').append($(id));
    }
    const sides=new Map(buttons('side').map(tab=>[tab.dataset.side,tab]));
    sides.get('controls').textContent='Settings';
    $('configure').textContent='Simulation settings';
    $('instruments').parentElement.hidden=true;
    // The circuit toolbar is hidden over the robot. Keep history reachable
    // when a load, starting scene or controller setting is changed there.
    $('state').before(byId('undo').parentElement);
    const measure=add($('pin'),'button','Measure on probe A');
    measure.type='button';
    measure.className='btn';
    measure.title='Open Lab with the selected contact on probe A';
    const setup=document.createElement('div');
    setup.className='model-setup';
    const help=add(setup,'p');
    const shortcuts=new Map();
    for (const [id,label] of [['power','Power'],['electrical','Electrical']]) {
      const link=add(setup,'button',label);
      link.type='button';
      link.className='btn';
      link.setAttribute('aria-controls','wb-'+id);
      link.onclick=()=>openPanel('analysis',id);
      shortcuts.set(id,link);
    }
    $('controls').prepend(setup);
    // The walking surface belongs beside the terrain editor. Keep the
    // controller's drive mode, gait and disturbances with its other inputs.
    const floor=document.createElement('div');
    floor.className='model-floor';
    const track=sim('track');
    track.querySelector('[value="custom"]').textContent='Custom scene · edit terrain';
    floor.append(track.parentElement,sim('track-hint'));
    sim('map').before(floor);
    const memory={lab:'lab',analysis:'signals'};
    const group=id=>['lab','measurements'].includes(id)?'lab':
      ['program','debug'].includes(id)?'program':'analysis';
    let active='inspect';
    function hide(node,value) {
      if (node.hidden!==value) node.hidden=value;
    }
    function update(workspace,available,stage,live) {
      const {plan,frame,latest,active:running}=live;
      const advice=frame && frame!==latest?'Return to Latest to change settings.':
        running?'Stop before changing the starting setup. Live inputs affect this run.':
        'Applying settings clears the run. Use Undo to restore the previous setup.';
      if (help.textContent!==advice) help.textContent=advice;
      for (const [id,link] of shortcuts) hide(link,!available[id]);
      hide(floor,!plan.routing?.duo || plan.routing.leg?.side!=='robot');
      for (const id of Object.keys(physical))
        hide(sides.get(id),!available[id] || !stage && !$('scenes').hidden);
      const side=workspace.side;
      if ((stage && ['components','wires'].includes(side)) || sides.get(side)?.hidden)
        workspace.showPanel('inspect',false);
      if (stage) active=workspace.side;
    }
    function panels(available,dock) {
      const key=group(dock);
      if (available[dock] && key in memory) memory[key]=dock;
      return Object.fromEntries(Object.entries(available).filter(([id])=>
        !(id in physical) && !['program','debug'].includes(id) &&
        !(available.program && id==='serial') && group(id)===key));
    }
    return {measure,update,panels,group,memory,get side(){return active;}};
  }

  async function open(vfs,store,entry,design=false,embedded) {
    const trial=store?null:entry;
    const wiringLayout={view:'board',side:null};
    const instruments=embedded && modelInstruments(openPanel);
    function openPanel(view,id) {
      instruments.memory[view]=id;
      return embedded.navigate(view);
    }
    let live,tree,selected,lastProbe,recovery,locked=false,recovered=false,channels=[],position,volts;
    const persistence=store?.session(entry);
    const workspace=DeckCircuitWorkspace.mount({
      title:templates.title,saveShortcut:!!persistence,disabled:()=>locked && 'Finish saving the program before editing.',
      onSelection({part}) {
        if (part) {
          const row=tree.devices.get(part);
          if (workspace.side==='components') select(row);
          else choose(row,false);
        }
      },
      onPanel(name){
        if (embedded && (name==='components' || name==='wires')) {
          if (layout.view==='model') layout.view=wiringLayout.view;
          layout.instruments=false;
        }
        layout.properties=true;
        show();
      },
      showInspector(ref) {
        if (ref) {
          select(tree.devices.get(ref[0]));
          updateValues();
        }
      },
      selectState:changeState,
      showProgram(open=true) {
        if (!open) return wiring();
        layout.instruments=true;
        switchDock('program');
      },
      showDebug(){
        layout.instruments=true;
        if (embedded) programTab='debug';
        switchDock(embedded?'program':'debug');
      },
      onProbe(pin) {
        select(tree.devices.get(DeckBoardContacts.ref(pin)[0]));
        if (!embedded || !layout.instruments) workspace.showPanel('inspect');
        updateValues();
      }
    });
    embedded?.mounted(workspace);
    const {bench,config}=workspace;
    const edits=workspace.open(entry.data,{
      state:embedded?embedded.state:params.get('state'),states:trial?.states,persistence,
      canEdit:()=>!locked,onError:e=>report(e.message),
      onChange(){report();inspect();}
    });
    const snapshot=()=>JSON.stringify([edits.data.circuit,edits.data.layout]);
    const original=trial && snapshot();
    const twin=trial?null:DeckTwinView(vfs,edits.data.id);
    const measurements=trial?null:DeckMeasurementView(()=>switchDock('study'),workspace.signal);
    const panel=workspace.simulation({trial,view:{present,measurements,choose,preferences,switchDock:selectDock,sourceChanged,surface:embedded?.surface}});
    const {perspectives}=workspace;
    if (instruments) instruments.measure.onclick=()=>{
      const pin=live.probeId;
      if (!pin || live.plan.problem) return;
      openPanel('lab','lab');
      perspectives.measure(pin);
    };
    if (trial) {
      await panel.programs.example($('keep'));
      if (workspace.signal.aborted) return;
      $('source-title').textContent=trial.title;
    }
    arrange();
    if (!embedded) document.title=edits.data.name+' · Circuit workspace | Deck2000';
    $('title').textContent=embedded && trial?.configuration?.label || edits.data.name;
    if (!embedded) $('title').classList.add('wb-heading-label');
    const back=byId('circuit-done'),guide=byId('source-guide');
    back.hidden=!!trial;
    const source=trial?.guide || templates.get(edits.data.source)?.guide;
    if (source) {
      guide.hidden=false;
      guide.href=embedded?embedded.url(source):source;
      if (!trial) {guide.target='_blank';guide.rel='noopener';}
    }
    // These are view switches, not links to another copy of this project.
    // Reuse the program action already bound to this execution panel.
    const sections={wiring:$('design'),program:sim('open-program'),lab:$('laboratory'),simulate:$('robot'),analysis:$('analysis')};
    let programLabel;
    if (embedded) {
      back.hidden=$('assembly').hidden=$('project').hidden=true;
      // Keep the program action with the other standalone buttons, outside
      // the transport. The model's persistent navigation owns these views.
      sections.wiring.before(sections.program);
      // Move, never clone, the editor and its file controls. Only the
      // companion instrument changes when switching Serial and Debug.
      $('stage').before($('program'));
      $('program').setAttribute('role','region');
      $('program').setAttribute('aria-label','Controller program and files');
      programLabel=add($('bar'),'span');
      programLabel.className='controller-source';
      programLabel.setAttribute('aria-label','Controller program');
    } else {
      sections.program.classList.remove('btn');
      (trial?guide:back).classList.remove('btn');
      const nav=DeckObjectNavigation.tabs([
        ...(trial?[['Wiring guide',guide]]:[]),
        ['Design',sections.wiring],['Program',sections.program],['Lab',sections.lab],
        ['Robot',sections.simulate],['Analysis',sections.analysis]
      ]);
      nav.setAttribute('aria-label','Circuit views');
      const main=document.querySelector('main');
      main.before(DeckObjectNavigation.bar({section:trial?'wiring':'user_circuits',
        id:trial?guide.pathname:edits.data.id,title:edits.data.name,nav,back:trial?undefined:back}));
    }
    if (persistence) {
      const copy=byId('copy-circuit'),download=byId('download-circuit');
      copy.hidden=download.hidden=false;
      const openCopy=entry=>embedded?embedded.copied(entry):location.assign(circuitUrl(entry.data.id)+'&state='+encodeURIComponent(edits.result.state));
      recovery=workspace.bindRecovery(persistence,{
        status:$('save'),before:bench,protect:DeckObjectNavigation.protect,
        onReload:embedded && (current=>{
          if (panel.programs.draft?.dirty || panel.programs.writing)
            throw Error('Save or close the controller program before reloading the circuit.');
          return embedded.reload(current);
        }),
        onCopy:openCopy,onChange:()=>{copy.hidden=persistence.failed;}
      });
      copy.onclick=async()=>{
        const name=window.prompt('Name the new circuit',edits.data.name+' copy');
        if (!name) return;
        try {openCopy(await persistence.copy(name));} catch (error) {report(error.message);}
      };
      download.onclick=()=>DeckResources.json(edits.data.name.replace(/[\\/:*?"<>|]/g,'-')+'.json',edits.data.circuit);
    }
    async function navigate(href) {
      if (locked || panel.programs.writing) return report('Finish saving the program before leaving.');
      if (!persistence?.guarded || await edits.save()) location.assign(href);
    }
    if (!embedded && persistence) {
      $('assembly').onclick=event=>{
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button) return;
        event.preventDefault();
        return navigate(event.currentTarget.href);
      };
      $('project').onchange=async()=>{
        const id=$('project').value;
        $('project').value=edits.data.id;
        await navigate(id?circuitUrl(id):'simulation.html');
      };
    }
    const changed=()=>locked || panel.programs.draft?.dirty || trial && snapshot()!==original;
    workspace.listen(window,'beforeunload',event=>{
      if (!recovered && trial && changed()) {event.preventDefault();event.returnValue=true;}
    });
    if (embedded) embedded.leave=async()=>{
      if (locked || panel.programs.writing) return false;
      if (recovery && !await recovery.leave()) return false;
      return !changed() || window.confirm(trial?'Discard the unsaved circuit and program changes?':'Discard the unsaved program changes?');
    };
    const saveName=$('save-name');
    saveName.hidden=!trial || !embedded;
    $('keep').hidden=!trial;
    if (trial) {
      const keep=$('keep'),notice=trial.blank?
        [trial.reason,'Temporary · Save to keep your wiring'].filter(Boolean).join(' '):
        'Temporary · Save to keep your program and circuit';
      $('save').textContent=notice;
      saveName.value=edits.data.name;
      saveName.disabled=false;
      saveName.onkeydown=event=>{
        if (event.key==='Enter') {event.preventDefault();keep.click();}
      };
      keep.hidden=keep.disabled=false;
      keep.onclick=async()=>{
        if (locked) return;
        const name=embedded?saveName.value.trim():window.prompt('Name your circuit',edits.data.name);
        if (name===null) return;
        if (embedded && !name) {
          report('Enter a name for the circuit.');
          saveName.focus();
          return;
        }
        saveName.disabled=keep.disabled=bench.inert=locked=true;
        report();
        $('save').textContent='Saving…';
        try {
          const program=await panel.programs.draft?.build();
          const id=await DeckCircuitCreation.save(await window.vfsReady,name,edits.data,panel.programs.exampleTarget,program,edits.result.state);
          if (embedded) return await embedded.saved(id,edits.result.state);
          recovered=true;
          location.replace(circuitUrl(id)+'&panel=program&state='+encodeURIComponent(state.value));
        } catch (error) {
          saveName.disabled=keep.disabled=bench.inert=locked=false;
          $('save').textContent=notice;
          report(error.message);
          lockControls();
        }
      };
    }
    const state=$('state');
    for (const result of edits.results) state.add(new Option(result.state,result.state));
    state.hidden=edits.results.length===1;
    function inspect() {
      state.value=edits.result.state;
      highlight();
    }
    state.onchange=()=>changeState(state.value);
    function changeState(name) {
      if (!edits.setOperatingState(name)) {
        state.value=edits.result.state;
        return false;
      }
      if (embedded) {
        embedded.stateChanged(name);
        return true;
      }
      const url=new URL(location.href);
      url.searchParams.set('state',state.value);
      try {history.replaceState(null,'',url);} catch {} // Some file origins forbid this.
      return true;
    }

    const tabs=buttons('dock');
    const layoutKey='simulation.layout',saved=trial || embedded?null:await vfs.get(layoutKey).catch(()=>null);
    if (workspace.signal.aborted) return;
    const panes=['navigator','properties','instruments'];
    const defaults=embedded?{view:'model',navigator:false,properties:true,instruments:false}:
      {view:trial?'board':'split',navigator:!trial,properties:true,instruments:true};
    const layout={...defaults};
    for (const id of panes) if (typeof saved?.[id]==='boolean') layout[id]=saved[id];
    if (perspectives.valid(saved?.view)) layout.view=saved.view;
    const movingScene=edits.data.layout.simulation?.terrain?.objects?.some(o=>o.kind==='ball' || o.kind==='contact');
    const assembly=edits.data.layout.simulation?.assembly;
    let dock=embedded?'signals':movingScene?'world':edits.data.layout.simulation?.electrical?'electrical':'lab',shown,views;
    let programTab='serial',labView='model';
    const initial=!embedded && design && !assembly && !params.has('panel');
    if (initial) Object.assign(layout,{properties:true,instruments:false});
    if (!embedded && assembly && design) Object.assign(layout,{view:'split',instruments:true});
    workspace.showPanel(initial || trial?.blank?'components':'inspect',false);
    if (trial || !embedded && params.get('panel')==='program') {
      if (!embedded) {
        dock='program';
        layout.instruments=true;
        workspace.showPanel('controls',false);
      }
      const tab=id=>tabs.find(b=>b.dataset.dock===id);
      tab('program').parentElement.prepend(tab('program'),tab('serial'));
    }
    function show() {
      const plan=live.plan,broken=!!plan.problem;
      const available={...perspectives.available(),electrical:!sim('electrical').hidden,
        measurements:!!measurements?.available,twin:!!twin && !broken && DeckTwin.supports(plan),
        signals:true,debug:!broken && !sim('debug').hidden,program:!!plan.controller || !!panel.programs.draft,
        serial:!sim('console').hidden,power:!sim('power').hidden,tolerance:!broken && !sim('tolerance').hidden,
        opt:!broken && !sim('opt').hidden,study:!sim('study').hidden,runs:!trial};
      if (broken) {
        if (embedded && layout.view==='model') Object.assign(layout,{view:'board',properties:true});
        if (embedded && (dock!=='program' || !available.program)) layout.instruments=false;
        for (const id of Object.keys(available)) if (id!=='program') available[id]=false;
        if (available.program) dock='program';
      } else if (!available[dock]) dock=instruments?.group(dock)==='lab'?'lab':'signals';
      measurements?.show(dock==='measurements' && layout.instruments && !broken,live.frame!==live.latest);
      twin?.present(live,dock==='twin' && layout.instruments && !broken);
      const wasVisible=!$('board').hidden;
      const programming=!!embedded && layout.instruments && dock==='program' && available.program;
      const output=available[programTab]?programTab:available.serial?'serial':available.debug?'debug':'program';
      if (programming) {
        perspectives.show({...layout,view:'model'},output,
          {program:true,serial:available.serial,debug:available.debug},'program');
      } else perspectives.show(layout,dock,instruments && layout.instruments?instruments.panels(available,dock):available);
      if (embedded && wasVisible && $('board').hidden) workspace.canvas.cancel();
      const modelStage=!!embedded && !programming && !$('model').hidden && $('board').hidden && $('dock').hidden;
      instruments?.update(workspace,available,modelStage,live);
      if (embedded && !programming && !$('board').hidden && $('dock').hidden) {
        wiringLayout.view=layout.view==='split'?'split':'board';
        wiringLayout.side=workspace.side;
      }
      // A model can appear or disappear without changing the saved view.
      // Refresh navigation only when the effective layout changes.
      const key=JSON.stringify([broken,layout,available,dock,programming && output,$('scenes').hidden]);
      if (shown===key) return;
      shown=key;
      $('left').hidden=modelStage || !layout.navigator;
      $('right').hidden=!layout.properties;
      if (embedded) $('layout').hidden=layout.instruments;
      $('pin').hidden=broken;
      for (const id of panes) $(id).checked=layout[id];
      const robot=!$('scenes').hidden || available.mechanics || available.world;
      const editing=embedded?!$('board').hidden:$('model').hidden;
      const current=programming?'program':$('dock').hidden?(editing?'wiring':'simulate'):
        instruments?instruments.group(dock):
        ['world','mechanics'].includes(dock)?'simulate':available.program && ['program','debug','serial'].includes(dock)?'program':
        dock==='lab'?'lab':'analysis';
      if (embedded) {
        views={wiring:true,simulate:robot && !broken,program:available.program,lab:available.lab,analysis:available.signals};
        embedded.presentViews(current,views,modelStage);
        return;
      }
      sections.simulate.hidden=!robot;
      sections.lab.hidden=!available.lab;
      sections.analysis.hidden=!available.signals;
      for (const [id,button] of Object.entries(sections)) {
        button.setAttribute('aria-pressed',String(id===current));
        if (id===current) button.setAttribute('aria-current','location');
        else button.removeAttribute('aria-current');
      }
    }
    function wiring() {
      Object.assign(layout,{view:wiringLayout.view,instruments:false,properties:true});
      const {link,pin,contact}=workspace.tools.selection;
      workspace.showPanel(link || pin?'wires':contact?'inspect':wiringLayout.side||
        (embedded && selected?.body && selected.part?'inspect':'components'));
    }
    function robot() {
      if (embedded) {
        Object.assign(layout,defaults);
        workspace.showPanel(instruments.side,false);
        show();
        return;
      }
      layout.view='split';
      const panels=perspectives.available();
      layout.instruments=!!(panels.mechanics || panels.world);
      if (layout.instruments) switchDock(panels.mechanics?'mechanics':'world');
      else show();
    }
    function viewSection(id) {
      if (workspace.signal.aborted) return;
      if (id==='wiring') return wiring();
      if (embedded) Object.assign(layout,{properties:false,navigator:false});
      if (id==='simulate') return robot();
      if (id==='program' && !sections.program.hidden && (embedded || !sections.program.disabled))
        return panel.programs.edit();
      layout.instruments=true;
      if (instruments) {
        layout.view=id==='lab'?labView:'model';
        return switchDock(instruments.memory[id]||id);
      }
      switchDock(id==='analysis'?'signals':id);
    }
    if (embedded) {
      embedded.navigate=id=>{
        // A saved project may have lost a controller or its entire model.
        // Keep the board available for repairs and ignore stale host callbacks.
        if (!embedded.active()) return;
        const opening=viewSection(views[id]?id:'wiring');
        embedded.reveal($('dock'));
        return opening;
      };
    } else {
      for (const id of ['wiring','simulate','lab','analysis']) sections[id].onclick=()=>viewSection(id);
    }
    function preferences(changes) {
      if (embedded && changes.view && layout.instruments && instruments.group(dock)==='lab')
        labView=changes.view;
      if (embedded && changes.view && !layout.instruments) {
        if (changes.view==='model') return robot();
        wiringLayout.view=changes.view;
        return wiring();
      }
      Object.assign(layout,changes);
      show();
      if (!trial && !embedded) vfs.put(layoutKey,{...layout}).catch(()=>report('Unable to remember the layout.'));
    }
    function selectDock(id) {
      if (embedded && views?.program && ['program','serial','debug'].includes(id)) {
        if (id!=='program') programTab=id;
        if (dock!=='program' || id==='program') return viewSection('program');
        show();
        return;
      }
      if (embedded) layout.instruments=true;
      switchDock(id);
    }
    function switchDock(id) {
      dock=id;
      $(dock).parentElement.scrollTop=0;
      show();
    }
    for (const id of panes) $(id).onchange=()=>preferences({[id]:$(id).checked});
    $('configure').onclick=()=>workspace.showPanel('controls');
    function options(open) {
      $('options').hidden=!open;
      $('layout').setAttribute('aria-expanded',open);
    }
    $('layout').onclick=()=>options($('options').hidden);
    $('default').onclick=()=>{preferences(defaults);options(false);};
    workspace.listen(document,'pointerdown',e=>{
      if (!e.target.closest('#wb-options,#wb-layout')) options(false);
    });
    workspace.listen(document,'keydown',e=>{if (e.key==='Escape') options(false);});

    function title(row) {
      return row.part?.label || templates.title(row.part?.definition||row.body?.helper||row.body?.part||row.body.id);
    }
    function sourceChanged(assembly,state) {
      const target=assembly && state!=='missing' && DeckCatalog.modelLink(assembly,DeckPages.entries,persistence && edits.data.id);
      $('assembly').textContent=target?'Edit model':'My models';
      $('assembly').href=target||'user_models.html';
    }
    function build(plan,project) {
      const previous=selected;
      tree=project;
      $('tree').replaceChildren();
      const rows=[...tree.devices.values(),...[...tree.bodies.values()].filter(r=>!r.part)];
      $('count').textContent=rows.length;
      for (const row of rows) {
        const b=row.button=add($('tree'),'button');
        add(b,'strong',title(row));
        add(b,'span',[row.part?.id,row.body?.id].filter(Boolean).join(' · '));
        b.onclick=()=>choose(row);
      }
      $('find').oninput=()=>{
        const term=$('find').value.trim().toLowerCase();
        for (const row of rows) row.button.hidden=!row.button.textContent.toLowerCase().includes(term);
      };
      $('find').oninput();
      selected=null;
      lastProbe=live.probeId;
      select(tree.devices.get(previous?.part?.id)||tree.bodies.get(previous?.body?.id)||tree.bodies.get(embedded?.surface.session.focusedId)||
        tree.devices.get(plan.controller)||tree.devices.get(lastProbe && DeckBoardContacts.ref(lastProbe)[0])||rows[0]);
      sourceChanged(edits.data.layout.simulation?.assembly);
      if (plan.problem) layout.properties=true;
      $('mode').textContent=plan.problem?'Check circuit':plan.support?.controller||plan.mode;
    }
    function highlight() {
      perspectives.highlight(selected);
    }
    function select(row) {
      if (!row || row===selected) return;
      selected?.button.setAttribute('aria-pressed','false');
      selected=row;
      row.button.setAttribute('aria-pressed','true');
      highlight();
      const {part,body}=row;
      $('part').textContent=title(row);
      $('focus').textContent=[part?.id,body?.id].filter(Boolean).join(' · ');
      $('kind').textContent=body && part?'Circuit and model':body?'Mechanical part':'Circuit component';
      $('attributes').replaceChildren();
      function property(name,value) {
        add($('attributes'),'dt',name);
        return add($('attributes'),'dd',value);
      }
      if (part) property('Device',part.id);
      const instance=part && edits.data.circuit.instances.find(p=>p.id===part.id);
      $('edit-part').hidden=!instance;
      $('edit-part').onclick=instance?()=>workspace.parts.choosePart(instance.id,true):null;
      const editable=instance && config.available(instance.definition,instance.parameters);
      const edit=$('parameters');
      if (edit) {
        edit.hidden=!editable;
        edit.onclick=editable?()=>workspace.tools.configure(instance.id):null;
      }
      if (editable) property('Values',config.summary(instance)||'Unset');
      if (body) property('Body',body.id);
      const rig=live.plan.routing?.mechanism;
      const link=rig?.links.find(l=>l.members.includes(body?.id));
      if (link && !live.plan.routing.fixture) {
        property('Rigid link',link.id==='@base'?'Base':link.id);
        property('Link mass',link.massKg?(link.massKg*1000).toFixed(2)+' g'+(link.unknown.length?' known':''):'Unknown');
      }
      const catalog=DeckPages.entries[body?.helper||body?.part||part?.definition]?.mass;
      if (body?.mass) property('Mass',body.mass.grams+' g · '+body.mass.status);
      else if (catalog && !body?.override && !body?.variant)
        property('Catalog mass',catalog.grams+' g · '+catalog.status);
      position=body?.position && property(rig?.spatial?'World XYZ (mm)':rig && !live.plan.routing.fixture?'Local XYZ (mm)':'Rest XYZ (mm)');
      volts=live.plan.problem?null:property('Probe');
      $('values').replaceChildren();
      const readings=tools.readings(live.plan,part?.id);
      if (link && rig.spatial) for (const q of live.plan.channels.outputs.values())
        if (q.id.startsWith('link/'+link.id+'/')) readings.push(q);
      channels=readings.map(({id,label,unit})=>{
        const b=add($('values'),'button');
        add(b,'span',label);
        b.onclick=()=>{
          if (instruments) openPanel('analysis','signals');
          else {
            dock='signals';
            preferences({instruments:true});
          }
          sim('observations').open=true;
          sim('channel').value=id;
          sim('channel').dispatchEvent(new Event('change'));
        };
        return {id,unit,output:add(b,'strong')};
      });
    }
    function updateValues() {
      const {plan,frame,probeId,reading}=live;
      if (position) {
        const body=selected.body;
        const xyz=frame?.mechanism?.find(p=>p.id===body.id)?.position||body.position;
        position.textContent=xyz.map(x=>+x.toFixed(2)).join(', ');
      }
      if (instruments) instruments.measure.hidden=!!plan.problem || !probeId;
      if (volts) {
        const contact=probeId && DeckBoardContacts.forResult(plan.resolved).get(probeId);
        const value=frame && contact?DeckBoardContacts.voltage(reading(contact.net),3):'—';
        volts.textContent=contact?contact.label+' · '+value:'—';
      }
      for (const {id,unit,output} of channels) {
        const n=frame?plan.channels.read(id,frame):null;
        output.textContent=Number.isFinite(n)?+n.toPrecision(5)+' '+unit:'—';
      }
    }
    function choose(row,fromTree=true) {
      if (!row) return;
      if (embedded && fromTree && row.part && $('board').hidden) wiringLayout.side='inspect';
      if (fromTree) workspace.tools.selectPart(row.part?.id,false);
      select(row);
      // Selecting a body or probe must not displace a live instrument,
      // an unsaved settings form or the code editor.
      if (!embedded || !layout.instruments && (!fromTree || !['world','mechanics','controls'].includes(workspace.side)))
        workspace.showPanel('inspect');
      const target=fromTree && row.part && live.plan.traces?.find(t=>t.id.startsWith(row.part.id+'/'))?.id;
      if (!target || !panel.probe(target)) updateValues();
    }
    function lockControls() {
      const past=!!live.frame && live.frame!==live.latest;
      for (const id of ['controls','world','serial','study','tolerance','opt','measurements','twin','electrical','debug','power','source']) $(id).inert=past || locked;
      $('runs').inert=locked;
      state.disabled=locked || past;
      if ($('parameters')) $('parameters').disabled=locked || past;
    }
    function present(snapshot,project) {
      live=snapshot;
      if (tree!==project) build(snapshot.plan,project);
      else if (snapshot.probeId!==lastProbe) {
        lastProbe=snapshot.probeId;
        select(tree.devices.get(lastProbe && DeckBoardContacts.ref(lastProbe)[0]));
      }
      const path=live.plan.program?.path;
      if (programLabel) {
        const draft=panel.programs.draft;
        const source=path?.split('/').pop() || draft?.language || live.plan.support?.program;
        const label=[source,draft?.dirty?'Unsaved draft':''].filter(Boolean).join(' · ');
        if (programLabel.textContent!==label) programLabel.textContent=label;
      }
      if (!trial) $('source-title').textContent=panel.programs.draft?'Controller program':path||'Controller program';
      lockControls();
      updateValues();
      show();
    }

    bench.hidden=false;
    workspace.draw();
    inspect();
    if (embedded) {
      if (selected?.body && !trial?.blank) choose(selected);
      await embedded.navigate(live.plan.problem && embedded.initial!=='program'?'wiring':embedded.initial);
    }
    // The Electronics overview opens the same editable trial as its guide.
    // Resolve the subject from the shipped pairing, never from URL data.
    if (!embedded && trial && params.get('configure')==='1') {
      const {pairing,instances}=edits.data.circuit;
      const part=instances.find(p=>p.definition===pairing?.device);
      if (part && config.available(part.definition,part.parameters)) {
        choose(tree.devices.get(part.id));
        workspace.tools.configure(part.id);
      }
    }
  }
  async function connect(host,vfs,store,entry) {
    templates=await DeckCircuitCreation.loadTemplates();
    await templates.loadSimulator();
    if (host.active()) return open(vfs,store,entry,false,host);
  }
  return {connect,start:personal=>main(personal).catch(error=>report(error.message||String(error)))};
})();
if (!document.getElementById('gallery') && document.getElementById('wb-project')) DeckWorkbench.start();
