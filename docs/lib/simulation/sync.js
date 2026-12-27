'use strict';

// The circuit session publishes only accepted edits. Drawing the same
// electrical revision again replaces SVG nodes, not the running experiment.
const DeckSimulationSync=(()=>{
  // Each independent operation (run, source lookup, project read) has its
  // own lifetime. Returning to the original input cannot revive a late job.
  function scope() {
    let generation=0;
    function current() {
      const expected=generation;
      return ()=>generation===expected;
    }
    function cancel() {generation++;}
    function begin() {cancel();return current();}
    return {begin,current,cancel};
  }

  function plan(result,settings,fault=false,options={}) {
    try {return DeckSimulation.planResolved(result,DeckCircuitCatalog,fault,{...options,...settings});}
    catch (error) {return {problem:error.message,base:result,resolved:result};}
  }

  function create({canvas,configure,relabel,repaint,suspend,invalidate,release}) {
    let session,base,settings,visible=true;
    function sync(edits,show) {
      const result=edits.result,config=edits.data.layout.simulation;
      const replace=edits!==session;
      const settingsChanged=!DeckExperiment.same(config,settings);
      if (!replace && !settingsChanged && result!==base && result.state===base.state &&
          DeckExperiment.sameCircuit(result.document,base.document)) {
        relabel(result);
        base=result;
      } else if (replace || result!==base || settingsChanged) {
        configure(result,config,{replace,settingsChanged});
        session=edits;
        base=result;
      } else if (visible) repaint(show);
      settings=config;
    }
    function draw(edits,selection) {
      canvas.draw(edits,selection);
      sync(edits,false);
    }
    function show(edits) {
      visible=true;
      sync(edits,true);
    }
    function hide() {
      if (!visible) return;
      visible=false;
      if (session) suspend();
    }
    function detach() {
      hide();
      if (session) release();
      session=base=settings=undefined;
    }
    function programChanged() {
      if (session) invalidate();
    }
    return {draw,show,hide,detach,programChanged,get visible(){return visible;}};
  }
  return {create,scope,plan};
})();
