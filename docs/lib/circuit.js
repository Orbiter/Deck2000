'use strict';

// Pure operations shared by page generation, tests and offline consumers.
// The caller supplies the versioned schema and component library.
const DeckCircuit = (() => {
  const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
  function requireValue(test,message) {
    if(!test) throw Error(message);
  }
  // The small vocabulary used by circuit.schema.json. Reject unknown keywords
  // so extending the schema cannot silently weaken the offline reader.
  function validate(value,schema) {
    const words='$schema title $defs $ref type const enum properties additionalProperties required items prefixItems minItems maxItems uniqueItems minLength pattern minimum maximum exclusiveMinimum'.split(' ');
    function visit(x,s,path) {
      for(const field in s) requireValue(words.includes(field),'Unsupported schema keyword '+field);
      if(s.$ref) return visit(x,schema.$defs[s.$ref.split('/').pop()],path);
      if(s.enum) requireValue(s.enum.includes(x),path+' invalid choice');
      if(has(s,'const')) requireValue(x===s.const,path+' unsupported version');
      if(s.type==='object'){
        requireValue(x && typeof x==='object' && !Array.isArray(x),path+' expected object');
        for(const k of s.required||[]) requireValue(has(x,k),path+' missing '+k);
        for(const k of Object.keys(x)){
          requireValue(has(s.properties,k),path+' unknown field '+k);
          visit(x[k],s.properties[k],path+'.'+k);
        }
      } else if(s.type==='array'){
        requireValue(Array.isArray(x) && !(x.length<s.minItems || x.length>s.maxItems),path+' invalid array');
        if(s.uniqueItems) requireValue(new Set(x).size===x.length,path+' duplicates');
        x.forEach((v,i)=>visit(v,s.prefixItems?.[i]||s.items,path+'['+i+']'));
      } else if(s.type==='string'){
        requireValue(typeof x==='string' && !(x.length<s.minLength) && (!s.pattern || new RegExp(s.pattern).test(x)),path+' invalid string');
      } else if(s.type==='number'||s.type==='integer'){
        requireValue(Number.isFinite(x) && (s.type==='number'||Number.isInteger(x)) &&
          !(x<s.minimum || x>s.maximum || x<=s.exclusiveMinimum),path+' invalid number');
      } else requireValue(!s.type,'Unsupported type '+s.type);
    }
    visit(value,schema,'circuit');
  }

  const key=([id,pin])=>id+'/'+pin;
  function resolve(doc,library,state) {
    requireValue(library.version===1,'Unsupported component library version');
    validate(doc,library.schema);
    state??=doc.states[0];
    requireValue(doc.states.includes(state),'Unknown state '+state);
    const parts=new Map(), edges=new Map(), occupied=new Set(), ids=new Set();
    const diagnostics=[], cables=[], links=[];
    const report=(rule,...contacts)=>diagnostics.push({rule,state,contacts});
    function join(a,b) {
      requireValue(edges.has(a)&&edges.has(b),'Invalid connection '+a+' / '+b);
      edges.get(a).add(b);
      edges.get(b).add(a);
    }
    function endpoint(ref){
      const k=key(ref);
      requireValue(edges.has(k),'Unknown endpoint '+k);
      return k;
    }
    for(const part of doc.instances){
      const {id,definition}=part;
      requireValue(!parts.has(id),'Duplicate instance '+id);
      requireValue(has(library.definitions,definition),'Unknown definition '+definition);
      const spec=library.definitions[definition];
      parts.set(id,spec);
      for(const pin of Object.keys(spec.contacts)) edges.set(key([id,pin]),new Set());
      for(const group of spec.conductors) for(const pin of group.slice(1))
        join(key([id,group[0]]),key([id,pin]));
    }
    if(doc.scope==='assembly') requireValue(doc.model && !doc.pairing,'Invalid assembly identity');
    else {
      requireValue(!doc.model && !doc.program,'Unexpected assembly binding');
      if(doc.pairing) {
        const {controller,device}=doc.pairing;
        requireValue(parts.get('controller')?.routes && parts.get('controller')===library.definitions[controller],
          'Controller identity mismatch');
        requireValue(has(library.definitions,device) && [...parts.values()].includes(library.definitions[device]),
          'Device identity mismatch');
      }
    }
    if(doc.program) requireValue(parts.get(doc.program.controller)?.routes,'Missing program controller');
    if(doc.scope==='continuity'){
      requireValue(doc.states.length===1 && state==='unpowered','Continuity requires no power');
      requireValue(!doc.instances.some(i=>['power','usb','pack','protected-3s'].includes(i.definition)),
        'Supply in continuity test');
    }
    function active(item){
      endpoint(item.a);
      endpoint(item.b);
      if(!item.states) return true;
      for(const s of item.states) requireValue(doc.states.includes(s),'Unknown state '+s);
      return item.states.includes(state);
    }
    function occupy(ref) {
      const k=endpoint(ref);
      requireValue(!occupied.has(k),'Occupied contact '+k);
      occupied.add(k);
    }
    for(const l of doc.links){
      requireValue(!ids.has(l.id),'Duplicate link '+l.id);
      ids.add(l.id);
      if(l.through) {
        endpoint(l.through);
        requireValue(l.kind==='seat' && parts.get(l.through[0]).header,'Expected a header post');
      }
      for (const [id] of [l.a,l.b])
        requireValue(!parts.get(id)?.isolated,'Keep '+id+' disconnected. This component is for layout only.');
      const enabled=active(l);
      const a=key(l.a), b=key(l.b);
      const contacts=[l.a,l.b].map(([id,n])=>parts.get(id).contacts[n]);
      requireValue(a!==b,'Self link '+a);
      if(l.kind==='seat') requireValue(contacts[0].role!=='socket' && contacts[1].role==='socket','Invalid seat');
      if(l.kind==='switch'){
        const pins=parts.get(l.a[0]).switchContacts;
        requireValue(l.states && l.a[0]===l.b[0] && pins?.includes(l.a[1]) && pins.includes(l.b[1]),'Invalid switch');
      }
      if(!enabled) continue;
      links.push(l);
      if(l.kind==='cable'){
        requireValue(contacts.every(pin=>pin.role==='connector'),'Cable requires connectors');
        occupy(l.a); occupy(l.b);
        cables.push(l);
        continue;
      }
      for(const ref of [l.a,l.b]){
        const pin=parts.get(ref[0]).contacts[ref[1]];
        requireValue(pin.role!=='connector','Use a cable for '+key(ref));
        if(pin.role==='socket' && l.kind!=='rail') occupy(ref);
      }
      if(l.kind==='rail') requireValue(l.a[0]===l.b[0] && /^[LR][+-]/.test(l.a[1]) &&
        l.a[1].slice(0,2)===l.b[1].slice(0,2),'Invalid rail span');
      if(l.kind==='seat') occupy(l.a);
      if(l.through) { occupy(l.through); join(a,key(l.through)); join(key(l.through),b); }
      else join(a,b);
    }
    for(const part of doc.instances) {
      if(!part.disconnectedIn) continue;
      for(const s of part.disconnectedIn) requireValue(doc.states.includes(s),'Unknown disconnected state '+s);
      if(!part.disconnectedIn.includes(state)) continue;
      for(const link of links){
        const contact=[link.a,link.b,link.through].find(e=>e?.[0]===part.id);
        if(contact) report('unexpected-connection',contact);
      }
    }
    const nets=[],index=new Map();
    for(const k of [...edges.keys()].sort()){
      if(index.has(k)) continue;
      const set=new Set([k]);
      for(const c of set){
        index.set(c,nets.length);
        for(const next of edges.get(c)) set.add(next);
      }
      nets.push([...set].sort());
    }
    const net=ref=>index.get(endpoint(ref));
    for(const condition of doc.requirements) if(active(condition)){
      const {a,b,kind}=condition;
      if((net(a)===net(b))!==(kind==='join')) report(kind==='join'?'open':'short',a,b);
    }
    // A deliberately unused pad may still be connected internally.
    for(const ref of doc.open){
      const pin=endpoint(ref);
      const seat=links.find(l=>l.kind==='seat' && key(l.a)===pin);
      if(links.some(l=>l!==seat && [l.a,l.b,l.through].some(end=>end &&
        (key(end)===pin || (seat && net(end)===net(ref)))))) report('used-open-contact',ref);
    }
    const addresses=new Map();
    for(const bus of doc.buses){
      for(const line of bus.lines) line.contacts.forEach(endpoint);
      for(const t of bus.targets||[]) requireValue(parts.has(t.instance) && bus.kind==='i2c' &&
        bus.lines.every(l=>l.contacts.some(c=>c[0]===t.instance)),'Invalid I²C target');
      if(bus.states){
        for(const s of bus.states) requireValue(doc.states.includes(s),'Unknown bus state '+s);
        if(!bus.states.includes(state)) continue;
      }
      const lines=new Map();
      for(const line of bus.lines){
        const [first,...rest]=line.contacts, n=net(first);
        if(lines.has(n)) report('bridged-lines',first,lines.get(n));
        lines.set(n,first);
        for(const c of rest) if(net(c)!==n) report('missing-'+line.role,first,c);
      }
      for(const t of bus.targets||[]){
        const segment=bus.lines.map(l=>net(l.contacts[0])).sort().join(',');
        const address=segment+':'+t.address7;
        if(addresses.has(address)) report('address-conflict',addresses.get(address),t.instance);
        addresses.set(address,t.instance);
      }
    }
    // Check explicit DC sources only. A silent result makes no assertion
    // about unknown ratings, start-up transients or opaque cable internals.
    const sources=new Map();
    for(const part of doc.instances){
      if(part.definition!=='power') continue;
      const plus=[part.id,'+'],minus=[part.id,'−'];
      if(net(plus)===net(minus)) report('shorted-source',plus,minus);
      if(sources.has(net(plus))) report('parallel-sources',plus,sources.get(net(plus)));
      sources.set(net(plus),plus);
    }
    // Nominal pin checks only. An output selection identifies the physical
    // variant and does not imply regulation, thermal or transient simulation.
    const outputs=new Map();
    for (const part of doc.instances) {
      const spec=parts.get(part.id).fixedRegulator;
      if (!spec) continue;
      const {id}=part, voltage=part.parameters?.outputV;
      const vin=[id,spec.input], out=[id,spec.output], gnd=[id,spec.ground];
      requireValue(spec.outputsV.includes(voltage),'Choose a fixed output voltage for '+id);
      for (const [a,b] of [[vin,out],[vin,gnd],[out,gnd]]) if(net(a)===net(b)) report('short',a,b);
      const parallel=sources.get(net(out)) || outputs.get(net(out));
      if (parallel) report('parallel-sources',out,parallel);
      outputs.set(net(out),out);
      if (sources.has(net(gnd))) report('positive-on-ground',sources.get(net(gnd)),gnd);
      const supply=sources.get(net(vin));
      const input=supply && doc.instances.find(p=>p.id===supply[0]).parameters?.voltageV;
      if (input && input<=voltage) report('insufficient-input-voltage',vin,out);
      for (const [host,def] of parts) if (def.routes) {
        for (const pin of new Set(Object.values(def.routes))) {
          const contact=[host,pin];
          if (net(contact)!==net(out)) continue;
          if (pin===def.routes.g) report('grounded-rail',out,contact);
          else if (pin===def.routes.v || pin===def.routes.five) report('check-backfeed',out,contact);
          else if (pin!==def.routes.dcInput && voltage>def.logicV) report('above-nominal-voltage',out,contact);
        }
      }
    }
    for(const [id,def] of parts) {
      if(!def.routes) continue;
      const ref=k=>[id,def.routes[k]];
      const g=net(ref('g'));
      for(const rail of ['v','five','dcInput']) if(def.routes[rail] && net(ref(rail))===g)
        report('grounded-rail',ref(rail),ref('g'));
      for(const [n,plus] of sources){
        if(n===g) report('positive-on-ground',plus,ref('g'));
        const voltage=doc.instances.find(i=>i.id===plus[0]).parameters?.voltageV;
        // Only direct shorts to a declared source. No inferred device behaviour.
        if(!voltage) continue;
        for(const pin of new Set(Object.values(def.routes))){
          if(net([id,pin])!==n) continue;
          const limit=pin===def.routes.v?3.3:[def.routes.five,def.routes.dcInput].includes(pin)?null:def.logicV;
          if(limit && voltage>limit) report('above-nominal-voltage',plus,[id,pin]);
        }
      }
    }
    return {state,links,nets,index,cables,diagnostics};
  }
  return {resolve,validate,key};
})();
if(typeof module!=='undefined') module.exports=DeckCircuit;
