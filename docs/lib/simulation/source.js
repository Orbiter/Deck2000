'use strict';

// Source assignments are personal, keyed by stable design and controller IDs.
// The manifest contains a VFS path, never runnable code or compiled state.
const DeckSources = (() => {
  const extension=mode=>DeckCapabilities.firmware(mode)?.extension;
  function valid(path,mode) {
    return !!extension(mode) && DeckFiles.canonical(path) && path.toLowerCase().endsWith(extension(mode));
  }
  const assignment=(controller,mode,path)=>({version:1,controller,mode,path});
  function initialFiles(dir,{controller,mode},program) {
    if (!controller || !extension(mode) || !program.custom || program.id!==mode)
      throw Error('Verify the program for this controller before saving.');
    const name=DeckCapabilities.firmware(mode).name+extension(mode);
    const manifest=assignment(controller,mode,dir+name);
    return [{path:name,value:program.source},{path:'source.json',value:JSON.stringify(manifest,null,2)+'\n'}];
  }
  function open(vfs,id,{controller,mode,routing}) {
    if (!controller || !DeckCapabilities.firmware(mode)) throw Error('Select a supported personal circuit.');
    const fs=vfs.fileSystem;
    const store=DeckFiles.simulation(vfs,id,'source',{
      empty:()=>({version:1,path:''}),
      validate(data) {
        if (data?.version!==1 || typeof data.path!=='string') throw Error('Invalid source assignment.');
      },
      unavailable:'Refresh the source assignment first.',
      changed:'Assignment changed elsewhere. Refresh before replacing it.'
    });
    async function read() {
      // A structurally valid but incompatible assignment can be replaced
      // explicitly after changing the controller in a personal circuit.
      const data=await store.read();
      if (data.path==='') return '';
      if (data.controller!==controller || (data.mode!==mode &&
          !(mode==='nano' && DeckCapabilities.current('electronics_arduino_nano_v3').examples.includes(data.mode))) ||
          !valid(data.path,mode)) throw Error('Source assignment does not match this controller. Choose a program again.');
      return data.path;
    }
    async function source(path) {
      if (!valid(path,mode)) throw Error('Choose a '+extension(mode)+' file.');
      try {
        const file=await fs.readFile(path);
        if (file.bytes.length>65536) throw Error('Simulation accepts files up to 64 KiB.');
        return DeckFiles.text(file).replace(/\r\n?/g,'\n');
      } catch (e) { throw Error(e.code==='ENOENT'?'Assigned file is missing · '+path:e.message); }
    }
    async function assign(path) {
      store.ready();
      if (path!=='') await source(path);
      await store.save(assignment(controller,mode,path));
      return path;
    }
    async function copy(text=DeckFirmware.program(mode,routing).source) {
      store.ready();
      await vfs.mkdir(store.dir);
      for (let n=1;n<=1000;n++) {
        const path=store.dir+DeckCapabilities.firmware(mode).name+(n===1?'':'-'+n)+extension(mode);
        try { await fs.write(path,text,{exclusive:true}); }
        catch (e) { if (e.code==='EEXIST') continue; throw e; }
        return assign(path);
      }
      throw Error('Too many program copies.');
    }
    const files=async()=>(await vfs.ls('/')).map(f=>'/'+f).filter(f=>valid(f,mode)).sort();
    return {read,source,assign,copy,files};
  }

  async function build(mode,path,source) {
    if (!valid(path,mode)) throw Error('Open a '+extension(mode)+' file for this controller.');
    source=source.replace(/\r\n?/g,'\n');
    if (source.includes('\0') || new TextEncoder().encode(source).length>65536) throw Error('Use UTF-8 text up to 64 KiB.');
    const original=DeckFirmware.program(mode);
    const compiled=await DeckFirmware.compile(mode,source);
    const inputs=await revision(mode,path,source);
    return {id:mode,clockHz:original.clockHz,...compiled,source,path,inputs,custom:true};
  }
  async function revision(mode,path,source) {
    const compiler=DeckFirmware.revisionInputs(mode);
    const bytes=new TextEncoder().encode(JSON.stringify(['studio-1',mode,compiler.map(String),
      DeckFirmware.program(mode).inputs,path,source.replace(/\r\n?/g,'\n')]));
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  }
  return {open,valid,extension,build,revision,initialFiles};
})();
