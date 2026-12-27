'use strict';

// One interpreter per run. A bench owns its virtual clock and schedules
// the resume callback. The callback completes only when Python next sleeps,
// exits or raises, so later device events cannot overtake the interpreter.
async function DeckPythonSession(board,adapter,now,schedule) {
  let signal,started=false;
  function untilYield(resume) {
    return new Promise((resolve,reject)=>{
      signal={resolve,reject};
      resume();
    });
  }
  function sleep(ms) {
    if (!started) throw Error('Place controller logic inside run().');
    return new Promise(resume=>{
      schedule(ms,()=>untilYield(resume));
      signal.resolve();
    });
  }
  const vm=await DeckLoadMicroPython({get now(){return now();},sleep});
  const execute=source=>vm.runPython(source);
  vm.registerJsModule('_deck',board);
  await execute(adapter);
  function start(run,done) {
    if (started) throw Error('This program has already started.');
    started=true;
    return untilYield(()=>{
      run().then(done).then(()=>signal.resolve(),error=>signal.reject(error));
    });
  }
  return {start,sleep,execute};
}
