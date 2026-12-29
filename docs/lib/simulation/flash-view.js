'use strict';

// Shared for reviewed firmware uploads. Board-specific adapters supply
// the image, reset procedure and protocol. Only this view owns the port.
function DeckFlashView(body,add,snapshot,current,signal,occupy,route,checks) {
  const hardware=DeckHardware.browser();
  const {plan,buffer,path,text}=snapshot;
  const {profile,reason,instance}=DeckDeployment.resolve(plan);
  const panel=add(body,'section','','controller-transfer '+route.id+'-transfer');
  add(panel,'strong',route.title+' · Experimental');
  add(panel,'p',route.settings);
  if (hardware.unavailable || !globalThis.crypto?.subtle || reason || snapshot.changed || snapshot.locked) {
    add(panel,'p',hardware.unavailable?hardware.unavailable+' Use Arduino IDE below.':
      !globalThis.crypto?.subtle?'Firmware checks need Web Crypto. Use Arduino IDE below.':
      'Stop simulation, finish edits and check the controller assignment before reopening this panel.');
    return;
  }
  function valid() {
    if (signal.aborted) return false;
    const now=current();
    const board=DeckDeployment.resolve(now.plan);
    return plan===now.plan && board.profile===profile && board.instance===instance && !board.reason &&
      !board.robot && !board.virtual && !now.changed && !now.locked && now.path===path &&
      now.buffer===buffer && now.text===text;
  }
  function node(parent,tag,id,label,style) {
    const el=add(parent,tag,label,style);
    el.id=route.id+'-'+id;
    if (tag==='button') el.type='button';
    return el;
  }
  const input=add(panel,'div');
  const summary=node(panel,'p','summary','','deployment-file');
  const actions=add(panel,'div','','hardware-row');
  if (route.portHint) add(panel,'p',route.portHint);
  const busy=node(panel,'p','busy');
  const connect=node(actions,'button','connect',route.connect,'btn');
  const disconnect=node(actions,'button','disconnect','Disconnect','btn');
  const reset=node(panel,'div','reset');
  add(reset,'p',route.identification);
  const choices=add(reset,'div','','hardware-row');
  const identify=node(choices,'button','identify','Reset and identify','btn');
  identify.hidden=!!route.manualOnly;
  const manual=node(choices,'button','manual','Already in download mode · Identify','btn');
  manual.hidden=!route.manual;
  const review=node(panel,'div','review');
  const board=node(review,'strong','board');
  add(review,'p','Verify only compares the selected flash range, including padding. It may reset the board but leaves flash unchanged.');
  const verify=node(review,'button','verify','Verify only','btn');
  const label=add(review,'label');
  const confirm=node(label,'input','confirm');
  confirm.type='checkbox';
  add(label,'span',' '+route.consent);
  const write=node(review,'button','write','Flash and verify','btn primary');
  const meter=node(panel,'progress','progress');
  meter.setAttribute('aria-label','Flash transfer');
  const status=node(panel,'p','status');
  status.setAttribute('role','status');
  add(panel,'p','Keep this tab visible and USB connected through verification. An interruption may leave the board unbootable. Use Arduino IDE for recovery.');
  let image,source,loading=false,session,phase='idle';
  function paint() {
    const idle=hardware.state.phase==='idle';
    busy.hidden=!!session || idle;
    if (!busy.hidden) busy.textContent=hardware.state.owner+' is using the serial connection. Disconnect it first.';
    source?.controls(!!session,loading);
    connect.disabled=!!session || !idle || !image || loading;
    disconnect.hidden=!session;
    disconnect.disabled=phase==='writing' || phase==='checking' || phase==='closing';
    reset.hidden=phase!=='connected';
    identify.disabled=reset.hidden || !!route.manualOnly;
    manual.disabled=reset.hidden || manual.hidden;
    review.hidden=phase!=='review';
    verify.disabled=review.hidden;
    write.disabled=review.hidden || !confirm.checked;
    meter.hidden=phase!=='writing' && phase!=='checking';
    if (!signal.aborted) occupy(!!session,phase==='writing');
  }
  function report(message,error=false) {
    status.textContent=message;
    status.toggleAttribute('data-error',error);
    paint();
  }
  function check() {
    if (!valid()) throw Error('The circuit or draft changed. Reopen Put on controller.');
  }
  async function load(task) {
    if (session || loading || signal.aborted) return;
    loading=true;
    image=undefined;
    summary.textContent='';
    report('Checking the compiled firmware…');
    try {
      check();
      const candidate=await task();
      check();
      summary.textContent=route.describe(candidate);
      image=candidate;
      report('Firmware checked. Choose the board’s port.');
    } catch (error) {report(error.message,true);}
    finally {loading=false;paint();}
  }
  source=route.setup(input,add,node,load);
  source.start?.();
  function release(active,message,error=false) {
    if (session!==active || phase==='closing') return;
    phase='closing';
    active.loader?.close();
    active.port?.stop();
    active.message=message;
    active.error=error;
    paint();
  }
  function finished(active,error) {
    if (session!==active) return;
    const interrupted=active.loader?.started && !active.verified;
    active.operation?.fail();
    session=undefined;
    phase='idle';
    confirm.checked=false;
    if (signal.aborted) return;
    const reason=active.message || (error?DeckHardware.message(error):'Port disconnected.');
    report(reason+(interrupted?' Flash may be incomplete. '+route.recovery:''),
      interrupted || active.error || !!error);
  }
  connect.onclick=()=>{
    if (connect.disabled) return;
    const active={};
    try {
      check();
      session=active;
      phase='connecting';
      report('Choose the port for '+profile.board+'.');
      active.port=hardware.connect({...route.options(image),signal,output:true,
        receive:bytes=>active.loader?.receive(bytes)});
      active.port.done.then(()=>finished(active),error=>finished(active,error));
    } catch (error) {
      session=undefined;
      phase='idle';
      report(DeckHardware.message(error),true);
    }
  };
  hardware.observe(state=>{
    if (session && phase==='connecting' && state.phase==='connected') {
      phase='connected';
      report(state.device+' · Ready to identify.'+(route.manual && !route.manualOnly?' For manual mode, enter download mode now.':''));
    } else {
      if (session && state.phase==='closing') session.loader?.close();
      paint();
    }
  },signal);
  disconnect.onclick=()=>{
    if (session && !disconnect.disabled) release(session,'Disconnected. Check the board before normal use.');
  };
  function progress(label,value,total) {
    if (label==='Writing' && !value) session?.operation?.start();
    if (label==='Writing' && value===total) session?.operation?.sent();
    meter.max=total;
    meter.value=value;
    status.textContent=label+' · '+Math.floor(100*value/total)+'%';
  }
  async function probe(auto) {
    if (phase!=='connected' || auto && route.manualOnly) return;
    const active=session;
    const live=()=>session===active && hardware.state.phase==='connected' && valid();
    try {
      check();
      phase='probing';
      report('Checking the bootloader and target…');
      active.loader=await route.loader(image,active.port,live,progress,auto);
      if (!live()) throw Error('Session interrupted. Reconnect and identify the board.');
      const result=await active.loader.probe();
      if (!live()) throw Error('Session interrupted. Reconnect and identify the board.');
      board.textContent=hardware.state.device+' · '+result;
      checks.record.connection('Bootloader probe passed · '+board.textContent);
      confirm.checked=false;
      phase='review';
      report(route.review);
    } catch (error) {release(active,DeckHardware.message(error),true);}
  }
  identify.onclick=()=>probe(true);
  manual.onclick=()=>probe(false);
  confirm.onchange=paint;
  async function transfer(writing) {
    if (phase!=='review' || writing && !confirm.checked) return;
    const active=session;
    phase=writing?'writing':'checking';
    meter.value=0;
    report(writing?'Starting transfer. Keep the board connected.':'Reading flash for comparison…');
    try {
      check();
      if (route.recheck) await route.recheck(image,current());
      check();
      if (session!==active || hardware.state.phase!=='connected') return;
      const start=image.address ?? 0;
      const scope='0x'+start.toString(16)+'–0x'+(start+image.size-1).toString(16)+' including padding';
      active.operation=checks.begin(writing?'Flash and verify':'Verify only',
        (route.id==='nano'?'Nano HEX':'ESP application')+' SHA-256 '+image.sha+' · '+scope,board.textContent);
      if (writing) await active.loader.flash();
      else await active.loader.verify();
      if (session!==active || signal.aborted) return;
      active.verified=true;
      active.operation.verified(image.size);
      release(active,writing?route.verified:'Matched '+image.size+' bytes. No flash written. '+
        (route.id==='nano'?'The Nano may restart.':'Release BOOT and reset manually after disconnecting.'));
    } catch (error) {
      active.operation?.fail(error.code==='FLASH_MISMATCH'?'Flash contents differ':'Unverified');
      release(active,DeckHardware.message(error)+(writing?'':' No flash written.'),true);
    }
  };
  write.onclick=()=>transfer(true);
  verify.onclick=()=>transfer(false);
  return source;
}
