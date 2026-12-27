'use strict';

// Instruments consume resolved contact IDs and recorded virtual time. A net
// number is meaningful only within one plan, never across circuit revisions.
const DeckLab=(()=>{
  const finite=Number.isFinite;
  const bit=(v,threshold)=>finite(v)?Number(v>=threshold):null;
  const number=v=>finite(v)?+v.toPrecision(10):null;
  function difference(a,b) { return finite(a) && finite(b)?a-b:null; }

  // The virtual source defaults to A1 and A6. Seat both 1 kΩ resistors
  // on the board, sharing the strip at column 5. E9 returns to E6.
  function divider(board,library,placement) {
    const data=placement.prepare(board.create(library));
    for (const socket of ['B1','D5']) {
      const id=placement.add(data,'resistor');
      data.circuit.instances.find(p=>p.id===id).parameters={resistanceOhm:1000};
      placement.mount(data,id,'breadboard',socket);
    }
    placement.connect(data,['breadboard','E9'],['breadboard','E6'],{color:board.colors[5]});
    return data;
  }

  // A1 → R → A5 → C → A6. The Nano variant replaces the virtual
  // clips with D9 and ground, and reads the center strip on A0.
  function transient(board,library,placement,kind) {
    const data=placement.prepare(board.create(library));
    const coil=kind==='rlc';
    function insert(definition,socket,parameters) {
      const id=placement.add(data,definition);
      data.circuit.instances.find(p=>p.id===id).parameters=parameters;
      placement.mount(data,id,'breadboard',socket);
      return id;
    }
    const id=insert('resistor','B1',{resistanceOhm:coil?30:1000});
    insert('capacitor','D5',{capacitanceF:.0001});
    if (kind==='nano-rc') {
      const nano=placement.add(data,'electronics_arduino_nano_v3'),usb=placement.add(data,'usb');
      for (const [pin,socket,color] of [['12','A1',0],['19','A5',2],['4','A6',5],['usb',null,4]]) {
        placement.connect(data,[nano,pin],socket?['breadboard',socket]:[usb,'usb'],{color:board.colors[color]});
      }
    }
    const electrical={...DeckElectrical.defaults};
    if (coil) Object.assign(electrical,{stepUs:50,windings:[{id,mH:1000}]});
    data.layout.simulation={electrical};
    return data;
  }

  // Test a separate passive copy at 1 V using the same DC solver as Run.
  // Never inject a current into an operating circuit or treat an LED as Ω.
  function resistance(plan,a,b,network) {
    const r=plan.routing;
    if (plan.mode!=='bench' || r.drive==null || r.leds.length || a==null || b==null) return null;
    if (r.capacitors?.length || r.electrical?.windings.length) return null;
    if (a===b) return 0;
    const visited=new Set([a]);
    for (const n of visited) for (const p of r.resistors) {
      if (p.a===n) visited.add(p.b);
      if (p.b===n) visited.add(p.a);
    }
    if (!visited.has(b)) return Infinity;
    const test=network({mode:'bench',rails:{[a]:1,[b]:0},gpio:{},leds:[],resistors:r.resistors,panels:[]});
    const {voltage}=test.snapshot();
    let amps=0;
    for (const p of r.resistors) {
      if (p.a===a) amps+=(1-voltage[p.b])/p.ohm;
      if (p.b===a) amps+=(1-voltage[p.a])/p.ohm;
    }
    return amps>0?1/amps:null;
  }

  // A square burst is an ordinary, reproducible sequence of lead changes.
  // The replay scheduler runs every input even within one display interval.
  function burst(plan,high,low,cycles) {
    if (plan.mode!=='bench' || plan.routing.drive==null || plan.routing.drive===plan.routing.ground)
      throw Error('Choose separate virtual drive and return clips on a passive breadboard.');
    const now=(high+low)*cycles;
    if (![high,low,cycles].every(n=>Number.isInteger(n) && n>=1) || cycles>1000 || now>60000)
      throw Error('Use whole milliseconds, 1–1,000 cycles and a total duration up to 60 seconds.');
    const actions=[];
    for (let ms=0;ms<now;ms+=high+low) actions.push({ms,value:true},{ms:ms+high,value:false});
    actions.push({ms:now,value:null});
    return {now,actions};
  }

  // The worker retains a rolling edge list. Never extend the first captured
  // level backwards through a missing interval. Finite, floating and unknown
  // are distinct, including on the two sides of an open circuit.
  function trace(plan,frame,id,reading) {
    if (!id || !plan.index.has(id)) return [];
    const net=plan.resolved.net(id),volts=reading(net);
    if (volts===undefined) return [];
    const motion=plan.mode==='motion';
    const edges=[];
    for (const e of frame.edges) {
      if (e.ms>frame.now || (motion?net!==plan.routing.outputNet:e.net!==net)) continue;
      edges.push([e.ms,motion?(e.level?3.3:0):e.value]);
    }
    if (motion && net===plan.routing.outputNet && frame.edges.length<256)
      edges.unshift([0,0]);
    if (!edges.length) {
      // Supply feedback in the PIR test is only observed at display time.
      const sampled=motion && plan.rails[net]>0 && frame.power?.feeds.some(s=>s.feedback);
      edges.push([sampled?frame.now:frame.edges[0]?.ms??0,volts]);
    }
    return edges;
  }
  function at(points,ms) {
    let a=0,b=points.length;
    while (a<b) {
      const i=(a+b)>>1;
      if (points[i][0]<=ms) a=i+1;
      else b=i;
    }
    return a?points[a-1][1]:undefined;
  }
  function clip(points,start,end) {
    const out=points.filter(p=>p[0]>=start && p[0]<=end);
    if (!out.length || out[0][0]>start) out.unshift([start,at(points,start)]);
    return out;
  }
  function digital(points,threshold) {
    const out=[];
    for (const [ms,v] of points) {
      const value=bit(v,threshold);
      if (value!==out.at(-1)?.[1]) out.push([ms,value]);
    }
    return out;
  }
  function windowFor(points,now,span,threshold,trigger) {
    let end=now,hit;
    if (trigger!=='free') {
      const target=trigger==='rising'?1:0;
      const changes=digital(points,threshold);
      for (let i=changes.length-1;i>0;i--) {
        const [ms,v]=changes[i];
        if (v===target && changes[i-1][1]===1-v && ms+.8*span<=now && ms>=.2*span) {
          hit=ms;end=ms+.8*span;break;
        }
      }
    }
    return {start:Math.max(0,end-span),end,hit};
  }
  function statistics(points,end,threshold) {
    let duration=0,area=0,square=0,min=Infinity,max=-Infinity;
    for (let i=0;i<points.length;i++) {
      const [ms,v]=points[i],dt=(points[i+1]?.[0]??end)-ms;
      if (!finite(v) || dt<=0) continue;
      min=Math.min(min,v);max=Math.max(max,v);
      duration+=dt;area+=v*dt;square+=v*v*dt;
    }
    // Only whole low → high → low → high cycles establish a period.
    // The width and period must come from the same uninterrupted cycle.
    let rise,fall,period,width,high,cycles=0;
    const levels=digital(points,threshold);
    for (let i=1;i<levels.length;i++) {
      const [ms,value]=levels[i];
      if (value==null) {rise=fall=undefined;continue;}
      if (levels[i-1][1]===0 && value===1) {
        if (rise!=null && fall>rise && ms>fall) {
          period=ms-rise;high=fall-rise;cycles++;
        }
        rise=ms;fall=undefined;
      } else if (rise!=null && value===0 && ms>rise) {
        fall=ms;width=ms-rise;
      }
    }
    return {duration,min:number(min),max:number(max),average:number(area/duration),
      rms:number(Math.sqrt(square/duration)),cycles,width:number(width),period:number(period),
      hz:number(1000/period),duty:number(100*high/period)};
  }

  // Decode 8N1 by sampling the centers of the data and stop bits. An
  // incomplete last byte is pending. A gap is never a mark or a space.
  function uart(points,end,threshold,baud) {
    const levels=digital(points,threshold),dt=1000/baud,rows=[];
    let next=0;
    for (let i=1;i<levels.length;i++) {
      const [ms,v]=levels[i];
      if (v!==0 || levels[i-1][1]!==1 || ms<next || ms+9.5*dt>end) continue;
      if (at(levels,ms+.5*dt)!==0) continue;
      let byte=0,valid=true;
      // Even if the line recovered before a sample, a missing interval
      // could have hidden another start bit.
      for (let k=i+1;k<levels.length && levels[k][0]<=ms+9.5*dt;k++)
        if (levels[k][1]==null) valid=false;
      for (let j=0;j<8;j++) {
        const b=at(levels,ms+(1.5+j)*dt);
        if (b==null) valid=false;
        else byte+=b<<j;
      }
      const stop=at(levels,ms+9.5*dt);
      const status=!valid || stop==null?'Gap':stop?'OK':'Framing error';
      rows.push({ms,bytes:status==='OK'?[byte]:[],status});
      next=ms+9.5*dt;
    }
    return rows;
  }

  // Decode MOSI in acquisition order. Ignore a partial selection at the
  // left edge until CS first goes low. No bits are inferred from display RAM.
  function spi(data,clock,select,threshold,mode) {
    const clk=digital(clock,threshold),cs=digital(select,threshold);
    const edge=mode===0 || mode===3?1:0;
    let last,active=-1,word=0,count=0,valid=true,knownSince=clk[0]?.[0];
    const rows=[];
    for (let i=1;i<clk.length;i++) {
      const [ms,v]=clk[i];
      // A missing clock can lose byte alignment. Only a fresh selection
      // reestablishes it. Missing data alone leaves the bit count intact.
      if (clk[i-1][1]==null) knownSince=ms;
      if (v!==edge || clk[i-1][1]!==1-edge) continue;
      while (active+1<cs.length && cs[active+1][0]<=ms) active++;
      if (active<1 || cs[active][0]<knownSince || cs[active][1]!==0 || cs[active-1][1]!==1) continue;
      if (last!==active) {last=active;count=word=0;valid=true;}
      const b=bit(at(data,ms),threshold);
      if (b==null) valid=false;
      word=(word<<1)|(b??0);
      if (++count===8) {
        rows.push({ms,bytes:valid?[word]:[],status:valid?'OK':'Gap'});
        count=word=0;valid=true;
      }
    }
    return rows;
  }
  function i2c(frame) {
    return (frame.transactions||[]).map(t=>({
      ms:t.ms??t.end/1000,address:t.address,register:t.register,
      direction:t.read?'Read':'Write',status:t.ack?'ACK':'NACK',
      bytes:t.ack?(t.read?t.data??t.bytes:t.bytes):[],device:t.id
    })).filter(t=>t.ms<=frame.now);
  }
  // Serialize numeric observations and safe headers. Labels can contain
  // user-controlled text. Spreadsheet formulas are never executable data.
  function csv(rows) {
    const field=v=>{
      if (typeof v==='number') return number(v)??'';
      if (v==null) return '';
      const s=String(v);
      return '"'+(/^[\s]*[=+@-]/.test(s)?"'":'')+s.replaceAll('"','""')+'"';
    };
    return rows.map(row=>row.map(field).join(',')).join('\r\n')+'\r\n';
  }
  function sampleRows(series,end) {
    const times=new Set([end]);
    for (const points of series) for (const [ms] of points) times.add(ms);
    return [...times].sort((a,b)=>a-b).map(ms=>[ms,...series.map(p=>at(p,ms))]);
  }
  return {divider,transient,difference,resistance,burst,trace,at,clip,digital,windowFor,statistics,uart,spi,i2c,csv,sampleRows};
})();
if (typeof module!=='undefined') module.exports=DeckLab;
