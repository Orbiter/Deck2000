'use strict';

// Physical endpoints belong to the v1 circuit. All drawing coordinates,
// wire colors and the selected operating state are separate editor data.
const DeckBoard = (() => {
  const board = 'electronics_mb102_breadboard';
  const colors = ['#137d72','#bd443c','#285cb7','#8d50bb','#b57408','#394958','#c23876'];
  const socket = part=>part.definition===board;
  const key = ref=>ref.join('/');
  const active = (link,state)=>!link.states || link.states.includes(state);
  const positionKey = id=>'@'+id;
  function nextId(items,base) {
    const ids = new Set(items.map(item=>item.id));
    if (!ids.has(base)) return base;
    let n=2;
    while (ids.has(base+'-'+n)) n++;
    return base+'-'+n;
  }
  // Top view with column 1 at the left. Positive local X points up.
  function point(part,pin,lib) {
    if (!socket(part)) throw Error('Expected a breadboard socket.');
    const [x,y]=lib.definitions[board].contacts[pin].xyMm;
    return [340-y*20/2.54,230-x*20/2.54].map(n=>Math.round(n*1e4)/1e4);
  }
  function create(lib,original) {
    const circuit = original ? structuredClone(original) :
      {version:1,id:'untitled',scope:'reference',states:['run'],instances:[],links:[],requirements:[],buses:[],open:[],limitations:[]};
    // A personal canvas is independent of robot installation and program files.
    if (circuit.scope==='assembly') {
      circuit.scope='reference';
      delete circuit.model;
      delete circuit.program;
      for (const p of circuit.instances) delete p.modelInstance;
    }
    if (!circuit.instances.some(socket)) {
      circuit.instances.push({id:nextId(circuit.instances,'breadboard'),definition:board});
    }
    const data = {source:original?.id || null,circuit,layout:{positions:{},colors:{}}};
    // Reserve red and slate for declared supply and return contacts. Keep
    // drawing colors independent of net classification and validation.
    const signals=[colors[0],colors[2],colors[3],colors[4],colors[6]];
    const definitions=new Map(circuit.instances.map(p=>[p.id,p.definition]));
    function terminal([id,pin]) {
      const definition=definitions.get(id);
      if (definition==='power') return pin==='+' ? 'supply' : 'ground';
      const def=lib.definitions[definition];
      if (def.contacts[pin].role==='ground') return 'ground';
      if ([def.routes?.v,def.routes?.five,def.routes?.dcInput].includes(pin)) return 'supply';
    }
    circuit.links.forEach((l,i)=>{
      const ends=[terminal(l.a),terminal(l.b)];
      data.layout.colors[positionKey(l.id)] = ends.includes('ground') ? colors[5] :
        ends.includes('supply') ? colors[1] : signals[i%signals.length];
    });
    for (const p of circuit.instances) data.layout.positions[positionKey(p.id)]=[0,0];
    return data;
  }
  function check(data,lib,resolver) {
    const {circuit,layout} = data;
    if (!layout?.positions || !layout.colors || !Array.isArray(circuit?.states) || !circuit.states.length ||
        !circuit.instances?.some(socket)) throw Error('A breadboard and an operating state are required.');
    for (const p of circuit.instances) {
      const pos = layout.positions[positionKey(p.id)];
      if (!Array.isArray(pos) || pos.length!==2 || !pos.every(n=>Number.isFinite(n) && Math.abs(n)<100000))
        throw Error('Invalid position for '+p.id);
    }
    for (const color of Object.values(layout.colors)) if (!colors.includes(color)) throw Error('Unknown wire color');
    return circuit.states.map(state=>resolver.resolve(circuit,lib,state));
  }
  function add(data,lib,definition) {
    if (!Object.hasOwn(lib.definitions,definition)) throw Error('Unknown component');
    const parts = data.circuit.instances;
    const id = nextId(parts,definition.replace(/^(electronics_|display_|motor_)/,''));
    const part = {id,definition};
    const regulator=lib.definitions[definition].fixedRegulator;
    if (regulator) part.parameters={outputV:regulator.defaultV};
    data.layout.positions[positionKey(id)]=[0,0];
    parts.push(part);
    return id;
  }
  // Keep the entire electrical path if an older drawing specifies a loose
  // pin or part of a header that cannot be inserted as a single footprint.
  function loosen(data,link) {
    link.kind='wire';
    if (!link.through) return;
    const id=nextId(data.circuit.links,'lead');
    const lead={id,kind:'jumper',a:link.through,b:link.b};
    if (link.states) lead.states=[...link.states];
    data.circuit.links.push(lead);
    const color=data.layout.colors[positionKey(link.id)];
    if (color) data.layout.colors[positionKey(id)]=color;
    link.b=link.through;
    delete link.through;
  }
  function eraseLink(data,id) {
    data.circuit.links = data.circuit.links.filter(link=>link.id!==id);
    delete data.layout.colors[positionKey(id)];
  }
  function remove(data,id) {
    const doc = data.circuit;
    if (!doc.instances.some(p=>p.id!==id && socket(p))) throw Error('Keep at least one breadboard.');
    const touches = l=>[l.a,l.b,l.through].some(end=>end?.[0]===id);
    for (const l of doc.links.filter(touches)) eraseLink(data,l.id);
    doc.instances = doc.instances.filter(p=>p.id!==id);
    const assembly=data.layout.simulation?.assembly;
    if (assembly?.bindings) assembly.bindings=assembly.bindings.filter(b=>b.device!==id);
    doc.open = doc.open.filter(ref=>ref[0]!==id);
    doc.requirements = doc.requirements.filter(l=>!touches(l));
    for (const bus of doc.buses) {
      for (const line of bus.lines) line.contacts = line.contacts.filter(c=>c[0]!==id);
      bus.lines = bus.lines.filter(line=>line.contacts.length>=2);
      if (bus.targets) bus.targets = bus.targets.filter(t=>t.instance!==id &&
        bus.lines.every(line=>line.contacts.some(c=>c[0]===t.instance)));
    }
    doc.buses = doc.buses.filter(bus=>bus.lines.length);
    if (doc.pairing && (id==='controller' || !doc.instances.some(p=>p.definition===doc.pairing.device))) delete doc.pairing;
    delete data.layout.positions[positionKey(id)];
  }
  // Offer only completely unused five-hole clips. A free hole alone does
  // not guarantee isolation from another net, even in an inactive state.
  function freeClips(data,lib) {
    const {instances,links,open,requirements,buses}=data.circuit;
    const used=new Set(open.map(key));
    for (const l of [...links,...requirements])
      for (const ref of [l.a,l.b,l.through]) if (ref) used.add(key(ref));
    for (const bus of buses) for (const line of bus.lines)
      for (const pin of line.contacts) used.add(key(pin));
    const free=[];
    for (const p of instances.filter(socket)) {
      if (p.disconnectedIn?.length) continue;
      for (const pins of lib.definitions[p.definition].conductors) {
        if (pins.length!==5 || pins.some(no=>used.has(key([p.id,no])))) continue;
        free.push([[p.id,pins[0]],[p.id,pins.at(-1)]]);
      }
    }
    return free;
  }
  function route(data,lib,id,first) {
    const links=data.circuit.links;
    const wire=links.find(l=>l.id===id);
    const clip=freeClips(data,lib).find(([a])=>key(a)===key(first));
    if (wire?.kind!=='wire' || !clip) throw Error('Choose a wire and an unused terminal strip.');
    const {a,b,states}=wire;
    const other=nextId(links,'link');
    links.splice(links.indexOf(wire),1,{...wire,kind:'jumper',b:clip[0]},
      {id:other,kind:'jumper',a:clip[1],b,...(states?{states} : {})});
    const color=data.layout.colors[positionKey(id)];
    if (color) data.layout.colors[positionKey(other)]=color;
  }
  function connect(data,lib,a,b,{color,kind='auto',state}={}) {
    const doc = data.circuit;
    const role = ([id,pin])=>lib.definitions[doc.instances.find(p=>p.id===id).definition].contacts[pin].role;
    const ends = [role(a),role(b)];
    if (key(a)===key(b)) throw Error('Choose a different contact.');
    if (ends.includes('connector') && !ends.every(r=>r==='connector'))
      throw Error('A whole connector can only be linked to another whole connector.');
    if (kind==='auto') kind = ends.includes('connector')?'cable':ends.includes('socket')?'jumper':'wire';
    if (kind==='seat' && ends[0]==='socket') [a,b]=[b,a];
    if (kind==='seat' && ends.filter(r=>r==='socket').length!==1) throw Error('Choose one device pin and one socket.');
    if (kind==='rail' && (a[0]!==b[0] || !/^[LR][+-]/.test(a[1]) || a[1].slice(0,2)!==b[1].slice(0,2)))
      throw Error('Choose two holes on the same rail with confirmed continuity.');
    if (doc.links.some(l=>(!state || active(l,state)) && [l.a,l.b].every(r=>key(r)===key(a)||key(r)===key(b))))
      throw Error('These contacts are already linked.');
    const id = nextId(doc.links,'link');
    doc.links.push({id,kind,a,b,...(state ? {states:[state]} : {})});
    if (color) data.layout.colors[positionKey(id)] = color;
    return id;
  }
  function clipMap(lib) {
    const clips=new Map();
    for (const group of lib.definitions[board].conductors)
      for (const hole of group) clips.set(hole,group);
    return clips;
  }
  // An installed but otherwise isolated header pin is still an open
  // circuit. Count actual plugs in the same catalog clip, in this state.
  function inUse(links,lib) {
    const clips=clipMap(lib);
    const strip=([id,no])=>id+'/'+(clips.get(no)?.[0]??no);
    const counts=new Map();
    for (const l of links) for (const ref of [l.a,l.b]) {
      const k=strip(ref);
      counts.set(k,(counts.get(k)||0)+1);
    }
    return links.filter(l=>l.kind!=='seat' || counts.get(strip(l.b))>1);
  }
  return {clipMap,inUse,loosen,board,socket,point,positionKey,create,check,add,remove,connect,freeClips,route,eraseLink,colors,key,active};
})();
if (typeof module!=='undefined') module.exports = DeckBoard;
