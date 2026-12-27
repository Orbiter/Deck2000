'use strict';

// The VFS owns transactions. Editors keep the exact file revision returned by
// that transaction, even on first creation. A later read could see a different
// tab's edit and grant permission to overwrite it.
const DeckFiles=(()=>{
  function canonical(path) {
    return typeof path==='string' && path.startsWith('/') &&
      !/[\\\x00-\x1f\x7f]|\/\/|\/\.{1,2}(?:\/|$)/.test(path);
  }
  const isDesignId=id=>typeof id==='string' && /^design-[a-f0-9]{32}$/.test(id);
  function designId(id) {
    if (!isDesignId(id)) throw Error('Invalid design ID.');
    return id;
  }
  function text(file) {
    return new TextDecoder('utf-8',{fatal:true}).decode(file.bytes);
  }
  const conflict=error=>error.code==='EEXIST' || error.code==='ESTALE';
  // An advisory check for open editors. The transaction still has to
  // compare the original file when writing, even after a successful check.
  function sameRevision(a,b) {
    return a.fileId===b.fileId && a.mtime===b.mtime && a.bytes.length===b.bytes.length &&
      a.bytes.every((byte,i)=>byte===b.bytes[i]);
  }

  async function commit(vfs,path,value,original,expectedFiles,createFile) {
    if (!canonical(path) || path.endsWith('/')) throw Error('Expected an absolute workspace file path.');
    const bytes=typeof value==='string'?new TextEncoder().encode(value):value;
    const revision=await vfs.fileSystem.write(path,value,{
      returnRevision:true,expectedFiles,createFile,...(original?{expectedFile:original}:{exclusive:true})
    });
    return {bytes,mtime:revision.mtime,fileId:revision.fileId};
  }

  // Missing personal designs are errors. Optional simulation documents can
  // be created only after a read positively established that they are absent.
  async function read(vfs,path,validate) {
    const file=await vfs.fileSystem.readFile(path);
    const data=JSON.parse(text(file));
    validate(data);
    return {data,file};
  }
  async function write(vfs,path,data,file,validate,expectedFiles,createFile) {
    validate(data);
    const json=JSON.stringify(data,null,2)+'\n';
    if (!file) await vfs.mkdir(path.slice(0,path.lastIndexOf('/')+1));
    return {data,file:await commit(vfs,path,json,file,expectedFiles,createFile)};
  }

  const simulationRoot='/user_simulations/';
  function simulation(vfs,id,name,{empty,validate,unavailable,changed}) {
    if (!/^[a-z][a-z0-9-]*$/.test(name)) throw Error('Invalid simulation document name.');
    const dir=simulationRoot+designId(id)+'/', path=dir+name+'.json';
    let original, busy=false;
    function ready() {
      if (busy) throw Error('A file operation is still in progress.');
      if (original===undefined) throw Error(unavailable);
    }
    async function load() {
      if (busy) throw Error('A file operation is still in progress.');
      busy=true;
      original=undefined;
      try {
        const {data,file}=await read(vfs,path,validate);
        original=file;
        return data;
      } catch (error) {
        if (error.code!=='ENOENT') throw error;
        original=null;
        return empty();
      } finally {busy=false;}
    }
    async function save(data,expectedFiles,createFile) {
      ready();
      busy=true;
      try {
        original=(await write(vfs,path,data,original,validate,expectedFiles,createFile)).file;
      } catch (error) {
        if (changed && conflict(error) && !error.conflictPath) throw Object.assign(Error(changed),{code:error.code});
        throw error;
      } finally {busy=false;}
    }
    function revision() {
      ready();
      if (!original) throw Error(unavailable);
      return {path,file:original};
    }
    return {dir,ready,read:load,save,revision};
  }
  return Object.freeze({canonical,isDesignId,designId,text,conflict,sameRevision,commit,read,write,simulationRoot,simulation});
})();
if (typeof module!=='undefined') module.exports=DeckFiles;
