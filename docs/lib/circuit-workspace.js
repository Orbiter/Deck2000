'use strict';

// One mount per document's interactive breadboard. The page supplies the
// surrounding panels and program source. The workspace owns the active session,
// its drawing, and the lifetime of the tools attached to that drawing.
const DeckCircuitWorkspace=(()=>{
  const mounted=new WeakMap();

  // Studio can list several operating states for the same project. They
  // share a single history and save queue even while another file is open.
  function prepare(data,options) {
    return DeckCircuitSession.open(data,options);
  }

  function mount({title,...interaction}) {
    function add(parent,tag,text,style) {
      const node=document.createElement(tag);
      if (text) node.textContent=text;
      if (style) node.className=style;
      parent.append(node);
      return node;
    }
    function button(parent,text,action,style='btn') {
      const node=add(parent,'button',text,style);
      node.type='button';
      node.onclick=action;
      return node;
    }
    function element(id) {
      const node=document.getElementById(id);
      if (!node) throw Error('Missing circuit workspace element #'+id+'.');
      return node;
    }
    const bench=element('bench'),svg=element('circuit-board');
    const controls={undo:element('undo'),redo:element('redo'),clips:element('show-clips'),
      zoomIn:element('zoom-in'),zoomOut:element('zoom-out'),fit:element('fit')};
    mounted.get(bench)?.dispose();
    const canvas=DeckBoardCanvas.mount(svg,{name:title,controls,edit:command=>tools.commit(command),disabled:interaction.disabled,
      canMove:()=>tools.mode==='select',pick:(hit,event)=>tools.pick(hit,event),
      operate:target=>panel?.operate(target),
      moveWire:(id,end,target)=>tools.moveWire(id,end,target),
      moveComponent:(id,xy)=>tools.move(id,xy)});
    const lifetime=new AbortController();
    let edits,panel,perspectives,config,recovery,unsubscribe,disposed=false;
    function listen(target,type,fn) {
      target.addEventListener(type,fn,{signal:lifetime.signal});
    }
    // A single set of side panels serves both full and embedded layouts.
    // Switching a panel changes visibility only. Focus and selection stay
    // with the active tool and there is no new session or canvas.
    const sides=[...bench.querySelectorAll('[data-side]')];
    let side;
    function showPanel(name,reveal=true) {
      if (!sides.some(b=>b.dataset.side===name)) throw Error('Unknown circuit panel.');
      for (const b of sides) {
        const active=b.dataset.side===name;
        b.setAttribute('aria-pressed',String(active));
        element(b.getAttribute('aria-controls')).hidden=!active;
      }
      if (side!==name) element('wb-panels').scrollTop=0;
      side=name;
      if (reveal) interaction.onPanel?.(name);
    }
    for (const b of sides) listen(b,'click',()=>showPanel(b.dataset.side));
    showPanel('controls',false);
    // Both end pickers and the inspector use the catalog's actual pin
    // identifiers. A layout-only part can be inspected but never wired.
    function contactPicker(prefix,{changed,inspect=false}={}) {
      const component=element(prefix+'-part'),pin=element(prefix+'-pin');
      const part=id=>DeckBoard.connections.part(edits.data,id);
      function populate() {
        const p=part(component.value);
        pin.replaceChildren();
        if (inspect) pin.add(new Option('Choose a contact…',''));
        if (!p) return;
        const contacts=DeckBoardContacts.forResult(edits.result);
        for (const no of Object.keys(DeckCircuitCatalog.definitions[p.definition].contacts))
          pin.add(new Option(contacts.get([p.id,no]).pin,no));
      }
      function rebuild() {
        const previous=component.value;
        component.replaceChildren();
        for (const p of edits.data.circuit.instances) if (inspect || !DeckCircuitCatalog.definitions[p.definition].isolated)
          component.add(new Option(p.id+' · '+(p.label||title(p.definition)),p.id));
        if (part(previous)) component.value=previous;
        pin.replaceChildren();
      }
      function choose(id,no) {
        if (component.value!==id || !pin.childElementCount) {
          component.value=id;
          populate();
        }
        if (no!==undefined) pin.value=no;
        else pin.focus();
      }
      listen(component,'change',()=>{populate();changed?.();});
      if (changed) listen(pin,'change',changed);
      return {choose,rebuild,populate,value:()=>[component.value,pin.value]};
    }
    function detach() {
      recovery?.dispose();
      recovery=null;
      if (!edits) return;
      unsubscribe();
      panel?.detach();
      perspectives?.reset();
      canvas.detach();
      tools.reset();
      parts.reset();
      inspector.reset();
      edits=null;
    }
    function attach(session) {
      if (disposed) throw Error('This circuit workspace is closed.');
      if (edits!==session) {
        detach();
        edits=session;
        unsubscribe=session.subscribe(draw);
      }
      return edits;
    }
    function open(data,options) {
      return attach(prepare(data,options));
    }
    function bindRecovery(persistence,options) {
      recovery?.dispose();
      recovery=DeckDesignRecovery.bind(persistence,options);
      return recovery;
    }
    // The program source and layout belong to this mount. Look up the
    // active session at the time of a save or a settings change.
    function simulation({studio=null,trial=null,settings=true,view=null,beforeStart}={}) {
      if (!edits) throw Error('Open a circuit before starting a simulation.');
      if (!panel) {
        perspectives=DeckCircuitPerspectives(workspace,view);
        panel=DeckSimulationPanel(canvas,()=>edits?.save(),studio,
          settings?(...args)=>edits?.setSimulationSettings(...args):null,perspectives,{observe:inspector.present,beforeStart,
            trial,showProgram:interaction.showProgram,showDebug:interaction.showDebug});
        perspectives.connect();
      }
      return panel;
    }
    function draw() {
      if (!edits) return;
      tools.sync();
      parts.sync();
      inspector.sync();
      if (panel) panel.draw(edits,tools.selection);
      else canvas.draw(edits,tools.selection);
    }
    function show() {
      if (!edits) return;
      canvas.resize();
      panel?.show(edits);
    }
    function dispose() {
      if (disposed) return;
      disposed=true;
      detach();
      panel?.dispose();
      canvas.dispose();
      lifetime.abort();
      mounted.delete(bench);
    }
    const workspace={bench,svg,canvas,add,button,contactPicker,open,attach,detach,bindRecovery,simulation,draw,show,listen,dispose,
      signal:lifetime.signal,showPanel,get side(){return side;},
      get tools(){return tools;},
      get parts(){return parts;},
      get inspector(){return inspector;},
      get session(){return edits;},
      get panel(){return panel;},
      get modelSession(){return perspectives?.model.session;},
      get perspectives(){return perspectives;},
      get config(){return config??=DeckComponentConfigurator.circuit(DeckBoard.generators(DeckCircuitCatalog),title);}};
    function showConnections() {
      perspectives?.revealBoard();
      showPanel('wires');
    }
    const tools=DeckCircuitTools.bind(workspace,{title,...interaction,showConnections,
      onProbe(pin) {
        perspectives?.pick(pin);
        interaction.onProbe?.(pin);
      },
      onSelection(selection,notify) {
        perspectives?.focus(selection);
        // A selection from the project tree still updates the shared
        // component form without echoing the choice back into the tree.
        parts.sync();
        inspector.sync();
        if (notify) interaction.onSelection?.(selection);
      }
    });
    const parts=DeckCircuitParts.bind(workspace,{title,...interaction,showConnections,
      showParts(){perspectives?.revealBoard();showPanel('components');}
    });
    const inspector=DeckCircuitInspector.bind(workspace,{title,...interaction,
      showInspector(ref) {
        if (ref) perspectives?.revealBoard();
        showPanel('inspect');
        interaction.showInspector?.(ref);
      }
    });
    mounted.set(bench,workspace);
    // A cached document can return with the same camera and unsaved draft.
    listen(window,'pagehide',event=>{if (!event.persisted) dispose();});
    return workspace;
  }
  return {mount,prepare};
})();
