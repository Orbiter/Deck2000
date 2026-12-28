'use strict';

// Physical endpoints belong to the v1 circuit. All drawing coordinates,
// wire colors and the selected operating state are separate editor data.
const DeckBoard = (() => {
  const connections=typeof module==='undefined'?DeckCircuitConnections:require('./circuit-connections.js');
  function generators(lib) {
    const api=typeof module==='undefined'?DeckComponentGenerators:require('./component-generators.js');
    return api.circuits(lib);
  }
  const {geometry,isBoard,key,active,freeClips}=connections;
  const board='electronics_mb102_breadboard';
  const colors = ['#137d72','#bd443c','#285cb7','#8d50bb','#b57408','#394958','#c23876'];
  const positionKey = id=>'@'+id;
  function nextId(items,base) {
    const ids = new Set(items.map(item=>item.id));
    if (!ids.has(base)) return base;
    let n=2;
    while (ids.has(base+'-'+n)) n++;
    return base+'-'+n;
  }
  function create(lib,original,defaultBoard) {
    const circuit = original ? structuredClone(original) :
      {version:1,id:'untitled',scope:'reference',states:['run'],instances:[],links:[],requirements:[],buses:[],open:[],limitations:[]};
    // A personal canvas is independent of robot installation and program files.
    if (circuit.scope==='assembly') {
      circuit.scope='reference';
      delete circuit.model;
      delete circuit.program;
      for (const p of circuit.instances) delete p.modelInstance;
    }
    const layout={positions:{},colors:{}};
    if (!circuit.instances.some(p=>isBoard(lib,p))) {
      const id=nextId(circuit.instances,'breadboard'),definition=defaultBoard??board;
      if (!isBoard(lib,{definition})) throw Error('Unknown breadboard.');
      circuit.instances.push({id,definition});
      // Only a workspace-supplied board can grow. A board specified by
      // a guide, a physical assembly or an explicit size choice is fixed.
      if (defaultBoard===undefined) layout.autoBoard=id;
    }
    const data = {source:original?.id || null,circuit,layout};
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
        !circuit.instances?.some(p=>isBoard(lib,p))) throw Error('A breadboard and an operating state are required.');
    for (const p of circuit.instances) {
      const pos = layout.positions[positionKey(p.id)];
      if (!Array.isArray(pos) || pos.length!==2 || !pos.every(n=>Number.isFinite(n) && Math.abs(n)<100000))
        throw Error('Invalid position for '+p.id);
    }
    for (const color of Object.values(layout.colors)) if (!colors.includes(color)) throw Error('Unknown wire color');
    return resolver.resolveAll(circuit,lib);
  }
  function add(data,lib,definition,parameters) {
    const variant=generators(lib).resolve(definition,parameters);
    definition=variant.component;
    const parts = data.circuit.instances;
    const id = nextId(parts,definition.replace(/^(electronics_|display_|motor_)/,''));
    const part = {id,definition};
    if (Object.keys(variant.parameters).length) part.parameters={...variant.parameters};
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
  function remove(data,lib,id) {
    const doc = data.circuit;
    if (!doc.instances.some(p=>p.id!==id && isBoard(lib,p))) throw Error('Keep at least one breadboard.');
    const touches = l=>connections.ends(l).some(end=>end[0]===id);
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
    if (data.layout.autoBoard===id) delete data.layout.autoBoard;
    delete data.layout.positions[positionKey(id)];
  }
  function route(data,lib,id,first,layout) {
    const links=data.circuit.links;
    const wire=links.find(l=>l.id===id);
    const clip=freeClips(data,lib,layout).find(([a])=>key(a)===key(first));
    if (!connections.isLead(wire) || !clip) throw Error('Choose a wire or jumper and an unused terminal strip.');
    const {a,b,states}=wire;
    const other=nextId(links,'link');
    links.splice(links.indexOf(wire),1,{...wire,kind:'jumper',b:clip[0]},
      {id:other,kind:'jumper',a:clip[1],b,...(states?{states} : {})});
    const color=data.layout.colors[positionKey(id)];
    if (color) data.layout.colors[positionKey(other)]=color;
  }
  function connect(data,lib,a,b,{color,kind='auto',state}={},layout) {
    const link=connections.propose(data,lib,{kind,a,b,...(state===undefined?{}:{states:[state]})},layout);
    const id=nextId(data.circuit.links,'link');
    data.circuit.links.push({id,...link});
    if (color) data.layout.colors[positionKey(id)]=color;
    return id;
  }
  return {connections,generators,geometry,loosen,board,isBoard,positionKey,create,check,add,remove,connect,freeClips,route,eraseLink,colors,key,active};
})();
if (typeof module!=='undefined') module.exports = DeckBoard;
