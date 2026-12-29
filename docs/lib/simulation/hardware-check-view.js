'use strict';

// The transfer dialog and passive monitor share one report per physical
// board profile in this workspace. The check itself owns no hardware.
function DeckHardwareCheckView(parent,book,current,signal,prefix,stream) {
  const snapshot=current();
  const {profile}=DeckDeployment.resolve(snapshot.plan);
  const record=book.forBoard(profile);
  const id=name=>prefix+'-checks'+(name?'-'+name:'');
  function add(parent,tag,text='',name) {
    const n=document.createElement(tag);
    if (name!==undefined) n.id=id(name);
    if (text) n.textContent=text;
    parent.append(n);
    return n;
  }
  function button(parent,text,name) {
    const n=add(parent,'button',text,name);
    n.className='btn';
    n.type='button';
    return n;
  }
  const panel=add(parent,'details','','');
  panel.className='hardware-checks';
  const heading=add(panel,'summary','Hardware checks & recovery','title');
  const problem=add(panel,'p','','warning');
  problem.className='hardware-note deployment-warning';
  problem.setAttribute('role','alert');
  const summary=add(panel,'div','','result');
  add(panel,'p','This workspace records separate checks. A matching file or output line cannot establish the board’s identity or safe operation.');
  let watch;
  if (stream) {
    const form=add(panel,'div');
    add(form,'strong','Check incoming lines · '+stream);
    const fields=add(form,'div');
    fields.className='hardware-row';
    function input(label,name,type='text') {
      const field=add(add(fields,'label',label+' '),'input','',name);
      field.type=type;
      field.autocomplete='off';
      return field;
    }
    const mode=add(fields,'select','','mode');
    mode.setAttribute('aria-label','Output check');
    mode.add(new Option('Exact line','text'));
    mode.add(new Option('Numeric range','range'));
    mode.value='text';
    const expected=input('Text or prefix','expected');
    expected.maxLength=128;
    const min=input('Min','min','number'),max=input('Max','max','number');
    min.step=max.step='any';
    const seconds=input('Timeout (s)','seconds','number');
    seconds.min=1;seconds.max=300;seconds.value='15';
    const arm=button(fields,'Watch next lines','arm');
    const cancel=button(fields,'Cancel check','cancel');
    const feedback=add(form,'p','','watch');
    feedback.setAttribute('role','status');
    let live=false;
    function controls() {
      const range=mode.value==='range';
      min.parentElement.hidden=max.parentElement.hidden=!range;
      expected.placeholder=range?'e.g. lux=':'e.g. READY';
      for (const n of [mode,expected,min,max,seconds,arm]) n.disabled=matcher.active;
      cancel.hidden=!matcher.active;
      if (matcher.active) feedback.textContent=live?'Watching new lines…':'Armed for the next '+stream+' session.';
    }
    const matcher=DeckHardwareChecks.watch(message=>{
      feedback.textContent=message;
      record.output(stream+' · '+message);
      controls();
    });
    mode.onchange=controls;
    arm.onclick=()=>{
      try {
        matcher.arm({mode:mode.value,expected:expected.value,min:min.valueAsNumber,max:max.valueAsNumber,seconds:seconds.valueAsNumber});
        controls();
      } catch (error) {feedback.textContent=error.message;}
    };
    cancel.onclick=()=>matcher.cancel();
    add(form,'p','Arm before connecting or while receiving. Match an exact line ending with LF or CRLF, or check the first number after a prefix, such as lux=42. No commands are sent.');
    controls();
    watch={
      connect(){live=true;matcher.connect();controls();},
      disconnect(){live=false;matcher.disconnect();controls();},
      feed:matcher.feed
    };
  }
  const observation=add(panel,'div');
  observation.className='hardware-row';
  const outcome=add(observation,'select','','outcome');
  outcome.setAttribute('aria-label','Physical observation');
  for (const label of ['Expected behavior observed','Unexpected behavior observed','Unable to confirm behavior'])
    outcome.add(new Option(label,label));
  outcome.value='Unable to confirm behavior';
  const note=button(observation,'Record observation','note');
  note.onclick=()=>record.note(outcome.value);
  const history=add(panel,'details');
  add(history,'summary','Recent activity');
  const list=add(history,'ol','','history');
  const recovery=add(panel,'p',DeckDeployment.recovery(profile),'recovery');
  const actions=add(panel,'div');
  actions.className='hardware-row';
  const acknowledge=button(actions,'Acknowledge inspection','ack');
  acknowledge.onclick=()=>{
    if (window.confirm('Have you inspected the physical device and its outputs? This clears the warning only.')) record.acknowledge();
  };
  const download=button(actions,'Download report','report');
  download.onclick=()=>{
    const report={type:'deck2000.hardware.report',version:1,exported:Date.now(),...record.snapshot(current()),recovery:recovery.textContent};
    DeckResources.json('hardware-report.json',report);
  };
  function render() {
    const {operation,events,output,operator,previous,warning,busy}=record.snapshot(current());
    panel.toggleAttribute('data-warning',warning);
    const result=warning?'Inspect hardware':busy?'In progress':previous?'Previous circuit or draft':
      output || (operation?.readback==='Not checked'?operation.execution:operation?.readback);
    heading.textContent='Hardware checks & recovery'+(result?' · '+result:'');
    if (warning) panel.open=true;
    problem.hidden=!warning;
    problem.textContent=warning?'A previous operation for this board type was interrupted or unverified. Device state unknown. Isolate loads and inspect the hardware before retrying.':'';
    acknowledge.hidden=!warning;
    acknowledge.disabled=busy;
    note.disabled=busy;
    summary.replaceChildren();
    function line(label,value) {
      const row=add(summary,'p');
      add(row,'strong',label+' · ');
      add(row,'span',value);
    }
    if (operation) {
      line(previous?'Previous circuit or draft':'Last operation',operation.action+' · '+new Date(operation.time).toLocaleString());
      line('Source',operation.source);
      line('Target',operation.device);
      line('Transfer',operation.transfer);
      line('Readback',operation.readback);
      line('Execution',operation.execution);
    }
    line('Output check',output || 'No result');
    line('Operator',operator || 'No observation recorded');
    list.replaceChildren();
    history.hidden=!events.length;
    for (const e of [...events].reverse()) add(list,'li',new Date(e.time).toLocaleTimeString()+' · '+e.stage+' · '+e.detail);
  }
  record.observe(render,signal);
  // Late disconnects belong to this dialog only, even after reopening.
  let operation;
  function interrupt() {operation?.fail();}
  signal.addEventListener('abort',()=>{
    interrupt();
    watch?.disconnect();
  },{once:true});
  return {record,watch,interrupt,begin(...args) {
    operation=record.begin(snapshot,...args);
    return operation;
  }};
}
