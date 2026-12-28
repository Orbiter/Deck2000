'use strict';

// Source assignments are personal, keyed by stable design and controller IDs.
// The manifest contains a VFS path, never runnable code or compiled state.
const DeckSources = (() => {
  const normalize=source=>source.replace(/\r\n?/g,'\n');
  const extension=mode=>DeckCapabilities.firmware(mode)?.extension;
  function valid(path,mode) {
    return !!extension(mode) && DeckFiles.canonical(path) && path.toLowerCase().endsWith(extension(mode));
  }
  const assignment=(controller,mode,path)=>({version:1,controller,mode,path});
  // Keep the original program when comparing virtual controllers on the
  // same socket. Each target has its own assignment and can be restored.
  const manifestName=mode=>DeckCapabilities.isDuo(mode) && mode!=='duo'?'source-'+mode.replaceAll('_','-'):'source';
  function initialFiles(dir,{controller,mode},program) {
    if (!controller || !extension(mode) || !program.custom || program.id!==mode)
      throw Error('Verify the program for this controller before saving.');
    return initialCopy(dir,{controller,mode},program.source);
  }
  // Creating an editable example or copying an existing assignment does
  // not require a successful build. The next run still verifies the file.
  function initialCopy(dir,{controller,mode},source) {
    if (!controller || !extension(mode) || typeof source!=='string')
      throw Error('Choose a program for this controller.');
    const name=DeckCapabilities.firmware(mode).name+extension(mode);
    const manifest=assignment(controller,mode,dir+name);
    return [{path:name,value:source},{path:manifestName(mode)+'.json',value:JSON.stringify(manifest,null,2)+'\n'}];
  }
  function example({controller,mode,routing}) {
    const source=DeckFirmware.program(mode,routing)?.source;
    if (typeof source!=='string') throw Error('There is no editable example for this controller.');
    return {mode,controller,path:'/'+DeckCapabilities.firmware(mode).name+extension(mode),source,generated:true};
  }
  function open(vfs,id,{controller,mode,routing}) {
    if (!controller || !DeckCapabilities.firmware(mode)) throw Error('Select a supported personal circuit.');
    const fs=vfs.fileSystem;
    const store=DeckFiles.simulation(vfs,id,manifestName(mode),{
      empty:()=>({version:1,path:''}),
      validate(data) {
        if (data?.version!==1 || typeof data.path!=='string') throw Error('Invalid source assignment.');
      },
      unavailable:'Refresh the source assignment first.',
      changed:'The program or its assignment changed elsewhere. Refresh before replacing it.'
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
    async function snapshot(path) {
      if (!valid(path,mode)) throw Error('Choose a '+extension(mode)+' file.');
      try {
        const file=await fs.readFile(path);
        if (file.bytes.length>65536) throw Error('Simulation accepts files up to 64 KiB.');
        return {source:normalize(DeckFiles.text(file)),file};
      } catch (e) { throw Error(e.code==='ENOENT'?'Assigned file is missing · '+path:e.message); }
    }
    const source=async path=>(await snapshot(path)).source;
    // Keep the original file and manifest revisions even if a background
    // refresh reads a newer version while this draft is open.
    async function checkout(program) {
      const path=await read();
      if (!path && !program) {
        const starter=example({controller,mode,routing});
        async function save(image) {
          if (!image?.custom || image.id!==mode || image.path!==starter.path)
            throw Error('Verify the program for this controller before saving.');
          return copy(image.source);
        }
        return {...starter,save,saveDraft};
      }
      if (!path || path!==program?.path) throw Error('The controller assignment changed. Refresh files before editing.');
      const assignment=store.revision();
      const {file,source}=await snapshot(path);
      if (source!==program.source) throw Error('The saved program changed. Refresh files before editing.');
      async function save(image) {
        if (!image?.custom || image.id!==mode || image.path!==path)
          throw Error('Verify the program for this controller before saving.');
        return DeckFiles.commit(vfs,path,image.source,file,[assignment]);
      }
      return {mode,controller,path,source,save,saveDraft};
    }
    async function assign(path,expected) {
      store.ready();
      const dependencies=[];
      if (path!=='') {
        const {file,source}=await snapshot(path);
        if (expected && (!expected.file || !DeckFiles.sameRevision(file,expected.file) ||
            source!==normalize(expected.source)))
          throw Error('The saved file differs from this tab. Reopen it before assigning.');
        dependencies.push({path,file});
      }
      await store.save(assignment(controller,mode,path),dependencies);
      return path;
    }
    async function create(text,draft) {
      if (typeof text!=='string') throw Error('There is no editable example for this controller.');
      const base=store.dir+DeckCapabilities.firmware(mode).name+(draft?'-draft':'');
      if (draft) await vfs.mkdir(store.dir);
      else store.ready();
      for (let n=1;n<=1000;n++) {
        const path=base+(n===1?'':'-'+n)+extension(mode);
        try {
          if (draft) await fs.write(path,text,{exclusive:true});
          else await store.save(assignment(controller,mode,path),[],{path,value:text});
        } catch (e) {
          if (draft?e.code==='EEXIST':e.conflictPath===path) continue;
          throw e;
        }
        return path;
      }
      throw Error('Too many program copies.');
    }
    // A recovery copy can contain compiler errors. Never change which
    // program runs or promote the expected revision of the assigned file.
    const saveDraft=text=>create(text,true);
    const copy=(text=DeckFirmware.program(mode,routing).source)=>create(text,false);
    const files=async()=>(await vfs.ls('/')).map(f=>'/'+f).filter(f=>valid(f,mode)).sort();
    return {read,source,assign,copy,files,checkout};
  }

  async function build(mode,path,source) {
    if (!valid(path,mode)) throw Error('Open a '+extension(mode)+' file for this controller.');
    source=normalize(source);
    if (source.includes('\0') || new TextEncoder().encode(source).length>65536) throw Error('Use UTF-8 text up to 64 KiB.');
    const original=DeckFirmware.program(mode);
    const compiled=await DeckFirmware.compile(mode,source);
    const inputs=await revision(mode,path,source);
    return {id:mode,clockHz:original.clockHz,...compiled,source,path,inputs,custom:true};
  }
  async function revision(mode,path,source) {
    const compiler=DeckFirmware.revisionInputs(mode);
    const bytes=new TextEncoder().encode(JSON.stringify(['studio-1',mode,compiler.map(String),
      DeckFirmware.program(mode).inputs,path,normalize(source)]));
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
  }
  return {open,example,valid,extension,normalize,build,revision,initialFiles,initialCopy};
})();
