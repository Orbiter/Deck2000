'use strict';

// Self-contained to run identically in a local worker and the offline checks.
function DeckNetwork(spec,image,processor,meter) {
  const {mode,rails,drive,resistors,leds,gpio,panels,pulls} = spec;
  const bias=new Map();
  const driven={}, actions=[], edges=[], outputs={}, voltage={...rails};
  let now=0, complete=true, level=true, readings=[], warning='', pulses=0, loads=0;
  let previousDC;
  const matrix = panels.length>0;
  const displays = panels.map(p=>({...p,word:0,known:0,enabled:false,rows:Array(8).fill(0),frames:0}));
  function record(n,value,t) {
    if (voltage[n]===value) return;
    voltage[n] = value;
    edges.push({net:n,ms:t,value});
    if (edges.length>4000) edges.shift();
  }

  // Solve the DC conductance matrix with piecewise-linear forward LEDs.
  // Very weak off conductance is used only while finding the active set.
  // A final solve removes those paths and excludes all floating islands.
  function linear(fixed,branches) {
    const connected = new Set(Object.keys(fixed).map(Number));
    let before;
    do {
      before = connected.size;
      for (const {a,b} of branches) {
        if (connected.has(a)) connected.add(b);
        if (connected.has(b)) connected.add(a);
      }
    } while (connected.size!==before);
    const unknown = [...connected].filter(n=>!(n in fixed));
    const ids = new Map(unknown.map((n,i)=>[n,i]));
    const count = ids.size;
    const rows = unknown.map(()=>new Float64Array(count+1));
    function add(a,b,g,drop) {
      const row = rows[ids.get(a)];
      if (!row) return;
      row[ids.get(a)] += g;
      row[count] += g*drop;
      if (b in fixed) row[count] += g*fixed[b];
      else row[ids.get(b)] -= g;
    }
    for (const {a,b,ohm,drop=0} of branches) {
      if (a===b) continue;
      add(a,b,1/ohm,drop);
      add(b,a,1/ohm,-drop);
    }
    for (let i=0;i<count;i++) {
      const pivot = rows[i][i];
      if (!(pivot>0) || !Number.isFinite(pivot)) throw Error('Cannot resolve these resistor values.');
      for (let k=i;k<=count;k++) rows[i][k] /= pivot;
      for (let j=0;j<count;j++) {
        const g = rows[j][i];
        if (j!==i && g) for (let k=i;k<=count;k++) rows[j][k] -= g*rows[i][k];
      }
    }
    const volts = {...fixed};
    unknown.forEach((net,i)=>{ volts[net] = rows[i][count]; });
    if (Object.values(volts).some(value=>!Number.isFinite(value)))
      throw Error('Cannot resolve these resistor values.');
    return volts;
  }
  function solve(fixed) {
    const branches=bias.size?resistors.concat([...bias.values()]):resistors;
    let conducting = leds.map(()=>false);
    for (let pass=0;pass<32;pass++) {
      const diodes = leds.map((p,i)=>({
        ...p,ohm:conducting[i]?10:1e10,drop:conducting[i]?2:0
      }));
      const volts = linear(fixed,branches.concat(diodes));
      const next = leds.map(({a,b})=>volts[a]-volts[b]>2+1e-8);
      if (next.some((value,i)=>value!==conducting[i])) { conducting=next; continue; }
      if (conducting.every(Boolean)) return volts;
      return linear(fixed,branches.concat(diodes.filter((_,i)=>conducting[i])));
    }
    throw Error('No stable DC solution for this LED network.');
  }
  function dc(t) {
    const fixed = {...rails,...driven};
    if (drive!=null && level!==null) {
      if (drive in fixed && level) throw Error('Test lead shorted to the return. Select a different clip.');
      fixed[drive] = level?5:0;
    }
    if (gpio[9]!=null && outputs[9]!=null) fixed[gpio[9]] = outputs[9]?5:0;
    if (meter?.feedback) for (const n of Object.keys(fixed)) fixed[n]=meter.voltage(n,fixed[n]);
    const revision = JSON.stringify(fixed);
    if (revision===previousDC) return;
    previousDC = revision;
    for (const p of leds) if (fixed[p.a]>fixed[p.b])
      throw Error(p.id+' has no series resistor. Check its current-limiting path.');
    const values = solve(fixed);
    meter?.dc(t,fixed,values,bias.size?resistors.concat([...bias.values()]):resistors,leds);
    if (mode==='esp32' || mode==='pi' || spec.softwarePWM) for (const [pin,n] of Object.entries(gpio)) {
      if (values[n]>spec.logic+1e-6 || values[n]<-1e-6)
        throw Error('GPIO'+pin+' is outside the simulated 0–3.3 V range. Check supplies and level conversion.');
    }
    for (const n of new Set([...Object.keys(voltage),...Object.keys(values)]))
      record(+n,values[n]??null,t);
    warning = '';
    readings = [...leds,...resistors].map(({id,a,b,ohm})=>{
      const delta = values[a]-values[b];
      const ma = !Number.isFinite(delta) ? null : ohm ? 1000*delta/ohm : 100*Math.max(0,delta-2);
      if (!ohm && delta<-.01) warning = id+' is reverse biased. Check the anode and cathode.';
      if (!ohm && a===b) warning = id+' is bypassed. Both legs share a clip.';
      if (!ohm && ma===null) warning = id+' has an open path. Check both leads and the return.';
      return {id,led:!ohm,ma,lit:!ohm && ma>.001};
    });
  }

  // MAX7219 inputs sample on rising CLK. Propagate the new high bit
  // on falling CLK so daisy-chained modules see the same edge simultaneously.
  const bits = {};
  function signal(n) {
    if (n in bits) return bits[n];
    if (n in rails) return rails[n]>0;
    return pulls[n] ?? null;
  }
  function line(n,value,t) {
    bits[n] = value;
    if (spec.logic) {
      if (value===null) delete driven[n];
      else driven[n]=value?5:0;
    }
    record(n,value===null?null:value?meter?.voltage(n,5)??5:0,t);
  }
  function updateMatrix(t) {
    for (const panel of displays) {
      const clk=signal(panel.clk), cs=signal(panel.cs), bit=signal(panel.din);
      if (clk===true && panel.lastClock===false) {
        panel.word = ((panel.word<<1)|Number(bit))&65535;
        panel.known = ((panel.known<<1)|Number(bit!==null))&65535;
        panel.next = panel.known&32768 ? !!(panel.word&32768) : null;
      }
      if (clk===false && panel.lastClock===true) line(panel.dout,panel.next,t);
      if (cs===true && panel.lastLoad===false && panel.known===65535) {
        const reg=panel.word>>8&15, data=panel.word&255;
        if (reg===10) panel.intensity=data&15;
        if (reg===12) panel.enabled = !!(data&1);
        if (reg>=1 && reg<=8) panel.rows[reg-1] = data;
        panel.frames++;
        if (meter) {
          let lit=0;
          if (panel.enabled) for (let row of panel.rows) while (row) {lit++;row&=row-1;}
          meter.activity(panel.id,t,lit/64*(2*(panel.intensity??0)+1)/31);
        }
      }
      panel.lastClock = clk;
      panel.lastLoad = cs;
    }
  }
  function write(cycles,pin,value) {
    const ms = cycles*1000/image.clockHz;
    if (outputs[pin]===value) return;
    outputs[pin] = value;
    if (!matrix) return dc(ms);
    if (pin===3 && value) pulses++;
    if (pin===10 && value) loads++;
    line(gpio[pin],value,ms);
    updateMatrix(ms);
    meter?.dc(ms,voltage,voltage,spec.matrixPulls||[],[]);
  }
  if (matrix) {
    for (const n of Object.keys(pulls)) voltage[n] = pulls[n]?5:0;
  } else dc(0);
  const serial=[];
  let buffer='';
  // Component hosts drive resolved nets directly. Reuse the same DC solve
  // and clock-edge display logic even when both are present in one circuit.
  function driveNet(n,v,t) {
    if (v===null) delete driven[n];
    else driven[n]=v;
    bits[n]=v===null?pulls[n]??null:v>0;
    if (matrix) {
      for (const b of spec.buffers||[]) if (b.input===n) line(b.output,bits[n],t);
      updateMatrix(t);
    }
    dc(t);
  }
  function refreshSupply(t) {
    if (!matrix || spec.logic) return dc(t);
    // Standalone MAX7219 runs use the AVR pin decoder, without a DC solve.
    for (const n of Object.keys(voltage)) if (voltage[n]>0)
      record(+n,meter.voltage(n,rails[n]??5),t);
    meter.dc(t,voltage,voltage,spec.matrixPulls||[],[]);
  }
  if (spec.logic) {
    dc(0);
    function pull(n,v,t) {
      if (v==null) {if (!bias.delete(n)) return;}
      else {
        const rail=Object.keys(rails).find(k=>rails[k]===v);
        if (rail==null) throw Error('Missing GPIO pull reference.');
        bias.set(n,{a:n,b:Number(rail),ohm:45000});
      }
      previousDC=undefined;
      dc(t);
    }
    return {driveNet,snapshot,voltage,pull,refreshSupply};
  }
  function transmit(cycle,byte) {
    if (byte===10) {
      serial.push({ms:cycle*1000/image.clockHz,text:buffer});
      if (serial.length>100) serial.shift();
      buffer='';
    } else if (byte!==13 && buffer.length<2048) buffer+=String.fromCharCode(byte);
  }
  const cpu = image && processor(image,()=>false,transmit,write);
  function trigger(value) {
    if (drive==null || ![true,false,null].includes(value)) return;
    if (actions.length<4096) actions.push({ms:now,value});
    else complete = false;
    level=value;
    dc(now);
  }
  function advance(ms) {
    if (!Number.isFinite(ms) || ms<0 || ms>100) throw Error('Invalid simulation time step');
    now = Math.round((now+ms)*1e6)/1e6;
    if (cpu) cpu.advance(Math.round(now*image.clockHz/1000));
  }
  function snapshot() {
    const screens = displays.map(({id,enabled,frames,rows})=>({id,enabled,frames,rows:enabled?[...rows]:Array(8).fill(0)}));
    return {now,complete,edges:edges.slice(),voltage:{...voltage},readings,warning,level,screens,pulses,loads,serial:buffer && image?.custom?serial.concat({ms:now,text:buffer}):serial.slice()};
  }
  return {advance,trigger,snapshot,actions,refreshSupply,get now(){return now;}};
}
