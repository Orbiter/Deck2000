'use strict';
// On-demand offline inspector. No fetch(), source text execution or network.
(() => {
  const root=new URL('../',document.currentScript.src);
  const panel=document.querySelector('.circuit-panel');
  const variants=panel.querySelector('[data-variant]');
  const container=panel.querySelector('[data-circuit]');
  const loaded=new Map();
  function load(path) {
    if(!loaded.has(path)) loaded.set(path,new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.onload=resolve;
      script.onerror=()=>reject(Error('Could not read '+path));
      script.src=new URL(path,root);
      document.head.append(script);
    }));
    return loaded.get(path);
  }
  function add(parent,tag,text) {
    const element=document.createElement(tag);
    if(text!=null) element.textContent=text;
    parent.append(element);
    return element;
  }
  function show(doc) {
    const parts=new Map(doc.instances.map(p=>[p.id,p]));
    function label(k) {
      const [id,n]=k.split('/');
      const {definition}=parts.get(id);
      const pin=DeckCircuitCatalog.definitions[definition].contacts[n];
      return id+' · '+n+(pin.label===n?'':' '+pin.label);
    }
    container.replaceChildren();
    const mode=add(container,'label','State ');
    mode.hidden=doc.states.length===1 && doc.states[0]==='run';
    const select=add(mode,'select');
    for(const state of doc.states) add(select,'option',state).value=state;
    const view=add(container,'div');
    function list(title,rows){
      if(!rows.length) return;
      const details=add(view,'details');
      add(details,'summary',title+' ('+rows.length+')');
      const ul=add(details,'ul');
      for(const row of rows) add(ul,'li',row);
    }
    function render() {
      const result=DeckCircuit.resolve(doc,DeckCircuitCatalog,select.value);
      view.replaceChildren();
      const used=new Set(result.links.flatMap(l=>[l.a,l.b]).map(DeckCircuit.key));
      const nets=result.nets.filter(net=>net.length>1 && net.some(k=>used.has(k)));
      add(view,'p',doc.instances.length+' components · '+result.links.length+' active links · '+
        nets.length+' connected nets').setAttribute('role','status');
      for(const issue of result.diagnostics) add(view,'p',issue.rule+' · '+
        issue.contacts.map(c=>Array.isArray(c)?label(DeckCircuit.key(c)):c).join(' / '));
      for(const message of doc.limitations) add(view,'p',message);
      if(doc.program) add(view,'p','Program reference · '+doc.program.controller+' · '+doc.program.file);
      const signals=[];
      for(const bus of doc.buses){
        if(bus.states && !bus.states.includes(result.state)) continue;
        const name=[bus.peripheral || bus.kind.toUpperCase(),bus.frequencyHz && bus.frequencyHz+' Hz',
          bus.baud && bus.baud+' baud'].filter(Boolean).join(' · ');
        for(const line of bus.lines) signals.push(name+' · '+line.role+' · '+
          line.contacts.map(c=>label(DeckCircuit.key(c))).join(' ↔ '));
        for(const t of bus.targets||[]) signals.push(name+' · '+t.instance+' · expected address 0x'+
          t.address7.toString(16).padStart(2,'0').toUpperCase());
      }
      list('Expected signals',signals);
      list('Components',doc.instances.map(p=>p.id+' · '+(p.label||p.definition)+
        (p.parameters?.voltageV && !p.label?' · '+p.parameters.voltageV+' V':'')));
      list('Keep disconnected',doc.instances.filter(p=>p.disconnectedIn?.includes(result.state)).map(p=>p.id));
      list('Physical links',result.links.map(l=>l.kind+' · '+[l.a,l.through,l.b].filter(Boolean).map(ref=>label(DeckCircuit.key(ref))).join(' → ')));
      list('Connected nets',nets.map(net=>net.map(label).join(' ↔ ')));
      list('Unused contacts',doc.open.map(ref=>label(DeckCircuit.key(ref))));
    }
    render();
    select.addEventListener('change',render);
    function download(title,file,data) {
      const button=add(container,'button',title);
      button.type='button';
      button.addEventListener('click',()=>{
        const a=document.createElement('a');
        a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+'\n'],{type:'application/json'}));
        a.download=file;
        a.click();
        setTimeout(()=>URL.revokeObjectURL(a.href),30000);
      });
    }
    download('Download circuit JSON',doc.id+'.json',doc);
    const {schema,version,definitions}=DeckCircuitCatalog;
    download('Download definitions',doc.id+'-definitions.json',{schema,version,
      definitions:Object.fromEntries(doc.instances.map(p=>[p.definition,definitions[p.definition]]))});
  }
  async function update(){
    if(!panel.open) return;
    const id=variants.value;
    container.textContent='Loading circuit…';
    try {
      await Promise.all([load('lib/circuit.js'),load('circuits/catalog.js')]);
      const {bundle}=DeckCircuitCatalog.entries[id];
      await load('circuits/'+bundle+'.js');
      if(variants.value===id) show(DeckCircuitDocuments.get(id));
    } catch(error) {
      if(variants.value===id) container.textContent='Circuit unavailable. '+error.message;
    }
  }
  variants.addEventListener('change',update);
  panel.addEventListener('toggle',event=>{if(event.target===panel) update();});
  panel.hidden=false;
})();
