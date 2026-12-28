'use strict';

// Keep the same controls mounted while the editor lends its scene to a circuit.
// The build determines the entry points. Once connected, the actual circuit
// determines which views exist and which one is currently visible.
function DeckModelPerspectives({el,find,button,session,activate,setup}) {
  const nav=find('.model-perspectives');
  const controls=new Map(['model','simulate','wiring','program','lab','analysis'].map(id=>
    [id,button(id==='simulate'?id:'perspective-'+id)]));
  el.before(nav);
  let current,busy=false,closed=false;

  function show(id,available,connected=true) {
    if (closed) return;
    current=id;
    for (const [key,node] of controls) {
      node.hidden=key!=='model' && !available[key];
      node.setAttribute('aria-pressed',String(key===current));
      if (key===current) node.setAttribute('aria-current','location');
      else node.removeAttribute('aria-current');
    }
    controls.get('model').title=connected?'Stop the simulation and return to model editing':'Inspect and edit the assembly';
    controls.get('simulate').title=connected?'Show the simulation':available.program?
      'Open the simulation for this build':'Open mechanical dynamics for this build';
  }
  function construction(dynamic=false) {
    if (closed) return;
    const {model,sourceId}=session.resolved;
    setup?.draw();
    const controller=setup?!!setup.project(setup.value) || setup.configuration().kind==='controller':
      DeckModelSimulations.select({model,sourceId,build:session.build}).kind==='controller';
    show(!controller && dynamic?'simulate':'model',{
      simulate:true,wiring:true,program:controller,lab:controller,analysis:controller
    },false);
  }
  function loading(value) {
    busy=value;
    setup?.loading(value);
    nav.setAttribute('aria-busy',String(value));
    for (const node of controls.values()) node.setAttribute('aria-disabled',String(value));
  }
  function select(id) {
    const trigger=controls.get(id);
    if (!closed && !busy && trigger && !trigger.hidden) return activate(id);
  }
  for (const [id,node] of controls) {
    node.onclick=()=>select(id);
    node.onkeydown=event=>{
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const visible=[...controls.values()].filter(b=>!b.hidden);
      const i=visible.indexOf(node),n=visible.length;
      const target={ArrowLeft:(i+n-1)%n,ArrowRight:(i+1)%n,Home:0,End:n-1}[event.key];
      if (!Number.isInteger(target)) return;
      event.preventDefault();
      visible[target].focus();
    };
  }
  construction();
  return {select,show,construction,loading,focus:()=>controls.get(current).focus(),
    close(){closed=true;setup?.close();nav.remove();}};
}
