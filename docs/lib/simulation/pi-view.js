'use strict';

// The physical copy belongs to this dialog. Never overwrite the simulator
// session or assume that a guide still describes a rewired circuit.
function DeckPiView(body,add,snapshot,current,signal,checks) {
  const P=DeckPiDeployment;
  const {plan,buffer,path,text}=snapshot;
  const {profile}=DeckDeployment.resolve(plan);
  const listing=P.listing(profile,plan.base.document,DeckCircuitCatalog);
  const box=add(body,'section','','pi-deployment');
  function node(parent,tag,id,label,style) {
    const n=add(parent,tag,label,style);
    n.id='pi-'+id;
    return n;
  }
  function button(parent,id,label,primary=false) {
    const b=node(parent,'button',id,label,primary?'btn primary':'btn');
    b.type='button';
    return b;
  }
  function channel(id) {
    const n=node(box,'textarea',id);
    n.hidden=true;
    return n;
  }
  node(box,'h3','title','Python 3 hardware copy');
  add(box,'p','Review BCM pins and dependencies against your actual wiring. This copy is separate from the simulation. Download it before closing to keep edits.');
  if (listing && listing.guide!==snapshot.guide) {
    const a=add(box,'a','Check the original wiring guide ↗');
    a.href=DeckResources.urlFor(listing.guide+'#setup');
    a.target='_blank';
    a.rel='noopener';
  }
  const sources=add(box,'div','','hardware-row');
  const original=button(sources,'guide','Use wiring example');
  const draft=button(sources,'draft','Copy open draft');
  const label=node(box,'p','origin','Paste a Python 3 program or copy and port the open draft.');
  const source=node(box,'textarea','source');
  source.setAttribute('aria-label','Raspberry Pi OS Python 3 source');
  source.placeholder='Paste your Python 3 code here';
  source.spellcheck=false;
  source.rows=10;
  const validation=node(box,'p','validation','','deployment-warning');
  validation.setAttribute('role','status');
  validation.hidden=true;
  const requirements=node(box,'p','packages');
  requirements.hidden=true;
  const save=button(box,'download','Download main.py',true);
  const local=add(box,'details');
  add(local,'summary','Run from a terminal on the Pi');
  add(local,'p','Save main.py in a new folder. From that folder, check the program and isolate loads before starting it.');
  add(local,'pre','python3 -u main.py');
  add(local,'p','Stop with Ctrl+C and confirm the outputs are idle.');
  const row=add(box,'div','','hardware-row');
  add(row,'strong','Optional SFTP transfer');
  const check=button(row,'check','Check pairing');
  const disconnect=button(row,'disconnect','Disconnect');
  const info=node(box,'p','pairing');
  const controls=add(box,'div','','hardware-row');
  const review=button(controls,'review','Review for transfer');
  const transfer=button(controls,'transfer','Transfer to Pi',true);
  const cancel=button(controls,'cancel','Cancel');
  const status=node(box,'p','status');
  status.setAttribute('role','status');
  const commands=node(box,'div','commands');
  const helper=channel('helper'),request=channel('request'),response=channel('response');
  const notify=action=>document.dispatchEvent(new Event('deck2000-builder-'+action));
  let sample,target,prepared,operation,linked=false,checking=false,sending=false,revision=0,edited=false;
  function say(message='',error=false) {
    status.textContent=message;
    status.hidden=!message;
    status.toggleAttribute('data-error',error);
  }
  function live() {
    const now=current();
    if (signal.aborted || now.plan!==plan || now.path!==path || now.buffer!==buffer || now.text!==text ||
        now.changed || now.locked || now.plan.fault || DeckDeployment.resolve(now.plan).reason)
      throw Error('Stop simulation, check the circuit and assignment, then reopen Put on controller.');
  }
  function update() {
    const busy=checking || sending;
    source.readOnly=sending;
    original.hidden=!sample;
    original.disabled=sending;
    draft.disabled=sending || !buffer || typeof text!=='string' || !/\.py$/i.test(path);
    save.disabled=!source.value.trim() || !validation.hidden || sending;
    check.hidden=disconnect.hidden=!linked;
    check.disabled=busy;
    review.hidden=!target || !!prepared;
    review.disabled=busy || save.disabled;
    transfer.hidden=!prepared;
    transfer.disabled=busy || !prepared;
    cancel.hidden=!prepared && !checking;
    request.value=prepared?JSON.stringify(prepared):'';
  }
  function clear() {
    ++revision;
    prepared=null;
    commands.hidden=true;
    commands.replaceChildren();
    say();
    update();
  }
  function edit(origin,changed=false) {
    edited=changed;
    label.textContent=origin;
    requirements.textContent=P.requirements(source.value).join(' ');
    requirements.hidden=!requirements.textContent;
    validation.hidden=true;
    if (source.value.trim()) {
      try {P.checkSource(source.value);}
      catch (error) {
        validation.hidden=false;
        validation.textContent=error.message;
      }
    }
    clear();
  }
  function replace(value,origin) {
    if (source.value && source.value!==value && !window.confirm('Replace the hardware copy in this panel?')) return;
    source.value=value;
    edit(origin);
  }
  const guideName='Wiring example · '+(listing?.label || '')+' · Original pin assignments';
  original.onclick=()=>replace(sample,guideName);
  draft.onclick=()=>replace(text,'Copy of the open draft · Port virtual MicroPython calls before use');
  source.oninput=()=>edit('Edited hardware copy · main.py',true);
  save.onclick=()=>{
    try {
      live();
      P.checkSource(source.value);
      DeckResources.download('main.py',new Blob([source.value],{type:'text/x-python;charset=utf-8'}));
      edited=false;
    } catch (error) {say(error.message,true);}
  };
  function connected(data) {
    checking=sending=false;
    target=null;
    linked=!!data;
    clear();
    info.textContent='Click Deck2000 Builder on the Chrome toolbar to check your paired Pi. See the programming manual for setup. No program starts automatically.';
    if (data) {
      try {
        if (data.error) throw Error(String(data.error).slice(0,512));
        if (data.board!==profile.id) throw Error('The paired Pi model differs from this circuit. Check your local pairing.');
        target=P.pair(profile.piModel,data.host);
        info.textContent='Paired destination · '+target.host+' · Verify the physical model and SSH identity. Transfer creates a new folder and checks the file without running it.';
      } catch (error) {info.textContent=error.message;}
    }
    update();
  }
  helper.oninput=()=>{
    linked=checking=true;
    target=null;
    clear();
    info.textContent='Checking the local pairing…';
  };
  helper.onchange=()=>{
    if (signal.aborted) return;
    const interrupted=sending;
    if (interrupted) operation?.fail();
    try {connected(JSON.parse(helper.value));}
    catch {connected({error:'Invalid helper response. Check the extension installation.'});}
    if (interrupted) say('Transfer interrupted. Check the Pi for an incomplete copy.',true);
  };
  review.onclick=async()=>{
    const ticket=++revision;
    try {
      live();
      const req=await P.request(target,source.value);
      if (ticket!==revision || signal.aborted) return;
      live();
      prepared=req;
      update();
      say('Review all of main.py for '+req.host+' · SHA-256 '+req.sha256);
    } catch (error) {say(error.message,true);}
  };
  response.oninput=()=>{
    response.disabled=true;
    if (!prepared || sending || checking) return;
    try {
      live();
      if (source.value!==prepared.source) throw Error('Source changed. Review it again.');
      operation=checks.begin('Pi file copy','main.py · SHA-256 '+prepared.sha256,'Paired SSH destination');
      operation.start();
      sending=true;
      response.disabled=false;
      update();
      say('Transferring and checking main.py on '+target.host+'…');
    } catch (error) {clear();say(error.message,true);}
  };
  response.onchange=()=>{
    if (signal.aborted || !sending) return;
    sending=false;
    const sent=prepared;
    clear();
    try {
      const result=JSON.parse(response.value);
      if (result.error) throw Error(String(result.error).slice(0,512));
      const folder=P.receipt(result,sent);
      operation.verified(P.checkSource(sent.source).length);
      live();
      if (source.value!==sent.source) throw Error('The current copy differs from the transferred version.');
      say('Verified '+folder+'/main.py on '+sent.host+'. The program has not started. Stop a foreground run with Ctrl+C.');
      add(commands,'p','Connect from your own terminal.');
      add(commands,'pre','ssh -oStrictHostKeyChecking=yes '+sent.host);
      add(commands,'p','On the Pi, check the file and dependencies, then run in the foreground.');
      add(commands,'pre','cd '+folder+' && python3 -u main.py');
      commands.hidden=false;
    } catch (error) {operation.fail();say('Check the Pi before running anything. '+error.message,true);}
  };
  cancel.onclick=()=>{
    const interrupted=sending;
    if (interrupted) operation?.fail();
    notify('cancel');
    if (checking) connected(null);
    sending=false;
    clear();
    say(interrupted?'Transfer interrupted. Inspect the Pi for an incomplete copy.':'Review cancelled.');
  };
  signal.addEventListener('abort',()=>notify('cancel'),{once:true});
  connected(null);
  notify('open');
  if (listing) {
    label.textContent='Looking for a Python 3 wiring example…';
    DeckResources.script('lib/wiring.js').then(()=>{
      if (signal.aborted) return;
      sample=P.example(listing,DeckWiring);
      original.hidden=!sample;
      if (edited || source.value) return;
      if (sample) replace(sample,guideName);
      else label.textContent='No Python 3 listing for this wiring. Paste your code or port the draft.';
    }).catch(()=>{if (!signal.aborted && !edited && !source.value) label.textContent='Cannot load the guide. Paste your Python 3 source.';});
  }
  return ()=>sending?window.confirm('Interrupt the transfer? A partial file may remain on the Pi.'):
    !edited || window.confirm('Close without downloading the edited hardware copy?');
}
