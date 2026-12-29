'use strict';

// One serial owner per page. Consumers receive bytes and a scoped handle,
// never the port itself. All cleanup completes before another owner can open.
const DeckHardware=(()=>{
  const rates=Object.freeze([9600,19200,38400,57600,115200,230400]);
  function identity(port) {
    // Bridge IDs describe an adapter. They cannot establish board identity.
    let info;
    try {info=port.getInfo?.();} catch {}
    const hex=n=>n.toString(16).padStart(4,'0').toUpperCase();
    return Number.isInteger(info?.usbVendorId) && Number.isInteger(info.usbProductId)?
      'USB '+hex(info.usbVendorId)+':'+hex(info.usbProductId):'Selected serial port';
  }
  function message(error) {
    switch (error?.name) {
      case 'NotFoundError': return 'No port selected.';
      case 'SecurityError': case 'NotAllowedError': return 'Serial access was denied. Check browser permissions and select the port again.';
      case 'InvalidStateError': case 'NetworkError': return 'Port unavailable. Check the cable and close other serial tools before reconnecting.';
      default: return error?.message || 'Serial communication failed.';
    }
  }
  function create(serial,secure=true,watch) {
    const unavailable=!secure?'Web Serial requires a secure browser context.':
      typeof serial?.requestPort!=='function'?'Web Serial is unavailable in this browser.':'';
    const listeners=new Set();
    let state=Object.freeze({phase:'idle'});
    function status(next) {
      state=Object.freeze(next);
      for (const listener of listeners) {
        // A stale view must never prevent release of the physical port.
        try {listener(state);} catch (error) {console.error(error);}
      }
    }
    function observe(listener,signal) {
      if (signal?.aborted) return;
      listeners.add(listener);
      const remove=()=>listeners.delete(listener);
      signal?.addEventListener('abort',remove,{once:true});
      listener(state);
      return remove;
    }
    function connect({owner,baudRate,receive,signal,output=false,usb,uartBridge=false,bulk=false}) {
      if (unavailable) throw Error(unavailable);
      if (state.phase!=='idle') throw Error(state.owner+' is using the serial connection. Disconnect it first.');
      if (!owner || typeof receive!=='function' || !Number.isInteger(baudRate) || baudRate<=0)
        throw Error('A serial owner, baud rate and receiver are required.');
      if (signal?.aborted) throw Error('This workspace has closed.');
      let port,reader,writer,writing,cancelling,stopped=false,opened=false,failure,device,unwatch;
      const update=phase=>status({phase,owner,baudRate,device});
      function stop() {
        if (stopped) return;
        stopped=true;
        unwatch?.();
        signal?.removeEventListener('abort',stop);
        update('closing');
        // Cancel a pending read before releasing its lock. An interrupted
        // write may have reached the device. Never queue a retry.
        if (writer) failure??=Error('Send interrupted. Device state unknown. Check the hardware before reconnecting.');
        cancelling=Promise.allSettled([reader?.cancel(),writer?.abort()]);
      }
      function disconnected() {
        if (stopped) return;
        failure=Error(writer?'Device disconnected during send. Device state unknown.':'Serial device disconnected. Check the cable before reconnecting.');
        stop();
      }
      async function send(bytes) {
        if (stopped || state.phase!=='connected' || !output) throw Error('Serial output is disabled.');
        if (!(bytes instanceof Uint8Array) || !bytes.length) throw Error('Supply non-empty serial bytes.');
        if (writing) throw Error('A serial write is already in progress.');
        try {
          writer=port.writable?.getWriter();
          if (!writer) throw Error('The port has no writable stream.');
          writing=writer.write(bytes.slice());
          await writing;
          if (stopped) throw failure;
        } catch (error) {
          failure??=Error('Send failed. Device state unknown. '+message(error));
          stop();
          throw failure;
        } finally {
          writer?.releaseLock();
          writing=writer=undefined;
        }
      }
      async function signals(dataTerminalReady,requestToSend) {
        if (stopped || state.phase!=='connected' || !output || !uartBridge || !port.setSignals)
          throw Error('USB reset unavailable. Check the board’s reset instructions or use Arduino IDE.');
        await port.setSignals({dataTerminalReady,requestToSend});
      }
      async function run() {
        try {
          update('choosing');
          if (stopped) return;
          // Keep the browser chooser on the original user gesture.
          port=await (usb?serial.requestPort({filters:[usb]}):serial.requestPort());
          if (stopped) return;
          if (usb) {
            const info=port.getInfo?.();
            if (info?.usbVendorId!==usb.usbVendorId || info.usbProductId!==usb.usbProductId)
              throw Error('Unexpected USB device. Check the board and its firmware.');
          }
          if (uartBridge) {
            const vendor=port.getInfo?.().usbVendorId;
            if (!Number.isInteger(vendor) || vendor===0x303a)
              throw Error('Use the board’s USB-to-UART bridge. Native ESP USB and wireless ports are unsupported.');
          }
          device=identity(port);
          port.addEventListener?.('disconnect',disconnected);
          update('opening');
          if (stopped) return;
          await port.open(bulk?{baudRate,bufferSize:65536}:{baudRate});
          opened=true;
          if (stopped) return;
          reader=port.readable?.getReader();
          if (!reader) throw Error('The selected port has no readable stream.');
          update('connected');
          while (!stopped) {
            const {done,value}=await reader.read();
            if (done || stopped) break;
            if (value?.length) receive(value);
          }
        } catch (error) {
          if (!stopped) failure=error;
        } finally {
          stop();
          port?.removeEventListener?.('disconnect',disconnected);
          await cancelling;
          if (writing) await writing.catch(()=>{});
          try {
            reader?.releaseLock();
            if (opened) await port.close();
          } catch (error) {
            failure??=Error('Could not close the port. '+message(error));
          } finally {
            status({phase:'idle'});
          }
          if (failure) throw failure;
        }
      }
      signal?.addEventListener('abort',stop,{once:true});
      unwatch=watch?.(stop);
      return Object.freeze({done:run(),stop,...(output?{send}:{}),...(output && uartBridge?{signals}:{})});
    }
    return Object.freeze({unavailable,get state(){return state;},connect,observe});
  }
  let shared;
  function browser() {
    if (!shared) {
      let serial;
      try {serial=window.navigator?.serial;} catch {}
      shared=create(serial,window.isSecureContext!==false,stop=>{
        const hidden=()=>{if (document.hidden) stop();};
        window.addEventListener('pagehide',stop);
        document.addEventListener('visibilitychange',hidden);
        return ()=>{
          window.removeEventListener('pagehide',stop);
          document.removeEventListener('visibilitychange',hidden);
        };
      });
    }
    return shared;
  }
  return Object.freeze({create,browser,message,rates});
})();
if (typeof module!=='undefined') module.exports=DeckHardware;
