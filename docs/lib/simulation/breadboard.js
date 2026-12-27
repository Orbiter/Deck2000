'use strict';

// Signal experiments may observe an open expected path. A connection
// test must pass every check, and the Nano motion experiment only models
// a missing OUT signal. No mode can waive a blocking electrical conflict.
function DeckWiringProblem(resolved,mode) {
  const issue=resolved.blocking || (mode==='fixture'?resolved.diagnostics[0]:
    mode==='motion'?resolved.diagnostics.find(d=>d.rule!=='missing-OUT'):null);
  if (issue) return 'Inspect the wiring. '+DeckCircuit.describe(issue);
}

// Translate physical terminals to ephemeral net indices for one selected state.
// Program selection depends on installed components, never on a template ID.
function DeckBreadboardPlan(base,library,fault,options,mode) {
  const nano = DeckNanoProgram.controller, matrix = 'display_max7219_8x8';
  const {document:doc,parts,find:all}=base;
  const screens = all(matrix), boards = parts.filter(p=>DeckBoard.isBoard(library,p)), hosts = all(nano);
  const host = hosts[0], supply = all('power')[0];
  const fail = problem=>({mode,problem});
  if (doc.scope==='continuity') return fail('This continuity test must remain unpowered.');
  const pots=parts.filter(p=>DeckCapabilities.device(library.version,p.definition)?.kind==='potentiometer');
  const unsupported = parts.find(p=>!DeckBoard.isBoard(library,p) && !pots.includes(p) && ![nano,'usb','power','resistor','led','capacitor','polarized-capacitor',matrix].includes(p.definition));
  if (unsupported) return fail('No simulation model for '+unsupported.id+'. Try a breadboard with LEDs, resistors and capacitors, the Nano motion sensor or a MAX7219 example.');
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
  const board=host && DeckCapabilities.device(library.version,host.definition).board;
  const opened = host && endpoint(host,board.pins[screens.length?3:9]);
  const resolved=fault && opened?base.openContact(opened):base;
  const {net,usedLinks}=resolved;
  const routing = {mode,rails:{},resistors:[],leds:[],panels:[],gpio:{},pulls:{}};
  const fixed = routing.rails,config=options;
  const traces = [];
  function trace(name,part,pin) {
    const id = endpoint(part,pin);
    traces.push({name,id,net:net(id)});
  }
  if (host) {
    const usb = all('usb')[0];
    if (!resolved.cabled(host,'usb',usb,'usb'))
      return fail('Connect the USB supply to the Nano USB connector.');
    const {railPins,pins}=board;
    for (const pin of railPins[0]) fixed[net(host,pin)] = 0;
    for (const pin of railPins[5]) {
      const n = net(host,pin);
      if (fixed[n]===0) return fail('Short circuit between Nano 5V and ground.');
      fixed[n] = 5;
    }
    const signals = screens.length ? [9,10,3] : [9];
    const used = new Set(['usb',...railPins[0],...railPins[5],...signals.map(n=>pins[n])]);
    for (const l of usedLinks) for (const [id,pin] of [l.a,l.b]) {
      if (id===host.id && !used.has(pin)) return fail('Nano contact '+pin+' is outside the selected sketch.');
    }
    for (const n of signals) routing.gpio[n] = net(host,pins[n]);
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
    const [source,ret]=library.definitions[boards[0].definition].breadboard.leads;
    const drive = lead(options.drive,source), ground = lead(options.ground,ret);
    routing.drive = net(drive);
    routing.ground = net(ground);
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
    if (host) trace('Nano D9',host,board.pins[9]);
    if (supply) trace('DC +',supply,'+');
    for (const p of all('led')) {
      routing.leds.push({id:p.id,a:net(p,'anode'),b:net(p,'cathode')});
      trace(p.id,p,'anode');
    }
  }
  try {
    DeckElectrical.tracks(routing,resolved,pots,(p,pin,name)=>trace(name,p,pin));
  } catch (e) {return fail(e.message);}
  // Expose one named contact for each additional DC junction, without
  // changing the default inspector probes or retaining every empty socket.
  if (mode==='bench') {
    routing.testPoints=[];
    const seen=new Set(traces.map(t=>t.net));
    for (const {id,a,b} of [...routing.resistors,...routing.leds]) for (const n of [a,b]) {
      if (seen.has(n) || fixed[n]===0) continue;
      const pins=resolved.group(n).pins;
      const pin=pins.find(k=>boards.some(p=>k.startsWith(p.id+'/'))) || pins.find(k=>k.startsWith(id+'/'));
      if (pin) {seen.add(n);routing.testPoints.push({id:pin,net:n});}
    }
  }
  try {
    DeckElectrical.attach(routing,resolved,[...all('capacitor'),...all('polarized-capacitor')],config,options);
  } catch (e) {return fail(e.message);}
  const problem=DeckWiringProblem(resolved,mode);
  if (problem) return {mode,problem,resolved};
  return {mode,routing,traces,resolved,options,controller:host?.id};
}

