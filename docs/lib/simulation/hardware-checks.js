'use strict';

// Physical observations are never simulator inputs. Keep only the recovery
// flag across a tab reload. A USB bridge cannot identify an individual board.
const DeckHardwareChecks=(()=>{
  function create(storage,onWarning=()=>{}) {
    const boards=new Map();
    function forBoard(profile) {
      const id=profile?.id || 'external';
      if (boards.has(id)) return boards.get(id);
      const key='deck2000.hardware.pending.'+id;
      let warning=false,sending=false,active,reference;
      try {warning=storage?.getItem(key)==='1';} catch {}
      const events=[],listeners=new Set();
      const last={};
      function flag(pending) {
        try {
          if (warning || pending) storage?.setItem(key,'1');
          else storage?.removeItem(key);
        } catch {} // Private or file origins may disable tab storage.
      }
      function event(stage,detail) {
        events.push({time:Date.now(),stage,detail});
        if (events.length>32) events.shift();
        for (const listener of listeners) {
          try {listener();} catch (error) {console.error(error);}
        }
      }
      function begin(snapshot,action,source,device) {
        active?.fail();
        reference={plan:snapshot.plan,path:snapshot.path,text:snapshot.text,buffer:snapshot.buffer};
        const record={time:Date.now(),action,source,device,transfer:'No write requested',readback:'Not checked',execution:'Not observed'};
        last.operation=record;
        delete last.output;
        delete last.operator;
        let pending=false;
        function settle(detail,uncertain=false) {
          if (active!==op) return;
          if (uncertain) warning=true;
          active=null;
          flag(false);
          event(action,detail);
          if (uncertain) onWarning();
        }
        const op={
          // Mark uncertainty before the first potentially mutating command.
          start(detail='In progress') {
            if (active!==op) return;
            pending=true;
            flag(true);
            record.transfer=detail;
            event(action,detail);
          },
          sent() {
            if (active!==op) return;
            record.transfer='Sent · awaiting comparison';
            event(action,record.transfer);
          },
          verified(bytes) {
            if (active!==op) return;
            if (pending) record.transfer='Completed';
            record.readback='Matched '+bytes+' bytes';
            settle(record.readback);
          },
          compared(result) {
            if (active!==op) return;
            record.readback=result;
            settle(result);
          },
          running() {
            if (active!==op) return;
            record.transfer='Interpreter accepted source';
            record.execution='Running on Pico';
            event(action,record.execution);
          },
          returned(interrupted) {
            if (active!==op) return;
            record.execution=interrupted?'Interrupt acknowledged':'Returned to prompt';
            settle(record.execution);
          },
          fail(readback='Unverified') {
            if (active!==op) return;
            if (pending) {
              record.transfer='Unconfirmed';
              record.execution='Physical state unknown';
            }
            record.readback=readback;
            settle(readback+(pending?' · inspect hardware':' · no write'),pending);
          }
        };
        active=op;
        event(action,'Started');
        return op;
      }
      function snapshot(now) {
        const previous=!!reference && (reference.plan!==now.plan || reference.path!==now.path ||
          reference.text!==now.text || reference.buffer!==now.buffer || !!now.changed);
        return {board:id,previous,warning,busy:!!active || sending,...last,events:events.slice()};
      }
      const api={
        begin,snapshot,
        observe(listener,signal) {
          listeners.add(listener);
          signal.addEventListener('abort',()=>listeners.delete(listener),{once:true});
          listener();
        },
        output(detail){last.output=detail;event('Output',detail);},
        note(detail){last.operator=detail;event('Operator',detail);},
        connection(detail){event('Serial',detail);},
        get warning(){return warning;},
        // A reviewed serial command can actuate hardware too. Retain the
        // latest deployment evidence and never store the command itself.
        async transmit(length,send) {
          if (sending || active) throw Error('A hardware operation is in progress.');
          sending=true;
          flag(true);
          event('Serial','Sending '+length+' bytes');
          let sent=false;
          try {
            await send();
            sent=true;
          } finally {
            sending=false;
            if (!sent) warning=true;
            flag(false);
            event('Serial',sent?'Sent '+length+' bytes · device response unverified':'Send failed · check physical outputs');
            if (!sent) onWarning();
          }
        },
        acknowledge() {
          if (active || sending || !warning) return;
          warning=false;
          flag(false);
          event('Recovery','Operator acknowledged inspection');
          onWarning();
        }
      };
      boards.set(id,api);
      return api;
    }
    return {forBoard};
  }

  // Match complete, newly received lines only. Ignore any partial line
  // already in progress when armed, and discard overlong lines as a whole.
  function watch(report,clock=()=>performance.now()) {
    let line='',skip=false,rule,stream=false,timer,deadline;
    function finish(message) {
      if (!rule) return;
      clearTimeout(timer);
      rule=null;
      report(message);
    }
    function start() {
      if (!rule || !stream) return;
      deadline=clock()+rule.seconds*1000;
      timer=setTimeout(()=>finish('Timed out without a matching line'),rule.seconds*1000);
    }
    function arm({mode,expected,min,max,seconds}) {
      if (rule) throw Error('Cancel the active check first.');
      if (!Number.isInteger(seconds) || seconds<1 || seconds>300) throw Error('Choose a timeout from 1 to 300 seconds.');
      if (typeof expected!=='string' || /[\u0000-\u001f]/.test(expected) || expected.length>128)
        throw Error('Use up to 128 printable characters.');
      if (mode==='range') {
        if (![min,max].every(Number.isFinite) || min>max) throw Error('Enter a finite minimum and maximum in order.');
      } else if (mode!=='text' || !expected) throw Error('Enter the exact line to expect.');
      rule={mode,expected,min,max,seconds};
      if (line) skip=true;
      start();
    }
    function feed(text) {
      if (!stream) return;
      for (const c of text) {
        if (c!=='\n') {
          if (line.length>=1024) skip=true;
          if (!skip) line+=c;
          continue;
        }
        const value=line.replace(/\r$/,''),ignore=skip;
        line='';skip=false;
        if (!rule || ignore) continue;
        if (clock()>=deadline) {finish('Timed out without a matching line');continue;}
        if (rule.mode==='text') {
          if (value===rule.expected) finish('Exact line observed');
        } else if (value.startsWith(rule.expected)) {
          const raw=value.slice(rule.expected.length).trim();
          if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(raw)) continue;
          const n=Number(raw);
          if (Number.isFinite(n)) finish((n>=rule.min && n<=rule.max?'Within':'Outside')+' ['+rule.min+', '+rule.max+'] · '+n);
        }
      }
    }
    return {arm,feed,get active(){return !!rule;},
      connect(){if (!stream) {stream=true;line='';skip=false;start();}},
      disconnect(){stream=false;finish('Stream ended before a match');},
      cancel(){finish('Check cancelled');}};
  }
  return Object.freeze({create,watch});
})();
if (typeof module!=='undefined') module.exports=DeckHardwareChecks;
