'use strict';

// Translate physical terminals to ephemeral net indices for one selected state.
// Program selection depends on installed components, never on a template ID.
function DeckBreadboardPlan(doc,library,state,fault,options,mode) {
  const nano = DeckNanoProgram.controller, matrix = 'display_max7219_8x8';
  const parts = doc.instances.filter(p=>!p.disconnectedIn?.includes(state));
  const all = type=>parts.filter(p=>p.definition===type);
  const screens = all(matrix), boards = all(DeckBoard.board), hosts = all(nano);
  const host = hosts[0], supply = all('power')[0];
  const fail = problem=>({mode,problem});
  if (doc.scope==='continuity') return fail('This continuity test must remain unpowered.');
  const unsupported = parts.find(p=>![nano,DeckBoard.board,'usb','power','resistor','led',matrix].includes(p.definition));
  if (unsupported) return fail('No simulation model for '+unsupported.id+'. Try a breadboard with LEDs and resistors, the Nano motion sensor or a MAX7219 example.');
  if (hosts.length>1 || screens.length>2 || all('power').length>1)
    return fail('Use at most one Nano, one DC supply and two matrix modules.');
  if (screens.length && (!host || all('led').length))
    return fail('The matrix test needs one Nano and one or two MAX7219s. Separate LED branches are unsupported in this test.');
  if (!screens.length && host && supply) return fail('The Nano blink test uses USB alone. Remove the external DC source.');
  if (host && all('usb').length!==1 || !host && all('usb').length)
    return fail('Use one USB supply with the Nano. For a standalone breadboard, remove USB.');
  if (supply && !(supply.parameters?.voltageV>0 && supply.parameters.voltageV<=12))
    return fail('Enter a DC supply voltage above 0 and up to 12 V in Parts for this model.');
  if (all('resistor').some(p=>!(p.parameters?.resistanceOhm>0)))
    return fail('Set the resistance in ohms for each resistor in Parts.');
  if (all('resistor').length+all('led').length>64) return fail('The DC solver supports up to 64 resistors and LEDs.');
  const endpoint = (p,pin)=>p.id+'/'+pin;
  const opened = host && endpoint(host,screens.length?'6':'12');
  const snapshot = fault && opened ? {...doc,links:doc.links.filter(l=>
    ![l.a,l.b,l.through].some(end=>end && DeckCircuit.key(end)===opened))} : doc;
  const result = DeckCircuit.resolve(snapshot,library,state);
  const {index,cables,links,nets} = result;
  const net = (p,pin)=>index.get(endpoint(p,pin));
  const group = n=>({pins:nets[n],wires:links.filter(l=>index.get(DeckCircuit.key(l.a))===n).map(l=>l.id)});
  const routing = {mode,rails:{},resistors:[],leds:[],panels:[],gpio:{},pulls:{}};
  const fixed = routing.rails;
  const traces = [];
  function trace(name,part,pin) {
    const id = endpoint(part,pin);
    traces.push({name,id,net:index.get(id)});
  }
  if (host) {
    const usb = all('usb')[0];
    if (!cables.some(l=>[l.a[0],l.b[0]].includes(host.id) && [l.a[0],l.b[0]].includes(usb.id)))
      return fail('Connect the USB supply to the Nano USB connector.');
    for (const pin of ['4','29','ICSP.6']) fixed[net(host,pin)] = 0;
    for (const pin of ['27','ICSP.2']) {
      const n = net(host,pin);
      if (fixed[n]===0) return fail('Short circuit between Nano 5V and ground.');
      fixed[n] = 5;
    }
    const pins = screens.length ? {9:'12',10:'13',3:'6'} : {9:'12'};
    const used = new Set(['usb','4','29','ICSP.6','27','ICSP.2',...Object.values(pins)]);
    for (const l of DeckBoard.inUse(links,library)) for (const [id,pin] of [l.a,l.b]) {
      if (id===host.id && !used.has(pin)) return fail('Nano contact '+pin+' is outside the selected sketch.');
    }
    for (const [pin,no] of Object.entries(pins)) routing.gpio[pin] = net(host,no);
  }
  if (supply) {
    const positive = net(supply,'+'), negative = net(supply,'−');
    if (positive===negative || positive in fixed) return fail('The positive rail is shorted or joined to the Nano supply.');
    if (host && fixed[negative]!==0) return fail('The matrix supply and Nano must share a ground net.');
    fixed[positive] = supply.parameters.voltageV;
    fixed[negative] = 0;
  }
  if (mode==='bench' && !supply) {
    if (!boards.length) return fail('Add a breadboard or a DC supply.');
    const sockets = boards.flatMap(p=>Object.keys(library.definitions[p.definition].contacts).map(pin=>endpoint(p,pin)));
    const lead = (id,pin)=>sockets.includes(id)?id:endpoint(boards[0],pin);
    const drive = lead(options.drive,'A1'), ground = lead(options.ground,'A6');
    routing.drive = index.get(drive);
    routing.ground = index.get(ground);
    fixed[routing.ground] = 0;
    traces.push({name:'Test lead',id:drive,net:routing.drive});
    options = {drive,ground};
  } else options = {};
  const drivers = [...Object.values(routing.gpio),...screens.map(p=>net(p,'8'))];
  if (new Set(drivers).size!==drivers.length || drivers.some(n=>n in fixed))
    return fail('Conflicting outputs. Separate the Nano pins, display outputs and power rails.');
  for (const p of all('resistor')) {
    const a=net(p,'1'), b=net(p,'2'), ohm=p.parameters.resistanceOhm;
    if (screens.length) {
      if ((a in fixed)===(b in fixed)) return fail('Only pull resistors to a rail are modeled in the matrix test.');
      const n = a in fixed ? b : a, high = fixed[a in fixed?a:b]>0;
      if (n in routing.pulls && routing.pulls[n]!==high) return fail('Conflicting pulls on '+p.id+'.');
      routing.pulls[n] = high;
      (routing.matrixPulls??=[]).push({a,b,ohm});
    } else routing.resistors.push({id:p.id,a,b,ohm});
  }
  if (screens.length) {
    if (supply?.parameters?.voltageV!==5) return fail('The matrix test expects a separate 5 V DC source.');
    for (const p of screens) {
      if (net(p,'1')!==net(supply,'+') || fixed[net(p,'2')]!==0)
        return fail('Check VCC and ground on '+p.id+'. Each module needs its own path to the display supply.');
      const [din,cs,clk,dout] = ['3','4','5','8'].map(pin=>net(p,pin));
      routing.panels.push({id:p.id,din,cs,clk,dout});
      for (const [name,pin] of [['DIN','3'],['CLK','5'],['CS','4']]) trace(name,p,pin);
    }
  } else {
    if (host) trace('Nano D9',host,'12');
    if (supply) trace('DC +',supply,'+');
    for (const p of all('led')) {
      routing.leds.push({id:p.id,a:net(p,'anode'),b:net(p,'cathode')});
      trace(p.id,p,'anode');
    }
  }
  const problem = result.diagnostics.find(d=>!d.rule.startsWith('missing-') && d.rule!=='open');
  if (problem) return fail('Resolve “'+problem.rule+'” in Checks before running.');
  return {mode,routing,traces,index,group,options,controller:host?.id,issues:result.diagnostics.map(d=>d.rule)};
}
