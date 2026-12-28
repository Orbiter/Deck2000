'use strict';

// One library and one component form for every interactive board. The
// active session owns placement, validation, history and persistence.
const DeckCircuitParts=(()=>{
  const B=DeckBoard,P=DeckPlacement,lib=DeckCircuitCatalog;
  const el=id=>document.getElementById(id);
  const count=(items,label)=>items.length+' '+label+(items.length===1?'':'s');
  function bind(workspace,{title,showParts,showConnections}) {
    const {tools,canvas,config,listen,add,button}=workspace;
    const search=el('find-parts'),group=el('part-group'),detail=el('component-detail'),placed=el('placed');
    const parts=()=>workspace.session.data.circuit.instances;
    const part=id=>parts().find(p=>p.id===id);
    const label=p=>p.id+' · '+(p.label||title(p.definition));
    const contacts=()=>DeckBoardContacts.forResult(workspace.session.result);
    const contact=ref=>contacts().label(ref);
    const rows=new Map();
    let options,revision,selected;
    group.replaceChildren();
    for (const name of ['All components','Breadboard parts','Configurable','Controllers','Devices','Supporting parts'])
      group.add(new Option(name,name));

    function insert(definition) {
      if (tools.blocked()) return;
      const owner=workspace.session;
      return config.insert(definition,(key,parameters)=>{
        if (owner!==workspace.session) return false;
        const previous=parts().find(P.isBoard);
        return tools.change(current=>current.addComponent(key,parameters),id=>{
          choosePart(id);
          const expanded=previous && part(previous.id)?.definition!==previous.definition;
          if (expanded) canvas.fit();
          else canvas.ensureVisible(id);
          const p=part(id),at=P.anchor(owner.data,p);
          const prefix=expanded?'Expanded to '+P.geometry(owner.data,part(previous.id)).numbers.length+' columns. ':'';
          tools.hint(at?prefix+'Inserted '+id+' at '+contact(at)+'. Drag to change sockets.':
            P.geometry(owner.data,p).posts.length?'No free footprint. Move the part to an open strip.':
            P.isBoard(p)?'Added '+id+'.':lib.definitions[key].isolated?'Layout only. Keep the terminals isolated.':
            'External part · Use Wire to connect it to the board.');
        });
      });
    }
    function choosePart(id,focus=false) {
      showParts?.();
      tools.use('select');
      tools.selectPart(id);
      if (focus) canvas.reveal(tools.selection.part);
      detail.scrollIntoView({block:'nearest'});
    }

    const capability=id=>DeckCapabilities.device(lib.version,id);
    function simulationLabel(id) {
      const d=capability(id);
      if (!d) return 'No simulation model';
      if (lib.definitions[id].isolated) return 'Isolated component';
      const program=d.board?.program;
      if (program) return program.description+' · '+program.extension;
      const role=d.fixture?'Connection test':d.joint==='servo'?'Servo joint':d.joint==='dc'?'DC motor joint':
        d.bridge?'Motor driver':'';
      return [d.label,role].filter(Boolean).join(' · ');
    }
    function showLibrary() {
      // Studio loads its templates after mounting the workspace. Defer
      // labels and previews until the first project has actually opened.
      options??=Object.keys(lib.definitions).map(id=>{
        const words=[id,title(id),DeckPages.entries[id]?.name,DeckPages.entries[id]?.aliases,simulationLabel(id)];
        return {id,name:title(id),words:words.join(' ').toLowerCase(),configure:config.available(id),
          group:capability(id)?.board?'Controllers':DeckPages.entries[id]?'Devices':'Supporting parts'};
      }).sort((a,b)=>a.name.localeCompare(b.name));
      const container=el('electronics');
      container.replaceChildren();
      const words=search.value.toLowerCase().trim().split(/\s+/);
      for (const o of options) {
        if (!(group.value==='All components' || group.value===o.group ||
          (group.value==='Configurable' && o.configure) ||
          (group.value==='Breadboard parts' && (lib.definitions[o.id].breadboard || DeckFootprints[o.id]?.posts.length))) || !words.every(w=>o.words.includes(w))) continue;
        const {configure}=o;
        const b=button(container,'',()=>insert(o.id),'add-part');
        b.dataset.definition=o.id;
        b.title=(configure?'Configure and add ':'Add ')+(DeckPages.entries[o.id]?.name || o.name);
        if (configure) b.setAttribute('aria-haspopup','dialog');
        const src=DeckPages.previews[o.id]?.image;
        if (src) {
          const img=add(b,'img');
          img.alt=''; img.width=img.height=36; img.loading='lazy'; img.decoding='async'; img.src=src;
        }
        const caption=add(b,'span',o.name);
        const n=DeckFootprints[o.id]?.posts.length;
        add(caption,'small',n?n+' insertion pins':lib.definitions[o.id].breadboard?count(Object.keys(lib.definitions[o.id].contacts),'socket'):
          lib.definitions[o.id].isolated?'Layout only':'External leads');
        add(b,'strong',configure?'Configure…':'+',configure?'configure-part':'');
      }
      el('part-count').textContent=container.childElementCount+' of '+options.length;
      if (!container.childElementCount) add(container,'p','No matches. Try All components.');
    }

    function inspectPart() {
      const edits=workspace.session,p=part(tools.selection.part);
      detail.replaceChildren();
      detail.hidden=!p;
      if (!p) return;
      const id=p.id, page=DeckPages.entries[p.definition];
      add(detail,'h3',label(p));
      if (page?.massLabel) add(detail,'span',page.massLabel,'part-mass');
      add(detail,'p','Simulation · '+simulationLabel(p.definition));
      if (page) {
        const link=add(detail,'a','Electronics reference ↗');
        link.href=page.path; link.target='_blank'; link.rel='noopener';
      }
      const form=add(detail,'form');
      function field(label,value,numeric=false) {
        const input=add(add(form,'label',label),'input');
        if (numeric) { input.type='number'; input.step='any'; }
        input.value=value??'';
        return input;
      }
      const name=field('Label',p.label);
      name.name='label';
      const [x,y]=edits.data.layout.positions[B.positionKey(id)];
      const g=P.geometry(edits.data,p),at=P.anchor(edits.data,p),installed=P.seats(edits.data,id);
      const header=installed.some(l=>l.through);
      let left,top,boardChoice,hole,size;
      if (g.posts.length) {
        boardChoice=add(add(form,'label','Breadboard'),'select');
        if (!header) boardChoice.add(new Option('Off board',''));
        for (const b of parts().filter(P.isBoard)) boardChoice.add(new Option(b.id,b.id));
        boardChoice.value=at?.[0]||'';
        hole=field('Socket for '+g.posts[0],at?.[1]||'');
        hole.name='socket';
        boardChoice.name='board';
        function exampleSocket() {
          const b=part(boardChoice.value)||parts().find(P.isBoard);
          hole.placeholder='e.g. '+P.geometry(edits.data,b).leads[0];
        }
        boardChoice.onchange=exampleSocket;
        exampleSocket();
        hole.oninput=()=>{ if (hole.value && !boardChoice.value) boardChoice.value=parts().find(P.isBoard).id; };
        add(form,'p',header?'Move the installed header and component together using the first socket.':
          at?'Move the first pin to shift the whole part. Jumpers stay in place.':
          'Enter a socket to insert the whole part. Fit compatible pins or headers first.');
      } else {
        if (P.isBoard(p)) {
          size=add(add(form,'label','Breadboard size','board-size'),'select');
          size.name='board-size';
          for (const [definition,spec] of Object.entries(lib.definitions)) if (spec.breadboard) {
            const grid=B.geometry(lib,{definition});
            size.add(new Option(grid.numbers.length+' columns · '+grid.count+' sockets',definition));
          }
          size.value=p.definition;
        }
        left=field('Canvas X',x,true);top=field('Canvas Y',y,true);
        left.name='x'; top.name='y';
        left.required=top.required=true;
        if (size) {
          const note=add(form,'p');
          size.onchange=()=>{
            const spec=lib.definitions[size.value].breadboard,grid=B.geometry(lib,{definition:size.value});
            const split=new Set(spec.rails.map(r=>r.side+r.sign)).size<spec.rails.length;
            note.textContent=count(grid.strips,'terminal clip')+' · '+spec.pitchMm+' mm pitch.'+
              (size.value===p.definition && edits.data.layout.autoBoard===id && P.canExpand(edits.data)?
                ' Expands automatically when a new part needs more room.':'')+
              (split?' Split rails. Only bridge sections that belong to the same net.':'')+
              (grid.tracks.length?' Check continuity before confirming a rail span.':'');
          };
          size.onchange();
        }
        else add(form,'p',lib.definitions[p.definition].isolated?page?.wiring?.summary||'Layout only. Keep the terminals isolated.':'External component · Use leads or a cable.');
      }
      const actions=document.createElement('div');
      actions.className='bench-buttons';
      const apply=add(actions,'button','Apply','btn primary');
      apply.type='submit';
      const fields=config.mount(form,p,result=>{apply.disabled=!result;});
      form.append(actions);
      button(actions,'Reset',inspectPart);
      button(actions,'Center',()=>canvas.reveal(id));
      if (size && P.canFitLoose(edits.data,id)) {
        button(actions,'Fit loose parts',()=>change(current=>current.fitLoose(id),()=>canvas.fit()));
        add(form,'p','Fit loose parts tries the current board first and expands to 63 columns only if more parts fit. Undo restores the previous layout.');
      }
      if (!P.isBoard(p)) button(actions,at?'Turn 180°':'Rotate 90°',()=>
        change(current=>current.rotateComponent(id)));
      if (at && !header) button(actions,'Lift',()=>
        change(current=>current.liftComponent(id),()=>canvas.fit()));
      if (!P.isBoard(p) || parts().filter(P.isBoard).length>1) button(actions,'Remove',
        ()=>tools.removePart(id),'btn delete-design');
      function change(command,after) {
        if (edits!==workspace.session || p!==part(id) || tools.selection.part!==id) return false;
        return tools.change(command,()=>{
          choosePart(id);
          if (after) after();
          else canvas.ensureVisible(id);
        });
      }
      form.onsubmit=e=>{
        e.preventDefault();
        const result=fields?.read();
        if (fields && !result) return;
        const values=result?config.patch(p,result,name.value):{label:name.value};
        if (size && size.value!==p.definition) values.board=size.value;
        if (boardChoice?.value) {
          const socket=hole.value.trim().toUpperCase();
          if (at?.[0]!==boardChoice.value || at?.[1]!==socket) values.mount=[boardChoice.value,socket];
        } else if (at) values.mount=null;
        else if (left && (left.valueAsNumber!==x || top.valueAsNumber!==y))
          values.position=[left.valueAsNumber,top.valueAsNumber];
        return change(current=>current.updateComponent(id,values),values.board?()=>canvas.fit():undefined);
      };
      if (installed.length) {
        const map=add(detail,'details');
        add(map,'summary',count(installed,'inserted pin'));
        for (const l of installed) button(map,contacts().get(l.a).pin+' → '+contacts().inserted(l),
          ()=>tools.connect(l.a),'wire-entry');
      }
      if (!lib.definitions[p.definition].isolated) button(detail,'Choose a contact',()=>{
        showConnections?.();
        tools.chooseContact(id);
      });
    }

    function reset() {
      revision=selected=null;
      rows.clear();
      placed.replaceChildren();
      detail.replaceChildren();
      detail.hidden=true;
      search.value='';
      group.value='All components';
      el('electronics').replaceChildren();
      el('part-count').textContent='';
    }
    function sync() {
      const {data}=workspace.session;
      const id=tools.selection.part;
      if (revision===data && selected===id) return;
      if (!revision) showLibrary();
      if (revision!==data) {
        rows.clear();
        placed.replaceChildren();
        for (const p of parts()) {
          if (P.owner(data,p.id)) continue;
          const at=P.anchor(data,p),values=config.summary(p);
          const caption=[label(p),values!==p.label && values,at && contact(at)].filter(Boolean).join(' · ');
          const row=button(placed,caption,()=>choosePart(p.id,true),'wire-entry');
          row.title='Locate '+label(p);
          row.dataset.instance=p.id;
          rows.set(p.id,row);
        }
      }
      revision=data;
      selected=id;
      for (const [key,row] of rows) row.setAttribute('aria-pressed',String(key===id));
      inspectPart();
    }
    listen(group,'change',showLibrary);
    listen(search,'input',showLibrary);
    listen(el('arrange'),'click',()=>tools.change(current=>current.arrange(),()=>canvas.fit()));
    listen(el('add-component'),'click',()=>{
      showParts?.();
      search.focus();
      search.select();
    });
    reset();
    return {sync,reset,choosePart};
  }
  return {bind};
})();
