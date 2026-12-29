'use strict';

// Physical execution always uses the reviewed editor buffer. No simulator
// bytecode, saved solution or virtual controller gets substituted here.
function DeckPicoView(body,add,snapshot,current,signal,occupy,checks) {
  const hardware=DeckHardware.browser();
  const panel=add(body,'section','','controller-transfer');
  const {plan,path,buffer,text}=snapshot;
  const status=add(panel,'p');
  status.id='pico-status';
  status.setAttribute('role','status');
  function report(message,error=false) {
    status.textContent=message;
    status.toggleAttribute('data-error',error);
  }
  function problem(data) {
    const {profile,reason,virtual,robot}=DeckDeployment.resolve(data.plan);
    if (profile?.direct!=='pico-raw-repl' || data.plan.mode!=='pico' || reason || robot || virtual || data.changed)
      return 'Check the controller assignment and circuit before transferring.';
    if (!data.buffer || !data.path?.endsWith('.py')) return 'Open a MicroPython .py draft in Program first.';
    if (data.locked) return 'Stop the simulator and finish any pending edits before opening this panel.';
    return '';
  }
  const issue=problem(snapshot);
  if (hardware.unavailable || issue) {
    report(hardware.unavailable?hardware.unavailable+' Use Thonny to run or copy your file.':issue);
    return;
  }
  let bytes;
  try {bytes=DeckPico.program(text);}
  catch (error) {report(error.message,true);return;}
  function valid() {
    if (signal.aborted) return false;
    const data=current();
    return data.plan===plan && data.path===path && data.buffer===buffer && data.text===text && !problem(data);
  }
  function control(parent,tag,id,label) {
    const node=add(parent,tag,label,tag==='button'?'btn':'');
    node.id='pico-'+id;
    if (tag==='button') node.type='button';
    return node;
  }
  function row(parent) {return add(parent,'div','','hardware-row');}
  const guidance=add(panel,'p','Select a trusted Pico 2 running standard MicroPython. Opening USB may restart it. Identify will interrupt its program and run a print test.');
  const devices=row(panel);
  const connect=control(devices,'button','connect','Choose Pico 2 port');
  const identify=control(devices,'button','identify','Interrupt and identify');
  const stop=control(devices,'button','stop','Interrupt program');
  const disconnect=control(devices,'button','disconnect','Disconnect');
  const target=control(panel,'p','board');
  const tools=control(panel,'div','tools');
  add(tools,'strong','Run in memory');
  const option=add(tools,'label');
  const call=control(option,'input','call');
  call.type='checkbox';
  call.checked=false;
  option.hidden=!/^def[ \t]+run[ \t]*\([ \t]*\)[ \t]*:/m.test(text);
  add(option,'span',' Call run() after loading. Select only if the script does not call it already.');
  const run=control(tools,'button','run','Review run');
  add(tools,'strong','Save a module without starting it');
  const files=row(tools);
  const name=control(files,'input','name');
  name.setAttribute('aria-label','Pico module filename');
  name.value=path.split('/').pop();
  name.maxLength=66;
  name.autocomplete='off';
  const inspect=control(files,'button','inspect','Check destination');
  const review=control(panel,'div','review');
  const scope=control(review,'p','scope');
  const code=control(review,'pre','source');
  code.tabIndex=0;
  code.setAttribute('aria-label','Exact MicroPython source for this operation');
  const choices=row(review);
  const cancel=control(choices,'button','cancel','Cancel');
  const backup=control(choices,'button','backup','Download existing file');
  const confirm=control(choices,'button','confirm');
  confirm.className='btn primary';
  const log=control(panel,'pre','log');
  log.setAttribute('aria-label','Physical Pico 2 output');
  log.tabIndex=0;
  const caution=add(panel,'p','Interrupt requests Ctrl+C. Closing or hiding this page disconnects the port. The hardware may keep running.');
  let session,board,busy=false,running=false,reviewed,output='',timer,failed=false,writing=false;
  function paint() {
    clearTimeout(timer);
    log.hidden=!output;
    log.textContent=output;
    log.scrollTop=log.scrollHeight;
    timer=null;
  }
  function append(chunk) {
    checks.watch.feed(chunk);
    output=(output+chunk).slice(-32768);
    if (!timer) timer=setTimeout(paint,50);
  }
  signal.addEventListener('abort',()=>{clearTimeout(timer);session?.stop();},{once:true});
  function controls() {
    const {phase,owner}=hardware.state;
    const connected=!!session && phase==='connected';
    const available=connected && !!board && !busy;
    connect.hidden=!!session;
    connect.disabled=!!session || phase!=='idle';
    identify.hidden=!connected || !!board || busy;
    disconnect.hidden=!session;
    disconnect.disabled=phase==='closing';
    disconnect.textContent=busy?'Cancel connection':'Disconnect';
    stop.hidden=!running || !connected;
    guidance.hidden=!!board;
    target.hidden=!session;
    target.textContent=board || hardware.state.device || '';
    tools.hidden=!available || !!reviewed;
    review.hidden=!available || !reviewed;
    confirm.disabled=review.hidden;
    caution.hidden=!session;
    occupy(!!session);
    if (owner===DeckPico.owner && phase==='choosing') report('Select the Pico port…');
    else if (owner===DeckPico.owner && phase==='opening') report('Opening the selected USB port…');
    else if (!session && owner) report(owner+' is using the serial connection. Disconnect it first.');
    else if (!session && !failed) report('Ready to select a USB port. No device connected.');
    else if (session && !busy && !board && connected) report('Check the port before interrupting the controller.');
  }
  hardware.observe(controls,signal);
  paint();
  function discard() {
    reviewed=null;
    code.textContent='';
    backup.onclick=null;
  }
  function stale() {
    if (valid()) return false;
    failed=true;
    report('The source or target changed. Reopen Put on controller.',true);
    session?.stop();
    return true;
  }
  connect.onclick=async()=>{
    if (session || connect.disabled || stale()) return;
    failed=false;
    output='';
    paint();
    call.checked=false;
    report('Select the Pico port…');
    try {
      session=DeckPico.connect(hardware,signal,valid);
      controls();
      await session.done;
      if (!failed) report('Disconnected. Check the physical device.',busy);
    } catch (error) {
      if (!failed) report(DeckHardware.message(error),error.name!=='NotFoundError');
    } finally {
      checks.interrupt();
      checks.watch.disconnect();
      if (busy && !failed) report('Connection lost. Device state unknown. '+(writing?'Inspect the destination and /_deck2000 in Thonny.':''),true);
      failed=true;
      board=session=null;
      busy=running=writing=false;
      discard();
      controls();
    }
  };
  disconnect.onclick=async()=>{
    if (!session) return;
    disconnect.disabled=true;
    try {await session.disconnect();}
    catch (error) {report(DeckHardware.message(error),true);}
  };
  async function perform(action) {
    if (!session || busy || stale()) return;
    const connection=session;
    busy=true;
    controls();
    status.scrollIntoView({block:'nearest'});
    try {await action(connection);}
    catch (error) {
      if (signal.aborted || session!==connection) return;
      checks.interrupt();
      checks.watch.disconnect();
      failed=true;
      report((writing?'Save unverified. Inspect the destination and /_deck2000 in Thonny. ':'')+
        DeckHardware.message(error),true);
      connection.stop();
    } finally {
      if (session===connection) {
        busy=running=writing=false;
        controls();
      }
    }
  }
  identify.onclick=()=>perform(async connection=>{
    report('Interrupting the current program and checking MicroPython…');
    const result=await connection.identify();
    if (session!==connection) return;
    board=result;
    checks.record.connection('Pico print probe passed');
    report('Print test passed. Verify the reported board and review the physical pins.');
  });
  function preview(source,ticket) {
    const replacing=!!ticket?.previous;
    const size=DeckPico.program(source).length;
    const action=ticket?(replacing?'Replace '+ticket.path+' ('+ticket.previous.length+' bytes). Back up the existing file first.':
      'Create '+ticket.path+'.')+' The transfer will not start the file.':
      'Run once in the current interpreter. Code can move parts or change files immediately.';
    reviewed={source,ticket};
    scope.textContent=action+' '+path+' · '+size+' bytes'+(snapshot.dirty?' · Unsaved edits':'');
    code.textContent=source;
    confirm.textContent=ticket?(replacing?'Replace file on Pico':'Save file to Pico'):'Run once on Pico';
    backup.hidden=!replacing;
    if (replacing) backup.onclick=()=>DeckResources.download(ticket.path.slice(1),new Blob([ticket.previous]));
    report('Review the source and target before confirming.');
    controls();
  }
  run.onclick=()=>{
    if (!board || busy || stale()) return;
    try {preview(text+(!option.hidden && call.checked?'\nrun()\n':''));}
    catch (error) {report(error.message,true);}
  };
  inspect.onclick=()=>{
    const filename=name.value;
    try {DeckPico.destination(filename);}
    catch (error) {report(error.message,true);return;}
    return perform(async connection=>{
      report('Inspecting /'+filename+'…');
      const ticket=await connection.inspect(filename);
      if (session!==connection || stale()) return;
      const op=checks.begin('Compare Pico file',ticket.path+' · '+bytes.length+' draft bytes',board);
      const match=ticket.previous?.length===bytes.length && bytes.every((value,i)=>value===ticket.previous[i]);
      if (match) op.verified(bytes.length);
      else op.compared(ticket.previous?'Different file contents':'Destination absent');
      preview(text,ticket);
      if (match) {
        discard();
        report('Matched '+ticket.path+' · '+bytes.length+' bytes. No file written.');
      } else if (ticket.previous) report('The existing file differs from the draft. Back it up before replacing it.');
    });
  };
  cancel.onclick=()=>{discard();report('Review cancelled.');controls();};
  confirm.onclick=()=>{
    if (!reviewed || confirm.disabled || stale()) return;
    const {source,ticket}=reviewed;
    discard();
    return perform(async connection=>{
      if (ticket) {
        writing=true;
        const op=checks.begin('Save Pico file',ticket.path+' · '+bytes.length+' bytes',board);
        const size=await connection.save(ticket,source,!!ticket.previous,(label,phase)=>{
          if (phase==='write') op.start();
          if (phase==='read') op.sent();
          report(label);
        });
        if (session===connection) {
          op.verified(size);
          report('Verified '+ticket.path+' · '+size+' bytes read back. File saved without starting it.');
        }
      } else {
        output='';
        paint();
        report('Sending the reviewed source…');
        const op=checks.begin('Pico run','Reviewed buffer · '+DeckPico.program(source).length+' bytes',board);
        op.start('Sending to interpreter');
        const result=await connection.run(source,{output:append,started(){
          op.running();
          checks.watch.connect();
          running=true;
          stop.disabled=false;
          report('Running on the physical Pico 2…');
          controls();
        }});
        checks.watch.disconnect();
        op.returned(result?.interrupted);
        paint();
        if (session===connection) report(result?.interrupted?
          'MicroPython acknowledged Ctrl+C and returned to the prompt. Check the physical outputs.':
          'Program returned to the MicroPython prompt. Check the output and physical state.');
      }
    });
  };
  stop.onclick=async()=>{
    if (!running || stop.disabled) return;
    stop.disabled=true;
    report('Requesting Ctrl+C. Check that the hardware stops.');
    try {await session.interrupt();}
    catch (error) {report(DeckHardware.message(error),true);session?.stop();}
  };
}
