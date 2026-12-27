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
  const terminal=(part,pin)=>pin===undefined ? (Array.isArray(part)?key(part):part) :
    (typeof part==='string'?part:part.id)+'/'+pin;
  function describe(issue,label=key) {
    const contacts=issue.contacts.map(c=>Array.isArray(c)?label(c):c).join(' ↔ ');
    const detail=issue.maximumV!=null?' · '+issue.actualV+' V exceeds '+issue.maximumV+' V':'';
    return issue.severity+' · '+issue.rule.replaceAll('-',' ')+' · '+contacts+detail;
  }

  // Snapshots outlive edits in the designer. Copy only the validated circuit,
  // never freeze the caller's document or copy the shared component library.
  function freeze(value) {
    if (value && typeof value==='object' && !Object.isFrozen(value)) {
      for (const child of Object.values(value)) freeze(child);
      Object.freeze(value);
    }
    return value;
  }
  function snapshot(doc,library) {
    requireValue(library.version===1,'Unsupported component catalog version '+library.version);
    validate(doc,library.schema);
    return freeze(JSON.parse(JSON.stringify(doc)));
  }
  // Freezing a Map alone still allows set(), delete() and clear().
  function readIndex(map) {
    return Object.freeze({get:k=>map.get(k),has:k=>map.has(k),size:map.size,
      keys:()=>map.keys(),values:()=>map.values(),entries:()=>map.entries(),
      [Symbol.iterator]:()=>map.entries()});
  }
  const linkActive=(link,state)=>!link.states || link.states.includes(state);
  // A rail span asserts continuity without placing a plug in either hole.
  // Cables occupy both connectors, seats also occupy the pin and header.
  const exclusive=(kind,role)=>kind==='seat' || kind==='cable' || role==='socket' && kind!=='rail';
  function linkContact(spec,ref) {
    const [id,no]=ref;
    requireValue(spec && has(spec.contacts,no),'Unknown endpoint '+key(ref));
    requireValue(!spec.isolated,'Keep '+id+' disconnected. This component is for layout only.');
    return spec.contacts[no];
  }
  function checkTerminals({a,b,kind},contacts) {
    requireValue(key(a)!==key(b),'Self link '+key(a));
    if (kind==='seat') requireValue(contacts[0].role!=='socket' && contacts[1].role==='socket','Invalid seat');
    if (kind==='cable') requireValue(contacts.every(pin=>pin.role==='connector'),'Cable requires connectors');
    else for (const [i,ref] of [a,b].entries())
      requireValue(contacts[i].role!=='connector','Use a cable for '+key(ref));
    if (kind==='rail') requireValue(a[0]===b[0] && contacts.every(pin=>pin.role==='socket') &&
      contacts[0].rail && contacts[0].rail===contacts[1].rail,'Invalid rail span');
  }
  // Replays and the resolver must use the same filter for disconnected parts.
  const activeParts=(instances,state)=>instances.filter(p=>!p.disconnectedIn?.includes(state));
  function resolve(doc,library,state) {
    return resolveState(snapshot(doc,library),library,state??doc.states[0]);
  }
  function resolveAll(doc,library) {
    const copy=snapshot(doc,library);
    return copy.states.map(state=>resolveState(copy,library,state));
  }
  function reachable(edges,start) {
    const seen=new Set([start]);
    for (const n of seen) for (const next of edges.get(n)) seen.add(next);
    return seen;
  }
  function resolveState(doc,library,state) {
    requireValue(doc.states.includes(state),'Unknown state '+state);
    const parts=new Map(), edges=new Map(), occupied=new Set(), ids=new Set();
    const diagnostics=[], cables=[], links=[], buses=[], requirements=[];
    function report(rule,...contacts) {
      const issue={rule,state,contacts,severity:'error'};
      diagnostics.push(issue);
      return issue;
    }
    // Missing expected paths can be observed in signal experiments.
    // Fixtures require all paths. Other conflicts always block simulation.
    function missing(rule,a,b) {
      const issue=report(rule,a,b);
      issue.severity='warning';
      issue.expected='connected';
      issue.actual='open';
    }
    function overvoltage(plus,contact,actualV,maximumV) {
      Object.assign(report('above-nominal-voltage',plus,contact),{actualV,maximumV});
    }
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
      for(const s of item.states||[]) requireValue(doc.states.includes(s),'Unknown state '+s);
      return linkActive(item,state);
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
      const enabled=active(l);
      const a=key(l.a), b=key(l.b);
      const contacts=[l.a,l.b].map(ref=>linkContact(parts.get(ref[0]),ref));
      checkTerminals(l,contacts);
      if(l.kind==='switch'){
        const pins=parts.get(l.a[0]).switchContacts;
        requireValue(l.states && l.a[0]===l.b[0] && pins?.includes(l.a[1]) && pins.includes(l.b[1]),'Invalid switch');
      }
      if(!enabled) continue;
      links.push(l);
      if(exclusive(l.kind,contacts[0].role)) occupy(l.a);
      if(exclusive(l.kind,contacts[1].role)) occupy(l.b);
      if(l.kind==='cable') {cables.push(l);continue;}
      if(l.kind==='switch') continue;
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
    // Test permanent paths before closing any contacts. A jumper across a
    // switch is otherwise indistinguishable from the closed switch itself.
    const instances=activeParts(doc.instances,state);
    for (const {id} of instances) {
      const pins=parts.get(id).switchContacts;
      if (!pins) continue;
      const [a,b]=pins.map(pin=>[id,pin]);
      if (reachable(edges,key(a)).has(key(b))) report('bypassed-switch',a,b);
    }
    for (const l of links) if (l.kind==='switch') join(key(l.a),key(l.b));
    const nets=[],index=new Map();
    for(const k of [...edges.keys()].sort()){
      if(index.has(k)) continue;
      const set=reachable(edges,k);
      for(const c of set) index.set(c,nets.length);
      nets.push([...set].sort());
    }
    const net=(part,pin)=>index.get(terminal(part,pin));
    const wiring=connections(parts,nets,net,links);
    for(const condition of doc.requirements) if(active(condition)){
      requirements.push(condition);
      const {a,b,kind}=condition;
      if (kind==='join' && net(a)!==net(b)) missing('open',a,b);
      if (kind!=='join' && net(a)===net(b)) report('short',a,b);
    }
    // A deliberately unused pad may still be connected internally.
    for(const ref of doc.open){
      const pin=endpoint(ref);
      const direct=wiring.connections(pin);
      const seat=direct.find(l=>l.kind==='seat' && key(l.a)===pin);
      if (direct.some(l=>l!==seat) || (seat && wiring.group(net(ref)).wires.length>1))
        report('used-open-contact',ref);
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
      buses.push(bus);
      const lines=new Map();
      for(const line of bus.lines){
        const [first,...rest]=line.contacts, n=net(first);
        if(lines.has(n)) report('bridged-lines',first,lines.get(n));
        lines.set(n,first);
        for(const c of rest) if(net(c)!==n) missing('missing-'+line.role,first,c);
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
    const byId=new Map(instances.map(p=>[p.id,p]));
    const find=definition=>instances.filter(p=>p.definition===definition);
    const {sources,fusedNets,fuses}=supplyPaths(find,net,report);
    // Nominal pin checks only. An output selection identifies the physical
    // variant and does not imply regulation, thermal or transient simulation.
    const outputs=new Map();
    for (const part of doc.instances) {
      const spec=parts.get(part.id).fixedRegulator;
      if (!spec) continue;
      const {id}=part, voltage=part.parameters?.outputV;
      const vin=[id,spec.input], out=[id,spec.output], gnd=[id,spec.ground];
      requireValue(spec.outputsV.includes(voltage),'Choose a fixed output voltage for '+id);
      if (!byId.has(id)) continue;
      for (const [a,b] of [[vin,out],[vin,gnd],[out,gnd]]) if(net(a)===net(b)) report('short',a,b);
      const parallel=sources.get(net(out)) || outputs.get(net(out));
      if (parallel) report('parallel-sources',out,parallel);
      outputs.set(net(out),out);
      if (sources.has(net(gnd))) report('positive-on-ground',sources.get(net(gnd)),gnd);
      const supply=sources.get(net(vin));
      const input=supply && byId.get(supply[0]).parameters?.voltageV;
      if (input && input<=voltage) report('insufficient-input-voltage',vin,out);
      for (const [host,def] of parts) if (def.routes) {
        for (const pin of new Set(Object.values(def.routes))) {
          const contact=[host,pin];
          if (net(contact)!==net(out)) continue;
          if (pin===def.routes.g) report('grounded-rail',out,contact);
          else if (pin===def.routes.v || pin===def.routes.five) report('check-backfeed',out,contact);
          else if (pin!==def.routes.dcInput && voltage>def.logicV) overvoltage(out,contact,voltage,def.logicV);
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
        const voltage=byId.get(plus[0]).parameters?.voltageV;
        if(!voltage) continue;
        for(const pin of new Set(Object.values(def.routes))){
          if(net([id,pin])!==n) continue;
          const limit=pin===def.routes.v?3.3:[def.routes.five,def.routes.dcInput].includes(pin)?null:def.logicV;
          if(limit && voltage>limit) overvoltage(plus,[id,pin],voltage,limit);
        }
      }
    }
    function powerSource(p,pin) {
      const other=wiring.peer(p,pin);
      if (other && byId.get(other[0])?.definition==='usb' && other[1]==='usb') return other[0];
      return sources.get(net(p,pin))?.[0];
    }
    function without(remove) {
      const removed=new Set(links.filter(remove));
      if (!removed.size) return view;
      const remaining=doc.links.filter(l=>!removed.has(l));
      return resolveState(freeze({...doc,links:remaining}),library,state);
    }
    function openContact(p,pin) {
      const id=terminal(p,pin);
      requireValue(index.has(id),'Unknown endpoint '+id);
      return without(l=>[l.a,l.b,l.through].some(end=>end && key(end)===id));
    }
    const view=freeze({document:doc,state,parts:instances,find,active:id=>byId.has(id),
      links,cables,buses,requirements,nets,index:readIndex(index),net,...wiring,
      powerSource,fusedNets,fuses,openContact,
      openSwitch:p=>without(l=>l.kind==='switch' && l.a[0]===p.id),
      diagnostics,blocking:diagnostics.find(d=>d.severity==='error')});
    return view;
  }

  // Physical occupancy and electrical continuity answer different questions.
  // A cable occupies its connectors without joining their nets. A pin sitting
  // alone in a breadboard clip is attached, but doesn't use a signal.
  function connections(parts,nets,net,links) {
    const groups=nets.map(pins=>({pins,wires:[]}));
    const direct=new Map(),connectors=new Map(),switches=new Set();
    const clips=new Map(),counts=new Map();
    for (const [id,spec] of parts) for (const group of spec.conductors) {
      if (spec.contacts[group[0]].role!=='socket') continue;
      for (const pin of group) clips.set(key([id,pin]),key([id,group[0]]));
    }
    const clip=k=>clips.get(k)??k;
    for (const link of links) {
      for (const ref of [link.a,link.b,link.through]) if (ref) {
        const k=key(ref);
        if (!direct.has(k)) direct.set(k,[]);
        direct.get(k).push(link);
        counts.set(clip(k),(counts.get(clip(k))||0)+1);
      }
      if (link.kind==='cable') {
        connectors.set(key(link.a),{link,other:link.b});
        connectors.set(key(link.b),{link,other:link.a});
      } else {
        groups[net(link.a)].wires.push(link.id);
        if (link.kind==='switch') switches.add(link.a[0]);
      }
    }
    for (const list of direct.values()) Object.freeze(list);
    for (const group of groups) group.wires.sort();
    freeze(groups);
    const usedLinks=links.filter(l=>l.kind!=='seat' || counts.get(clip(key(l.b)))>1);
    const used=new Set();
    for (const l of usedLinks) if (l.kind!=='cable') used.add(net(l.a));
    const connectedNets=nets.filter((pins,n)=>pins.length>1 && used.has(n));
    const peer=(p,pin)=>connectors.get(terminal(p,pin))?.other;
    function cabled(a,p,b,q) {
      const end=peer(a,p);
      return !!end && key(end)===terminal(b,q);
    }
    const empty=Object.freeze([]);
    return {usedLinks,connectedNets,occupied:Object.freeze({has:n=>used.has(n)}),
      connections:(p,pin)=>direct.get(terminal(p,pin))||empty,
      connected:(a,b)=>net(a)!==undefined && net(a)===net(b),
      group:n=>groups[n],switchClosed:p=>switches.has(p.id),
      cable:(p,pin)=>connectors.get(terminal(p,pin))?.link,peer,cabled};
  }

  // A fuse passes supply identity, never net identity. A tree can be
  // traversed in either direction. A converter output starts a separate
  // tree. Only its validated device model can account for upstream load.
  function supplyPaths(find,net,report) {
    const fuses=find('fuse').map(p=>({id:p.id,a:net(p,1),b:net(p,2)}));
    const edges=new Map(),groups=new Map(),sources=new Map();
    for (const {id,a,b} of fuses) {
      if (a===b) report('bypassed-fuse',[id,'1'],[id,'2']);
      for (const n of [a,b]) if (!edges.has(n)) edges.set(n,[]);
      edges.get(a).push(b);
      edges.get(b).push(a);
    }
    for (const {id,a} of fuses) {
      if (groups.has(a)) continue;
      const tree=reachable(edges,a);
      let ends=0;
      for (const n of tree) ends+=edges.get(n).length;
      if (tree.size>1 && ends/2>=tree.size) report('fuse-loop',[id,'1'],[id,'2']);
      const members=Object.freeze([...tree]);
      for (const n of tree) groups.set(n,members);
    }
    const fusedNets=n=>groups.get(n)||Object.freeze([n]);
    const conflicts=new Set();
    for (const {id} of find('power')) {
      const plus=[id,'+'],minus=[id,'−'],n=net(plus);
      const path=fusedNets(n);
      if (path.includes(net(minus))) report('shorted-source',plus,minus);
      if (sources.has(n)) {
        report('parallel-sources',plus,sources.get(n));
        for (const branch of path) conflicts.add(branch);
      } else for (const branch of path) sources.set(branch,plus);
    }
    // Never choose a supply based on the order of competing sources.
    for (const branch of conflicts) sources.delete(branch);
    return {sources,fusedNets,fuses};
  }
  return {resolve,resolveAll,freeze,activeParts,linkActive,exclusive,linkContact,checkTerminals,validate,key,describe};
})();
if(typeof module!=='undefined') module.exports=DeckCircuit;
