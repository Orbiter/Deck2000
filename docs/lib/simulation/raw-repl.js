'use strict';

// MicroPython raw-paste framing. A serial read may contain half a header,
// several frames, or a mixture of output and protocol bytes.
// https://docs.micropython.org/en/latest/reference/repl.html#raw-mode-and-raw-paste-mode
const DeckRawRepl=(()=>{
  function create(write,timeout=5000) {
    const chunks=[];
    let available=0,wake,closed,running=false,interruptTimer,listening=false;
    function close(error=Error('Pico connection closed.')) {
      closed??=error;
      clearTimeout(interruptTimer);
      wake?.();
    }
    function receive(data) {
      if (!listening || closed || !data.length) return;
      if (available+data.length>262144) throw Error('Pico input overflow. Disconnect and inspect the device.');
      chunks.push(data);
      available+=data.length;
      wake?.();
    }
    function deadline() {close(Error('No response from the Pico. Check its firmware and reconnect.'));}
    async function send(bytes) {
      if (closed) throw closed;
      let timer;
      try {
        await Promise.race([write(bytes),new Promise((_,reject)=>{
          timer=setTimeout(()=>{deadline();reject(closed);},timeout);
        })]);
      } finally {clearTimeout(timer);}
    }
    async function wait(forever=false) {
      if (!closed && !available) {
        const timer=forever?null:setTimeout(deadline,timeout);
        await new Promise(resolve=>{wake=resolve;});
        wake=null;
        clearTimeout(timer);
      }
      if (closed) throw closed;
    }
    function take(n) {
      const first=chunks[0];
      if (n===first.length) chunks.shift();
      else chunks[0]=first.subarray(n);
      available-=n;
      return first.subarray(0,n);
    }
    async function byte() {
      await wait();
      return take(1)[0];
    }
    async function enter() {
      // Only after consent. Never soft reset or start the boot scripts.
      await send(Uint8Array.of(3,3));
      await new Promise(resolve=>setTimeout(resolve,80));
      listening=true;
      await send(Uint8Array.of(1));
      const banner='raw REPL; CTRL-B to exit\r\n>';
      let last='';
      const timer=setTimeout(deadline,timeout);
      try {
        while (last!==banner) last=(last+String.fromCharCode(await byte())).slice(-banner.length);
      } finally {clearTimeout(timer);}
    }
    async function paste(bytes) {
      await send(Uint8Array.of(5,65,1));
      if (await byte()!==82 || await byte()!==1)
        throw Error('Raw paste unavailable. Use current Pico 2 MicroPython firmware or Thonny.');
      const increment=await byte()+(await byte()<<8);
      if (!increment) throw Error('Invalid MicroPython receive window.');
      let credit=increment,offset=0;
      while (offset<bytes.length) {
        if (!credit || available) {
          const token=await byte();
          if (token===4) {
            // The parser stopped early. Acknowledge and read its traceback.
            await send(Uint8Array.of(4));
            return false;
          }
          if (token!==1) throw Error('Unexpected raw-paste flow control.');
          credit+=increment;
          continue;
        }
        const count=Math.min(credit,bytes.length-offset,1024);
        await send(bytes.subarray(offset,offset+count));
        offset+=count;
        credit-=count;
      }
      await send(Uint8Array.of(4));
      let ack=await byte();
      while (ack===1) ack=await byte();
      if (ack!==4) throw Error('Missing MicroPython transfer acknowledgement.');
      return true;
    }
    async function frame(stream,forever=false) {
      const decoder=new TextDecoder();
      let text='';
      for (;;) {
        await wait(forever);
        const end=chunks[0].indexOf(4);
        const bytes=take(end<0?chunks[0].length:end+1);
        const part=decoder.decode(end<0?bytes:bytes.subarray(0,end),{stream:end<0});
        if (stream) stream(part);
        else {
          text+=part;
          if (text.length>160000) throw Error('Unexpectedly large Pico response.');
        }
        if (end>=0) return text;
      }
    }
    async function execute(bytes,live) {
      if (!bytes.length || available) throw Error('Unexpected Pico data. Reconnect before sending code.');
      const complete=await paste(bytes);
      try {
        running=!!live && complete;
        if (running) live.started();
        const text=await frame(live?.output,running);
        running=false;
        const error=await frame();
        if (await byte()!==62 || available) throw Error('Invalid raw REPL prompt. Check the Pico before continuing.');
        if (interruptTimer && /(?:^|\n)KeyboardInterrupt\s*$/.test(error)) return {interrupted:true};
        if (error) throw Error(error.trim());
        if (!complete) throw Error('The Pico rejected the program during transfer.');
        return text;
      } finally {
        running=false;
        clearTimeout(interruptTimer);
        interruptTimer=null;
      }
    }
    async function interrupt() {
      if (!running || interruptTimer) return;
      interruptTimer=setTimeout(deadline,timeout);
      await send(Uint8Array.of(3));
    }
    return {enter,receive,execute,interrupt,close,leave:()=>send(Uint8Array.of(2))};
  }
  return Object.freeze({create});
})();
if (typeof module!=='undefined') module.exports=DeckRawRepl;
