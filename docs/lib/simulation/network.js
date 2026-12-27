'use strict';

// Self-contained to run identically in a local worker and the offline checks.
function DeckNetwork(spec,image,processor,meter) {
  // Never write a live value back into a reusable plan. The transient
  // solver and the DC solver must share the same run-local branches.
  const controls=spec.controls||[],operating=controls.map(c=>c.initial),adc={};
  if (controls.length) spec={...spec,resistors:spec.resistors.map(b=>b.track?{...b}:b)};
  const {mode,rails,drive,resistors,leds,gpio,panels,pulls} = spec;
  const bias=new Map();
  const driven={}, actions=[], edges=[], outputs={}, voltage={...rails};
  let now=0, complete=true, level=true, readings=[], warning='', pulses=0, loads=0;
  let ratingWarning='';
  let previousDC;
  const matrix = panels.length>0;
  const dynamic=spec.electrical?DeckTransient(spec,solve,publish):null;
  const displays = panels.map(p=>({...p,word:0,known:0,enabled:false,rows:Array(8).fill(0),frames:0}));
  function operate(id,kind,value,t) {
    const index=controls.findIndex(c=>c.id===id && c.kind===kind);
    if (index<0 || !kind) throw Error('Invalid operating input.');
    dynamic?.advance(t);
    if (kind==='wiperPercent') DeckSetTrack(resistors,controls[index],value);
    operating[index]=value;
    previousDC=undefined;
    dc(t);
  }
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
    function expand(island) {
      let before;
      do {
        before=connected.size;
        for (const {a,b,ohm} of branches) {
          if (ohm===Infinity) continue;
          if (connected.has(a)===connected.has(b)) continue;
          const n=connected.has(a)?b:a;
          connected.add(n);
          if (island!=null) islands.set(n,island);
        }
      } while (connected.size!==before);
    }
    const islands=dynamic?new Map():null;
    expand();
    // A disconnected RC loop still has a differential voltage and energy.
    // Give each island a private reference for the solve, then remove it
    // from all externally observable absolute voltages.
    let grounded;
    const anchors=[];
    if (dynamic) {
      grounded=new Set(connected);
      fixed={...fixed};
      for (const p of [...branches,...leds]) for (const n of [p.a,p.b]) {
        if (connected.has(n)) continue;
        anchors.push(n);
        fixed[n]=0;
        connected.add(n);
        islands.set(n,n);
        expand(n);
      }
    }
    const unknown = [...connected].filter(n=>!(n in fixed));
    const ids = new Map(unknown.map((n,i)=>[n,i]));
    const count = ids.size;
    const rows = unknown.map(()=>new Float64Array(count+1));
    function add(a,b,g,drop,amp) {
      const row = rows[ids.get(a)];
      if (!row) return;
      row[ids.get(a)] += g;
      row[count] += g*drop-amp;
      if (b in fixed) row[count] += g*fixed[b];
      else row[ids.get(b)] -= g;
    }
    for (const {a,b,ohm,drop=0,amp=0} of branches) {
      if (a===b) continue;
      add(a,b,1/ohm,drop,amp);
      add(b,a,1/ohm,-drop,-amp);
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
    if (dynamic) {
      for (const n of anchors) {
        let residual=0;
        for (const p of branches) if (p.a===n || p.b===n) {
          const i=(volts[p.a]-volts[p.b]-(p.drop||0))/p.ohm+(p.amp||0);
          residual+=i*((p.a===n)-(p.b===n));
        }
        if (Math.abs(residual)>1e-7)
          throw Error('Open winding under load. Provide a modeled discharge path before disconnecting.');
      }
      return {relative:volts,islands,volts:anchors.length?Object.fromEntries([...grounded].map(n=>[n,volts[n]])):volts};
    }
    return volts;
  }
  function solve(fixed,branches=bias.size?resistors.concat([...bias.values()]):resistors) {
    let conducting = leds.map(()=>false);
    for (let pass=0;pass<32;pass++) {
      const diodes = leds.map((p,i)=>({
        ...p,ohm:conducting[i]?10:1e10,drop:conducting[i]?2:0
      }));
      const volts = linear(fixed,branches.concat(diodes));
      const nodes=dynamic?volts.relative:volts;
      const next = leds.map(({a,b})=>nodes[a]-nodes[b]>2+1e-8);
      if (next.some((value,i)=>value!==conducting[i])) { conducting=next; continue; }
      if (conducting.every(Boolean)) return volts;
      return linear(fixed,branches.concat(diodes.filter((_,i)=>conducting[i])));
    }
    throw Error('No stable DC solution for this LED network.');
  }
  function dc(t) {
    const fixed = {...rails,...driven};
    for (const [i,c] of controls.entries()) if (c.kind==='closed' && operating[i]) fixed[c.net]=0;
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
    if (dynamic) return dynamic.connect(t,fixed,bias.values());
    publish(t,fixed,solve(fixed),bias.size?resistors.concat([...bias.values()]):resistors);
  }
  function publish(t,fixed,values,paths,measured,note) {
    meter?.dc(t,fixed,values,paths,leds);
    if (mode==='esp32' || mode==='pi' || spec.softwarePWM || (dynamic && spec.logic)) for (const [pin,n] of Object.entries(gpio)) {
      if (values[n]>spec.logic+1e-6 || values[n]<-1e-6)
        throw Error('GPIO'+pin+' is outside the simulated 0–'+spec.logic+' V range. Check supplies and level conversion.');
    }
    for (const n of new Set([...Object.keys(voltage),...Object.keys(values)]))
      if (+n!==spec.leadSource) record(+n,values[n]??null,t);
    if (measured) {readings=measured;warning=note;return;}
    warning = '';
    readings = [...leds,...resistors].map(({id,a,b,ohm,watts})=>{
      const delta = values[a]-values[b];
      const ma = !Number.isFinite(delta) ? null : ohm ? 1000*delta/ohm : 100*Math.max(0,delta-2);
      if (watts && ma*ma*ohm>watts*1e6) ratingWarning=id+' exceeded its '+watts+' W rating.';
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
    return {driveNet,snapshot,voltage,pull,operate,adc,refreshSupply,advanceTo:dynamic?.advance};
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
    if (controls.length && value && typeof value==='object') {
      const kind=DeckOperatingInput(value);
      operate(value.id,kind,value[kind],now);
    } else {
      if (drive==null || ![true,false,null].includes(value)) return;
      level=value;
      dc(now);
    }
    if (actions.length<4096) actions.push({ms:now,value});
    else complete = false;
  }
  function advance(ms) {
    if (!Number.isFinite(ms) || ms<0 || ms>100) throw Error('Invalid simulation time step');
    now = Math.round((now+ms)*1e6)/1e6;
    if (cpu) {
      try {cpu.advance(Math.round(now*image.clockHz/1000));}
      catch (error) {
        if (image.debugSession) now=cpu.us/1000;
        throw error;
      }
      if (image.debugSession?.paused) now=cpu.us/1000;
    }
    dynamic?.advance(now,!!image?.debugSession);
  }
  function snapshot() {
    const screens = displays.map(({id,enabled,frames,rows})=>({id,enabled,frames,rows:enabled?[...rows]:Array(8).fill(0)}));
    const branches=controls.length?readings.map((row,i)=>{
      const b=resistors[i-leds.length];
      return b?.track?{...row,ohm:b.ohm}:row;
    }):readings;
    return {...controls.length?{operating:operating.slice(),adc:{...adc}}:{},
      ...dynamic?{electrical:dynamic.snapshot()}:{},now,complete,edges:edges.slice(),voltage:{...voltage},readings:branches,warning:ratingWarning||warning,level,screens,pulses,loads,serial:buffer && image?.custom?serial.concat({ms:now,text:buffer}):serial.slice()};
  }
  return {advance,trigger,snapshot,actions,refreshSupply,get now(){return now;}};
}
