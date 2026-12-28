'use strict';

// One connection inspector per workspace. The drawing and named controls
// use the same commands, scope and physical destination checks.
const DeckCircuitWires=(()=>{
  const B=DeckBoard,P=DeckPlacement,C=B.connections;
  const el=id=>document.getElementById(id);
  function bind(workspace,{session,contacts,selectWire,connect,cancel,commit,change,moveWire,hint,selection}) {
    const {listen,add,button}=workspace;
    const type=el('wire-kind'),scope=el('wire-scope'),end=el('wire-end'),apply=el('move-end');
    const selectedLink=()=>session() && contacts().link(selection().link);
    let color;
    const from=workspace.contactPicker('from'),to=workspace.contactPicker('end',{changed:preview});
    function options() {
      return {color,kind:type.value,state:scope.value==='one'?session().result.state:undefined};
    }
    function reset() {
      color=B.colors[0];
      type.value='auto';
      scope.value='all';
      el('wire-filter').value='';
      for (const id of ['from-part','from-pin','end-part','end-pin','wire-end','wire-summary','wire-destination',
        'wire-contact','links','link-detail','wire-colors']) el(id).replaceChildren();
      el('wire-edit').hidden=el('wire-move').hidden=apply.disabled=true;
      el('wire-create').hidden=false;
    }
    function refresh(rebuild=false) {
      if (rebuild) {
        from.rebuild();
        from.populate();
        to.rebuild();
        el('scope-label').hidden=session().data.circuit.states.length===1;
      }
      wirePanel();
    }
    function preview() {
      const link=selectedLink();
      if (!link || !C.isLead(link)) return;
      const target=to.value(),note=el('wire-destination');
      const {changed,error}=P.previewWire(session().data,link.id,end.value,target);
      apply.disabled=!changed;
      note.toggleAttribute('data-error',!!error);
      note.textContent=error || (changed?'Move to '+contacts().endpoint(target)+'.':
        'Choose a different terminal or an exact breadboard hole.');
    }
    function chooseEnd() {
      const link=selectedLink();
      if (!link || !C.isLead(link)) return;
      to.choose(...link[end.value]);
      preview();
    }
    listen(end,'change',()=>{
      const link=selectedLink();
      if (link) selectWire(link.id,end.value,false);
    });
    listen(apply,'click',()=>{
      const link=selectedLink();
      if (link && !apply.disabled) moveWire(link.id,end.value,to.value());
    });
    listen(el('wire-done'),'click',cancel);
    listen(el('wire-filter'),'input',listLinks);
    listen(el('pick-pin'),'click',()=>connect(from.value()));

    function entry(parent,link,which,caption=contacts().wire(link)) {
      const b=button(parent,caption,()=>selectWire(link.id,which),'wire-entry');
      b.dataset.wire=link.id;
      b.setAttribute('aria-pressed',String(selection().link===link.id));
      b.style.borderLeftColor=contacts().color(session().data.layout,link);
      b.title=contacts().wireTitle(link);
    }
    function listLinks() {
      const edits=session();
      if (!edits) return;
      const links=el('links'),term=el('wire-filter').value.toLowerCase().trim();
      links.replaceChildren();
      for (const link of edits.result.links) {
        if (link.kind==='seat' || !contacts().wire(link).toLowerCase().includes(term)) continue;
        entry(links,link);
      }
      if (!links.childElementCount) add(links,'p',term?'No matching links.':'No connections yet.');
    }
    function describe(ref,start) {
      const row=el('wire-contact');
      row.replaceChildren();
      if (!ref) return;
      button(row,'Inspect '+contacts().endpoint(ref),()=>workspace.inspector.open(),'wire-entry');
      if (start) button(row,'Cancel connection',cancel);
    }
    function route(detail,link) {
      const clips=P.freeClips(session().data);
      const expand=!clips.length && P.canExpand(session().data);
      const selector=add(add(detail,'label','Unused terminal clip'),'select');
      for (const [i,[[board,a],[,b]]] of clips.entries()) selector.add(new Option(board+' · '+a+' – '+b,i));
      if (!clips.length) selector.add(new Option(expand?'Expand to 63 columns':'No free clips',''));
      add(detail,'p','Keep high-current loads off the breadboard. Check the ratings of the board and jumpers.');
      button(detail,'Route via breadboard',()=>{
        if (expand) return change(current=>current.routeWire(link.id),()=>{
          selectWire(link.id);
          workspace.canvas.fit();
          hint('Expanded the board and routed the wire through a free clip. Undo restores both.');
        });
        const [first,last]=clips[selector.value];
        return change(current=>current.routeWire(link.id,first),()=>{
          selectWire(link.id);
          hint('Connected via '+contacts().label(first)+' and '+contacts().label(last)+'. Undo to restore the single lead.');
        });
      }).disabled=!clips.length && !expand;
    }
    function edit(link) {
      const detail=el('link-detail');
      detail.replaceChildren();
      el('wire-create').hidden=!!link;
      el('wire-edit').hidden=!link;
      end.replaceChildren();
      apply.disabled=true;
      const ends=['a','b'].filter(which=>P.movable(session().data,link,which));
      el('wire-move').hidden=!ends.length;
      if (!link) return;
      el('wire-summary').textContent=link.kind+' · '+(link.states?.join(', ') || 'all states')+' · '+contacts().wire(link);
      if (ends.length) {
        for (const which of ends)
          end.add(new Option(which.toUpperCase()+' · '+contacts().endpoint(link[which]),which));
        end.value=ends.includes(selection().end)?selection().end:ends[0];
        chooseEnd();
        if (ends.length===2) route(detail,link);
      } else {
        add(detail,'p',link.kind==='rail'?'A confirmed rail span describes continuity. It has no movable plugs.':
          link.kind==='cable'?'A cable joins whole connectors. Remove it and connect a replacement cable.':
          link.kind==='switch'?'The switch closes internally. Its contacts stay on the component.':
          'This connection has no movable ends.');
      }
      const remove=button(detail,'Remove connection',()=>commit(current=>current.removeWire(link.id)),'btn delete-design');
      remove.setAttribute('aria-keyshortcuts','Delete Backspace');
      remove.title='Delete or Backspace with the breadboard focused';
    }
    function wirePanel() {
      const selected=selection(),start=selected.pin,link=selectedLink();
      el('pick-pin').textContent=start?'Connect to this contact':'Start wire';
      edit(link);
      describe(start||selected.contact||selected.probe||link?.[end.value||'a'],start);
      const colors=el('wire-colors');
      colors.replaceChildren();
      const currentColor=link?contacts().color(session().data.layout,link):color;
      B.colors.forEach((value,i)=>{
        const swatch=button(colors,'',()=>{
          color=value;
          if (link) commit(current=>current.setWireColor(link.id,value));
          else wirePanel();
        },'swatch');
        swatch.style.background=value;
        swatch.setAttribute('aria-label',['Teal','Red','Blue','Violet','Ochre','Slate','Pink'][i]);
        swatch.setAttribute('aria-pressed',String(value===currentColor));
      });
      listLinks();
    }
    return {options,refresh,reset,entry,chooseContact:from.choose,automatic(){type.value='auto';}};
  }
  return {bind};
})();
