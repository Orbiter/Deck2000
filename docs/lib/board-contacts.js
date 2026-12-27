'use strict';

// Presentation only. The resolver owns continuity, placement owns whether a
// lead can move, and a frame supplies readings. None of those are inferred
// from a pin name, a wire colour or a drawing position.
const DeckBoardContacts=(()=>{
  const B=DeckBoard, cache=new WeakMap();
  const join=items=>items.filter(Boolean).join(' · ');
  function ref(value) {
    if (Array.isArray(value)) return value;
    const slash=value.indexOf('/');
    return [value.slice(0,slash),value.slice(slash+1)];
  }
  function forResult(result) {
    if (cache.has(result)) return cache.get(result);
    const lib=DeckCircuitCatalog, parts=new Map(),contacts=new Map(),posts=new Map();
    for (const p of result.document.instances) parts.set(p.id,p);
    // A temporary open circuit can have fewer links than the saved design.
    const active={circuit:{instances:result.document.instances,links:result.links}};
    const links=new Map(result.links.map((link,index)=>[link.id,{link,index}]));
    function get(value) {
      const key=Array.isArray(value)?B.key(value):value;
      if (!contacts.has(key)) {
        const [id,no]=ref(key),part=parts.get(id);
        const spec=lib.definitions[part.definition],pin=spec.contacts[no];
        const suffix=pin.label && pin.label!==no?' · '+pin.label:'';
        const direct=result.connections(key),seat=direct.find(l=>l.kind==='seat');
        const board=B.isBoard(lib,part),clip=board && B.connections.geometry(lib,part).clip(no);
        const note=join([...new Set([pin.description,pin.note])]);
        const occupied=direct.some(l=>DeckCircuit.exclusive(l.kind,pin.role));
        contacts.set(key,Object.freeze({key,id,no,part,board,clip,direct,seat,note,occupied,role:pin.role,
          pin:no+suffix,label:key+suffix,net:result.net(key)}));
      }
      return contacts.get(key);
    }
    const label=value=>get(value).label;
    function endpoint(value) {
      const c=get(value);
      if (!c.clip) return c.label;
      const strip=B.key([c.id,c.clip[0]]);
      if (!posts.has(strip)) {
        const pins=B.connections.connectedPosts(active,lib,[c.id,c.no]);
        posts.set(strip,pins.length?' ('+pins.map(label).join(', ')+')':'');
      }
      return c.label+posts.get(strip);
    }
    function inserted(l) {
      return label(l.b)+(l.through?' via '+label(l.through):'');
    }
    function detail(value) {
      const {id,part,board,clip,seat,direct,note,occupied}=get(value);
      const placement=seat && (board?'Occupied by '+label(seat.a):'Inserted in '+inserted(seat));
      const peer=result.peer(value);
      return join([part.label!==id && part.label,note,
        clip && 'Clip '+clip[0]+'–'+clip.at(-1),placement,
        peer && 'Cable to '+label(peer),
        board && direct.some(l=>l.kind==='rail') && 'Rail span',
        !result.active(id)?'Disconnected in '+result.state:board && !seat && (occupied?'Wired':'No plug')]);
    }
    const describe=value=>join([get(value).seat?label(value):endpoint(value),detail(value)]);
    const wire=l=>endpoint(l.a)+' ↔ '+endpoint(l.b);
    const wireTitle=l=>join([l.kind,wire(l)]);
    const plugTitle=(l,end)=>'Drag to move '+endpoint(l[end])+' · Other end '+endpoint(l[end==='a'?'b':'a']);
    function color(layout,l) {
      return layout.colors[B.positionKey(l.id)] || B.colors[links.get(l.id).index%B.colors.length];
    }
    // Lead with the point under inspection and the actual devices. Include
    // every socket in the expanded listing, even if it has no plug.
    function path(value,limit=Infinity) {
      const first=get(value),parts=[],holes=[],empty=[];
      for (const key of result.group(first.net).pins) {
        if (key===first.key) continue;
        const c=get(key);
        (!c.board?parts:c.occupied?holes:empty).push(c.label);
      }
      const all=[first.label,...parts,...holes,...empty];
      return all.slice(0,limit).join(', ')+(all.length>limit?' +'+(all.length-limit):'');
    }
    // Keep occupancy at the selected point separate from connectivity.
    // For a seated post, prefer the jumper end on its own physical clip,
    // even if a fault has joined both ends into one electrical net.
    function inspect(value) {
      const contact=get(value),group=result.group(contact.net);
      const socket=contact.seat?get(contact.seat.b):contact;
      const near=new Set([contact.key,...(socket.clip||[]).map(no=>B.key([socket.id,no]))]);
      const connections=[];
      for (const id of new Set([...contact.direct.map(l=>l.id),...group.wires])) {
        const {link}=links.get(id);
        if (link.kind==='seat') continue;
        const end=['a','b'].find(e=>near.has(B.key(link[e])));
        connections.push({link,end,direct:contact.direct.includes(link)});
      }
      const inactive=result.document.links.filter(link=>link.states && !link.states.includes(result.state) &&
        B.connections.ends(link).some(r=>B.key(r)===contact.key));
      const issues=result.diagnostics.filter(d=>d.contacts.some(r=>Array.isArray(r)?
        result.net(r)===contact.net:r===contact.id));
      return {contact,pins:group.pins,source:result.powerSource(contact.key),connections,inactive,issues};
    }
    const view=Object.freeze({get,label,endpoint,inserted,detail,describe,wire,wireTitle,plugTitle,color,path,inspect,
      link:id=>links.get(id)?.link});
    cache.set(result,view);
    return view;
  }
  function level(value) {
    if (value===null) return 'Floating';
    if (!Number.isFinite(value)) return 'Unknown';
    return value>2.5?'High':value<.8?'Low':'Analog';
  }
  const voltage=(value,digits=2)=>Number.isFinite(value)?value.toFixed(digits)+' V':level(value);

  // A clip shares voltage across every socket, but only contacts in use
  // get a signal marker. Hover and continuity inspection still use the full net.
  function signals(plan,probeId) {
    const {resolved,routing}=plan;
    const focus=resolved.net(probeId);
    const nets=new Set([focus,...plan.traces.map(t=>t.net)]);
    for (const ref of Object.keys(plan.rails || routing.rails)) nets.add(+ref);
    if (plan.mode!=='motion') {
      for (const p of [...routing.leds,...routing.resistors,...routing.capacitors||[]]) { nets.add(p.a); nets.add(p.b); }
      for (const n of Object.values(routing.gpio)) nets.add(n);
      for (const line of routing.bus||[]) {
        nets.add(line.upstream);
        if (line.translated!=null) nets.add(line.translated);
        if (line.downstream!=null) nets.add(line.downstream);
      }
    }
    const pins=new Map(),wires=new Map();
    // usedLinks omits lone header pins and retains parts sharing a clip
    // directly. Whole-connector cables do not conduct a single signal.
    for (const link of resolved.usedLinks) {
      if (link.kind==='cable') continue;
      const net=resolved.net(link.a);
      if (!nets.has(net)) continue;
      // Rail spans assert continuity without plugging either socket.
      if (link.kind!=='rail')
        for (const end of B.connections.ends(link)) pins.set(B.key(end),net);
      if (link.kind!=='seat') wires.set(link.id,net);
    }
    // Virtual leads and the selected probe can land on otherwise empty holes.
    for (const id of [probeId,plan.options?.drive,plan.options?.ground]) {
      if (resolved.index.has(id)) pins.set(id,resolved.net(id));
    }
    return {pins,wires,focus};
  }

  return {ref,forResult,signals,level,voltage};
})();
