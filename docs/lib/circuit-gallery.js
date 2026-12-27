'use strict';

const DeckCircuitGallery = (() => {
  const P = DeckPlacement, V = DeckBoardView, lib = DeckCircuitCatalog;
  const check = DeckCircuitSession.check;
  const count = (items,label)=>items.length+' '+label+(items.length===1?'':'s');
  const info = ({circuit:c,layout})=>(layout?.simulation?.assembly?.name?layout.simulation.assembly.name+' · ':'')+
    count(c.instances,'component')+' · '+count(c.links.filter(l=>l.kind!=='seat'),'connection');
  async function adapter({add,button,list,edit}) {
    const templates=await DeckCircuitCreation.loadTemplates();
    const {title}=templates;
    // A thumbnail contains hundreds of sockets. Keep only the ones near
    // the viewport in the DOM, including after filtering or reordering.
    const previews = new WeakMap();
    const observer = new IntersectionObserver(entries=>{
      for (const {target,isIntersecting} of entries) {
        const data = previews.get(target);
        if (!isIntersecting) target.replaceChildren();
        else if (!target.childElementCount) V.thumbnail(target,data,DeckCircuit.resolve(data.circuit,lib),title);
      }
    },{rootMargin:'350px'});
    function card(original) {
      const data=P.prepare(original);
      const row = add(list,'article');
      const preview = button(row,'',()=>edit(data.id),'preview panel circuit-preview');
      preview.setAttribute('aria-label','Open '+data.name);
      const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
      preview.append(svg);
      previews.set(svg,data);
      observer.observe(svg);
      const details = add(row,'div',null,'details');
      add(add(details,'h2'),'a',data.name,'open').href = '?edit='+data.id;
      add(details,'p',info(data),'specs');
      const parts = [...new Set(data.circuit.instances.filter(p=>!P.isBoard(p)).map(p=>title(p.definition)))];
      add(details,'p',parts.slice(0,3).join(' · ') || title(data.circuit.instances.find(P.isBoard).definition),'circuit-parts');
      button(details,'Open circuit',()=>edit(data.id),'btn primary');
      return row;
    }
    return {validate:check,sources:templates.sources,info,card,example:templates.motion,
      exampleGroups:templates.exampleGroups,forModel:templates.forModel,loadModels:templates.loadModels,
      create:async(name,pick,robot)=>DeckCircuitCreation.personal(await window.vfsReady,name,pick,robot),
      search:data=>data.circuit.instances.map(p=>title(p.definition)+' '+(p.label||'')).join(' ')};
  }
  return {adapter};
})();
