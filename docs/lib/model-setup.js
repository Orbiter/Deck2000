'use strict';

// The preference is a pointer, never a second copy of the circuit, source
// or model. A different build, clone or replacement file gets its own choice.
function DeckModelSetup({session,persistence,find,notify,change,refresh,browse}) {
  const select=find('.model-configuration');
  const scope=[session.source.id,session.resolved.sourceId,session.build||'',persistence?.revision?.modelFile?.id];
  const key='model.setup.'+JSON.stringify(scope);
  const projects=new Map();
  let selected='auto',closed=false,touched=false,storage,stored,from;
  const record=()=>({model:session.data,sourceId:session.resolved.sourceId,build:session.build});
  function option(value,label) {
    const node=document.createElement('option');
    node.value=value;
    node.textContent=label;
    select.append(node);
  }
  function draw() {
    if (closed) return;
    const {configurations,defaultId}=DeckModelSimulations.describe(record());
    const primary=configurations.find(c=>c.id===defaultId);
    select.replaceChildren();
    option('auto','Automatic · '+primary.label);
    for (const [id,{name}] of projects) option(id,'My Circuits · '+name);
    for (const c of configurations) option(c.id,c.label);
    option('circuits','Open or create circuit…');
    if (!projects.has(selected) && !configurations.some(c=>c.id===selected)) selected='auto';
    select.value=selected;
    select.title=select.selectedOptions?.[0]?.textContent||'Choose a simulation setup';
  }
  function linked(id,name,fileId,state) {
    if (!id) return;
    const saved=projects.get(id);
    const previous=fileId && saved?.fileId!==fileId?undefined:saved;
    projects.set(id,{name:name||previous?.name||'Linked circuit',fileId:fileId||previous?.fileId,
      state:state??previous?.state});
  }
  function link(id) {
    from=id;
    linked(id);
    selected=id||'auto';
    draw();
    refresh();
  }
  // An explicit return link or user choice always outranks a late read.
  // Local storage can be blocked even while an offline model is usable.
  async function restore() {
    if (!window.vfsReady) {
      if (typeof indexedDB==='undefined') return;
      if (typeof openVfs==='undefined') await DeckResources.script('lib/workspace/vfs.js');
      window.vfsReady??=openVfs();
    }
    const vfs=await window.vfsReady;
    let pref;
    try {pref=await vfs.get(key);}
    catch (error) {if (error!=='Key not found') throw error;}
    storage=vfs;
    if (closed || touched || pref?.version!==1 || from && from!==pref.project) return;
    if (pref.project) {
      if (typeof DeckFiles==='undefined') await DeckResources.script('lib/workspace/files.js');
      if (closed || touched || from && from!==pref.project ||
          !DeckFiles.isDesignId(pref.project) || typeof pref.name!=='string') return;
      linked(pref.project,pref.name,pref.fileId,pref.state);
      selected=pref.project;
    } else if (typeof pref.configuration==='string') selected=pref.configuration;
    stored=JSON.stringify(pref);
    draw();
    refresh();
  }
  const reading=restore().catch(()=>{});
  async function ready() {
    if (touched) return;
    let timer;
    await Promise.race([reading,new Promise(resolve=>{timer=setTimeout(resolve,1200);})]);
    clearTimeout(timer);
    touched=true;
  }
  async function remember(value,entry,vfs=storage,state) {
    if (closed) return;
    touched=true;
    if (entry) {
      value=entry.data.id;
      linked(value,entry.data.name,entry.file.fileId,state);
    }
    selected=value||'auto';
    draw();
    const project=projects.get(selected);
    const pref=project?{version:1,project:selected,...project}:{version:1,configuration:selected};
    const serialized=JSON.stringify(pref);
    if (stored===serialized) return;
    stored=serialized;
    try {
      if (!vfs) throw Error();
      await vfs.put(key,pref);
    } catch {
      if (stored===serialized) stored=undefined;
      if (!closed) notify('This setup is selected for this visit. Browser storage could not remember the choice.');
    }
  }
  const picker=DeckModelCircuitPicker({find,select,browse,change,session});
  select.onchange=async()=>{
    const value=select.value;
    select.value=selected;
    if (closed || select.disabled) return;
    if (value==='circuits') return picker.open();
    picker.close();
    if (value===selected) return;
    await change(projects.has(value)?{id:value}:{choice:value});
    draw();
  };
  draw();
  return {ready,key,link,draw,remember,
    get value(){return selected;},get storage(){return storage;},
    project:value=>projects.get(value),
    configuration(value=selected) {
      return DeckModelSimulations.select(record(),projects.has(value) || value==='auto'?undefined:value);
    },
    list(entries) {
      const ids=new Set(entries.map(entry=>entry.data.id));
      for (const id of projects.keys()) if (id!==selected && !ids.has(id)) projects.delete(id);
      for (const {data,file} of entries) linked(data.id,data.name,file.fileId);
      draw();
    },
    forget(id) {
      projects.delete(id);
      if (selected===id) selected='auto';
      draw();
    },
    dismiss:picker.dismiss,
    loading(busy){select.disabled=busy;picker.loading(busy);},
    close(){closed=true;picker.close();}
  };
}

