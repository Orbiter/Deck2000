'use strict';

// Stage each change against the neutral model. No circuit, worker, camera
// change or write is needed to inspect a group or estimate its mass.
function DeckModelMechanics(find,session,personal) {
  const panel=find('.model-mechanism'),form=find('.mechanism-fields');
  const el=id=>find('#model-'+id);
  const fields=DeckJointFields(el);
  const message=text=>{find('.mechanism-error').textContent=text;};
  const choices=new Map();
  let assembly,rig,id,resetMass=false;
  function add(parent,tag,style,text) {
    const node=document.createElement(tag);
    if (style) node.className=style;
    if (text) node.textContent=text;
    parent.append(node);
    return node;
  }
  function summary(prepared,draft=false) {
    fields.balance(find('.mechanism-stats'),add,prepared,draft);
    const group=prepared.links.find(link=>link.members.includes(id));
    const label=group?.id==='@base'?'Fixed base':'Link '+group?.id;
    const count=group?.members.length;
    find('.mechanism-group').textContent=!group?'Select one component to edit its joint and mass.':
      label+' · '+count+(count===1?' component':' components')+' · '+(group.massKg*1000).toFixed(2)+' g known';
  }
  function note(body,source) {
    el('mass-note').textContent=body.mass?source+' · '+DeckPhysical.distribution(body,DeckPhysicalCatalog):
      'Unknown mass. This component is omitted from the calculation.';
  }
  function refresh() {
    if (!panel.open) return;
    message('');
    form.hidden=true;
    try {
      id=session.selection.length===1 ? session.focusedId : undefined;
      assembly=DeckMechanism.captureResolved(session.resolved,[],DeckPages.entries);
      rig=DeckMechanism.prepare(assembly,[]);
      summary(rig);
      const body=rig.bodies.find(b=>b.id===id);
      if (!body) return;
      if (body.owner) {
        find('.mechanism-group').textContent+=' · Select '+body.owner+' to change the attachment.';
        return;
      }
      resetMass=false;
      form.hidden=false;
      fields.load(rig,id);
      note(body,session.resolved.describe(id).modelMass?'Model mass':body.mass?.status==='measured'?'Catalog measurement':'Default estimate');
    } catch (error) { message(error.message); }
  }
  function defaultMass(body) {
    const mass=DeckPhysical.snapshot(body,DeckPages.entries[body.part||body.helper]?.mass);
    return DeckPhysical.resolve({...body,mass,override:false},DeckPhysicalCatalog).mass;
  }
  function proposal() {
    const next=fields.draft(assembly,rig,id);
    const body=next.bodies.find(b=>b.id===id);
    const selected=next.joints.find(j=>j.child===id);
    if (selected.kind!=='fixed' && !selected.driver) throw Error('Add a servo or motor to drive this joint.');
    if (body.mass && !DeckPhysical.validMass(body.mass)) throw Error('Enter a positive mass in grams or use the default.');
    const restore=resetMass || !body.mass;
    const definition=DeckMechanism.editModel(session.resolved,next,id,restore);
    if (restore) {
      const mass=defaultMass(body);
      next.bodies=next.bodies.map(b=>b===body?{...body,mass,override:false}:b);
    }
    return {definition,next};
  }
  function preview(event) {
    fields.units();
    if ([el('body-mass'),el('mass-source')].includes(event?.target)) resetMass=false;
    try {
      const {next}=proposal();
      const prepared=DeckMechanism.prepare(next,[]);
      summary(prepared,true);
      note(prepared.bodies.find(b=>b.id===id),'Draft mass');
      message('');
    } catch (error) {
      summary(rig);
      message(error.message);
    }
  }
  el('use-default').onclick=()=>{
    const body=rig.bodies.find(b=>b.id===id);
    const mass=defaultMass(body);
    el('body-mass').value=mass?.grams??'';
    el('mass-source').value=mass?.status||'estimated';
    resetMass=true;
    preview();
  };
  panel.ontoggle=refresh;
  form.oninput=preview;
  el('revert-joint').onclick=refresh;
  el('apply-joint').onclick=()=>{
    try {
      const {definition}=proposal();
      session.setMechanism(definition);
    } catch (error) { message(error.message); }
  };

  // Read only on request. Only the chosen joints can cross this boundary,
  // and they are checked against the current revision again at adoption.
  find('.mechanism-import').hidden=!personal;
  el('find-circuits').onclick=async()=>{
    el('find-circuits').disabled=true;
    el('import').hidden=true;
    try {
      const storage=await window.vfsReady;
      const store=DeckDesignStore.open(storage,'circuits',()=>{});
      const {entries,errors}=await store.list();
      choices.clear();
      el('circuit').replaceChildren();
      for (const {data} of entries) {
        const snapshot=data.layout?.simulation?.assembly;
        if (snapshot?.model!==session.data.id) continue;
        choices.set(data.id,snapshot);
        el('circuit').add(new Option(data.name,data.id));
      }
      el('import').hidden=!choices.size;
      message(errors.length?errors[0]:choices.size?'':'No saved circuit links to this model.');
    } catch (error) { message(error.message); }
    finally { el('find-circuits').disabled=false; }
  };
  el('adopt').onclick=()=>{
    try {
      const snapshot=choices.get(el('circuit').value);
      const mechanism=DeckMechanism.definition(session.resolved,snapshot);
      session.setMechanism(mechanism);
      el('import').hidden=true;
      message('Adopted joints from the saved circuit.');
    } catch (error) { message(error.message); }
  };
  return refresh;
}
