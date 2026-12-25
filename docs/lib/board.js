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
  function size(part,lib) {
    if (socket(part)) return [680,460];
    const pins = Object.keys(lib.definitions[part.definition].contacts).length;
    return [264,80+Math.ceil(pins/2)*24];
  }
  function point(part,pin,lib) {
    const def = lib.definitions[part.definition];
    if (socket(part)) {
      // Rotate the component-local XY drawing clockwise on the page.
      const [x,y] = def.contacts[pin].xyMm;
      return [340-y*20/2.54,230+x*20/2.54];
    }
    const idx = Object.keys(def.contacts).indexOf(pin);
    return [idx%2?264:0,80+24*Math.floor(idx/2)];
  }
  function arrange(data,lib) {
    const positions = data.layout.positions = {};
    const boards = data.circuit.instances.filter(socket);
    boards.forEach((p,i)=>{ positions[positionKey(p.id)] = [0,i*510]; });
    // Keep an unused board beside a template instead of drawing every
    // existing connection across hundreds of unconnected sockets.
    const connected = new Set(data.circuit.links.flatMap(l=>[l.a[0],l.b[0]]));
    const direct = data.circuit.links.length && !boards.some(p=>connected.has(p.id));
    const columns = direct ? [-748,-374] : [-364,780];
    const bottoms = [0,0];
    for (const part of data.circuit.instances.filter(p=>!socket(p))) {
      const col = bottoms[0]<=bottoms[1]?0:1;
      positions[positionKey(part.id)] = [columns[col],bottoms[col]];
      bottoms[col]+=size(part,lib)[1]+62;
    }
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
    arrange(data,lib);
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
  function add(data,lib,definition,near) {
    if (!Object.hasOwn(lib.definitions,definition)) throw Error('Unknown component');
    const parts = data.circuit.instances;
    const id = nextId(parts,definition.replace(/^(electronics_|display_|motor_)/,''));
    const part = {id,definition};
    const [w,h] = size(part,lib);
    const positions = data.layout.positions;
    const taken = (x,y)=>parts.some(p=>{
      const [a,b]=positions[positionKey(p.id)], [pw,ph]=size(p,lib);
      return x<a+pw+28 && x+w+28>a && y<b+ph+28 && y+h+28>b;
    });
    let x = -346, y=0;
    if (near) {
      x = Math.round((near[0]-w/2)/10)*10;
      y = Math.round((near[1]-h/2)/10)*10;
    }
    if (taken(x,y)) {
      for (let i=0;;i++) {
        x = i%2===0 ? -w-82 : 762;
        y = Math.floor(i/2)*40;
        if (!taken(x,y)) break;
      }
    }
    positions[positionKey(id)] = [x,y];
    parts.push(part);
    return id;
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
  return {board,socket,size,point,arrange,positionKey,create,check,add,remove,connect,freeClips,route,eraseLink,colors,key,active};
})();
if (typeof module!=='undefined') module.exports = DeckBoard;
