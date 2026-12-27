'use strict';

// Each editor supplies its current snapshot and publishes accepted revisions.
// Store only the editable data. Prepare derived views again on undo and redo.
const DeckEditHistory=(()=>{
  function create({limit,read,prepare=value=>value,save,publish,canEdit,onError}) {
    if (!Number.isInteger(limit) || limit<0) throw Error('Invalid undo limit.');
    // read() returns a stable, plain-data snapshot. Edits mutate a private
    // clone. prepare() and save() must leave their input untouched.
    const past=[],future=[];
    let pending=null;
    const available=()=>!pending && (!canEdit || canEdit());
    function failed(error) {
      pending=null;
      if (!onError) throw error;
      onError(error);
      return false;
    }
    function apply(action,from,to,change,unchanged) {
      if (!available() || (from && !from.length)) return false;
      const entry=from?.at(-1);
      const label=entry?entry.label:action;
      let before,next,value,write;
      function accept(saved) {
        if (saved===false) return failed(Error('The change could not be saved.'));
        if (from) from.pop();
        else future.length=0;
        to.push({label,snapshot:before});
        if (to.length>limit) to.shift();
        pending=null;
        publish(next,action);
        return value??true;
      }
      // A queued autosave accepts synchronously. A revision-checked writer
      // must succeed before the history cursor or a view can advance.
      pending=true;
      try {
        before=read();
        const draft=entry?entry.snapshot:structuredClone(before);
        if (!from) {
          value=change(draft);
          if (JSON.stringify(draft)===JSON.stringify(before)) {
            pending=null;
            return unchanged;
          }
        }
        next=prepare(draft);
        write=save?.(next);
      } catch (error) {return failed(error);}
      if (!write?.then) return accept(write);
      pending=Promise.resolve(write).then(accept,failed);
      return pending;
    }
    return {
      get pending() {return pending;},
      get available() {return available();},
      get canUndo() {return available() && !!past.length;},
      get canRedo() {return available() && !!future.length;},
      get undoLabel() {return past.at(-1)?.label;},
      get redoLabel() {return future.at(-1)?.label;},
      change:(label,edit,{ifUnchanged=false}={})=>apply(label,null,past,edit,ifUnchanged),
      undo:()=>apply('undo',past,future),
      redo:()=>apply('redo',future,past)
    };
  }
  return {create};
})();

// Route keyboard commands through the same buttons as pointer clicks. Code
// and form controls keep their native text-editing history.
const DeckHistoryControls=(()=>{
  function shortcut(event) {
    if (event.defaultPrevented || event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey) ||
        event.target?.isContentEditable || event.target?.matches?.('input,select,textarea,[contenteditable]')) return;
    const key=event.key.toLowerCase();
    if (key==='z') return event.shiftKey?'redo':'undo';
    if (key==='y' && !event.shiftKey) return 'redo';
  }
  function handle(event,undo,redo) {
    const action=shortcut(event);
    if (!action) return;
    event.preventDefault();
    const button=action==='undo'?undo:redo;
    if (!button.disabled) button.click();
  }
  function refresh(session,undo,redo,locked=false) {
    undo.disabled=locked || !session?.canUndo;
    redo.disabled=locked || !session?.canRedo;
    undo.title='Undo'+(session?.undoLabel?' '+session.undoLabel:'')+' · Ctrl/Cmd + Z';
    redo.title='Redo'+(session?.redoLabel?' '+session.redoLabel:'')+' · Ctrl/Cmd + Shift + Z or Ctrl + Y';
  }
  return {shortcut,handle,refresh};
})();
