'use strict';
const {library}=require('./circuits.cjs');
const capabilities=require('../docs/lib/capabilities.js');
const {resolve}=require('../docs/lib/circuit.js');
const robot=require('./robot_circuits.cjs');
const generated='// Generated circuit data. See CIRCUITS.md.\n';
module.exports=function circuitPages(output) {
  capabilities.validate(library);
  const bundles=new Map(),entries={},excluded=[];
  function register(doc,guide,label){
    const bundle=doc.model?'robots':doc.pairing.device;
    if(entries[doc.id]) throw Error('Duplicate circuit '+doc.id);
    const view=resolve(doc,library);
    const fixture=capabilities.inventory(library.version,view.parts).connectionTest(doc.scope);
    entries[doc.id]={bundle,guide,label,...(fixture?{fixture:true}:{})};
    if(!bundles.has(bundle)) bundles.set(bundle,[]);
    bundles.get(bundle).push(doc);
    return doc.id;
  }
  function launch(ids) {
    const id=ids.find(key=>!entries[key].fixture);
    if (!id) return '';
    return '<a class="btn primary" data-simulate href="../simulation.html?template='+
      encodeURIComponent(id)+'">Simulate &amp; Program</a>';
  }
  function panel(ids){
    const list=ids.map(id=>'<option value="'+id+'">'+entries[id].label.replaceAll('&','&amp;').replaceAll('<','&lt;')+'</option>').join('');
    return `<details class="circuit-panel" hidden>
<summary>Explore circuit connections</summary>
<p>Inspect physical contacts and continuous conductors. These checks cover documented connections only. They cannot establish electrical safety.</p>
<label${ids.length===1?' hidden':''}>Circuit <select data-variant>${list}</select></label>
<div data-circuit></div>
</details><script defer src="../lib/circuit-viewer.js"></script>`;
  }
  function model(id,guide,label) {
    const doc=robot(id);
    output.set('models/'+id+'/circuit.json',JSON.stringify(doc,null,2)+'\n');
    return {panel:panel([register(doc,guide,label)]),instances:doc.instances};
  }
  function write(){
    output.set('circuits/catalog.js',generated+'const DeckCircuitCatalog = '+JSON.stringify(
      {...library,entries,excluded})+';\nconst DeckCircuitDocuments = new Map();\n');
    for(const [name,docs] of bundles)
      output.set('circuits/'+name+'.js',generated+docs.map(doc=>
        'DeckCircuitDocuments.set('+JSON.stringify(doc.id)+','+JSON.stringify(doc)+');').join('\n')+'\n');
  }
  return {register,launch,panel,model,write,excluded};
};
