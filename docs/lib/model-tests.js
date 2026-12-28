'use strict';

// Dynamics shares the workspace selection, test inspector and time bar.
// Only a running or completed test pins its application point. A different
// selection can then be inspected without silently redirecting the force.
function DeckModelTests({find,button,draft,stage}) {
  const panel=find('.dynamics-panel'),target=find('.dynamics-target select');
  const field=id=>id==='target'?target:find('.dynamics-'+id);
  const support=field('support'),mode=field('mode'),travel=field('drive input');
  const partial=field('partial input'),duration=field('run'),run=button('run-test');
  const status=field('status'),report=field('report');
  const add=(parent,tag,style,text)=>{
    const node=document.createElement(tag);
    if (style) node.className=style;
    if (text) node.textContent=text;
    parent.append(node);
    return node;
  };
  const fields=DeckRigidFields(field,add,'model-load-');
  const {fmt}=fields;
  const runs=DeckModelRuns(draft),history=field('history select');
  let assembly,rig,joints,dispose,review,previous,stored;
  const settings=()=>({load:fields.read(true),mode:mode.value,runMs:duration.valueAsNumber,
    travel:travel.valueAsNumber,partial:partial.checked});
  const label=record=>'Run '+record.number+' · revision '+record.revision+' · '+record.settings.load.target;
  function selection() {
    button('target').disabled=!draft.focusedId || !!review;
    if (!review && !runs.pending && !dispose && draft.focusedId && target.value!==draft.focusedId) {
      target.value=draft.focusedId;
      status.textContent='';
    }
  }
  function invalidate(message='') {
    runs.cancel();
    dispose?.();
    dispose=null;
    report.hidden=true;
    run.textContent='Run test';
    stage.testState({pending:false});
    status.textContent=message;
  }
  function preview() {
    if (runs.pending) invalidate('Calculation cancelled for editing. Run the test again when ready.');
  }
  function changed() {
    // Preserve inputs across revisions, but never silently apply a force
    // to a replacement with an unrelated identity or geometry.
    if (!assembly) return;
    const interrupted=runs.pending || !!dispose;
    stored={inputs:settings(),assembly};
    assembly=null;
    invalidate();
    return interrupted;
  }
  function describe(resetTravel=true) {
    if (!mode.value) {
      field('drive').hidden=true;
      field('help').textContent='The previous joint is no longer available. Review its connections.';
      return;
    }
    const {axes,driver,joint,unbounded}=DeckModelDynamics.motion(rig,mode.value);
    const driven=driver>=0 && joint;
    field('drive').hidden=!driven;
    const free=support.value==='free';
    const base=free?'The camera follows the center of mass. No floor or collisions. ':'All base parts are held. ';
    let help=mode.value==='all'?'All shafts are passive.':mode.value==='hold'?'All joints stay locked at rest.':
      'Only this shaft is passive. Other shafts stay locked.';
    if (driven) {
      const [min,max]=axes.range(driven);
      const unit=driven.kind==='prismatic'?'mm':'°';
      field('drive span').textContent='Peak travel · '+unit+' ('+fmt(min)+' to '+fmt(max)+')';
      travel.min=min;
      travel.max=max;
      if (resetTravel) travel.value=String(max>0?Math.min(max,driven.kind==='prismatic'?5:15):Math.max(min,-5));
      help='Drive '+driven.driver+' smoothly out and back once. Other shafts are passive.';
      if (!axes.limits.has(driven.driver)) help+=' Preview range only. No declared stops.';
    }
    if (unbounded.length) help+=' Unrestricted travel on '+unbounded.join(', ')+'.';
    field('help').textContent=base+help;
  }
  function configure(saved) {
    invalidate();
    assembly=DeckMechanism.captureResolved(draft.resolved,[],DeckPages.entries);
    rig=DeckMechanism.prepare(assembly,[]);
    joints=rig.joints.filter(j=>j.driver);
    const {unknown,approximate,measured,estimated,grams}=DeckPhysical.summary(rig.bodies);
    field('summary').textContent=rig.links.length+' rigid links · '+grams.toFixed(2)+' g known';
    field('mass').textContent=measured.count+' measured · '+estimated.count+' estimated · '+unknown.length+' unknown'+
      (approximate.length?' · Point masses for '+approximate.join(', '):'');
    field('omitted').hidden=field('partial').hidden=!unknown.length;
    field('omitted p').textContent=unknown.join(', ')+'. Add weights under Properties → Joints and mass.';
    partial.checked=false;
    target.replaceChildren();
    for (const body of rig.bodies) target.add(new Option(body.id,body.id));
    target.value=draft.focusedId||joints[0]?.child||rig.bodies[0].id;
    support.value=joints.length?'fixed':'free';
    mode.replaceChildren();
    mode.add(new Option('Hold all joints','hold'));
    if (joints.length) {
      mode.add(new Option('Release all shafts','all'));
      for (const j of joints) {
        mode.add(new Option('Release · '+j.child,'release/'+j.child));
        mode.add(new Option('Drive · '+j.child,'drive/'+j.child));
      }
    }
    const selected=rig.links.find(link=>link.members.includes(target.value));
    const first=joints.find(j=>j.child===selected.id)||joints[0];
    mode.value=first?'drive/'+first.child:'hold';
    fields.write({gravity:9.81});
    duration.value='500';
    selection();
    if (saved) {
      const {load,mode:choice,runMs}=saved.inputs;
      const match=id=>DeckCatalog.sameGeometry(saved.assembly.bodies.find(b=>b.id===id),
        assembly.bodies.find(b=>b.id===id));
      const valid=match(load.target);
      const old=saved.assembly.joints.find(j=>j.driver && ['drive/'+j.child,'release/'+j.child].includes(choice));
      const compatible=!old || joints.some(j=>j.child===old.child && j.driver===old.driver &&
        j.parent===old.parent && j.kind===old.kind && j.axis===old.axis && j.travel===old.travel &&
        match(j.child) && match(j.driver) && (!j.parent || match(j.parent)));
      fields.write(load);
      support.value=load.support;
      target.value=valid?load.target:'';
      mode.value=compatible?choice:'';
      duration.value=Number.isFinite(runMs)?String(runMs):'';
      if (saved.same) partial.checked=saved.inputs.partial;
      if (!valid || !compatible) {
        status.textContent=!valid?'The load target changed. Choose a target.':'The driven joint changed. Choose a joint motion.';
      } else if (!saved.same) {
        status.textContent='Model changed. Check the settings and run the test again.';
      }
    }
    describe();
    if (saved && !field('drive').hidden) travel.value=Number.isFinite(saved.inputs.travel)?String(saved.inputs.travel):'';
    field('revision').textContent=review?'Read-only replay · '+label(review):'Mechanical revision '+draft.physicalRevision;
    field('settings').disabled=!!review;
    field('history').hidden=!!review || !runs.recent.length;
  }
  function open() {
    if (assembly) return;
    configure(stored);
    stored=null;
  }

  function draw(result,frame) {
    report.hidden=!frame;
    if (!frame) return;
    const {test}=result.rig;
    const applied=[...test.forceN,...test.torqueMNm].some(Boolean);
    field('phase').textContent=frame.ms+' ms · '+(test.support==='free'?'Free flight':'Fixed base')+
      (applied?(frame.ms<test.durationMs?' · Load active':' · Load ended'):' · No external load');
    const poses=new Map(frame.mechanism.map(b=>[b.id,b]));
    field('joints').textContent=joints.map(j=>j.child+' '+fmt(poses.get(j.child).value)+
      (j.kind==='prismatic'?' mm':'°')).join(' · ')+(frame.stops.length?' · Stops reached by '+frame.stops.join(', '):'');
    field('effort').textContent=result.drive?result.drive+' drive torque · '+fmt(frame.effort)+
      ' mN·m · Peak magnitude '+fmt(result.peakEffort)+' mN·m':'';
    fields.draw(frame.rigid);
  }
  function play(record) {
    const {result}=record;
    dispose=stage.experiment(record,frame=>draw(result,frame));
    const notes=[rig.properties.unknown.length?'Partial mass result.':'Calculated from the assembled pose.'];
    if (result.unbounded.length) notes.push('No stops specified for '+result.unbounded.join(', ')+'.');
    status.textContent=notes.join(' ');
    if (!panel.hidden) report.scrollIntoView({block:'nearest'});
  }
  async function simulate() {
    if (review) return;
    if (runs.pending) return invalidate('Calculation cancelled.');
    invalidate();
    const task=runs.start(settings());
    run.textContent='Cancel';
    stage.testState({pending:true});
    let record;
    try {
      const result=await DeckModelDynamics.run(assembly,task.inputs,async (ms,end)=>{
        if (!task.current()) return false;
        status.textContent='Calculating '+ms+' / '+end+' ms';
        await new Promise(resolve=>setTimeout(resolve,0));
        return task.current();
      });
      record=task.accept(result);
      if (!record) return;
      history.replaceChildren();
      for (const entry of runs.recent) history.add(new Option(label(entry),String(entry.number)));
      field('history').hidden=false;
      run.textContent='Run again';
      stage.testState({pending:false});
      play(record);
    } catch (error) {
      if (task.current() || record) invalidate(error.message);
    }
  }

  function replay() {
    const record=runs.recent.find(r=>r.number===Number(history.value));
    if (!record || review) return;
    previous={inputs:settings(),assembly,same:true};
    invalidate();
    review=record;
    if (!draft.review(record.resolved,record.settings.load.target)) {
      review=previous=null;
      status.textContent='Finish the pending edit before replaying.';
      return;
    }
    configure({inputs:record.settings,assembly:record.result.rig,same:true});
    status.textContent='Opening the recorded assembly…';
  }
  function mounted() {
    if (review && !dispose && draft.reviewing) play(review);
  }
  function back() {
    invalidate();
    review=null;
    draft.returnToModel();
    configure(previous);
    previous=null;
  }
  function close() {
    invalidate();
    if (review) draft.returnToModel();
    review=previous=stored=assembly=null;
    runs.recent.length=0;
  }
  const edited=()=>invalidate('Settings changed. Run the test to calculate a new result.');
  panel.oninput=event=>{
    if (!review && event?.target!==history) edited();
  };
  mode.onchange=()=>{edited();describe();};
  support.onchange=()=>{edited();describe(false);};
  target.onchange=()=>{edited();draft.select(target.value);};
  button('target').onclick=()=>{edited();selection();};
  button('replay-test').onclick=replay;
  run.onclick=simulate;
  return {open,configure,selection,invalidate,preview,changed,mounted,back,close};
}
