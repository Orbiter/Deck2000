'use strict';

// Own one controller draft revision. Editors own their text and undo stacks.
// A verified image belongs to one target, buffer, path and normalized source.
const DeckProgramSession=(()=>{
  function same(a,b) {
    return !!a && !!b && a.target===b.target && a.mode===b.mode && a.buffer===b.buffer &&
      a.path===b.path && a.source===b.source;
  }
  function create({read,validate,notify}) {
    const builds=DeckSimulationSync.scope();
    let revision,compiled,checking=false;
    function reset() {
      builds.cancel();
      revision=compiled=undefined;
      checking=false;
    }
    function changed() {
      if (same(revision,read())) return false;
      reset();
      return true;
    }
    async function build(action='Run') {
      const draft=read();
      if (!draft) throw Error('Open an editable controller program.');
      if (!same(revision,draft)) reset();
      revision=draft;
      const valid=builds.begin();
      function check() {
        if (!valid() || !same(draft,read())) throw Error('The active program or circuit changed.');
      }
      checking=true;
      notify?.({action,draft,checking});
      try {
        if (validate) await validate(draft);
        check();
        const {mode,path,source}=draft;
        compiled??=DeckSources.build(mode,path,source);
        const image=await compiled;
        check();
        checking=false;
        notify?.({action,draft,image,checking});
        return image;
      } catch (error) {
        if (valid()) {
          compiled=undefined;
          checking=false;
          if (same(draft,read())) notify?.({action,draft,error,checking});
        }
        throw error;
      }
    }
    return {build,changed,reset,get checking(){return checking;}};
  }

  // Controller diagnostics and debugger locations are one-based. Convert
  // once at the editor boundary, including the last frame of a traceback.
  function diagnostic(message) {
    const match=[...message.matchAll(/line (\d+)(?:, column (\d+))?/ig)].at(-1);
    if (!match) return;
    return {row:Math.max(0,+match[1]-1),column:Math.max(0,Number(match[2]||1)-1),
      text:message.split('\n').at(-1),type:'error'};
  }
  return {create,diagnostic};
})();
