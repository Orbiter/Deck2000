'use strict';

// Each design is a self-contained VFS document. Names can change without
// moving files, invalidating a bookmark or overwriting another user's copy.
const DeckDesignStore = (() => {
  const validId = /^design-[a-f0-9]{32}$/;
  function title(value) {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > 120 || /[\u0000-\u001f]/.test(value))
      throw Error('Enter a name between 1 and 120 characters.');
    return value.trim();
  }

  function copy(kind, name, template) {
    const id = 'design-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
    const data = structuredClone(template);
    const record = {version:1,kind,id,name:title(name),source:data.source || null};
    if (kind === 'models') record.model = {...data.model,id,name:record.name};
    else Object.assign(record,{circuit:{...data.circuit,id},layout:data.layout});
    return record;
  }

  function open(vfs, kind, validate) {
    if (!['models','circuits'].includes(kind)) throw Error('Unknown gallery');
    const folder = '/user_'+kind+'/';
    function path(id) {
      if (!validId.test(id)) throw Error('Invalid design ID');
      return folder+id+'.json';
    }
    function check(doc,id) {
      if (doc?.version!==1 || doc.id!==id || doc.kind!==kind || !Number.isFinite(doc.updated) ||
          doc[kind==='models'?'model':'circuit']?.id!==id || (doc.source!==null && typeof doc.source!=='string'))
        throw Error('Invalid personal design');
      title(doc.name);
      validate(doc);
    }
    async function read(id) {
      const file = await vfs.fileSystem.readFile(path(id));
      const data = JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(file.bytes));
      check(data,id);
      return {data,file};
    }
    async function write(data, file) {
      const doc = {...data,updated:Date.now()};
      if (doc.model) doc.model = {...doc.model,name:doc.name};
      check(doc,doc.id);
      const text = JSON.stringify(doc,null,2)+'\n';
      const mtime = await vfs.fileSystem.write(path(doc.id),text,{
        ...(file ? {expectedFile:file} : {exclusive:true}), returnMtime:true
      });
      return {data:doc,file:{bytes:new TextEncoder().encode(text),mtime,fileId:file?.fileId}};
    }
    async function create(name, template) {
      const data = copy(kind,name,template);
      await vfs.mkdir(folder);
      return write(data);
    }
    async function list() {
      const filenames = (await vfs.ls(folder)).filter(f=>f.endsWith('.json') && !f.includes('/'));
      const entries = [], errors = [];
      for (const filename of filenames) {
        try { entries.push(await read(filename.slice(0,-5))); }
        catch (error) { errors.push(filename+' · '+error.message); }
      }
      entries.sort((a,b)=>b.data.updated-a.data.updated);
      return {entries,errors};
    }
    // Serialize writes so fast consecutive edits cannot race each other. A
    // rejected save keeps the newest revision available for Save a copy.
    function session(entry, onStatus) {
      let latest = entry.data, revision = 0, saved = 0, writing, failure;
      function flush() {
        if (writing) return writing;
        if (revision===saved) return Promise.resolve(true);
        onStatus('Saving…');
        writing = (async()=>{
          try {
            while (saved!==revision) {
              const next = revision;
              entry = await write(latest,entry.file);
              saved = next;
            }
            failure = null;
            onStatus('Saved in this browser');
            return true;
          } catch (error) {
            failure = error;
            onStatus('Unsaved · '+(error.code==='ESTALE' ? 'File changed elsewhere. Save a copy.' : error.message),true);
            return false;
          } finally { writing = null; }
        })();
        return writing;
      }
      return {
        get dirty() { return revision!==saved; },
        get data() { return latest; },
        save(data) {
          latest = structuredClone(data);
          revision++;
          if (!failure) void flush();
        },
        flush,
        copy:name=>create(name,latest)
      };
    }
    return {read,list,create,session,
      rename:(entry,name)=>write({...entry.data,name:title(name)},entry.file),
      remove:entry=>vfs.fileSystem.rm(path(entry.data.id),{expectedFile:entry.file,fileOnly:true})};
  }

  return {open,copy};
})();
if (typeof module!=='undefined') module.exports = DeckDesignStore;