// Keep the current program, simulation and scene alive while browsing.
// Only submitting the form requests a change of workspace session.
function DeckModelCircuitPicker({find,select,browse,change,session}) {
  const form=find('.model-circuits'),field=id=>find('.model-circuit-'+id);
  const search=field('search'),source=field('source'),title=field('title'),name=field('name');
  const submit=field('open'),cancel=field('cancel'),note=field('note'),error=field('error');
  let generation=0,items=[],filtered=[],busy=false;
  const current=()=>filtered[source.selectedIndex];
  function close() {
    generation++;
    form.hidden=true;
    items=filtered=[];
    source.replaceChildren();
  }
  function dismiss() {
    if (form.hidden || busy) return false;
    close();
    select.focus();
    return true;
  }
  function describe() {
    const item=current(),linked=item?.kind==='linked';
    title.hidden=name.disabled=!item || linked;
    submit.disabled=!item;
    submit.textContent=linked?'Open circuit':'Create and open';
    note.textContent=!item?'No matching circuits.':linked?'Open the saved wiring, settings and program.':
      item.kind==='copy'?'Copy the wiring and any compatible assigned program. Recordings stay with the original.':
      'Create a separate project in My Circuits. Check device assignments before running.';
  }
  function filter() {
    const terms=search.value.toLowerCase().trim().split(/\s+/);
    filtered=items.filter(item=>terms.every(term=>item.label.toLowerCase().includes(term)));
    source.replaceChildren();
    for (const item of filtered) source.add(new Option(item.label));
    source.disabled=!filtered.length;
    source.selectedIndex=filtered.length?0:-1;
    describe();
  }
  async function open() {
    const request=++generation;
    form.hidden=false;
    search.value=error.textContent='';
    name.value=(session.source.name+' · simulation').slice(0,120);
    title.hidden=search.disabled=source.disabled=submit.disabled=true;
    source.replaceChildren();
    note.textContent='Reading circuits…';
    try {
      const result=await browse();
      if (request!==generation) return;
      items=result.items;
      error.textContent=result.warning;
      search.disabled=false;
      filter();
      search.focus();
    } catch (e) {
      if (request!==generation) return;
      note.textContent='';
      error.textContent=e.message||'Unable to open My Circuits.';
      cancel.focus();
    }
  }
  search.oninput=filter;
  source.onchange=describe;
  cancel.onclick=dismiss;
  form.onkeydown=event=>{
    if (event.key!=='Escape') return;
    event.preventDefault();
    event.stopPropagation();
    dismiss();
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    const item=current();
    if (busy || form.hidden || submit.disabled || !item) return;
    const linked=item.kind==='linked';
    if (!linked && !name.value.trim()) {
      error.textContent='Enter a name for the circuit.';
      name.focus();
      return;
    }
    error.textContent='';
    const request=linked?{id:item.id,fileId:item.fileId}:{create:{source:item,name:name.value.trim()}};
    if (await change(request)) close();
  };
  close();
  return {open,close,dismiss,loading(value){form.inert=busy=value;}};
}
