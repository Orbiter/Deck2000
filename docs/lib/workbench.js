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
    const id=personal||params.get('circuit'), model=personal?null:params.get('model');
    const linked=entries.filter(e=>model && e.data.layout.simulation?.assembly?.model===model);
    const entry=id?entries.find(e=>e.data.id===id):linked.length===1?linked[0]:null;
    const list=$('project');
    list.replaceChildren(new Option('Choose a circuit…',''));
    for (const {data} of entries) list.add(new Option(data.name,data.id));
    list.disabled=!entries.length;
    list.value=entry?.data.id||'';
    list.onchange=()=>location.assign(list.value?circuitUrl(list.value):'simulation.html');
    if (errors.length) report('Unable to open '+errors.length+' saved circuit(s). Check My Circuits for details.');
    if (entry) {
      await templates.loadSimulator();
      await open(vfs,store,entry,!!personal);
      return;
    }
    $('start').hidden=false;
    if (id) report('This circuit is unavailable in this browser.');
    window.addEventListener('pageshow',event=>{if (event.persisted) location.reload();});
    if (model && DeckFiles.isDesignId(model)) {
      $('welcome').textContent=linked.length?'Choose a circuit for this model':'Connect this model to a circuit';
      $('intro').textContent='The circuit holds a snapshot of the assembly, its bindings and simulation settings.';
      $('create').textContent='Create a linked circuit';
      $('create').href='user_circuits.html?model='+model;
      $('examples').hidden=true;
    } else {
      $('intro').textContent=entries.length?'Open a personal circuit to inspect its wiring, firmware and simulation.':
        'Build a circuit in My Circuits or make a personal copy of an example below.';
    }
    for (const {data} of model?linked:entries) {
      const row=add($('projects'),'a');
      row.href=circuitUrl(data.id);
      add(row,'strong',data.name);
      add(row,'span',data.layout.simulation?.assembly?.name||data.circuit.instances.length+' components');
    }
    if ($('examples').hidden) return;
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
    $('pin').append(sim('probe').closest('label'));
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

  async function open(vfs,store,entry,design=false) {
    const trial=store?null:entry;
    let live,tree,selected,lastProbe,locked=false,recovered=false,channels=[],position,volts;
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
      onPanel(){layout.properties=true;show();},
      showInspector(ref) {
        if (ref) {
          select(tree.devices.get(ref[0]));
          updateValues();
        }
      },
      selectState:changeState,
      showProgram(){layout.instruments=true;switchDock('program');},
      showDebug(){layout.instruments=true;switchDock('debug');},
      onProbe(pin) {
        select(tree.devices.get(DeckBoardContacts.ref(pin)[0]));
        workspace.showPanel('inspect');
        updateValues();
      }
    });
    const {bench,config}=workspace;
    const edits=workspace.open(entry.data,{
      state:params.get('state'),states:trial?.states,persistence,
      canEdit:()=>!locked,onError:e=>report(e.message),
      onChange(){report();inspect();}
    });
    const snapshot=()=>JSON.stringify([edits.data.circuit,edits.data.layout]);
    const original=trial && snapshot();
    const twin=trial?null:DeckTwinView(vfs,edits.data.id);
    const measurements=trial?null:DeckMeasurementView(()=>switchDock('study'),workspace.signal);
    const panel=workspace.simulation({trial,view:{present,measurements,choose,preferences,switchDock}});
    const {perspectives}=workspace;
    if (trial) {
      await panel.programs.example($('keep'));
      $('source-title').textContent=trial.title;
    }
    arrange();
    document.title=edits.data.name+' · Circuit workspace | Deck2000';
    $('title').textContent=edits.data.name;
    $('title').classList.add('wb-heading-label');
    const back=byId('circuit-done'),guide=byId('source-guide');
    back.hidden=!!trial;
    const source=trial?.guide || templates.get(edits.data.source)?.guide;
    if (source) {
      guide.hidden=false;
      guide.href=source;
      if (!trial) {guide.target='_blank';guide.rel='noopener';}
    }
    // These are view switches, not links to another copy of this project.
    // Reuse the program action already bound to this execution panel.
    const sections={design:$('design'),program:sim('open-program'),lab:$('laboratory'),robot:$('robot'),analysis:$('analysis')};
    sections.program.classList.remove('btn');
    (trial?guide:back).classList.remove('btn');
    const nav=DeckObjectNavigation.tabs([
      ...(trial?[['Wiring guide',guide]]:[]),
      ['Design',sections.design],['Program',sections.program],['Lab',sections.lab],
      ['Robot',sections.robot],['Analysis',sections.analysis]
    ]);
    nav.setAttribute('aria-label','Circuit views');
    const main=document.querySelector('main');
    main.before(DeckObjectNavigation.bar({section:trial?'wiring':'user_circuits',
      id:trial?guide.pathname:edits.data.id,title:edits.data.name,nav,back:trial?undefined:back}));
    if (persistence) {
      const copy=byId('copy-circuit'),download=byId('download-circuit');
      copy.hidden=download.hidden=false;
      const openCopy=entry=>location.assign(circuitUrl(entry.data.id)+'&state='+encodeURIComponent(edits.result.state));
      workspace.bindRecovery(persistence,{
        status:$('save'),before:bench,protect:DeckObjectNavigation.protect,
        onCopy:openCopy,onChange:()=>{copy.hidden=persistence.failed;}
      });
      copy.onclick=async()=>{
        const name=window.prompt('Name the new circuit',edits.data.name+' copy');
        if (!name) return;
        try {openCopy(await persistence.copy(name));} catch (error) {report(error.message);}
      };
      download.onclick=()=>DeckResources.json(edits.data.name.replace(/[\\/:*?"<>|]/g,'-')+'.json',edits.data.circuit);
    }
    $('assembly').onclick=async event=>{
      if (!persistence?.dirty || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const href=event.currentTarget.href;
      event.preventDefault();
      if (await edits.save()) location.assign(href);
    };
    if (persistence) $('project').onchange=async()=>{
      const id=$('project').value;
      $('project').value=edits.data.id;
      if (await edits.save()) location.assign(id?circuitUrl(id):'simulation.html');
    };
    workspace.listen(window,'beforeunload',event=>{
      const changed=trial && (locked || panel.programs.draft.dirty || snapshot()!==original);
      if (!recovered && changed) {event.preventDefault();event.returnValue=true;}
    });
    if (trial) {
      const keep=$('keep'),notice='Temporary · Save to keep your program and circuit';
      $('save').textContent=notice;
      keep.hidden=false;
      keep.onclick=async()=>{
        if (locked) return;
        const name=window.prompt('Name your circuit',edits.data.name);
        if (name===null) return;
        keep.disabled=bench.inert=locked=true;
        report();
        $('save').textContent='Saving…';
        try {
          const program=await panel.programs.draft.build();
          const id=await DeckCircuitCreation.save(await window.vfsReady,name,edits.data,trial,program,edits.result.state);
          recovered=true;
          location.replace(circuitUrl(id)+'&panel=program&state='+encodeURIComponent(state.value));
        } catch (error) {
          keep.disabled=bench.inert=locked=false;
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
      const url=new URL(location.href);
      url.searchParams.set('state',state.value);
      try {history.replaceState(null,'',url);} catch {} // Some file origins forbid this.
      return true;
    }

    const tabs=buttons('dock');
    const layoutKey='simulation.layout',saved=trial?null:await vfs.get(layoutKey).catch(()=>null);
    const panes=['navigator','properties','instruments'];
    const defaults={view:trial?'board':'split',navigator:!trial,properties:true,instruments:true};
    const layout={...defaults};
    for (const id of panes) if (typeof saved?.[id]==='boolean') layout[id]=saved[id];
    if (perspectives.valid(saved?.view)) layout.view=saved.view;
    const movingScene=edits.data.layout.simulation?.terrain?.objects?.some(o=>o.kind==='ball' || o.kind==='contact');
    const assembly=edits.data.layout.simulation?.assembly;
    let dock=movingScene?'world':edits.data.layout.simulation?.electrical?'electrical':'lab',shown;
    const initial=design && !assembly && !params.has('panel');
    if (initial) Object.assign(layout,{properties:true,instruments:false});
    if (assembly && (design || params.has('model'))) Object.assign(layout,{view:'split',instruments:true});
    workspace.showPanel(initial?'components':'inspect',false);
    if (trial || params.get('panel')==='program') {
      dock='program';
      layout.instruments=true;
      workspace.showPanel('controls',false);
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
        for (const id of Object.keys(available)) if (id!=='program') available[id]=false;
        if (available.program) dock='program';
      } else if (!available[dock]) dock='signals';
      measurements?.show(dock==='measurements' && layout.instruments && !broken,live.frame!==live.latest);
      twin?.present(live,dock==='twin' && layout.instruments && !broken);
      perspectives.show(layout,dock,available);
      // A model can appear or disappear without changing the saved view.
      // Refresh navigation only when the effective layout changes.
      const key=JSON.stringify([broken,layout,available,dock,$('scenes').hidden]);
      if (shown===key) return;
      shown=key;
      $('left').hidden=!layout.navigator;
      $('right').hidden=!layout.properties;
      $('pin').hidden=broken;
      for (const id of panes) $(id).checked=layout[id];
      const robot=!$('scenes').hidden || available.mechanics || available.world;
      sections.robot.hidden=!robot;
      sections.lab.hidden=!available.lab;
      sections.analysis.hidden=!available.signals;
      const current=$('dock').hidden?($('model').hidden?'design':'robot'):
        ['world','mechanics'].includes(dock)?'robot':['program','debug','serial'].includes(dock)?'program':
        dock==='lab'?'lab':'analysis';
      for (const [id,button] of Object.entries(sections)) {
        button.setAttribute('aria-pressed',String(id===current));
        if (id===current) button.setAttribute('aria-current','location');
        else button.removeAttribute('aria-current');
      }
    }
    sections.design.onclick=()=>{
      Object.assign(layout,{view:'board',instruments:false,properties:true});
      const {link,pin,contact}=workspace.tools.selection;
      workspace.showPanel(link || pin?'wires':contact?'inspect':'components');
    };
    sections.lab.onclick=()=>{layout.instruments=true;switchDock('lab');};
    sections.analysis.onclick=()=>{layout.instruments=true;switchDock('signals');};
    sections.robot.onclick=()=>{
      layout.view='split';
      const panels=perspectives.available();
      layout.instruments=!!(panels.mechanics || panels.world);
      if (layout.instruments) switchDock(panels.mechanics?'mechanics':'world');
      else show();
    };
    function preferences(changes) {
      Object.assign(layout,changes);
      show();
      if (!trial) vfs.put(layoutKey,{...layout}).catch(()=>report('Unable to remember the layout.'));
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
      select(tree.devices.get(previous?.part?.id)||tree.bodies.get(previous?.body?.id)||
        tree.devices.get(plan.controller)||tree.devices.get(lastProbe && DeckBoardContacts.ref(lastProbe)[0])||rows[0]);
      const model=edits.data.layout.simulation?.assembly?.model;
      const personal=DeckFiles.isDesignId(model);
      $('assembly').textContent=personal?'Edit model':'My models';
      $('assembly').href='user_models.html'+(personal?'?edit='+model:'');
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
          dock='signals';
          preferences({instruments:true});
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
      if (fromTree) workspace.tools.selectPart(row.part?.id,false);
      select(row);
      workspace.showPanel('inspect');
      const target=fromTree && row.part && live.plan.traces?.find(t=>t.id.startsWith(row.part.id+'/'))?.id;
      if (!target || !panel.probe(target)) updateValues();
    }
    function lockControls() {
      const past=!!live.frame && live.frame!==live.latest;
      for (const id of ['controls','serial','study','tolerance','opt','measurements','twin','electrical','debug','power','source']) $(id).inert=past || locked;
      $('runs').inert=locked;
      state.disabled=locked;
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
      if (!trial) $('source-title').textContent=panel.programs.draft?'Controller program':path||'Controller program';
      lockControls();
      updateValues();
      show();
    }

    bench.hidden=false;
    workspace.draw();
    inspect();
    // The Electronics overview opens the same editable trial as its guide.
    // Resolve the subject from the shipped pairing, never from URL data.
    if (trial && params.get('configure')==='1') {
      const {pairing,instances}=edits.data.circuit;
      const part=instances.find(p=>p.definition===pairing?.device);
      if (part && config.available(part.definition,part.parameters)) {
        choose(tree.devices.get(part.id));
        workspace.tools.configure(part.id);
      }
    }
  }
  return {start:personal=>main(personal).catch(error=>report(error.message||String(error)))};
})();
if (!document.getElementById('gallery')) DeckWorkbench.start();
