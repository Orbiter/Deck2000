'use strict';

// A hardware build uses the same open buffer as Program, but has no access to
// simulation compilation, replay or the serial connection.
function DeckFirmwareBuildView(button,signal,current,locate,reviewUpload) {
  const B=DeckFirmwareBuild;
  function supports(plan) {
    if (plan?.mode!=='nano') return false;
    const {profile,robot,virtual}=DeckDeployment.resolve(plan);
    return profile?.build==='nano-avr' && profile.id===B.board && !robot && !virtual;
  }
  let dialog;
  const notify=action=>document.dispatchEvent(new Event('deck2000-builder-'+action));
  function close() {
    if (!dialog) return;
    notify('cancel');
    dialog.close();
    dialog.remove();
    dialog=null;
  }
  signal.addEventListener('abort',close,{once:true});
  window.addEventListener('pagehide',close,{signal});
  function open(processor) {
    const snapshot=current();
    if (signal.aborted || dialog || !supports(snapshot.plan)) return;
    const {plan,path,buffer,text}=snapshot;
    const name=path?.split('/').pop();
    const panel=dialog=document.createElement('dialog');
    panel.className='library-dialog deployment-panel firmware-panel';
    panel.setAttribute('aria-labelledby','firmware-title');
    panel.onkeydown=event=>event.stopPropagation();
    panel.oncancel=event=>{event.preventDefault();close();};
    function add(parent,tag,label,id,style) {
      const node=document.createElement(tag);
      if (label) node.textContent=label;
      if (id) node.id='firmware-'+id;
      if (style) node.className=style;
      parent.append(node);
      return node;
    }
    function action(parent,label,id,primary=false) {
      const b=add(parent,'button',label,id,primary?'btn primary':'btn');
      b.type='button';
      return b;
    }
    const header=add(panel,'div','','','parameter-heading');
    const heading=add(header,'div');
    add(heading,'small','Arduino Nano V3 · Via local helper');
    const title=add(heading,'h2','Firmware builds','title');
    title.tabIndex=-1;
    title.autofocus=true;
    const body=add(panel,'div','','','parameter-body');
    add(body,'strong',path?(name+(snapshot.dirty?' · Unsaved edits':'')):'No draft open');
    add(body,'p','Compile trusted code on this computer. Uploading is a separate step.');
    const builder=add(body,'section','','builder');
    const local=add(builder,'div','','','hardware-row');
    const connection=add(local,'strong','Local builder','connection');
    const check=action(local,'Check again','check');
    const disconnect=action(local,'Disconnect','disconnect');
    const helper=add(builder,'textarea','','helper');
    helper.hidden=true;
    const summary=add(builder,'p','','setup');
    summary.setAttribute('role','status');
    const hints=add(builder,'p','','libraries');
    const help=add(builder,'details','','help');
    add(help,'summary','Set up local compilation');
    add(help,'p','Install Node.js 22 or later, Arduino CLI and Arduino AVR Boards 1.8.8. From the Deck2000 checkout, check the installed tools.');
    add(help,'pre','node tools/firmware/build.cjs --check');
    add(help,'p','For direct builds in Chrome on macOS and Linux, follow Builder setup below. Enable file URL access for a local checkout. Other browsers can use request and result files.');
    const settings=add(body,'div','','','hardware-row');
    const cpu=add(add(settings,'label','Processor '),'select','','processor');
    for (const p of B.profiles) cpu.add(new Option(p.label,p.id));
    if (processor) cpu.value=B.profile(processor).id;
    const prepare=action(settings,'Prepare build','prepare',true);
    const status=add(body,'p','','status');
    status.setAttribute('role','status');
    const pending=add(body,'section','','pending');
    pending.hidden=true;
    const description=add(pending,'strong','','description');
    const source=add(pending,'pre','','source');
    source.tabIndex=0;
    const buttons=add(pending,'div','','','hardware-row');
    const compile=action(buttons,'Compile locally','compile',true);
    const cancel=action(buttons,'Cancel request','cancel');
    const bridge=add(pending,'textarea','','request');
    bridge.hidden=true;
    const delivery=add(pending,'textarea','','response');
    delivery.hidden=true;
    const manual=add(pending,'details');
    add(manual,'summary','Build without the extension');
    const command=add(manual,'pre','','command');
    const download=action(manual,'Download request','download');
    const intake=add(body,'details','','import');
    add(intake,'summary','Import a trusted local build result');
    const paste=add(intake,'textarea','','paste');
    paste.placeholder='Drop a .result.json file here or paste its contents';
    paste.setAttribute('aria-label','Compiler result JSON');
    paste.spellcheck=false;
    const accept=action(intake,'Import result','accept');
    add(body,'h3','Local history');
    const history=add(body,'select','','history');
    history.setAttribute('aria-label','Stored builds');
    const details=add(body,'section','','detail');
    const actions=add(panel,'div','','','parameter-actions');
    action(actions,'Close','close').onclick=close;
    const instructions=add(actions,'a','Builder setup ↗','','btn');
    instructions.href=DeckResources.urlFor(DeckDeployment.manual+'#firmware-builds');
    instructions.target='_blank';
    instructions.rel='noopener';
    let store,request,revision,busy=false,selection=0;
    let linked=false,ready=false,checking=false,compiling=false;
    const visible=()=>dialog===panel;
    function report(message,error=false) {
      status.textContent=message;
      status.toggleAttribute('data-error',error);
    }
    function valid() {
      const now=current();
      return visible() && now.buffer===buffer && now.text===text && now.path===path &&
        plan===now.plan && !now.changed && !now.locked && !DeckDeployment.resolve(now.plan).reason;
    }
    function requireDraft() {
      if (!buffer || !name || !/\.ino$/i.test(name)) throw Error('Open an .ino draft in Program first.');
      if (!valid()) throw Error('Draft or circuit unavailable. Stop simulation, check the assignment and reopen Firmware builds.');
    }
    function controls() {
      const active=busy || checking || compiling;
      cpu.disabled=active || !!request;
      prepare.disabled=active || !!request || !store || !buffer;
      history.disabled=active || !history.value;
      accept.disabled=active || !store;
      check.hidden=disconnect.hidden=!linked;
      check.disabled=active;
      disconnect.disabled=busy;
      compile.hidden=!linked;
      compile.disabled=active || !request || !ready;
      compile.textContent=compiling?'Compiling…':'Compile locally';
      download.disabled=active;
      cancel.disabled=busy;
      pending.hidden=!request;
      bridge.value=request?JSON.stringify(request):'';
    }
    function setup(info) {
      checking=ready=false;
      linked=!!info;
      hints.hidden=true;
      connection.textContent='Local builder · Optional';
      help.hidden=false;
      summary.textContent='Click Deck2000 Builder in the Chrome toolbar to check this tab. You can also prepare a request and build with files.';
      summary.removeAttribute('data-error');
      if (info) {
        try {
          if (info.error) throw Error(String(info.error).slice(0,512));
          const status=B.builderStatus(info,text);
          if (!status.ready) throw Error(info.problem);
          ready=true;
          help.hidden=true;
          connection.textContent='Local builder · Ready';
          summary.textContent='Arduino CLI '+info.cli+' · '+info.core+' · '+info.compiler;
          if (info.libraries.length) summary.textContent+=' · '+info.libraries.join(', ').replaceAll('_',' ');
          if (status.missing.length) {
            hints.textContent='Check Library Manager for '+status.missing.join(', ')+'. Then check again.';
            hints.hidden=false;
          }
        } catch (error) {
          connection.textContent='Local builder · Setup required';
          summary.textContent=error.message;
          summary.setAttribute('data-error','');
        }
      }
      controls();
    }
    helper.oninput=()=>{
      checking=linked=true;
      ready=false;
      hints.hidden=true;
      connection.textContent='Local builder · Checking…';
      summary.removeAttribute('data-error');
      summary.textContent='Checking Arduino CLI and the Nano profiles without sending your sketch.';
      controls();
    };
    helper.onchange=()=>{
      if (!visible()) return;
      let info;
      try {info=B.parse(helper.value);} catch (error) {info={error:error.message};}
      if (!info && compiling) {
        compiling=false;
        report('Builder disconnected. The pending request can still be downloaded.');
      }
      setup(info);
    };
    function reset() {
      request=null;
      source.textContent=delivery.value='';
      controls();
    }
    async function perform(task) {
      if (busy || checking || compiling || !visible()) return;
      busy=true;
      controls();
      try {await task();}
      catch (error) {if (visible()) report(error.message||String(error),true);}
      finally {busy=false;if (visible()) controls();}
    }
    async function snapshotRequest() {
      requireDraft();
      const req=await B.draft(snapshot,cpu.value);
      requireDraft();
      return req;
    }
    function save(filename,content,type='application/json') {
      DeckResources.download(filename,new Blob([content],{type}));
    }
    async function show() {
      const ticket=++selection,id=history.value;
      details.replaceChildren();
      if (!id) {add(details,'p','No local builds yet.');return;}
      let result;
      try {result=await store.read(id);} catch {}
      if (!visible() || ticket!==selection) return;
      const row=add(details,'div','','','hardware-row');
      const remove=action(row,'Delete record','delete');
      remove.onclick=()=>perform(async()=>{
        if (window.confirm('Delete this build record and its stored snapshot?')) {
          await store.remove(id);
          await refresh();
          report('Build record deleted.');
        }
      });
      if (!result) {
        add(details,'p','Unreadable build or failed integrity check. Rebuild before use.');
        return;
      }
      const {target,success,log,artifact,diagnostics,libraries,compiler,cli,core}=result;
      const match=valid() && result.request.inputs===revision;
      add(details,'strong',(success?'Compiled':'Failed')+' · '+(match?'Current draft and target':'Different draft, wiring or processor'),'match');
      add(details,'p',target.fqbn+' · '+core+' · Arduino CLI '+cli+' · '+compiler);
      if (libraries.length) add(details,'p','Libraries · '+libraries.join(', '));
      if (!success && !diagnostics.length) add(details,'pre',log || 'No compiler diagnostic available.');
      if (artifact) {
        add(details,'p','Flash '+result.flash+' / '+target.flash+' B · Static RAM '+result.ram+' / '+target.ram+' B');
        if (match && reviewUpload) {
          const review=action(row,'Review upload…','upload',true);
          review.onclick=()=>perform(async()=>{
            if (request) throw Error('Finish or cancel the pending build before reviewing an upload.');
            const req=await snapshotRequest();
            await store.latest(req.inputs,result.digest);
            requireDraft();
            if (ticket===selection) {
              close();
              reviewUpload({profile:req.profile,digest:result.digest});
            }
          });
        }
        const hex=action(row,'Download HEX','hex');
        hex.disabled=!match;
        hex.onclick=()=>perform(async()=>{
          const checked=await store.read(id);
          if ((await snapshotRequest()).inputs!==checked.request.inputs || checked.digest!==result.digest)
            throw Error('Build changed or out of date. Rebuild before exporting.');
          save(name.slice(0,-4)+'.hex',checked.artifact.hex,'application/octet-stream');
        });
      }
      for (const d of diagnostics.slice(0,12)) {
        const jump=match && d.file==='DeckSketch.ino' && d.line>0;
        const line=(d.file==='DeckSketch.ino'?result.request.name:d.file)+(d.line?' · '+d.line+':'+d.column:'');
        const label=add(details,'p');
        if (jump) action(label,line).onclick=()=>{if (valid()) {close();locate(d.line,d.column||1);}};
        else add(label,'strong',line);
        add(label,'span',' '+d.message);
      }
      const info=add(details,'details');
      add(info,'summary','Compiler log, source and checksums');
      add(info,'pre',log || 'No compiler messages.');
      add(info,'pre','Source · SHA-256\n'+result.sourceSha256+'\nBuild inputs · SHA-256\n'+result.request.inputs+
        (artifact?'\nHEX · '+artifact.bytes+' bytes · SHA-256\n'+artifact.sha256:''));
      add(info,'pre',result.request.source);
      if (match) action(info,'Export build record','export').onclick=()=>{
        if (valid() && result.request.inputs===revision) save('build-'+id+'.result.json',JSON.stringify(result));
      };
    }
    async function refresh(selected) {
      const items=await store.list();
      if (!visible()) return;
      history.replaceChildren();
      for (const item of items) {
        const label=item.invalid?'Unreadable · '+item.id.slice(0,8):new Date(item.time).toLocaleString()+
          ' · '+item.name+' · '+B.profile(item.profile).label+' · '+(item.success?'Compiled':'Failed');
        history.add(new Option(label,item.id));
      }
      history.value=selected || items[0]?.id || '';
      await show();
    }
    async function update() {
      revision=null;
      try {revision=(await snapshotRequest()).inputs;report('Arduino AVR Boards 1.8.8 · 16 MHz · Application HEX only.');}
      catch (e) {report(e.message,true);}
    }
    history.onchange=()=>perform(show);
    cpu.onchange=()=>perform(async()=>{await update();await show();});
    prepare.onclick=()=>perform(async()=>{
      request=await snapshotRequest();
      source.textContent=request.source;
      description.textContent=request.name+' · '+B.profile(request.profile).fqbn;
      command.textContent='node tools/firmware/build.cjs request-'+request.id+'.json';
      report('Review the complete source before compiling. Keep this panel open for the result.');
    });
    download.onclick=()=>{if (request && valid()) save('request-'+request.id+'.json',JSON.stringify(request));};
    cancel.onclick=()=>{
      notify('cancel');
      compiling=false;
      if (checking) setup({error:'Check cancelled. Choose Check again.'});
      reset();
      report('Request cancelled. Any late reply will be ignored.');
    };
    async function receive(json,fromHelper) {
      if (fromHelper && !request) return;
      const data=B.parse(json);
      if (fromHelper && data.error && data.id===request.id) throw Error(String(data.error).slice(0,1000));
      const checked=await B.verify(data,request);
      if (fromHelper && !visible()) return;
      if (request && (await snapshotRequest()).inputs!==checked.request.inputs)
        throw Error('The active sketch or target changed. Prepare a new request.');
      if (!visible()) return;
      const result=await store.save(checked,request);
      reset();
      paste.value='';
      intake.open=false;
      await refresh(result.request.id);
      report(result.success?'Stored application HEX and checked its bytes. Hardware remains untested.':
        'Build failed. Review the diagnostics below.',!result.success);
    }
    delivery.oninput=()=>{
      delivery.disabled=true;
      if (!request || compiling || checking || busy) return;
      try {requireDraft();} catch (error) {report(error.message,true);return;}
      compiling=true;
      delivery.disabled=false;
      controls();
      report('Compiling locally with Arduino CLI…');
    };
    delivery.onchange=()=>{
      compiling=false;
      return perform(()=>receive(delivery.value,true));
    };
    accept.onclick=()=>perform(()=>receive(paste.value,false));
    paste.ondragover=e=>e.preventDefault();
    paste.ondrop=e=>{
      e.preventDefault();
      const file=e.dataTransfer.files[0];
      if (!file) return;
      perform(async()=>{
        if (file.size>700000) throw Error('Build result too large.');
        paste.value=await file.text();
        report('Review the imported result, then choose Import result.');
      });
    };
    document.body.append(panel);
    panel.showModal();
    setup(null);
    notify('open');
    return perform(async()=>{
      store=B.history(await window.vfsReady);
      await update();
      await refresh();
    });
  }
  button.onclick=()=>open();
  return {open,close,supports};
}