function DeckMotionPlan(base,library,fault) {
  const mode='motion';
  const {controller,sensor} = DeckNanoProgram;
  const {document:doc,parts:available,find}=base;
  const [nano] = find(controller), [pir] = find(sensor);
  if (doc.scope==='continuity') return {problem:'This continuity test must remain unpowered.'};
  if (find(controller).length!==1 || find(sensor).length!==1)
    return {problem:'This first simulation needs one Arduino Nano V3 and one HC-SR501. In My circuits, choose “Try motion sensor” to start with a wired copy.'};
  const unsupported = available.find(p=>!DeckBoard.isBoard(library,p) && ![controller,sensor,'usb'].includes(p.definition));
  if (unsupported) return {problem:'No simulation model for '+unsupported.id+' in this test. Use just the Nano, HC-SR501, USB supply and breadboard.'};
  const {pins,railPins}=DeckCapabilities.device(library.version,controller).board;
  const out = pir.id+'/OUT', input = nano.id+'/'+pins[9];
  const resolved=fault?base.openContact(out):base;
  const {net,usedLinks}=resolved;
  const usb = find('usb');
  if (usb.length!==1 || !resolved.cabled(nano,'usb',usb[0],'usb'))
    return {problem:'Connect one USB supply to the Nano USB connector with a cable.'};
  const vcc = net(pir.id+'/VCC'), ground = net(pir.id+'/GND');
  const powerPins = railPins[5], groundPins = railPins[0];
  const on = (pins,n)=>pins.some(pin=>net(nano.id+'/'+pin)===n);
  if (!on(powerPins,vcc) || !on(groundPins,ground))
    return {problem:'Check sensor power. VCC must reach Nano 5V and GND must reach Nano GND.'};
  if (powerPins.some(pin=>on(groundPins,net(nano.id+'/'+pin))) ||
      [net(out),net(input)].some(n=>on(powerPins,n) || on(groundPins,n)))
    return {problem:'Signal and supply connections overlap. Separate OUT, D9, 5V and GND before running.'};
  const problem=DeckWiringProblem(resolved,mode);
  if (problem) return {problem,resolved};
  const allowed = new Set([pins[9],...powerPins,...groundPins,'usb']);
  for (const l of usedLinks) for (const [id,pin] of [l.a,l.b]) {
    if (id===nano.id && !allowed.has(pin))
      return {problem:'Nano contact '+pin+' is outside this test. The guide sketch reads D9 (contact '+pins[9]+').'};
  }
  const rails = {};
  for (const pin of powerPins) rails[net(nano.id+'/'+pin)] = 5;
  for (const pin of groundPins) rails[net(nano.id+'/'+pin)] = 0;
  return {mode,controller:nano.id,out,input,resolved,
    traces:[{name:'Sensor OUT',id:out,net:net(out)},{name:'Nano D9',id:input,net:net(input)}],
    rails,
    routing:{outputNet:net(out),inputNet:net(input)}};
}
