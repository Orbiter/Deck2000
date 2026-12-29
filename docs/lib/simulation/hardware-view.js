'use strict';

// Physical traffic has its own lifetime. No application file, simulated
// input, experiment, or replay is a source of bytes for the device.
function DeckHardwareMonitor(button,signal,current,book,deploy) {
  let dispose;
  function close() {dispose?.();}
  function open() {
    if (signal.aborted || dispose) return;
    const hardware=DeckHardware.browser(),life=new AbortController();
    const {profile}=DeckDeployment.resolve(current().plan);
    const board=profile && DeckPages.entries[profile.id];
    const owner='Hardware monitor';
    let session,reviewed,sending=false,received=0,sent=0,log='',timer,paused=false,lastRead;
    const panel=document.createElement('dialog');
    panel.className='library-dialog hardware-panel';
    panel.setAttribute('aria-labelledby','hardware-title');
    panel.onkeydown=event=>event.stopPropagation();
    panel.oncancel=event=>{event.preventDefault();close();};
    dispose=panel.onclose=()=>{
      if (life.signal.aborted) return;
      life.abort();
      clearTimeout(timer);
      if (panel.open) panel.close();
      panel.remove();
      dispose=undefined;
    };
    function add(parent,tag,text,id,style) {
      const node=document.createElement(tag);
      if (text) node.textContent=text;
      if (id) node.id='hardware-'+id;
      if (style) node.className=style;
      parent.append(node);
      return node;
    }
    function action(parent,text,id,primary=false) {
      const node=add(parent,'button',text,id,primary?'btn primary':'btn');
      node.type='button';
      return node;
    }
    function row(parent) {return add(parent,'div','','','hardware-row');}
    const header=add(panel,'div','','','parameter-heading');
    const heading=add(header,'div');
    add(heading,'small',board?'Circuit reference · '+board.short:'External serial device');
    const title=add(heading,'h2','Hardware serial','title');
    title.tabIndex=-1;
    title.autofocus=true;
    const body=add(panel,'div','','','parameter-body');
    add(body,'p','Verify the physical port and isolate actuators. Opening a port may restart the controller. Stopping simulation or disconnecting does not stop real hardware.','','hardware-note');
    if (profile?.transport==='carrier') add(body,'p',DeckDeployment.warning(profile));
    if (profile?.transport==='linux') add(body,'p','Use a local terminal or SSH for Raspberry Pi OS. This monitor requires a separate serial interface.');
    const ports=row(body);
    const baud=add(add(ports,'label','Baud '),'select','','baud');
    for (const n of DeckHardware.rates) baud.add(new Option(String(n),String(n)));
    baud.value='115200';
    const connect=action(ports,'Choose port and read','connect',true);
    const disconnect=action(ports,'Disconnect','disconnect');
    const status=add(body,'p','','status');
    status.setAttribute('role','status');
    const checks=DeckHardwareCheckView(body,book,current,life.signal,'monitor',hardware.unavailable?null:'Serial');
    const output=add(body,'pre','','log');
    output.tabIndex=0;
    output.setAttribute('aria-label','Received hardware text');
    const meter=row(body);
    const totals=add(meter,'span','','bytes');
    const pause=action(meter,'Pause display','pause');
    const download=action(meter,'Download log','download');
    const clear=action(meter,'Clear log','clear');
    const sendArea=add(body,'div','','output');
    const permission=add(sendArea,'label');
    const enabled=add(permission,'input','','enable');
    enabled.type='checkbox';
    enabled.autocomplete='off';
    add(permission,'span',' Enable sending to this device');
    const edit=row(sendArea);
    const command=add(edit,'input','','text');
    command.placeholder='One line · 256 bytes max';
    command.setAttribute('aria-label','Text to send to hardware');
    command.autocomplete='off';
    command.maxLength=256;
    command.spellcheck=false;
    const ending=add(edit,'select','','ending');
    ending.setAttribute('aria-label','Hardware line ending');
    const endings={none:'',LF:'\n',CR:'\r',CRLF:'\r\n'};
    for (const key of Object.keys(endings)) ending.add(new Option(key==='none'?'No ending':key,key));
    const review=action(edit,'Review send','review');
    const confirm=add(sendArea,'div','','confirm');
    const preview=add(confirm,'p','','preview');
    const bytesView=add(confirm,'details');
    add(bytesView,'summary','UTF-8 bytes in hexadecimal');
    const hex=add(bytesView,'code');
    add(confirm,'p','Send only commands you understand. The device may act immediately, even if the transfer is interrupted.');
    const choice=row(confirm);
    const cancel=action(choice,'Cancel','cancel');
    const send=action(choice,'Send to device','send',true);
    const feedback=add(sendArea,'p','','feedback');
    feedback.setAttribute('role','status');
    const actions=add(panel,'div','','','parameter-actions');
    action(actions,'Close','close').onclick=close;
    const back=action(actions,'Put on controller…','deploy');
    back.hidden=!profile;
    back.onclick=()=>{if (!session) {close();deploy();}};
    add(actions,'small','Closing this monitor or hiding the page disconnects the port.');
    if (hardware.unavailable) {
      const manual=add(actions,'a','Programming manual ↗','','btn');
      manual.href=DeckResources.urlFor(DeckDeployment.link(board));
      manual.target='_blank';
      manual.rel='noopener';
    }
    const connected=()=>session && hardware.state.phase==='connected';
    function controls() {
      const {phase}=hardware.state;
      back.disabled=!!session;
      connect.disabled=baud.disabled=!!hardware.unavailable || !!session || phase!=='idle';
      disconnect.disabled=!session || phase==='closing' || phase==='idle';
      sendArea.hidden=!connected();
      enabled.disabled=!connected() || sending;
      edit.hidden=!enabled.checked || !!reviewed;
      command.disabled=ending.disabled=review.disabled=!connected() || !enabled.checked || sending;
      confirm.hidden=!reviewed;
      send.disabled=!reviewed || review.disabled;
    }
    function resetSend() {
      reviewed=undefined;
      enabled.checked=false;
      command.value=feedback.textContent=preview.textContent=hex.textContent='';
      ending.value='none';
    }
    let truncated=false;
    function append(text) {
      log+=text;
      if (log.length>32768) {
        truncated=true;
        log=log.slice(-32768).replace(/^[\uDC00-\uDFFF]/,'');
      }
    }
    function paint() {
      clearTimeout(timer);
      timer=undefined;
      if (!paused) {
        output.textContent=log;
        output.scrollTop=output.scrollHeight;
      }
      download.disabled=!log;
      pause.textContent=paused?'Resume display':'Pause display';
      totals.textContent=received+' B received · '+sent+' B sent'+(lastRead?' · Last received '+lastRead.toLocaleTimeString():'')+
        (paused?' · Display paused, capture continues':'')+(truncated?' · Older text discarded':'');
    }
    pause.onclick=()=>{paused=!paused;paint();};
    download.onclick=()=>{if (log) DeckResources.download('hardware-serial.txt',new Blob([log],{type:'text/plain;charset=utf-8'}));};
    clear.onclick=()=>{log='';truncated=paused=false;paint();};
    hardware.observe(({phase,owner:using,device,baudRate})=>{
      if (using===owner && phase==='connected') {
        checks.record.connection(device+' · '+baudRate+' baud');
        checks.watch?.connect();
      }
      if (phase!=='connected') resetSend();
      if (hardware.unavailable) status.textContent=hardware.unavailable+' Use your board’s serial monitor instead.';
      else if (using && using!==owner) status.textContent=using+' is using the serial connection. Disconnect it first.';
      else status.textContent={
        idle:'Disconnected. Match the baud rate to your device program.',
        choosing:'Select a port in the browser…',opening:'Opening '+device+'…',
        connected:device+' · '+baudRate+' baud · Verify your board independently.',
        closing:'Disconnecting…'
      }[phase];
      controls();
    },life.signal);
    connect.onclick=async()=>{
      if (connect.disabled) return;
      const decoder=new TextDecoder();
      resetSend();
      received=sent=0;
      lastRead=undefined;
      paused=false;
      log='';
      truncated=false;
      paint();
      function receive(bytes) {
        received+=bytes.length;
        lastRead=new Date();
        const chunk=decoder.decode(bytes,{stream:true});
        checks.watch?.feed(chunk);
        append(chunk);
        if (!timer) timer=setTimeout(paint,50);
      }
      try {
        session=hardware.connect({owner,baudRate:Number(baud.value),receive,output:true,signal:life.signal});
        controls();
        await session.done;
        status.textContent='Port closed. The device may still be running.';
      } catch (error) {
        checks.record.connection(error.name==='NotFoundError'?'No port selected':'Connection failed or lost');
        status.textContent=DeckHardware.message(error);
      } finally {
        session=undefined;
        checks.watch?.disconnect();
        checks.record.connection('Session ended · '+received+' B received · '+sent+' B sent');
        if (!life.signal.aborted) {
          paused=false;
          append(decoder.decode());
          paint();
          controls();
        }
      }
    };
    disconnect.onclick=()=>session?.stop();
    enabled.onchange=()=>{
      if (!enabled.checked) resetSend();
      controls();
    };
    const line=()=>command.value+endings[ending.value];
    review.onclick=()=>{
      if (review.disabled) return;
      const text=line(),bytes=new TextEncoder().encode(text);
      if (!command.value || bytes.length>256 || /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(command.value)) {
        feedback.textContent='Enter one line of printable text. Include the ending in the 256 byte limit.';
        return;
      }
      reviewed={text,bytes};
      feedback.textContent='';
      preview.textContent='Send '+bytes.length+' bytes to '+hardware.state.device+'? '+JSON.stringify(text);
      hex.textContent=Array.from(bytes,n=>n.toString(16).padStart(2,'0')).join(' ');
      controls();
      cancel.focus();
    };
    cancel.onclick=()=>{reviewed=undefined;controls();command.focus();};
    send.onclick=async()=>{
      if (send.disabled || !connected() || !reviewed || sending || !enabled.checked) return;
      const {text,bytes}=reviewed;
      reviewed=undefined;
      if (line()!==text) {controls();return;}
      sending=true;
      controls();
      feedback.textContent='Sending…';
      try {
        await checks.record.transmit(bytes.length,()=>session.send(bytes));
        sent+=bytes.length;
        paint();
        command.value='';
        feedback.textContent='Sent '+bytes.length+' bytes. Check the device response.';
      } catch (error) {
        feedback.textContent=DeckHardware.message(error);
      } finally {
        sending=false;
        controls();
      }
    };
    paint();
    document.body.append(panel);
    panel.showModal();
  }
  signal.addEventListener('abort',close,{once:true});
  button.onclick=open;
  return {open,close};
}
