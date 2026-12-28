'use strict';

// Each design is a self-contained VFS document. Names can change without
// moving files, invalidating a bookmark or overwriting another user's copy.
const DeckDesignStore = (() => {
  const files=typeof module==='undefined'?DeckFiles:require('./workspace/files.js');
  function title(value) {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > 120 || /[\u0000-\u001f]/.test(value))
      throw Error('Enter a name between 1 and 120 characters.');
    return value.trim();
  }

  function copy(kind, name, template) {
    const id = 'design-'+Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
    const data = structuredClone(template);
    const record = {version:1,kind,id,name:title(name),source:data.source || null};
    if (kind === 'models') {
      record.model = {...data.model,id,name:record.name};
      if (data.build) record.build=data.build;
    } else Object.assign(record,{circuit:{...data.circuit,id},layout:data.layout});
    return record;
  }

  // Keep the VFS identity outside the exported model. Only linked
  // snapshots need to distinguish editing from replacing a source file.
  function modelRevision({data,file}) {
    return {updated:data.updated,...(file?.fileId && {modelFile:{id:file.fileId,mtime:file.mtime}})};
  }

  function open(vfs, kind, validate) {
    if (!['models','circuits'].includes(kind)) throw Error('Unknown gallery');
    const folder = '/user_'+kind+'/';
    function path(id) {
      return folder+files.designId(id)+'.json';
    }
    function check(doc,id) {
      if (doc?.version!==1 || doc.id!==id || doc.kind!==kind || !Number.isFinite(doc.updated) ||
          doc[kind==='models'?'model':'circuit']?.id!==id || (doc.source!==null && typeof doc.source!=='string'))
        throw Error('Invalid personal design');
      title(doc.name);
      validate(doc);
    }
    async function read(id) {
      return files.read(vfs,path(id),data=>check(data,id));
    }
    async function write(data, file, previous=data.updated) {
      // Consecutive commits may land in one clock tick. A followed
      // assembly needs a distinct revision even when the clock moves back.
      const doc = {...data,updated:Math.max(Date.now(),(previous||0)+1)};
      if (doc.model) doc.model = {...doc.model,name:doc.name};
      return files.write(vfs,path(doc.id),doc,file,next=>check(next,doc.id));
    }
    async function create(name, template) {
      return write(copy(kind,name,template));
    }
    // The circuit, initial program and its assignment become visible together.
    // The VFS rolls back the new tree if the related design already exists.
    async function createWithSimulation(name,template,initialFiles) {
      if (kind!=='circuits') throw Error('A simulation requires a circuit.');
      const data={...copy(kind,name,template),updated:Date.now()};
      check(data,data.id);
      const parent=files.simulationRoot;
      const entries=initialFiles(parent+data.id+'/');
      await vfs.fileSystem.addFolderTree(data.id,entries,{parent,exclusive:true,
        updates:[{path:path(data.id),update(previous) {
          if (previous!==undefined) throw Error('This circuit ID is already in use.');
          return JSON.stringify(data,null,2)+'\n';
        }}]});
      return data.id;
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
    // A queued editor accepts edits immediately. A confirmed editor publishes
    // only after the transaction succeeds. Both keep the last acknowledged
    // file identity separate from the newest local candidate.
    function session(entry,{confirmed=false}={}) {
      const id=entry.data.id,listeners=new Set();
      let latest=entry.data,revision=0,saved=0,recovered=-1,writing,failure;
      let state='saved',status='Saved in this browser';
      function notify(next,text,error) {
        state=next;
        status=text;
        failure=error;
        for (const listener of listeners) {
          // A rendering failure cannot roll back a completed transaction.
          try {listener();} catch (error) {console.error(error);}
        }
      }
      function failed(error) {
        const conflict=files.conflict(error) || ['ENOENT','EISDIR','ENOTDIR'].includes(error.code);
        notify(conflict?'conflict':'error',conflict?'File changed elsewhere or was removed.':
          'Storage error · '+error.message,error);
        return false;
      }
      function writeLatest() {
        if (writing) return writing;
        if (state==='conflict') return Promise.resolve(false);
        if (revision===saved) return Promise.resolve(!failure);
        // Schedule the drain before notifying views, so a flush from a
        // status callback always joins the same transaction chain.
        writing=Promise.resolve().then(async()=>{
          try {
            while (saved!==revision) {
              const next=revision;
              entry=await write(latest,entry.file,entry.data.updated);
              saved=next;
            }
          } catch (error) {
            writing=null;
            return failed(error);
          }
          writing=null;
          notify('saved','Saved in this browser');
          return true;
        });
        notify('saving','Saving…');
        return writing;
      }
      function save(data) {
        if (data.id!==id || data.kind!==kind) throw Error('Cannot replace a different design.');
        if (confirmed && writing) throw Error('Wait for the current edit to finish.');
        if (confirmed && state==='conflict') throw failure;
        latest=structuredClone(data);
        revision++;
        if (confirmed) return writeLatest().then(ok=>{
          if (!ok) throw failure;
          return true;
        });
        if (!failure) void writeLatest();
        else notify(state,status,failure);
      }
      function flush() {
        if (writing) return writing;
        // Never commit a rejected edit behind the history cursor. The
        // confirmed editor retries the command through its editing session.
        return Promise.resolve(!failure && revision===saved);
      }
      function retry() {
        if (state!=='error') return flush();
        if (revision===saved) return verify();
        return confirmed?Promise.resolve(false):writeLatest();
      }
      async function verify() {
        if (writing || state==='conflict' || saved!==revision) return false;
        const before=revision,previous=failure;
        try {
          const file=await vfs.fileSystem.readFile(path(id));
          if (before!==revision || failure!==previous) return false;
          if (!files.sameRevision(entry.file,file))
            return failed(Object.assign(Error('File changed elsewhere.'),{code:'ESTALE'}));
          if (previous) notify('saved','Saved in this browser');
          return true;
        } catch (error) {
          return before===revision && failure===previous?failed(error):false;
        }
      }
      async function readSaved() {
        const before=revision;
        const current=await read(id);
        if (before!==revision || writing) throw Error('Another edit is pending. Review it before reloading.');
        return current;
      }
      async function saveCopy(name) {
        const before=revision;
        const result=await create(name,latest);
        // The caller can navigate to the new copy immediately. Let any
        // outstanding write to the original finish before releasing it.
        await flush();
        if (revision!==before)
          throw Error('Copy saved as “'+result.data.name+'”. Newer edits are still open here.');
        recovered=before;
        return result;
      }
      return {
        get data(){return latest;},
        get revision(){return modelRevision(entry);},
        get dirty(){return saved!==revision;},
        get guarded(){return saved!==revision && recovered!==revision;},
        get state(){return state;},
        get status(){return status;},
        get failed(){return !!failure;},
        get confirmed(){return confirmed;},
        subscribe(listener) {
          listeners.add(listener);
          listener();
          return ()=>listeners.delete(listener);
        },
        save,flush,retry,verify,readSaved,copy:saveCopy
      };
    }
    return {read,list,create,createWithSimulation,session,
      rename:(entry,name)=>write({...entry.data,name:title(name)},entry.file),
      remove:entry=>vfs.fileSystem.rm(path(entry.data.id),{expectedFile:entry.file,fileOnly:true})};
  }

  return {open,copy,modelRevision};
})();
if (typeof module!=='undefined') module.exports = DeckDesignStore;
