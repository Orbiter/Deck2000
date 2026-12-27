'use strict';

// One panel and one worker per circuit. The views below consume the panel's
// accepted frames, including replay. They never advance the experiment.
(()=>{
  const tools=DeckWorkbenchTools, designer=DeckCircuitDesigner;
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
  async function main() {
    if (params.has('template')) {
      DeckHeader.select('wiring');
      $('project').hidden=$('assembly').hidden=true;
      $('edit').href='wiring.html';
      $('edit').textContent='Wiring';
      $('save').textContent='Opening example…';
      try {
        await DeckResources.script('lib/wiring-experiment.js');
        const trial=await DeckWiringExperiment.prepare(params.get('template'));
        await open(null,null,trial);
      } catch (error) {
        $('save').textContent='';
        report(error.message);
      }
      return;
    }
    const vfs=await window.vfsReady;
    const store=DeckDesignStore.open(vfs,'circuits',designer.check);
    const {entries,errors}=await store.list();
    const id=params.get('circuit'), model=params.get('model');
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
      await designer.loadSimulator();
      await open(vfs,store,entry);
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
    const sources=designer.sources();
    for (const [key,label,description,scene] of [
      ['simulation-pan-tilt','Pan and tilt','Drive two SG90 servos and inspect the moving camera mount.'],
      [designer.example,'Motion detector','Trigger the sensor, probe the Nano and read serial output.'],
      ['robot-duo','DUO biped','Run the Pico 2, IMU and six servos together. Compare two gaits in Validate DUO.'],
      ['simulation-rover-sprint','Rover push','Follow a rover pushing a ball and compare different loads.','push'],
      ['simulation-pico-obstacle','Rolling obstacle','Roll a ball through a range beam and see the Pico drive a servo.','cross'],
      ['rc','RC charging','Step through a 100 µF capacitor charging through 1 kΩ. Switch the lead to ground to discharge.'],
      ['rlc','RLC ringing','Watch energy move between a winding and a capacitor. Change the resistance to damp the oscillation.'],
      ['nano-rc','Nano RC filter','Read a charging capacitor on A0. Edit the Arduino sketch to try a PWM input on D9.'],
      ['divider','Voltage divider','Measure 2.5 V at A5, then try a square wave with the signal generator.']
    ]) {
      const pick=sources.find(p=>p.id===key);
      const transient=['rc','rlc','nano-rc'].includes(key);
      if (!pick && !transient && key!=='divider') continue;
      const button=add($('starters'),'button');
      add(button,'strong',label);
      add(button,'span',description);
      add(button,'b','Create and open →');
      button.onclick=async()=>{
        $('starters').inert=true;
        report();
        $('save').textContent='Creating circuit…';
        try {
          if (transient) await designer.loadSimulator();
          const template=transient?DeckLab.transient(DeckBoard,DeckCircuitCatalog,DeckPlacement,key):
            key==='divider'?DeckLab.divider(DeckBoard,DeckCircuitCatalog,DeckPlacement):
            await designer.clone(pick);
          if (scene) {
            await designer.loadSimulator();
            const simulation=template.layout.simulation;
            Object.assign(simulation,DeckMovingScene(scene,simulation.drivetrain));
          }
          if (key==='robot-duo') {
            await designer.loadSimulator();
            template.layout.simulation={...template.layout.simulation,
              duo:{...DeckRobotConfigs.duo.defaults,leg:DeckRobotSettings.defaults()}};
          }
          const created=await store.create(label,template);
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
    move('transport','run','step','stop','reset','replay','trigger');
    move('notice','problem','power-warning');
    move('chart','observations');
    $('scope').append(sim('trace-out').closest('.sim-scope'),sim('path'));
    $('pin').append(sim('probe').closest('label'));
    move('source','files','sketch');
    move('debug','debug');
    move('serial','console');
    move('power','power');
    move('study','study');
    move('tolerance','tolerance');
    move('opt','opt');
    move('mechanics','rigid');
    move('electrical','electrical');
    move('world','environment');
    move('runs','save','history');
    move('model','preview');
    for (const id of ['observations','sketch','files','power','study','tolerance','opt','rigid','electrical','debug']) sim(id).open=true;
    byId('simulate').hidden=false;
  }

  async function open(vfs,store,entry) {
    const trial=store?null:entry;
    const svg=byId('circuit-board'), bench=byId('bench');
    const frames=tools.timeline(),undo=[],redo=[];
    const selection=tools.selection(id=>choose(tree.bodies.get(id)));
    const check=data=>designer.check(data).filter(r=>!trial || trial.states.includes(r.state));
    let data=DeckPlacement.prepare(entry.data),states=check(data);
    const snapshot=()=>JSON.stringify([data.circuit,data.layout.simulation]);
    const original=trial && snapshot();
    let live,tree,selected,lastProbe,draft,locked=false,recovered=false,channels=[],position,volts;
    const session=store?.session(entry,(message,error)=>{
      $('save').textContent=message;
      recovered=false;
      if (error) {
        const recover=add($('save'),'button','Save a copy');
        recover.className='btn';
        recover.onclick=async()=>{
          try {
            const original=session.data;
            const copy=await session.copy(data.name.slice(0,110)+' (copy)');
            // A recovered copy has its own VFS identity.
            recovered=session.data===original;
            location.assign(circuitUrl(copy.data.id));
          } catch (e) {report(e.message);}
        };
      }
    });
    const twin=trial?null:DeckTwinView(vfs,data.id);
    const measurements=trial?null:DeckMeasurementView(()=>switchDock('study'));
    const studio=trial?await DeckWiringExperiment.editor(trial,()=>{report();panel.invalidate();}):null;
    const panel=DeckSimulationPanel(svg,session,studio,change,{selection,present,measurements});
    arrange();
    const lab=DeckLabView(svg,panel);
    document.title=data.name+' · Simulation workbench | Deck2000';
    // Building the tabs moves this link out of the document until the bar is mounted.
    const editLink=$('edit');
    editLink.href=trial?trial.guide:'user_circuits.html?edit='+data.id;
    const nav=trial?DeckObjectNavigation.tabs([['Wiring guide',editLink],['Simulate & Program',location.href,true]]):
      DeckObjectNavigation.circuitTabs(editLink,location.href,'workbench');
    document.querySelector('main').before(DeckObjectNavigation.bar({section:trial?'wiring':'user_circuits',
      id:trial?editLink.pathname:data.id,title:data.name,nav}));
    if (session) DeckObjectNavigation.protect(session);
    $('assembly').onclick=async event=>{
      if (!session?.dirty || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const href=event.currentTarget.href;
      event.preventDefault();
      if (await session.flush()) location.assign(href);
    };
    if (session) $('project').onchange=async()=>{
      const id=$('project').value;
      $('project').value=data.id;
      if (await session.flush()) location.assign(id?circuitUrl(id):'simulation.html');
    };
    window.addEventListener('pageshow',event=>{
      if (event.persisted && session && !draft && !session.dirty) location.reload();
    });
    window.addEventListener('beforeunload',event=>{
      const changed=trial && (locked || studio.dirty || snapshot()!==original);
      if (!recovered && (session?.dirty || draft || changed)) {event.preventDefault();event.returnValue=true;}
    });
    if (trial) {
      bench.setAttribute('data-experiment','');
      const keep=$('keep'),notice='Temporary · Save to keep your program and circuit';
      $('save').textContent=notice;
      keep.hidden=false;
      keep.onclick=async()=>{
        if (locked) return;
        const name=window.prompt('Name your circuit',data.name);
        if (name===null) return;
        keep.disabled=bench.inert=locked=true;
        report();
        $('save').textContent='Saving…';
        try {
          if (live.plan.problem || live.plan.mode!==trial.mode || live.plan.controller!==trial.controller)
            throw Error('Resolve the circuit checks before saving the program.');
          const program=await studio.build();
          const id=await DeckWiringExperiment.save(await window.vfsReady,name,data,trial,program);
          recovered=true;
          location.replace(circuitUrl(id)+'&panel=program&state='+encodeURIComponent(state.value));
        } catch (error) {
          keep.disabled=bench.inert=locked=false;
          $('save').textContent=notice;
          report(error.message);
          timeline();
        }
      };
    }
    const state=$('state');
    for (const result of states) state.add(new Option(result.state,result.state));
    state.value=states.find(r=>r.state===params.get('state'))?.state||states[0].state;
    state.hidden=states.length===1;
    function inspect() {
      const result=states.find(r=>r.state===state.value);
      DeckBoardView.draw(svg,data,result,{readOnly:true},designer.title);
      panel.inspect(result,data.layout.simulation);
      highlight();
    }
    state.onchange=()=>{
      inspect();
      const url=new URL(location.href);
      url.searchParams.set('state',state.value);
      try {history.replaceState(null,'',url);} catch {} // Some file origins forbid this.
    };
    // A selected design may change passive values and simulation settings
    // together. Save and undo them in a single transaction.
    function change(settings,circuit) {return commit({settings,circuit});}
    function commit(next,from,to=undo) {
      if (locked || !next) return false;
      const copy=structuredClone(data);
      copy.layout.simulation=next.settings;
      if (next.circuit) copy.circuit=structuredClone(next.circuit);
      try {states=check(copy);}
      catch (error) {report(error.message);return false;}
      report();
      if (from) from.pop();
      else redo.length=0;
      to.push({settings:data.layout.simulation,circuit:data.circuit});
      if (to.length>20) to.shift();
      data=copy;
      session?.save(copy);
      inspect();
      return true;
    }
    $('undo').onclick=()=>commit(undo.at(-1),undo,redo);
    $('redo').onclick=()=>commit(redo.at(-1),redo,undo);

    const tabs=buttons('dock'),sides=buttons('side'),views=buttons('view');
    const layoutKey='simulation.layout',saved=trial?null:await vfs.get(layoutKey).catch(()=>null);
    const panes=['navigator','properties','instruments'];
    const defaults={view:trial?'board':'split',navigator:!trial,properties:true,instruments:true};
    const layout={...defaults};
    for (const id of panes) if (typeof saved?.[id]==='boolean') layout[id]=saved[id];
    if (views.some(b=>b.dataset.view===saved?.view)) layout.view=saved.view;
    const movingScene=data.layout.simulation?.terrain?.objects?.some(o=>o.kind==='ball' || o.kind==='contact');
    let dock=movingScene?'world':data.layout.simulation?.electrical?'electrical':'lab',side='inspect',shown;
    if (trial || params.get('panel')==='program') {
      dock='program';
      layout.instruments=true;
      side='controls';
      const tab=id=>tabs.find(b=>b.dataset.dock===id);
      tab('program').parentElement.prepend(tab('program'),tab('serial'));
    }
    function show() {
      const plan=live.plan,broken=!!plan.problem;
      const model=!sim('preview').hidden || !byId('leg-stage').hidden;
      const view=model?layout.view:'board';
      const available={lab:true,electrical:!sim('electrical').hidden,world:!sim('environment').hidden,mechanics:!sim('rigid').hidden,measurements:!!measurements?.available,twin:!!twin && !broken && DeckTwin.supports(plan),signals:true,debug:!broken && !sim('debug').hidden,program:!!plan.controller,serial:!sim('console').hidden,
        power:!sim('power').hidden,tolerance:!broken && !sim('tolerance').hidden,opt:!broken && !sim('opt').hidden,study:!sim('study').hidden,runs:!trial};
      if (broken && trial) {
        for (const id of Object.keys(available)) available[id]=id==='program';
        dock='program';
      }
      if (!available[dock]) dock='signals';
      // Do not touch the entire layout at display frequency.
      const key=JSON.stringify([broken,model,layout,available,dock,side]);
      measurements?.show(dock==='measurements' && layout.instruments && !broken,live.frame!==live.latest);
      twin?.present(live,dock==='twin' && layout.instruments && !broken);
      lab.present(live,dock==='lab' && layout.instruments && !broken);
      if (shown===key) return;
      shown=key;
      for (const button of views) {
        button.hidden=!model && button.dataset.view!=='board';
        button.setAttribute('aria-pressed',button.dataset.view===view);
      }
      $('views').dataset.layout=view;
      $('model').hidden=view==='board';
      $('board').hidden=$('zoom').hidden=view==='model';
      $('left').hidden=!layout.navigator;
      $('right').hidden=!layout.properties;
      $('dock').hidden=!layout.instruments || (broken && !trial);
      $('center').toggleAttribute('data-lab',['lab','measurements','twin','world','mechanics','electrical','tolerance','opt','debug'].includes(dock) && !$('dock').hidden);
      $('transport').hidden=$('pin').hidden=broken;
      for (const id of panes) $(id).checked=layout[id];
      for (const b of tabs) {
        const id=b.dataset.dock;
        b.hidden=!available[id];
        b.setAttribute('aria-pressed',dock===id);
        $(id).hidden=dock!==id;
      }
      for (const b of sides) b.setAttribute('aria-pressed',side===b.dataset.side);
      $('inspector').hidden=side!=='inspect';
      $('controls').hidden=side!=='controls';
    }
    function preferences(changes) {
      Object.assign(layout,changes);
      show();
      if (!trial) vfs.put(layoutKey,{...layout}).catch(()=>report('Unable to remember the layout.'));
    }
    for (const b of tabs) b.onclick=()=>switchDock(b.dataset.dock);
    function switchDock(id) {
      dock=id;
      $(dock).parentElement.scrollTop=0;
      show();
    }
    for (const b of sides) b.onclick=()=>{side=b.dataset.side;show();};
    for (const b of views) b.onclick=()=>preferences({view:b.dataset.view});
    for (const id of panes) $(id).onchange=()=>preferences({[id]:$(id).checked});
    $('configure').onclick=()=>{side='controls';show();};
    function options(open) {
      $('options').hidden=!open;
      $('layout').setAttribute('aria-expanded',open);
    }
    $('layout').onclick=()=>options($('options').hidden);
    $('default').onclick=()=>{preferences(defaults);options(false);};
    document.addEventListener('pointerdown',e=>{
      if (!e.target.closest('#wb-options,#wb-layout')) options(false);
    });
    document.addEventListener('keydown',e=>{if (e.key==='Escape') options(false);});

    function title(row) {
      return row.part?.label || designer.title(row.part?.definition||row.body?.helper||row.body?.part||row.body.id);
    }
    function build(plan) {
      const previous=selected;
      tree=tools.project(plan,data.layout.simulation?.assembly);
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
        tree.devices.get(plan.controller)||tree.devices.get(lastProbe?.split('/')[0])||rows[0]);
      const model=data.layout.simulation?.assembly?.model;
      const personal=DeckFiles.isDesignId(model);
      $('assembly').textContent=personal?'Edit model':'My models';
      $('assembly').href='user_models.html'+(personal?'?edit='+model:'');
      if (plan.problem) {side='controls';layout.properties=true;}
      $('mode').textContent=plan.problem?'Check circuit':plan.support?.controller||plan.mode;
    }
    function highlight() {
      for (const n of svg.querySelectorAll('[data-part]'))
        n.toggleAttribute('data-current',n.dataset.part===selected?.part?.id);
      for (const n of $('model').querySelectorAll('[data-body]'))
        n.toggleAttribute('data-current',n.dataset.body===selected?.body?.id);
      selection.select(selected?.body?.id);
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
          if (draft) return;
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
        const value=frame && probeId?reading(plan.resolved.net(probeId)):null;
        volts.textContent=probeId?probeId+' · '+(Number.isFinite(value)?+value.toFixed(3)+' V':'—'):'—';
      }
      for (const {id,unit,output} of channels) {
        const n=frame?plan.channels.read(id,frame):null;
        output.textContent=Number.isFinite(n)?+n.toPrecision(5)+' '+unit:'—';
      }
    }
    function choose(row,pin) {
      if (!row) return;
      select(row);
      side='inspect';
      layout.properties=true;
      show();
      const target=pin||(row.part && live.plan.traces?.find(t=>t.id.startsWith(row.part.id+'/'))?.id);
      if (!target || !panel.probe(target)) updateValues();
    }
    $('model').addEventListener('click',e=>{
      const id=e.target.closest('[data-body]')?.dataset.body;
      if (id) choose(tree.bodies.get(id));
    });
    function pickPin(pin) {
      lab.pick(pin);
      choose(tree.devices.get(pin.split('/')[0]),pin);
    }
    DeckBoardView.editWires(svg,{
      disabled:()=>locked && 'Finish editing or saving the program before moving a wire.',
      apply:circuit=>change(data.layout.simulation,circuit),
      tap:(_,pin)=>pickPin(pin)
    });
    const viewport=tools.viewport(svg,DeckBoardView.bounds(data),target=>{
      const wire=target.closest('[data-link]')?.dataset.link;
      const link=wire && live.plan.resolved.links.find(l=>l.id===wire);
      const pin=link?DeckBoard.key(link.a):target.closest('[data-end]')?.dataset.end;
      if (pin) return pickPin(pin);
      const part=target.closest('[data-part]')?.dataset.part;
      if (part) choose(tree.devices.get(part));
    });
    $('in').onclick=()=>viewport.zoom(.75);
    $('out').onclick=()=>viewport.zoom(1/.75);
    $('fit').onclick=viewport.fit;

    function review(index) {
      if (index>=0 && index<frames.length) panel.review(frames.at(index));
    }
    const slider=$('time');
    slider.oninput=()=>review(+slider.value);
    $('prev').onclick=()=>review(+slider.value-1);
    $('next').onclick=()=>review(+slider.value+1);
    $('latest').onclick=()=>review(frames.length-1);
    function timeline() {
      const {frame,latest,active,plan}=live;
      frames.append(latest);
      const end=frames.length-1,index=frames.index(frame);
      const past=!!frame && frame!==latest;
      const moving=active && !latest?.paused;
      slider.max=Math.max(0,end);
      slider.value=Math.max(0,index);
      slider.disabled=moving || end<1;
      $('prev').disabled=moving || index<=0;
      $('next').disabled=moving || index>=end;
      $('latest').disabled=!past;
      $('status').textContent=plan.problem?'Blocked':past?'Review':sim('state').textContent;
      $('clock').textContent=frame?sim('clock').textContent:'0 ms';
      $('span').textContent=plan.problem?'Resolve the circuit checks to run.':!frame?'Run or step to capture frames.':
        (moving?'Pause to review · ':'')+frames.at(0).now+' – '+latest.now+' ms';
      for (const id of ['run','step','trigger']) if (past) sim(id).disabled=true;
      for (const id of ['controls','serial','study','tolerance','opt','measurements','twin','world','mechanics','electrical','debug','power','source']) $(id).inert=past || locked;
      $('transport').inert=$('runs').inert=locked;
      state.disabled=locked;
      $('undo').disabled=locked || !undo.length;
      $('redo').disabled=locked || !redo.length;
      $('write').disabled=locked || past || active;
      $('time').setAttribute('aria-valuetext',frame?sim('clock').textContent:'No frames');
    }
    function present(snapshot) {
      const previous=live?.plan;
      live=snapshot;
      if (snapshot.plan!==previous) build(snapshot.plan);
      else if (snapshot.probeId!==lastProbe) {
        lastProbe=snapshot.probeId;
        select(tree.devices.get(lastProbe?.split('/')[0]));
      }
      const path=live.plan.program?.path;
      if (!trial) $('source-title').textContent=path||'Controller program';
      $('write').hidden=!!trial || !path || locked;
      timeline();
      updateValues();
      show();
    }

    // Only an explicitly assigned personal file can be edited. The compiler
    // and the revision check must both succeed before replacing that file.
    function edit(value) {
      draft=value;
      locked=!!draft;
      $('draft').hidden=!draft;
      $('source').hidden=!!draft;
      $('editor').value=draft?.source||'';
      $('build').textContent='';
      $('instruments').disabled=!!draft;
      for (const b of tabs) b.disabled=!!draft && b.dataset.dock!=='program';
      present(live);
    }
    $('write').onclick=async()=>{
      if (sim('refresh').disabled || !live.plan.program?.path) return;
      const plan=live.plan,{path,source}=plan.program;
      locked=true;
      timeline();
      try {
        const file=await vfs.fileSystem.readFile(path);
        if (plan!==live.plan || live.active || plan.program?.path!==path ||
          DeckFiles.text(file).replace(/\r\n?/g,'\n')!==source)
          throw Error('The saved program changed. Refresh files before editing.');
        report();
        dock='program';
        layout.instruments=true;
        edit({path,source,file,plan});
        $('editor').focus();
      } catch (error) {
        locked=false;
        timeline();
        report(error.message);
      }
    };
    $('cancel').onclick=()=>edit(null);
    $('commit').onclick=async()=>{
      const {path,file,plan}=draft,source=$('editor').value;
      $('editor').readOnly=$('commit').disabled=$('cancel').disabled=true;
      $('build').textContent='Checking…';
      try {
        await DeckSources.build(plan.mode,path,source);
        const binding=DeckSources.open(vfs,data.id,plan);
        if (await binding.read()!==path || plan!==live.plan || live.active)
          throw Error('The controller assignment changed. Keep a copy and refresh files.');
        await DeckFiles.commit(vfs,path,source,file);
        edit(null);
        sim('refresh').click();
        if (!session.dirty) $('save').textContent='Program saved';
      } catch (error) {
        $('build').textContent=DeckFiles.conflict(error)?
          'File changed elsewhere. Copy your draft before refreshing.':error.message;
      } finally {
        $('editor').readOnly=$('commit').disabled=$('cancel').disabled=false;
      }
    };
    bench.hidden=false;
    inspect();
    viewport.fit();
  }
  main().catch(error=>report(error.message||String(error)));
})();
