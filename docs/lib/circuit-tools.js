'use strict';

// Board tools own only transient state. Every physical change goes through
// the active session and the host's write policy, including confirmed IDE edits.
const DeckCircuitTools=(()=>{
  const B=DeckBoard,C=DeckBoardContacts,P=DeckPlacement;
  const el=id=>document.getElementById(id);
  const modes={
    select:['v','Select a part or wire. Drag a wire end to move it.'],
    wire:['w','Choose two contacts to connect. Escape cancels.'],
    probe:['p','Choose a contact or wire to probe its signal.'],
    pan:['h','Drag anywhere to pan. Home fits the board.']
  };
  function bind(workspace,{title,edit,disabled,onSelection,onProbe,showConnections,saveShortcut}) {
    const {canvas,svg,listen}=workspace;
    let mode='select',selected={},revision,layout,previousTap,epoch=0;
    const session=()=>workspace.session;
    const contacts=()=>C.forResult(session().result);
    const part=id=>session().data.circuit.instances.find(p=>p.id===id);
    function hint(text='',error=false) {
      const node=el('board-hint');
      node.textContent=text;
      node.toggleAttribute('data-error',error);
    }
    function blocked() {
      const why=disabled?.();
      if (why) hint(why,true);
      return !session() || !!why || session().busy;
    }
    function commit(command) {
      if (blocked()) return false;
      const owner=session();
      return edit?edit(current=>current===owner && command(current)):command(owner);
    }
    // Queued autosaves publish immediately. Studio publishes only after a
    // confirmed write. A late completion must not take over a new selection.
    function change(command,accepted) {
      const owner=session(),ticket=epoch;
      function finish(result) {
        if (result && owner===session() && ticket===epoch) accepted(result);
        return result;
      }
      const result=commit(command);
      return result?.then?result.then(finish):finish(result);
    }
    function configure(id) {
      if (blocked()) return;
      const owner=session(),component=part(id);
      if (component && P.isBoard(component)) return workspace.parts.choosePart(id);
      if (component) return workspace.config.edit(component,command=>
        owner===session() && component===part(id) && commit(command));
    }
    function syncMode() {
      svg.setAttribute('data-tool',mode);
      for (const id of Object.keys(modes))
        el('tool-'+id).setAttribute('aria-pressed',String(id===mode));
    }
    function select(next={},notify=true) {
      ++epoch;
      selected=next;
      canvas.select(next);
      wires.refresh();
      const ref=next.pin||next.contact||next.probe;
      if (next.pin) hint('From '+contacts().endpoint(ref)+' · Choose another contact or press Escape.');
      else if (ref) hint(contacts().describe(ref));
      else if (next.link) hint(contacts().wireTitle(contacts().link(next.link)));
      else if (next.part) {
        const p=part(next.part);
        hint((p.label||title(p.definition))+' · '+p.id+
          (P.isBoard(p)?' · Double-click or press Enter to change size.':
            workspace.config.available(p.definition,p.parameters)?' · Double-click or press Enter to edit values.':''));
      } else hint(modes[mode][1]);
      onSelection(selected,notify);
    }
    function use(id) {
      if (!session() || mode===id) return;
      canvas.cancel();
      previousTap=null;
      mode=id;
      syncMode();
      select();
    }
    function cancel() {
      if (canvas.dragging) return canvas.cancel();
      previousTap=null;
      if (!Object.keys(selected).length && mode!=='select') use('select');
      else select();
    }
    function selectPart(id,notify=true) {
      select(id?{part:P.owner(session().data,id)||id}:{},notify);
    }
    function selectWire(id,end='a',focusBoard=true) {
      select({link:id,end});
      showConnections?.();
      // Selecting a wire rebuilds the list. Keep shortcuts on the stable
      // drawing, unless the user is operating the endpoint selector.
      if (focusBoard) svg.focus({preventScroll:true});
    }
    function moveWire(id,end,target) {
      return change(edits=>edits.moveWireEnd(id,end,target),()=>{
        select({link:id,end});
        if (session().diagnostics.length) hint('End moved. Review the circuit warnings.',true);
      });
    }
    function startWire(ref) {
      // Returning from inspection must not toggle off a pending endpoint.
      if (selected.pin) return showConnections?.();
      if (blocked()) return;
      wires.automatic();
      return connect(ref);
    }
    function connect(ref) {
      if (blocked()) return;
      if (DeckCircuitCatalog.definitions[part(ref[0]).definition].isolated)
        return hint('Keep both cell terminals isolated.',true);
      use('wire');
      const from=selected.pin;
      if (!from) {
        select({pin:ref});
        showConnections?.();
        return;
      }
      if (B.key(from)===B.key(ref)) return cancel();
      const options=wires.options();
      // The confirmed writer may replay this exact command after recovery.
      // Capture endpoints and scope before waiting for storage.
      return change(edits=>edits.connect(from,ref,options),id=>{
        selectWire(id);
        if (session().diagnostics.length) hint('Connection added. Review the circuit warnings.',true);
      });
    }
    function simulate(action) {
      if (workspace.panel) return action(workspace.panel);
    }
    function probe(key) {
      const ref=C.ref(key);
      select({probe:ref});
      return simulate(panel=>{
        if (!panel.probe(key)) return hint(contacts().describe(ref)+' · No simulated reading available.');
        onProbe?.(key);
        hint(C.forResult(panel.plan.resolved).path(key,4));
      });
    }
    function pick({part:id,link,pin,plug},event) {
      if (mode==='pan') return;
      if (mode==='wire') {
        if (pin && (!link || plug)) return connect(C.ref(pin));
        return hint('Choose a socket or component pin. Escape cancels.');
      }
      if (mode==='probe') {
        if (pin) return probe(pin);
        return hint(modes.probe[1]);
      }
      const last=previousTap;
      previousTap=null;
      if (link) return selectWire(link,plug);
      if (pin) {
        workspace.inspector.open(C.ref(pin));
        return;
      }
      if (!id) return select();
      // Pointer capture sends the browser's click to the SVG. Match the
      // physical target across two releases for both mouse and touch.
      if (selected.part===id && last?.id===id && event.timeStamp-last.time<420 &&
          Math.hypot(event.clientX-last.x,event.clientY-last.y)<10) return configure(id);
      previousTap={id,time:event.timeStamp,x:event.clientX,y:event.clientY};
      selectPart(id);
    }
    function removePart(id) {
      if (blocked()) return;
      const n=session().data.circuit.links.filter(l=>B.connections.ends(l).some(end=>end[0]===id)).length;
      if (window.confirm('Remove '+id+', its '+n+' connection'+(n===1?'':'s')+' and associated checks?'))
        return commit(edits=>edits.removeComponent(id));
    }
    function keydown(event) {
      if (!session() || event.defaultPrevented || event.isComposing || event.altKey ||
          event.target?.isContentEditable || event.target?.closest?.('input,textarea,select,[contenteditable],dialog,.ace_editor')) return;
      const key=event.key.toLowerCase(),board=event.target===svg;
      const model=event.target && event.target===workspace.perspectives?.selection.surface?.canvas;
      if (model && (event.ctrlKey || event.metaKey || key!==' ')) return;
      if (event.ctrlKey || event.metaKey) {
        if (canvas.dragging) return;
        if (saveShortcut && key==='s') {event.preventDefault();session().save();}
        else canvas.shortcut(event);
        return;
      }
      if (!board && !model && key!=='escape') return;
      const tool=Object.keys(modes).find(id=>modes[id][0]===key);
      if (key==='escape') cancel();
      else if (tool) use(tool);
      else if (canvas.dragging) return;
      else if (key===' ') {
        if (!event.repeat) {
          const transport=workspace.perspectives?.transport;
          if (transport) transport.toggle();
          else if (!el('sim-run').disabled) el('sim-run').click();
        }
      } else if (mode==='select' && !event.repeat && key==='enter' && selected.part) configure(selected.part);
      else if (!event.repeat && selected.link && (key==='delete' || key==='backspace')) {
        // The Mac Delete key reports Backspace. A just-drawn connection
        // is already selected even while the Wire tool remains active.
        const {link}=selected;
        commit(edits=>edits.removeWire(link));
      } else if (mode==='select' && !event.repeat && key==='delete' && selected.part) removePart(selected.part);
      else return;
      event.preventDefault();
    }
    for (const id of Object.keys(modes)) listen(el('tool-'+id),'click',()=>{
      use(id);
      svg.focus({preventScroll:true});
    });
    listen(svg,'keydown',keydown);
    listen(workspace.bench,'keydown',keydown);
    function sync() {
      const current=session().result;
      const next=session().data.layout;
      if (revision===current && layout===next) return;
      layout=next;
      if (revision===current) return wires.refresh();
      previousTap=null;
      revision=current;
      const ref=selected.contact||selected.probe;
      if (selected.pin || (ref && !current.index.has(B.key(ref))) ||
          (selected.part && !part(selected.part)) || (selected.link && !contacts().link(selected.link))) selected={};
      wires.refresh(true);
      hint(selected.link?contacts().wireTitle(contacts().link(selected.link)):modes[mode][1]);
    }
    function reset() {
      ++epoch;
      previousTap=revision=layout=null;
      mode='select';
      selected={};
      syncMode();
      wires.reset();
      hint();
    }
    const wires=DeckCircuitWires.bind(workspace,{session,contacts,selectWire,connect,cancel,
      commit,change,moveWire,hint,selection:()=>selected});
    reset();
    return {get mode(){return mode;},get selection(){return selected;},pick,use,select,selectPart,selectWire,
      connect,startWire,probe,wireEntry:wires.entry,chooseContact:wires.chooseContact,configure,removePart,hint,reset,sync,cancel,
      blocked,commit,change,move:(id,xy)=>change(edits=>edits.moveComponent(id,xy),()=>selectPart(id)),
      moveWire};
  }

  return {bind};
})();
