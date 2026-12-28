'use strict';

// One editing session per open circuit. Camera, selection, simulation and
// storage policy stay outside the history. Only published revisions reach views.
const DeckCircuitSession=(()=>{
  const B=DeckBoard,P=DeckPlacement;
  const labels={
    add:'component addition',move:'component move',rotate:'component rotation',lift:'component lift',
    remove:'component removal',arrange:'auto-arrange',component:'component edit',fit:'breadboard fitting',
    connect:'connection',rewire:'wire move',route:'wire routing',disconnect:'connection removal',
    color:'wire color change',settings:'simulation settings'
  };
  function check(data) {
    const results=B.check(data,DeckCircuitCatalog,DeckCircuit);
    P.validate(data);
    return results;
  }
  function open(initial,{state,states,limit=80,persistence,canEdit,onChange,onError}={}) {
    let current;
    const observers=new Set();
    function notify(kind) {
      // Only a published revision may replace the board and its experiment.
      for (const observe of observers) observe(session,kind);
      onChange?.(session,kind);
    }
    function resolve(data) {
      // Check even the states hidden by a wiring experiment. Electrical
      // diagnostics remain editable so a broken connection can be repaired.
      const all=check(data);
      // Preserve the immutable resolutions across layout-only changes,
      // including undo and redo. Still check placement and every state above.
      if (current && JSON.stringify(current.data.circuit)===JSON.stringify(data.circuit))
        return {...current,data:DeckCircuit.freeze(data)};
      const results=states?all.filter(r=>states.includes(r.state)):all;
      if (!results.length) throw Error('No matching operating state.');
      return {data:DeckCircuit.freeze(data),results:Object.freeze(results),
        diagnostics:Object.freeze(all.flatMap(r=>r.diagnostics))};
    }
    current=resolve(P.prepare(structuredClone(initial)));
    const select=(revision,name)=>revision.results.find(r=>r.state===name);
    let result=select(current,state)||current.results[0];

    const history=DeckEditHistory.create({
      limit,canEdit,onError,read:()=>current.data,prepare:resolve,
      save:next=>persistence?.save(next.data),
      publish(next,kind) {
        current=next;
        result=select(current,result.state)||current.results[0];
        notify(kind);
      }
    });
    const commit=history.change;
    function wire(data,id) {
      const link=data.circuit.links.find(l=>l.id===id);
      if (!link || link.kind==='seat') throw Error('Choose a connection on the board.');
      return link;
    }
    const session={
      get data() {return current.data;},
      get results() {return current.results;},
      get diagnostics() {return current.diagnostics;},
      get result() {return result;},
      get busy() {return !!history.pending;},
      subscribe(observe) {
        observers.add(observe);
        return ()=>observers.delete(observe);
      },
      get canUndo() {return history.canUndo;},
      get canRedo() {return history.canRedo;},
      get undoLabel() {return labels[history.undoLabel];},
      get redoLabel() {return labels[history.redoLabel];},
      undo:history.undo,
      redo:history.redo,
      async save() {
        if (!persistence) return false;
        const {pending}=history;
        if (pending && !await pending) return false;
        return persistence.flush?.()??true;
      },
      setOperatingState(name) {
        const chosen=select(current,name);
        if (!history.available || !chosen || chosen===result) return false;
        result=chosen;
        notify('state');
        return true;
      },
      addComponent:(definition,parameters)=>commit('add',d=>P.add(d,definition,parameters)),
      moveComponent:(id,xy)=>commit('move',d=>P.move(d,id,[...xy])),
      rotateComponent:id=>commit('rotate',d=>P.rotate(d,id)),
      liftComponent:id=>commit('lift',d=>P.lift(d,id)),
      removeComponent:id=>commit('remove',d=>P.remove(d,id)),
      arrange:()=>commit('arrange',d=>P.arrange(d)),
      fitLoose:id=>commit('fit',d=>P.fitLoose(d,id)),
      updateComponent:(id,{label,parameters,mount,position,board})=>commit('component',d=>{
        const part=B.connections.part(d,id);
        if (!part) throw Error('Unknown component.');
        if (label!==undefined) {
          if (label.trim()) part.label=label.trim();
          else delete part.label;
        }
        if (parameters!==undefined) {
          const values=B.generators(DeckCircuitCatalog).patch(part.definition,part.parameters,parameters);
          if (Object.keys(values).length) part.parameters={...values};
          else delete part.parameters;
        }
        if (mount) P.mount(d,id,...mount);
        else if (mount===null) P.lift(d,id);
        else if (position) P.move(d,id,[...position]);
        if (board!==undefined) P.resizeBoard(d,id,board);
      }),
      connect:(a,b,options)=>commit('connect',d=>P.connect(d,[...a],[...b],options)),
      moveWireEnd:(id,end,target)=>commit('rewire',d=>{d.circuit=P.rewire(d,id,end,target);}),
      routeWire:(id,first)=>commit('route',d=>P.route(d,id,first)),
      removeWire:id=>commit('disconnect',d=>B.eraseLink(d,wire(d,id).id)),
      setWireColor:(id,color)=>commit('color',d=>{d.layout.colors[B.positionKey(wire(d,id).id)]=color;}),
      // A study may reapply the current settings successfully without an edit.
      setSimulationSettings:(settings,circuit)=>commit('settings',d=>{
        d.layout.simulation=structuredClone(settings);
        if (circuit) d.circuit=structuredClone(circuit);
      },{ifUnchanged:true})
    };
    return session;
  }
  return {open,check};
})();
