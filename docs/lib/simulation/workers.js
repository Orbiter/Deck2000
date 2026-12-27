'use strict';

// Share only an offline script URL. Each request gets a fresh worker.
// Live streams are owned by the panel and may outlive the factory. For
// single replies the factory owns the worker, timeout and cancellation.
function DeckWorkers(source) {
  const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
  const pending=new Set();
  const cancelled=()=>Object.assign(Error('Cancelled.'),{name:'AbortError'});
  const fatal=message=>Object.assign(Error(message),{fatal:true});
  let closed=false;
  function create() {
    if (closed) throw cancelled();
    return new Worker(url);
  }
  function start(message) {
    const worker=create();
    try {worker.postMessage(message);}
    catch (error) {worker.terminate();throw error;}
    return worker;
  }
  function request(message,{timeout,expired,failed}) {
    return new Promise((resolve,reject)=>{
      const worker=create();
      function finish(data,error) {
        if (!pending.delete(cancel)) return;
        clearTimeout(timer);
        worker.terminate();
        if (error) reject(error);
        else resolve(data);
      }
      const cancel=()=>finish(null,cancelled());
      pending.add(cancel);
      const timer=setTimeout(()=>finish(null,fatal(expired)),timeout);
      worker.onmessage=({data})=>finish(data,data?.error?Error(data.error):null);
      worker.onerror=worker.onmessageerror=()=>finish(null,fatal(failed));
      try {worker.postMessage(message);}
      catch (error) {finish(null,error);}
    });
  }
  function close() {
    if (closed) return;
    closed=true;
    for (const cancel of pending) cancel();
    URL.revokeObjectURL(url);
  }
  return {start,request,close};
}
