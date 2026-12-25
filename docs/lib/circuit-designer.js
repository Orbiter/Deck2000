'use strict';

const DeckCircuitDesigner = (() => {
  const B = DeckBoard, V = DeckBoardView, lib = DeckCircuitCatalog;
  const $ = selector=>document.querySelector(selector);
  const title = id=>DeckPages.entries[id]?.short || ({
    power:'DC source',meter:'Meter',usb:'USB supply',led:'LED',level:'Level translator',
    'protected-3s':'Protected 3S pack',junction:'Junction',pack:'Battery pack',dual:'Dual supply'
  })[id] || id.replaceAll(/[-_]/g,' ').replace(/^\w/,s=>s.toUpperCase());
  const check = data=>B.check(data,lib,DeckCircuit);
  const count = (items,label)=>items.length+' '+label+(items.length===1?'':'s');
  const info = ({circuit:c})=>count(c.instances,'component')+' · '+count(c.links,'connection');
  const suffix = {chain:'Chained modules',holder:'Battery holder',bench:'Bench supply',pca:'PCA9685',tb:'TB6612FNG'};
  const templates = new Map();

  function sources() {
    return Object.entries(lib.entries).map(([id,item])=>{
      const [host,device,variant] = id.split('--');
      const group = device ? DeckPages.entries[host].wire || title(host) : 'Robot assemblies';
      const name = device ? group+' → '+title(device) : item.label;
      return {id,name:name+(variant?' · '+(suffix[variant] || variant):''),image:device || host,group,
        info:device?item.label:'Assembly connections',bundle:item.bundle};
    });
  }
  async function clone(pick) {
    if (!templates.has(pick.bundle)) templates.set(pick.bundle,new Promise((resolve,reject)=>{
      const script = document.createElement('script');
      script.onload = resolve;
      script.onerror = ()=>{templates.delete(pick.bundle); reject(Error('Could not load this circuit bundle.'));};
      script.src = 'circuits/'+pick.bundle+'.js';
      document.head.append(script);
    }));
    await templates.get(pick.bundle);
    const doc = DeckCircuitDocuments.get(pick.id);
    if (!doc) throw Error('Missing circuit template.');
    return B.create(lib,doc);
  }

  function adapter({add,button,list,edit,save}) {
    // A thumbnail contains hundreds of sockets. Keep only the ones near
    // the viewport in the DOM, including after filtering or reordering.
    const previews = new WeakMap();
    const observer = new IntersectionObserver(entries=>{
      for (const {target,isIntersecting} of entries) {
        const data = previews.get(target);
        if (!isIntersecting) target.replaceChildren();
        else if (!target.childElementCount) V.draw(target,data,DeckCircuit.resolve(data.circuit,lib),{},title,true);
      }
    },{rootMargin:'350px'});
    function card(data) {
      const row = add(list,'article');
      const preview = button(row,'',()=>edit(data.id),'preview panel circuit-preview');
      preview.setAttribute('aria-label','Open '+data.name);
      const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
      preview.append(svg);
      const {x,y,w,h} = V.bounds(data);
      svg.setAttribute('viewBox',[x,y,w,h].join(' '));
      previews.set(svg,data);
      observer.observe(svg);
      const details = add(row,'div',null,'details');
      add(add(details,'h2'),'a',data.name,'open').href = '?edit='+data.id;
      add(details,'p',info(data),'specs');
      const parts = [...new Set(data.circuit.instances.filter(p=>!B.socket(p)).map(p=>title(p.definition)))];
      add(details,'p',parts.slice(0,3).join(' · ') || 'MB-102 breadboard','circuit-parts');
      button(details,'Edit circuit',()=>edit(data.id),'btn primary');
      return row;
    }
    function open(initial,persistence) {
      $('#gallery').hidden = true;
      const bench = $('#bench'), svg = $('#circuit-board'), hint = $('#board-hint');
      const state = $('#state'), scope = $('#wire-scope'), type = $('#wire-kind');
      const partChoice = $('#from-part'), pinChoice = $('#from-pin');
      const selected = {}, undo = [], redo = [];
      let data = initial, results = check(data), result = results[0], color=B.colors[0];
      let geometry,drag, camera={x:340,y:230,scale:1};
      const current = ()=>data.circuit;
      const parts = ()=>current().instances;
      const part = id=>parts().find(p=>p.id===id);
      const label = p=>p.id+' · '+(p.label || title(p.definition));
      const position = id=>data.layout.positions[B.positionKey(id)];
      function contact([id,no]) { return id+' / '+V.pinText(no,lib.definitions[part(id).definition].contacts[no]); }
      function tell(text,problem=false) {
        hint.textContent = text;
        hint.toggleAttribute('data-error',problem);
      }
      function tab(name) {
        for (const b of bench.querySelectorAll('[data-tab]')) {
          const chosen = b.dataset.tab===name;
          b.setAttribute('aria-pressed',String(chosen));
          $('#'+b.dataset.tab).hidden = !chosen;
        }
        $('#inspect-body').scrollTop = 0;
      }
      function clear() { delete selected.part; delete selected.pin; delete selected.link; delete selected.probe; }
      function showCamera() {
        const w=svg.clientWidth/camera.scale, h=svg.clientHeight/camera.scale;
        if (w && h) svg.setAttribute('viewBox',[camera.x-w/2,camera.y-h/2,w,h].join(' '));
      }
      function fit() {
        const {x,y,w,h} = V.bounds(data);
        camera = {x:x+w/2,y:y+h/2,scale:Math.max(.01,Math.min(svg.clientWidth/w,svg.clientHeight/h,1.8))};
        showCamera();
      }
      function zoom(factor,dx=0,dy=0) {
        const scale = Math.max(.01,Math.min(5,camera.scale*factor));
        camera.x += dx*(1/camera.scale-1/scale);
        camera.y += dy*(1/camera.scale-1/scale);
        camera.scale=scale;
        showCamera();
      }
      function reveal(id) {
        const [x,y]=position(id),[w,h]=B.size(part(id),lib);
        camera.x=x+w/2; camera.y=y+h/2;
        camera.scale=Math.max(.65,Math.min(1.35,svg.clientWidth/(w+70),svg.clientHeight/(h+60)));
        showCamera();
      }
      function draw() { geometry = V.draw(svg,data,result,selected,title); }

      // Validate every state before committing a change. The workspace may
      // retain unresolved circuit warnings while the user reroutes a lead.
      function commit(change) {
        const next = structuredClone(data);
        try {
          change(next);
          const checked = check(next);
          undo.push(data);
          if (undo.length>80) undo.shift();
          redo.length=0;
          data=next;
          results=checked;
          save(data);
          clear();
          render();
          return true;
        } catch(e) { tell(e.message,true); return false; }
      }
      function history(from,to) {
        if (!from.length) return;
        to.push(data);
        data=from.pop();
        results=check(data);
        clear(); save(data); render();
      }
      function changePosition(id,x,y) {
        if (!Number.isFinite(x) || !Number.isFinite(y)) return draw();
        if (commit(next=>{next.layout.positions[B.positionKey(id)]=[x,y];})) {
          selected.part=id; inspectPart(); draw();
        } else draw();
      }
      function addComponent(definition) {
        let id;
        if (commit(next=>{id=B.add(next,lib,definition,[camera.x,camera.y]);})) {
          selected.part=id;
          inspectPart(); draw();
          const [x,y]=position(id),[w,h]=B.size(part(id),lib);
          if (Math.abs(x+w/2-camera.x)+w/2>svg.clientWidth/2/camera.scale ||
              Math.abs(y+h/2-camera.y)+h/2>svg.clientHeight/2/camera.scale) fit();
          tell('Added '+id+'. Drag it to move. Select two contacts to connect.');
        }
      }
      function choosePart(id,focus=false) {
        clear(); selected.part=id; tab('components'); inspectPart(); wirePanel(); draw();
        if (focus) reveal(id);
        $('#component-detail').scrollIntoView({block:'nearest'});
        tell(label(part(id))+' · Select a terminal to start a connection.');
      }

      const group = $('#part-group'), search = $('#find-parts');
      const options = Object.keys(lib.definitions).map(id=>({
        id,name:title(id),words:[id,title(id),DeckPages.entries[id]?.name,DeckPages.entries[id]?.aliases].join(' ').toLowerCase(),
        group:lib.definitions[id].routes?'Controllers':DeckPages.entries[id]?'Devices':'Supporting parts'
      })).sort((a,b)=>a.name.localeCompare(b.name));
      for (const t of ['Electronics','Controllers','Devices','Supporting parts','All components']) group.add(new Option(t,t));
      function showLibrary() {
        const container=$('#electronics');
        container.replaceChildren();
        const words=search.value.toLowerCase().trim().split(/\s+/);
        for (const o of options) {
          if (!(group.value==='All components' || group.value===o.group ||
            (group.value==='Electronics' && o.group!=='Supporting parts')) || !words.every(w=>o.words.includes(w))) continue;
          const b=button(container,'',()=>addComponent(o.id),'add-part');
          b.dataset.definition=o.id;
          b.title='Add '+(DeckPages.entries[o.id]?.name || o.name);
          const src=DeckPages.previews[o.id]?.image;
          if (src) {
            const img=add(b,'img');
            img.alt=''; img.width=img.height=36; img.loading='lazy'; img.decoding='async'; img.src=src;
          }
          add(b,'span',o.name); add(b,'strong','+');
        }
        if (!container.childElementCount) add(container,'p','No matches. Try All components.');
      }

      function inspectPart() {
        const detail=$('#component-detail'), p=part(selected.part);
        detail.replaceChildren();
        detail.hidden=!p;
        if (!p) return;
        const id=p.id, page=DeckPages.entries[p.definition];
        add(detail,'h3',label(p));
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
        const [x,y]=position(id);
        const left=field('Canvas X',x,true), top=field('Canvas Y',y,true);
        left.required=top.required=true;
        const fields={power:'voltageV',resistor:'resistanceOhm',capacitor:'capacitanceF','polarized-capacitor':'capacitanceF'};
        const units={voltageV:'Voltage (V)',resistanceOhm:'Resistance (Ω)',capacitanceF:'Capacitance (F)',
          ratingV:'Rating (V)',outputV:'Output (V)',lengthMm:'Length (mm)',tolerancePercent:'Tolerance (%)',
          minimumA:'Minimum current (A)',powerW:'Power (W)'};
        const values = new Map();
        for (const key of new Set([...Object.keys(p.parameters||{}),fields[p.definition]].filter(Boolean))) {
          values.set(key,field(units[key] || key,p.parameters?.[key],true));
        }
        const actions=add(form,'div',null,'bench-buttons');
        add(actions,'button','Apply','btn primary').type='submit';
        button(actions,'Center',()=>reveal(id));
        if (!B.socket(p) || parts().filter(B.socket).length>1) button(actions,'Remove',()=>{
          const attached=current().links.filter(l=>[l.a,l.b,l.through].some(end=>end?.[0]===id));
          if (confirm('Remove '+id+', its '+count(attached,'connection')+' and associated checks?')) commit(next=>B.remove(next,id));
        },'btn delete-design');
        form.onsubmit=e=>{
          e.preventDefault();
          if (commit(next=>{
            const target=next.circuit.instances.find(p=>p.id===id);
            if (name.value.trim()) target.label=name.value.trim(); else delete target.label;
            for (const [key,input] of values) {
              if (input.value) (target.parameters??={})[key]=input.valueAsNumber;
              else if (target.parameters) delete target.parameters[key];
            }
            next.layout.positions[B.positionKey(id)]=[left.valueAsNumber,top.valueAsNumber];
          })) choosePart(id,true);
        };
        button(detail,'Choose a contact',()=>{
          tab('wires'); partChoice.value=id; populatePins(); pinChoice.focus();
        });
      }
      function populatePins() {
        const p=part(partChoice.value);
        pinChoice.replaceChildren();
        if (!p) return;
        for (const [no,pin] of Object.entries(lib.definitions[p.definition].contacts))
          pinChoice.add(new Option(V.pinText(no,pin),no));
      }
      function pick(ref) {
        if (!selected.pin) {
          clear(); selected.pin=ref; tab('wires'); draw(); wirePanel();
          tell('From '+contact(ref)+' · Select a second contact or press Escape.');
          return;
        }
        const first=selected.pin;
        if (B.key(first)===B.key(ref)) return cancel();
        let link;
        const options={kind:type.value,color,state:scope.value==='one'?state.value:undefined};
        if (commit(next=>{link=B.connect(next,lib,first,ref,options);})) {
          selectWire(link);
          if (results.some(r=>r.diagnostics.length)) tell('Connection added. Review the warnings in Checks.',true);
        }
      }
      function selectWire(id) {
        clear(); selected.link=id;
        tab('wires'); draw(); wirePanel();
        $('#link-detail').scrollIntoView({block:'nearest'});
        const l=result.links.find(l=>l.id===id);
        tell(contact(l.a)+' ↔ '+contact(l.b));
      }
      function cancel() { clear(); render(); }
      function listLinks() {
        const links=$('#links'), term=$('#wire-filter').value.toLowerCase().trim();
        links.replaceChildren();
        for (const l of result.links) {
          const text = [l.a,l.through,l.b].filter(Boolean).map(contact).join(' ↔ ');
          if (!text.toLowerCase().includes(term)) continue;
          const b=button(links,text,()=>selectWire(l.id),'wire-entry');
          b.setAttribute('aria-pressed',String(selected.link===l.id));
          b.style.borderLeftColor=data.layout.colors[B.positionKey(l.id)] || B.colors[result.links.indexOf(l)%B.colors.length];
          b.title=l.kind+' · '+text;
        }
        if (!links.childElementCount) add(links,'p',term?'No matching links.':'No connections yet.');
      }
      function wirePanel() {
        const start=selected.pin;
        const link=result.links.find(l=>l.id===selected.link);
        const ref=start || link?.a;
        const net=$('#net'), detail=$('#link-detail');
        net.replaceChildren(); detail.replaceChildren();
        $('#pick-pin').textContent=start?'Connect to this contact':'Select contact';
        if (ref) {
          const pin=lib.definitions[part(ref[0]).definition].contacts[ref[1]];
          add(net,'strong',contact(ref));
          if (pin.note || pin.description) add(net,'p',pin.note || pin.description);
          const points=result.nets[result.index.get(B.key(ref))];
          if (points.length>1) add(net,'p','Connected net · '+points.join(', '));
          if (start) button(net,'Cancel connection',cancel);
        }
        const colors=$('#wire-colors');
        colors.replaceChildren();
        const currentColor=link ? data.layout.colors[B.positionKey(link.id)] || B.colors[result.links.indexOf(link)%B.colors.length] : color;
        B.colors.forEach((value,i)=>{
          const swatch=button(colors,'',()=>{
            color=value;
            if (link && commit(next=>{next.layout.colors[B.positionKey(link.id)]=value;})) selectWire(link.id);
            else wirePanel();
          },'swatch');
          swatch.style.background=value;
          swatch.setAttribute('aria-label',['Teal','Red','Blue','Violet','Ochre','Slate','Pink'][i]);
          swatch.setAttribute('aria-pressed',String(value===currentColor));
        });
        if (link) {
          add(detail,'strong',link.kind+' · '+(link.states?.join(', ') || 'all states'));
          add(detail,'p',[link.a,link.through,link.b].filter(Boolean).map(contact).join(' ↔ '));
          if (link.kind==='wire') {
            const clips=B.freeClips(data,lib);
            add(detail,'p','Layout only. Keep high-current loads off the breadboard. Check the ratings of the board and jumpers.');
            const selector=add(add(detail,'label','Unused five-hole clip'),'select');
            for (const [i,[[board,a],[,b]]] of clips.entries()) selector.add(new Option(board+' · '+a+' – '+b,i));
            if (!clips.length) selector.add(new Option('No free clips',''));
            button(detail,'Route via breadboard',()=>{
              const [first,last]=clips[selector.selectedIndex];
              if (commit(next=>B.route(next,lib,link.id,first))) {
                selectWire(link.id);
                tell('Connected via '+contact(first)+' and '+contact(last)+'. Undo to restore the single wire.');
              }
            }).disabled=!clips.length;
          }
          button(detail,'Remove connection',()=>commit(next=>B.eraseLink(next,link.id)),'btn delete-design');
        }
        listLinks();
      }

      function checks() {
        const panel=$('#checks'), toggle=$('[data-tab="checks"]');
        const issues=results.flatMap(r=>r.diagnostics);
        panel.replaceChildren();
        toggle.textContent=issues.length?'Checks · '+issues.length:'Checks';
        toggle.toggleAttribute('data-error',!!issues.length);
        add(panel,'h3',issues.length?'Review these connections':'No known connection conflicts');
        add(panel,'p','Checks cover documented nets and requirements. They cannot establish electrical safety or predict circuit behavior.');
        if (current().scope==='continuity') add(panel,'p','Continuity test only. Keep the circuit unpowered.','design-problem');
        for (const issue of issues) {
          const message = issue.contacts.map(c=>Array.isArray(c)?contact(c):c).join(' ↔ ');
          const b=button(panel,issue.state+' · '+issue.rule.replaceAll('-',' ')+' · '+message,()=>{
            state.value=issue.state;
            clear();
            const endpoint=issue.contacts.find(Array.isArray);
            if (endpoint) { selected.probe=endpoint; reveal(endpoint[0]); }
            render(); tab('checks');
          },'wire-entry design-problem');
          b.title='Inspect in '+issue.state;
        }
        if (current().limitations.length) {
          add(panel,'h3','Source limitations');
          for (const note of current().limitations) add(panel,'p',note);
        }
        for (const bus of current().buses) {
          add(panel,'h3',bus.kind.toUpperCase()+' · expected lines');
          for (const l of bus.lines) add(panel,'p',l.role+' · '+l.contacts.map(contact).join(' ↔ '));
        }
        const used=new Set(result.links.flatMap(l=>[l.a,l.b,l.through].filter(Boolean).map(B.key)));
        const nets=result.nets.filter(points=>points.length>1 && points.some(p=>used.has(p)));
        add(panel,'h3','Nets in '+result.state+' · '+nets.length);
        for (const points of nets) add(panel,'p',points.join(' · '));
      }
      function render() {
        result=results.find(r=>r.state===state.value) || results[0];
        $('#undo').disabled=!undo.length; $('#redo').disabled=!redo.length;
        $('#counts').textContent=count(parts(),'part')+' · '+count(result.links,'active connection');
        const placed=$('#placed'), previous=partChoice.value;
        placed.replaceChildren();
        partChoice.replaceChildren();
        for (const p of parts()) {
          partChoice.add(new Option(label(p),p.id));
          const b=button(placed,label(p),()=>choosePart(p.id,true),'wire-entry');
          b.title='Locate '+label(p);
        }
        if (part(previous)) partChoice.value=previous;
        populatePins(); inspectPart(); wirePanel(); checks(); draw();
        tell(selected.pin?'From '+contact(selected.pin)+' · Choose another contact.':
          'Select two contacts to connect them. Select a wire to inspect it.');
      }
      function screen(e) {
        const rect=svg.getBoundingClientRect();
        return [e.clientX-rect.left-rect.width/2,e.clientY-rect.top-rect.height/2];
      }
      svg.onwheel=e=>{
        e.preventDefault();
        zoom(Math.exp(-Math.sign(e.deltaY)*.15),...screen(e));
      };
      svg.onpointerdown=e=>{
        if (!e.isPrimary || e.button!==0) return;
        svg.focus({preventScroll:true});
        const target=e.target;
        const id=target.closest('[data-part]')?.dataset.part;
        drag={pointer:e.pointerId,x:e.clientX,y:e.clientY,id,origin:id?[...position(id)]:[camera.x,camera.y],
          pin:target.closest('[data-end]')?.dataset.end,link:target.closest('[data-link]')?.dataset.link};
        svg.setPointerCapture(e.pointerId);
      };
      svg.onpointermove=e=>{
        if (!drag || e.pointerId!==drag.pointer) return;
        const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
        if (!drag.moved && Math.hypot(dx,dy)<5) return;
        drag.moved=true;
        const [x,y]=drag.origin;
        if (drag.id) {
          const step=e.shiftKey?1:10;
          data.layout.positions[B.positionKey(drag.id)]=[x+dx/camera.scale,y+dy/camera.scale].map(v=>Math.round(v/step)*step);
          geometry(drag.id);
        } else {
          camera.x=x-dx/camera.scale; camera.y=y-dy/camera.scale; showCamera();
        }
      };
      function stop(e,cancelled=false) {
        if (!drag || drag.pointer!==e.pointerId) return;
        const {id,moved,pin,link,origin}=drag;
        drag=null;
        if (id && moved) {
          const xy=position(id);
          data.layout.positions[B.positionKey(id)]=origin;
          if (cancelled) draw(); else changePosition(id,...xy);
        } else if (!cancelled && !moved) {
          if (pin) pick([pin.slice(0,pin.indexOf('/')),pin.slice(pin.indexOf('/')+1)]);
          else if (link) selectWire(link);
          else if (id) choosePart(id);
          else cancel();
        }
      }
      svg.onpointerup=e=>stop(e);
      svg.onpointercancel=svg.onlostpointercapture=e=>stop(e,true);
      document.addEventListener('keydown',e=>{
        if (drag) return;
        const key=e.key.toLowerCase(), mod=e.ctrlKey || e.metaKey;
        if (mod && key==='s') { e.preventDefault(); persistence.flush(); return; }
        if (e.target.matches('input, select, textarea')) return;
        if (mod && key==='z') { e.preventDefault(); (e.shiftKey?$('#redo'):$('#undo')).click(); }
        if (key==='escape') cancel();
        if (e.target!==svg) return;
        if (key==='delete' && selected.link) commit(next=>B.eraseLink(next,selected.link));
        const dir={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key];
        if (dir && selected.part) {
          e.preventDefault();
          changePosition(selected.part,...position(selected.part).map((v,i)=>v+dir[i]*(e.shiftKey?1:10)));
        }
      });

      $('#circuit-done').onclick=persistence.leave;
      $('#copy-circuit').onclick=async()=>{
        const name=prompt('Name the new circuit',data.name+' copy');
        if (!name) return;
        try { edit((await persistence.copy(name)).data.id); } catch(e) { tell(e.message,true); }
      };
      $('#download-circuit').onclick=()=>{
        const a=document.createElement('a');
        a.href=URL.createObjectURL(new Blob([JSON.stringify(current(),null,2)+'\n'],{type:'application/json'}));
        a.download=data.name.replace(/[\\/:*?"<>|]/g,'-')+'.json';
        a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      };
      $('#undo').onclick=()=>history(undo,redo);
      $('#redo').onclick=()=>history(redo,undo);
      $('#arrange').onclick=()=>{ if (commit(next=>B.arrange(next,lib))) fit(); };
      $('#zoom-in').onclick=()=>zoom(1.25);
      $('#zoom-out').onclick=()=>zoom(.8);
      $('#fit').onclick=fit;
      $('#add-component').onclick=()=>{
        tab('components'); search.focus(); search.select();
      };
      for (const b of bench.querySelectorAll('[data-tab]')) b.onclick=()=>tab(b.dataset.tab);
      $('#wire-filter').oninput=listLinks;
      partChoice.onchange=populatePins;
      $('#pick-pin').onclick=()=>pick([partChoice.value,pinChoice.value]);
      group.onchange=search.oninput=showLibrary;
      state.onchange=cancel;
      for (const s of current().states) state.add(new Option(s,s));
      $('#state-label').hidden=$('#scope-label').hidden=current().states.length===1;
      const source = Object.hasOwn(lib.entries,data.source) && lib.entries[data.source];
      if (source) {
        const link=$('#source-guide');
        link.hidden=false; link.href=source.guide; link.target='_blank'; link.rel='noopener';
      }
      persistence.statusNode=$('#save-circuit');
      $('.bench-name h2').textContent=data.name;
      bench.hidden=false;
      tab('components');
      showLibrary(); render(); fit();
      new ResizeObserver(showCamera).observe(svg);
    }
    return {validate:check,sources,clone,info,card,open,
      search:data=>data.circuit.instances.map(p=>title(p.definition)+' '+(p.label||'')).join(' '),
      blank:create=>create(()=>B.create(lib))};
  }
  return {adapter};
})();
