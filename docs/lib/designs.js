'use strict';

// Shared gallery and copy workflow. The model and circuit editors provide
// different canvases, but use the same local document and save semantics.
const DeckDesigns = (() => {
  const $ = selector=>document.querySelector(selector);
  const kind = $('#gallery').dataset.kind;
  const model = kind==='models', noun = model?'model':'circuit';
  const section='user_'+kind;
  const galleryURL = new URL(location.pathname,location.href);
  const edit = id=>location.assign('?edit='+id);
  const list = $('#list');
  let session,store,entries,writing=false;
  function add(parent,tag,text,style) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (style) node.className = style;
    parent.append(node);
    return node;
  }
  function button(parent,text,action,style='btn') {
    const b = add(parent,'button',text,style);
    b.type = 'button';
    b.onclick = action;
    return b;
  }
  function message(node,text) {
    node.textContent = text;
    node.hidden = !text;
  }
  function error(e) {
    message($('#design-error'),e.code==='ENOENT' ? 'This design is unavailable in this browser.' :
      (e.message || String(e))+' Reload to read the current files.');
  }

  function creation(adapter, original, example, robot) {
    const box = $('#new-design'), form = box.querySelector('form');
    const find = s=>form.querySelector(s);
    const tabs = find('.design-tabs'), filters = find('.source-filters'), choices = find('.sources');
    const name = form.elements.namedItem('title'), submit = find('[type=submit]');
    const query = find('[type=search]'), group = find('select');
    const problem = find('.design-problem'), summary = find('.source-selection');
    const own = entries.map(({data})=>({name:data.name,data,info:adapter.info(data)}));
    const library = adapter.sources();
    const sets = [
      ['Start new',[],model?'Choose the first part, construction item or electronic component from the 3D catalog.':
        'Start with an empty MB-102 breadboard. Place components on its five-hole clips, then connect pins or sockets with jumpers.'],
      [model?'Deck2000 models':'Wiring diagrams',library,'Choose a design to copy. The published original stays unchanged.'],
      [model?'My models':'My circuits',own,'Start from a saved design. Each copy keeps its own changes.']
    ];
    if (robot) sets[2][2]='Copy the wiring and any compatible assigned program. Recordings and calibration trials stay with the original circuit.';
    let selected,mode,limit,lastName;
    function select(option) {
      selected = option;
      for (const b of choices.querySelectorAll('button[data-source]')) b.setAttribute('aria-pressed',String(b.option===selected));
      summary.textContent = selected ? selected.name : mode===0 ? 'New '+noun : 'Choose a starting point';
      submit.disabled = mode!==0 && !selected;
      submit.textContent = mode ? 'Create copy' : model ? 'Choose component' : 'Create circuit';
      if (!name.value.trim() || name.value===lastName) {
        lastName = selected ? selected.name.slice(0,110)+' copy' : 'New '+noun;
        name.value = lastName;
      }
    }
    function render() {
      const match = query.value.toLowerCase().trim().split(/\s+/);
      const all = sets[mode][1].filter(o=>(!group.value || group.value===o.group) &&
        match.every(word=>[o.name,o.info,o.id].join(' ').toLowerCase().includes(word)));
      choices.replaceChildren();
      for (const option of all.slice(0,limit)) {
        const card = button(choices,'',()=>select(option),'design-source');
        card.dataset.source = option.id || option.data.id;
        card.option = option;
        const src = DeckPages.previews[option.image]?.image;
        if (src) {
          const image = add(card,'img');
          image.alt = '';
          image.loading = 'lazy';
          image.decoding = 'async';
          image.width = image.height = 56;
          image.src = src;
        }
        const label = add(card,'span');
        add(label,'strong',option.name);
        add(label,'small',option.info);
      }
      if (!all.length && mode) add(choices,'p',sets[mode][1].length ? 'No matching designs.' : 'No saved designs yet.');
      if (limit<all.length) button(choices,'Show more · '+(all.length-limit)+' remaining',()=>{limit+=48;render();});
      select(all.includes(selected)?selected:null);
    }
    function start(index) {
      mode = index;
      limit = 48;
      selected = index===2 && original ? own.find(o=>o.data.id===original.id) : null;
      if (selected) limit = Math.max(limit,own.indexOf(selected)+1);
      [...tabs.children].forEach((tab,i)=>tab.setAttribute('aria-pressed',String(i===index)));
      find('.start-description').textContent = sets[index][2];
      filters.hidden = choices.hidden = index===0;
      query.value = '';
      group.replaceChildren(new Option('All controllers',''));
      for (const label of [...new Set(sets[index][1].map(o=>o.group).filter(Boolean))].sort()) group.add(new Option(label,label));
      group.hidden = group.options.length===1;
      render();
      choices.scrollTop = 0;
      choices.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest'});
    }

    async function create(template) {
      if (writing) return;
      writing = true;
      form.inert = true;
      message(problem,'');
      try {
        const data=await template();
        const entry = await store.create(name.value,robot?await adapter.project(data,robot):data);
        if (robot && mode===2) {
          try {await adapter.copyProgram(await window.vfsReady,data.id,entry.data);}
          catch (e) {alert('Circuit saved without the program. '+e.message);}
        }
        edit(entry.data.id);
      } catch (e) { message(problem,e.message); }
      finally { form.inert = writing = false; }
    }
    form.onsubmit = event=>{
      event.preventDefault();
      if (submit.disabled || writing) return;
      if (mode===0) return adapter.blank(create);
      const pick = selected;
      create(()=>pick.data || adapter.clone(pick));
    };
    find('[data-cancel]').onclick = ()=>box.close();
    box.oncancel = event=>{ if (writing) event.preventDefault(); };
    find('#create-heading').textContent = robot?'Simulate '+robot.name:'Add a '+noun;
    name.value = '';
    message(problem,'');
    tabs.replaceChildren();
    sets.forEach(([text],i)=>button(tabs,text,()=>start(i)));
    query.oninput = group.onchange = ()=>{limit=48;render();};
    box.showModal();
    start(original?2:example?1:0);
    if (example) {
      const option = library.find(item=>item.id===example);
      group.value = option.group;
      query.value = option.name;
      render();
      select(option);
    }
    if (robot) {
      name.value=(robot.name+' · simulation').slice(0,120);
      lastName=null;
      find('.start-description').textContent=robot.model.instances.some(p=>p.helper==='electronics_l9110s')?
        'Choose or build a circuit with matching L9110S drivers. Verify the motor assignments before running.':
        'Choose wiring for this model. Verify device assignments before running.';
    }
    name.select();
  }

  function gallery(adapter,errors) {
    DeckObjectNavigation.bindSearch($('#query'));
    if (adapter.example) {
      // Starting a simulation is independent of filtering saved designs.
      const controls=add($('#gallery .tools'),'div',null,'filters simulation-examples');
      controls.setAttribute('role','group');
      controls.setAttribute('aria-label','Simulation examples');
      const filter=add(controls,'select'),groups=adapter.exampleGroups();
      filter.id='try-board';
      filter.setAttribute('aria-label','Filter simulation examples by board or test');
      filter.add(new Option('All simulation examples',''));
      for (const [name,items] of groups) filter.add(new Option(name+' ('+items.length+')',name));
      const demo = add(controls,'select');
      demo.id = 'try-breadboard';
      demo.setAttribute('aria-label','Try a simulation example');
      function examples() {
        demo.replaceChildren(new Option('Try a simulation…',''));
        for (const [name,items] of groups) {
          if (filter.value && name!==filter.value) continue;
          const group=add(demo,'optgroup');
          group.label=name;
          for (const {label,id} of items) group.append(new Option(label,id));
        }
      }
      filter.onchange=examples;
      examples();
      demo.onchange = ()=>{
        if (demo.value) creation(adapter,null,demo.value);
        demo.value = '';
      };
      button(controls,'Try motion sensor',()=>creation(adapter,null,adapter.example),'btn').id='try-motion';
    }
    const tiles = entries.map(entry=>{
      const {data} = entry;
      const card = adapter.card(data);
      card.addEventListener('click',e=>{
        if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.button)
          DeckObjectNavigation.remember(section,data.id,card,{query:$('#query').value,order:$('#sort-designs').value});
      },true);
      const actions = add(card,'div',null,'design-actions');
      const stamp = new Date(data.updated);
      const time = add(actions,'time',stamp.toLocaleDateString(undefined,{month:'short',day:'numeric',year:'numeric'}));
      time.title = stamp.toLocaleString();
      if (model) button(actions,'Simulate',()=>location.assign('user_circuits.html?model='+data.id),'btn primary');
      const bench=add(actions,'a','Workbench','btn');
      bench.href='simulation.html?'+(model?'model':'circuit')+'='+data.id;
      button(actions,'Clone',()=>creation(adapter,data));
      button(actions,'Rename',async()=>{
        const name = prompt('Rename '+noun,data.name);
        if (!name || name===data.name) return;
        try { await store.rename(entry,name); location.reload(); } catch(e) { error(e); }
      });
      button(actions,'Delete',async()=>{
        if (!confirm('Delete “'+data.name+'” from this browser? This cannot be undone.')) return;
        try { await store.remove(entry); location.reload(); } catch(e) { error(e); }
      },'btn delete-design');
      return {data,card,text:[data.name,adapter.info(data),adapter.search(data)].join(' ').toLowerCase()};
    });
    const plus = button(list,'',()=>creation(adapter),'add-design');
    plus.id = 'add-design';
    add(plus,'span','+').setAttribute('aria-hidden','true');
    add(plus,'strong','Add a '+noun);
    add(plus,'small',model?'Start with a component or clone a model':'Start with a breadboard or clone a circuit');
    function filter() {
      const terms = $('#query').value.toLowerCase().trim().split(/\s+/);
      const order = $('#sort-designs').value;
      let shown = 0;
      tiles.sort((a,b)=>order==='name'?a.data.name.localeCompare(b.data.name):b.data.updated-a.data.updated);
      for (const tile of tiles) {
        tile.card.hidden = !terms.every(word=>tile.text.includes(word));
        if (!tile.card.hidden) shown++;
        list.insertBefore(tile.card,plus);
      }
      $('#count').textContent = shown+' '+(shown===1?noun:kind);
    }
    $('#sort-designs').onchange = $('#query').oninput = filter;
    const saved=DeckObjectNavigation.returning(section);
    if (saved) {
      $('#query').value=saved.query || '';
      $('#sort-designs').value=saved.order==='name'?'name':'recent';
    }
    filter();
    $('#count').hidden=false;
    if (saved) DeckObjectNavigation.restore(saved,tiles.find(t=>t.data.id===saved.id)?.card);
    if (errors.length) message($('#design-error'),'Skipped unreadable files. '+errors.join(' · '));
    let stale = false;
    window.vfs.addEventListener('change',()=>{
      stale = true;
      if (!$('#new-design').open && document.visibilityState==='visible') reloadIfChanged().catch(error);
    });
    async function reloadIfChanged() {
      if (!stale || $('#new-design').open) return;
      stale = false;
      const current = await store.list();
      if (current.entries.length!==entries.length || current.entries.some(({data,file},i)=>
        data.id!==entries[i].data.id || file.fileId!==entries[i].file.fileId || file.mtime!==entries[i].file.mtime)) location.reload();
    }
    $('#new-design').onclose = ()=>reloadIfChanged().catch(error);
    window.addEventListener('focus',()=>{ stale=true; reloadIfChanged().catch(error); });
  }

  async function leave() {
    if (session && !await session.flush()) {
      if (!confirm('Changes could not be saved. Leave and discard the unsaved changes?')) return;
      session = null;
    }
    DeckObjectNavigation.returnToGallery(section,session?.data.id);
    location.replace(galleryURL);
  }
  async function run(adapter) {
    try {
      const storage = await window.vfsReady;
      if (!storage) throw Error('Browser storage is unavailable.');
      store = DeckDesignStore.open(storage,kind,adapter.validate);
      const params = new URLSearchParams(location.search);
      const id = params.get('edit') || params.get('view');
      if (id) {
        const entry = await store.read(id);
        let recovered;
        const persistence = {
          status:'Saved in this browser',
          save:model=>session.save({...session.data,model}),
          async copy(name) {
            const revision = session.data;
            const copy = await session.copy(name);
            // A successful recovery copy contains any unsaved changes. Keep
            // the unload guard if editing continued while the copy was written.
            if (session.data===revision) recovered = revision;
            return copy;
          },
          flush:()=>session.flush(), leave
        };
        session = store.session(entry,(text,failed)=>{
          persistence.status = text;
          persistence.failed = failed;
          const state = persistence.statusNode;
          if (!state) return;
          state.textContent = text;
          state.toggleAttribute('data-error',!!failed);
          if (failed) state.scrollIntoView({block:'nearest'});
        });
        window.addEventListener('beforeunload',event=>{
          if (!session?.dirty || recovered===session.data) return;
          event.preventDefault();
          event.returnValue = true;
        });
        DeckObjectNavigation.protect(session);
        document.title=entry.data.name+' | Deck2000';
        await adapter.open(entry.data,persistence,params.has('edit'));
      } else {
        const result = await store.list();
        entries = result.entries;
        gallery(adapter,result.errors);
        if (!model && params.has('model')) {
          await DeckCircuitDesigner.loadModels();
          const models=DeckDesignStore.open(storage,'models',DeckCatalog.validatePersonalModel);
          const {data}=await models.read(params.get('model'));
          const alternate=data.model.instances.some(p=>p.helper==='electronics_l9110s');
          const example=!alternate && adapter.sources().find(o=>o.id===data.source || o.image===data.source && o.group==='Simulation examples');
          creation(adapter,null,example?.id,data);
          history.replaceState(null,'',galleryURL);
        }
      }
      window.addEventListener('pageshow',event=>{ if (event.persisted) location.reload(); });
    } catch (e) {
      $('#gallery').hidden = false;
      error(e);
      if (location.search) button(list,'Back to my '+kind,()=>location.replace(galleryURL));
    }
  }

  function models(ui) {
    const source = data=>ui.catalog.find(item=>item.id===data.source);
    const item = data=>DeckCatalog.personalModel(data.model,source(data));
    return run({
      validate:DeckCatalog.validatePersonalModel,
      info:d=>d.model.instances.length===1?'1 component':d.model.instances.length+' components',
      search:d=>d.model.instances.map(p=>DeckPages.entries[p.part||p.helper]?.name).join(' '),
      sources:()=>ui.catalog.flatMap(item=>{
        const {id,spec} = item;
        const source = {id,image:id,name:DeckPages.entries[id].name,info:spec};
        if (!item.withL9110S) return [source];
        return [{...source,info:'DRV8833 · '+spec},
          {id:id+'-l9110s',image:id,name:source.name+' · L9110S',info:'Mechanical fit only · Requires new wiring',
            data:{source:id,model:item.withL9110S(item).assembly.model}}];
      }),
      clone:pick=>({source:pick.id,model:modelCatalog[pick.id]}),
      blank:create=>ui.choose((key,id)=>create(()=>DeckCatalog.firstComponent(key,id))),
      card:data=>ui.card(item(data)).el,
      async open(data,persistence,editing) {
        const design = item(data);
        design.assembly.persistence = persistence;
        const row = ui.card(design);
        list.append(row.el);
        await row.open(editing);
      }
    });
  }
  function circuits() {
    return run(DeckCircuitDesigner.adapter({add,button,list,edit,save:data=>session.save(data)}));
  }
  return {models,circuits};
})();
