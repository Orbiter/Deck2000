'use strict';

// One binding per visible design. Hosts own navigation and any program
// drafts. Only the store can advance the revision used for the next write.
const DeckDesignRecovery=(()=>{
  function bind(session,{status,before,onCopy,onReload,onRetry,onChange,blocked,protect}) {
    const box=document.createElement('aside');
    box.className='design-recovery';
    box.hidden=true;
    const message=document.createElement('div'),detail=document.createElement('div');
    message.setAttribute('role','alert');
    detail.setAttribute('role','status');
    box.append(message);
    const buttons=[];
    let running=false,disposed=false,discarded;
    const guarded=()=>session.guarded && discarded!==session.data;
    function action(label,task) {
      const button=document.createElement('button');
      button.type='button';
      button.className='btn';
      button.textContent=label;
      button.onclick=async()=>{
        if (running || disposed) return;
        detail.textContent=blocked?.()||'';
        if (detail.textContent) return;
        running=true;
        for (const b of buttons) b.disabled=true;
        try {await task();}
        catch (error) {
          detail.textContent=error.code==='ENOENT'?'The saved file is missing. Keep your version with a copy or download.':
            error.name==='SyntaxError'?'The saved file is unreadable. Your open version is unchanged.':error.message;
        }
        finally {
          running=false;
          for (const b of buttons) b.disabled=false;
        }
      };
      buttons.push(button);
      box.append(button);
      return button;
    }
    const retry=action('Retry save',()=>session.confirmed && session.dirty?onRetry():session.retry());
    action('Save a copy',async()=>{
      const name=window.prompt('Name the recovered copy',session.data.name.slice(0,110)+' copy');
      if (name===null) return;
      const copy=await session.copy(name);
      if (!disposed) await onCopy(copy);
    });
    action('Download JSON',()=>DeckResources.json(session.data.id+'.json',session.data));
    action('Reload saved',async()=>{
      const current=await session.readSaved();
      if (disposed || !confirmDiscard()) return;
      if (onReload) await onReload(current);
      else {
        discarded=session.data;
        location.reload();
      }
    });
    // Internal view changes don't fire beforeunload. Keep the candidate
    // guarded until either the write or an explicit recovery succeeds.
    async function leave() {
      if (running || disposed) return false;
      if (!session.dirty || await session.flush()) return !disposed;
      return !disposed && confirmDiscard();
    }
    function confirmDiscard() {
      return !guarded() || window.confirm('Discard the unsaved changes to “'+session.data.name+'”?');
    }
    box.append(detail);
    if (before) before.before(box);
    else status.after(box);
    function render() {
      status.textContent=session.status;
      status.toggleAttribute('data-error',session.failed);
      const reveal=box.hidden && session.failed;
      box.hidden=!session.failed;
      if (session.failed) {
        retry.hidden=session.state==='conflict';
        retry.textContent=session.dirty?'Retry save':'Check again';
        const local=!session.dirty?'The open version is still available here.':
          session.confirmed?'The board still shows the last accepted edit. A copy or download includes the pending edit.':
          'Your unsaved edits are still open here.';
        const note=session.data.kind==='circuits'?' Copies include the circuit and settings only.':'';
        message.textContent=session.status+' '+local+note;
        if (reveal) box.scrollIntoView({block:'nearest'});
      } else detail.textContent='';
      onChange?.();
    }
    function unload(event) {
      if (!guarded()) return;
      event.preventDefault();
      event.returnValue=true;
    }
    function check(event) {
      if (event.type==='focus' || event.persisted) void session.verify();
    }
    const unsubscribe=session.subscribe(render);
    const unprotect=protect?.(session);
    window.addEventListener('beforeunload',unload);
    window.addEventListener('focus',check);
    window.addEventListener('pageshow',check);
    return {
      confirmDiscard,leave,
      dispose() {
        if (disposed) return;
        disposed=true;
        unsubscribe();
        unprotect?.();
        window.removeEventListener('beforeunload',unload);
        window.removeEventListener('focus',check);
        window.removeEventListener('pageshow',check);
        box.remove();
      }
    };
  }
  return {bind};
})();
