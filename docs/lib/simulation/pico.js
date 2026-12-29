'use strict';

// The standard RP2 USB descriptor is shared by several boards. Require an
// independent firmware response before accepting any editor text.
const DeckPico=(()=>{
  const raw=typeof module==='undefined'?DeckRawRepl:require('./raw-repl.js');
  const usb=Object.freeze({usbVendorId:0x2e8a,usbProductId:5});
  const owner='Pico 2 MicroPython',limit=65536,stage='/_deck2000/transfer.tmp';
  const probe=[
    'import sys as _ds, os as _do',
    'print("Deck2000",_ds.implementation.name,_ds.platform,_do.uname().release,getattr(_ds.implementation,"_build","-"),_do.uname().machine,sep="|")',
    'del _ds,_do'
  ].join('\n');
  const encode=text=>new TextEncoder().encode(text);
  function program(text) {
    if (typeof text!=='string' || !text.trim()) throw Error('Open a non-empty .py file first.');
    if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text)) throw Error('Remove binary or REPL control characters from the source.');
    const bytes=encode(text);
    if (bytes.length>limit) throw Error('Use a .py file up to 64 KiB.');
    if (new TextDecoder('utf-8',{ignoreBOM:true}).decode(bytes)!==text) throw Error('Invalid Unicode source.');
    return bytes;
  }
  function destination(name) {
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,62}\.py$/.test(name) ||
        /^(main|boot|os|sys|machine|binascii|rp2|micropython|time|builtins)\.py$/i.test(name))
      throw Error('Choose a new module name like light_test.py. Startup files, system names and folders are protected.');
    return '/'+name;
  }
  function identity(response) {
    const [tag,runtime,port,version,build,machine,...extra]=response.trim().split('|');
    if (tag!=='Deck2000' || runtime!=='micropython' || port!=='rp2' || extra.length ||
        !/^1\.\d+\.\d+(?:[-+.\w]*)$/.test(version) ||
        !/^(?:RPI_PICO2(?:-RISCV)?|-)$/.test(build) ||
        !/^Raspberry Pi Pico ?2 with RP2350(?:-RISCV)?$/.test(machine))
      throw Error('The board did not report Raspberry Pi Pico 2 (RP2350) MicroPython. Check the non-wireless model and firmware.');
    return machine+' · MicroPython '+version;
  }
  const same=(a,b)=>a===b || !!a && !!b && a.length===b.length && a.every((v,i)=>v===b[i]);
  // Only validated absolute filenames and escaped bytes enter helper code.
  // Running a draft and copying a draft use independent operations.
  function helper(lines) {
    return ['def _deck_transfer():',' import os',...lines.map(line=>' '+line),
      '_deck_transfer()','del _deck_transfer'].join('\n');
  }
  function readFile(path) {
    return helper([
      'import binascii','p="'+path+'"','try:',' s=os.stat(p)','except OSError as e:',
      ' if e.args[0]!=2: raise',' print("absent")',' return',
      'if (s[0]&61440)!=32768 or s[6]>65536: raise ValueError("Expected a regular file up to 64 KiB")',
      'print(s[6])','with open(p,"rb") as f:',' while True:','  b=f.read(256)',
      '  if not b: break','  print(binascii.hexlify(b).decode())'
    ]);
  }
  function unpack(response) {
    const [size,...lines]=response.trim().split(/\r?\n/);
    if (size==='absent' && !lines.length) return null;
    const hex=lines.join('');
    if (!/^\d+$/.test(size) || Number(size)>limit || hex.length!==Number(size)*2 || /[^0-9a-f]/i.test(hex))
      throw Error('Incomplete file readback from Pico.');
    return Uint8Array.from(hex.match(/../g)||[],s=>parseInt(s,16));
  }
  function blocks(bytes,statement) {
    const lines=[];
    for (let i=0;i<bytes.length;i+=512) {
      const part=bytes.subarray(i,i+512);
      const data=Array.from(part,n=>'\\x'+n.toString(16).padStart(2,'0')).join('');
      lines.push(' '+statement('b"'+data+'"',part.length));
    }
    return lines;
  }
  function staging(bytes) {
    // mkdir is exclusive. Never truncate another file left by an interrupted transfer.
    return helper(['os.mkdir("/_deck2000")','with open("'+stage+'","wb") as f:',
      ...blocks(bytes,(data,n)=>'if f.write('+data+')!='+n+': raise OSError("Short write")'),
      'print("staged")']);
  }
  function commit(path,previous) {
    // Compare the reviewed bytes on the board just before rename, with no
    // serial round trip between the last check and the replacement.
    const check=previous?.length?['with open(p,"rb") as f:',
      ...blocks(previous,(data,n)=>'if f.read('+n+')!='+data+': raise ValueError("Destination changed")')]:[];
    return helper(['p="'+path+'"','try:',' s=os.stat(p)','except OSError as e:',
      ' if e.args[0]!=2: raise',' size=-1','else:',' size=s[6]',
      'if size!='+(previous?.length??-1)+': raise ValueError("Destination changed")',
      ...check,
      'os.rename("'+stage+'",p)','os.rmdir("/_deck2000")','print("saved")']);
  }
  function connect(hardware,signal,current,timeout) {
    let board,busy=false,pending,closed=false;
    const repl=raw.create(bytes=>{
      // Stale drafts must never block the user's Ctrl+C on an existing run.
      const interrupt=board && bytes.length===1 && bytes[0]===3;
      if (!interrupt && !current()) throw Error('The program or target changed. Reopen Put on controller.');
      return handle.send(bytes);
    },timeout);
    const handle=hardware.connect({owner,usb,baudRate:115200,output:true,signal,receive:repl.receive});
    const done=handle.done.finally(()=>{
      closed=true;
      repl.close();
    });
    function stop() {
      closed=true;
      repl.close();
      handle.stop();
    }
    async function operation(fn,identify=false) {
      if (closed || busy || hardware.state.phase!=='connected' || (identify?board:!board))
        throw Error('A connected, idle Pico in the expected state is required.');
      busy=true;
      try {return await fn();}
      catch (error) {stop();throw error;}
      finally {busy=false;}
    }
    const command=async code=>(await repl.execute(encode(code))).trim();
    const read=async path=>unpack(await command(readFile(path)));
    function identify() {
      return operation(async()=>{
        await repl.enter();
        board=identity(await command(probe));
        return board;
      },true);
    }
    function run(text,live) {
      const bytes=program(text);
      return operation(async()=>{
        pending=null;
        return repl.execute(bytes,live);
      });
    }
    function inspect(name) {
      const path=destination(name);
      return operation(async()=>{
        const previous=await read(path);
        const ticket=Object.freeze({path,previous:previous?.slice()??null});
        pending={ticket,previous};
        return ticket;
      });
    }
    function save(ticket,text,overwrite,progress) {
      if (!ticket || ticket!==pending?.ticket || pending.previous && overwrite!==true)
        throw Error('Review the exact destination and confirm replacement first.');
      const bytes=program(text),{previous}=pending,{path}=ticket;
      return operation(async()=>{
        pending=null;
        if (!same(previous,await read(path))) throw Error('The destination changed after review. Inspect it again.');
        progress('Writing a temporary file…','write');
        if (await command(staging(bytes))!=='staged') throw Error('Pico did not confirm the temporary write.');
        progress('Checking the temporary file…','read');
        if (!same(bytes,await read(stage))) throw Error('Temporary file failed readback. Destination left untouched.');
        progress('Renaming the file and checking the destination…');
        if (await command(commit(path,previous))!=='saved' || !same(bytes,await read(path)))
          throw Error('Destination readback failed. Check the file on the Pico.');
        return bytes.length;
      });
    }
    async function disconnect() {
      try {if (!busy && !closed && board) await repl.leave();}
      finally {stop();}
    }
    return {done,identify,run,inspect,save,disconnect,stop,interrupt:repl.interrupt};
  }
  return Object.freeze({connect,owner,destination,program});
})();
if (typeof module!=='undefined') module.exports=DeckPico;
