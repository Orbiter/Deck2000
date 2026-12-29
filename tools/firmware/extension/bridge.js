'use strict';

// This entire closure runs in the extension's isolated world. Page events
// may restore the last status or cancel work, never initiate a local command.
(()=>{
  const pi=()=>document.querySelector('dialog[open] #pi-helper');
  const panel=()=>pi() || document.querySelector('dialog[open] #firmware-helper');
  if (!panel()) {
    alert('Open Program → Firmware builds for a classic Nano or Put on controller for a Raspberry Pi computer.');
    return;
  }
  if (globalThis.deckBuilder) {globalThis.deckBuilder();return;}
  const listeners=new AbortController();
  const options={signal:listeners.signal,capture:true};
  const get=id=>document.getElementById((pi()?'pi-':'firmware-')+id);
  const last={};
  let stop;
  function notify(node,value) {
    node.value=JSON.stringify(value);
    node.dispatchEvent(new Event('change'));
  }
  function run(message,callback) {
    let port,timer;
    function finish(reply) {
      if (stop!==finish) return;
      stop=null;
      clearTimeout(timer);
      port?.disconnect();
      if (reply) callback(reply);
    }
    stop=finish;
    try {
      port=chrome.runtime.connect({name:'org.deck2000.builder'});
      port.onMessage.addListener(finish);
      port.onDisconnect.addListener(()=>{
        const error=chrome.runtime.lastError;
        finish({error:error?.message || 'Builder disconnected. Reload the page and reconnect the extension.'});
      });
      timer=setTimeout(()=>finish({error:'Local helper timed out. Check the destination or tools and retry.'}),
        message.check || message.piCheck?20000:message.piTransfer?70000:130000);
      port.postMessage(message);
    } catch (error) {finish({error:error.message});}
  }
  function submit() {
    const input=get('request'),response=get('response');
    const file=!!pi();
    if (stop || !panel() || get(file?'transfer':'compile').disabled || !input?.value) return;
    const raw=input.value,request=JSON.parse(raw);
    if ((file?get('source').value:get('source').textContent)!==request.source) {
      notify(response,{id:request.id,error:'Source preview changed. Prepare a new request.'});
      return;
    }
    if (file) {
      const target=last.pi;
      if (!target?.host || target.host!==request.host || target.board!==request.board) return;
      if (!confirm('Copy the reviewed main.py to '+target.host+' via SFTP?\nPaired board: '+target.board+
          '\nA new folder will be created. The program will not run.')) return;
    } else if (!confirm('Compile '+request.name+' ('+request.profile+') with Arduino CLI on this computer?\nOnly compile trusted source and packages. No upload will start.')) return;
    if (input!==get('request') || input.value!==raw) return;
    response.dispatchEvent(new Event('input'));
    if (response.disabled) return;
    run(file?{piTransfer:request}:{request},reply=>{
      if (panel() && get('request')===input && input.value===raw)
        notify(response,reply.error?{id:request.id,error:reply.error}:reply);
    });
  }
  function check(offerBuild=false) {
    const helper=panel();
    if (!helper || stop) return;
    const kind=pi()?'pi':'nano';
    const pending=kind==='nano' && offerBuild && get('request').value;
    helper.dispatchEvent(new Event('input'));
    run(kind==='pi'?{piCheck:true}:{check:true},reply=>{
      last[kind]=reply;
      if (helper!==panel()) return;
      notify(helper,reply);
      if (pending && pending===get('request').value && !reply.error && !reply.problem) submit();
    });
  }
  document.addEventListener('click',event=>{
    if (!event.isTrusted || !panel()) return;
    if (event.target===get('check')) check();
    if (event.target===get(pi()?'transfer':'compile')) submit();
    if (event.target===get('disconnect')) {
      stop?.();
      listeners.abort();
      delete globalThis.deckBuilder;
      notify(panel(),null);
    }
  },options);
  document.addEventListener('deck2000-builder-open',()=>{
    const info=last[pi()?'pi':'nano'];
    if (panel() && info) notify(panel(),info);
  },options);
  document.addEventListener('deck2000-builder-cancel',()=>stop?.(),options);
  window.addEventListener('pagehide',()=>stop?.(),options);
  globalThis.deckBuilder=()=>check(true);
  globalThis.deckBuilder();
})();
