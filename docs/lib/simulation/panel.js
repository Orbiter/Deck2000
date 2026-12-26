'use strict';

function DeckSimulationPanel(svg,persistence,studio=null,changeSettings=null) {
  const panel = document.getElementById('simulate');
  const controls = new Map([...panel.querySelectorAll('[id]')].map(node=>[node.id,node]));
  const el = name=>controls.get('sim-'+name);
  const fault = el('break');
  let doc, state, signature, plan, worker, sample, recording, options={}, probeId;
  let markers=[], overlays=[], meters=[], screens=[], traces=[], servos=[];
  const unknown = new Set();
  let storage, saved, saving=false, ready=false;
  let settings,inputs=[],addresses=[];
  const interfaces=DeckInterfaceView(add,shape,send);
  const power=DeckPowerPanel(el,add,shape,changeSettings);
  const mobile=DeckMobilePanel(el,add,changeSettings);
  const mechanism=DeckMechanismPanel(el,add,changeSettings);
  const shafts=DeckServoPanel(el,add,changeSettings);
  const drivetrain=DeckDCPanel(el,add,shape,changeSettings,send);
  const scene=DeckWorldPanel(el,add,shape,changeSettings,send);
  const study=DeckStudyPanel(el,add,shape,{
    change:changeSettings,settings:()=>settings,inputs:()=>DeckRecording.inputs(doc,state,plan,fault.checked),
    program:async()=>{
      const current=plan;
      await fetching;
      if (current!==plan) throw Error('Circuit changed. Start again.');
      if (!plan.controller) return;
      if (needsRuntime()) await DeckSources.runtime();
      const link=DeckSources.open(await window.vfsReady,doc.id,current);
      const path=await link.read();
      if (current!==plan || path!==assignment) throw Error('Refresh the controller program before comparing.');
      if (!path) return;
      const source=await link.source(path);
      if (source!==current.program?.source) throw Error('Assigned file changed. Refresh the program and repeat the run.');
      return current.program.custom?current.program:DeckSources.build(current.mode,path,source);
    },
    replay:async timeline=>{
      const current=plan;
      await fetching;
      if (plan===current && !worker) await start(false,timeline);
    }
  });
  const components=()=>DeckBehaviors.component(plan.mode);
  const python=()=>DeckBehaviors.python(plan.mode);
  const motion = ()=>plan.mode==='motion';
  const stride = ()=>plan.mode==='stride';
  const duo = ()=>plan.mode==='duo';
  function setDuo(leg,cycles=plan.options.cycles,scale=plan.options.scale) {
    if (changeSettings && settings?.assembly?.source==='robot-duo') {
      changeSettings({...settings,duo:{cycles,scale,...(leg?{leg}:{})}});
    } else {
      options={...plan.options,leg,cycles,scale};
      rewire();
    }
  }
  const rig=DeckLegPanel(leg=>setDuo(leg));
  const attitude=['roll','pitch','roll-rate'];
  let loading=false;
  const needsRuntime=()=>python() && typeof DeckLoadMicroPython==='undefined';
  function loadRuntime() {
    if (!needsRuntime() || loading) return;
    loading=true;
    DeckSources.runtime().then(()=>{
      loading=false;
      if (python() && !plan.problem) render();
    },error=>{
      loading=false;
      if (python() && !plan.problem) fail(error.message);
    });
  }
  const imu = ()=>plan.mode==='imu';
  const axes=['x','y','z'];
  const matrix = ()=>['matrix','chain'].includes(plan.mode);
  const format = v=>v===undefined?'Unknown':v===null?'Floating':v.toFixed(2)+' V';
  const text = (node,value)=>{ if (node.textContent!==value) node.textContent=value; };
  function add(parent,tag,style='',label) {
    const node = document.createElement(tag);
    node.className = style;
    if (label!=null) node.textContent = label;
    parent.append(node);
    return node;
  }
  function shape(parent,tag,attrs) {
    const node = document.createElementNS('http://www.w3.org/2000/svg',tag);
    for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
    parent.append(node);
    return node;
  }
  function display(parent,id,size) {
    const face = shape(parent,'svg',{viewBox:'0 0 80 80',width:size,height:size,class:'sim-matrix','aria-label':id});
    shape(face,'rect',{width:80,height:80,rx:5,fill:'#131d29'});
    const dots = Array.from({length:64},(_,i)=>shape(face,'circle',{cx:5+i%8*10,cy:5+Math.floor(i/8)*10,r:3.6}));
    return {id,node:face,dots};
  }
  function oledDisplay(parent,id) {
    const node=shape(parent,'svg',{viewBox:'0 0 128 64',width:224,height:112,class:'sim-matrix','aria-label':id});
    shape(node,'rect',{width:128,height:64,rx:2,fill:'#071828'});
    return {id,node,pixels:shape(node,'path',{stroke:'#6ae4ff','stroke-width':1})};
  }
  function clearMarkers() {
    for (const [node] of markers) { delete node.dataset.signal; delete node.dataset.probed; }
    for (const overlay of overlays) overlay.node.remove();
    markers = []; overlays = [];
  }
  function reading(net) {
    if (!sample || unknown.has(net)) return;
    if (motion()) {
      if (net===plan.routing.outputNet) return sample.out?3.3:0;
      if (net===plan.routing.inputNet) return null;
      const power=plan.routing.power;
      const i=power.owners[net]??power.main;
      const feed=sample.power?.feeds[i];
      return feed && plan.rails[net]>0?plan.rails[net]*feed.volts/power.sources[i].v:plan.rails[net]??null;
    }
    return sample.voltage[net]??null;
  }
  function level(value) {
    return value===undefined?'Unknown':value===null?'Floating':value>2.5?'High':value<.8?'Low':'Analog';
  }
  function markBoard() {
    clearMarkers();
    if (panel.hidden || plan.problem) return;
    const pins = new Map(), wires = new Map();
    const focus = plan.index.get(probeId);
    const nets = new Set([focus,...plan.traces.map(t=>t.net)]);
    for (const ref of Object.keys(plan.rails || plan.routing.rails)) nets.add(+ref);
    if (!motion()) {
      for (const p of [...plan.routing.leds,...plan.routing.resistors]) { nets.add(p.a); nets.add(p.b); }
      for (const n of Object.values(plan.routing.gpio)) nets.add(n);
      for (const line of plan.routing.bus||[]) {
        nets.add(line.upstream);
        if (line.translated!=null) nets.add(line.translated);
        if (line.downstream!=null) nets.add(line.downstream);
      }
    }
    for (const net of nets) {
      const group = plan.group(net);
      for (const id of group.pins) pins.set(id,net);
      for (const id of group.wires) wires.set(id,net);
    }
    for (const node of svg.querySelectorAll('[data-end],[data-link]')) {
      const net = pins.get(node.dataset.end) ?? wires.get(node.dataset.link);
      if (net===undefined) continue;
      if (net===focus) node.dataset.probed='true';
      markers.push([node,net]);
    }
    for (const node of svg.querySelectorAll('[data-part]')) {
      const id=node.dataset.part;
      const live=interfaces.overlay(node,id);
      if (live) overlays.push(live);
      else if (plan.routing.oled?.id===id) {
        const overlay=oledDisplay(node,id);
        for (const [k,v] of Object.entries({x:7,y:33,width:101,height:59})) overlay.node.setAttribute(k,v);
        overlays.push(overlay);
      } else if (screens.some(screen=>screen.id===id && screen.dots)) {
        const overlay=display(node,id,108);
        overlay.node.setAttribute('x',99);
        overlay.node.setAttribute('y',6);
        overlays.push(overlay);
      } else if (meters.some(m=>m.id===id && m.led)) {
        overlays.push({id,node:shape(node,'circle',{cx:20,cy:18,r:11,class:'sim-bulb'})});
      } else if (plan.routing.dc?.channels.some(c=>c.id===id)) {
        const {w,h,pins}=DeckFootprints[doc.instances.find(p=>p.id===id).definition];
        for (const c of plan.routing.dc.channels.filter(c=>c.id===id)) {
          const dual=c.def==='dual',k=c.key.endsWith('/B')?'B':'A';
          const y=dual?(pins[k+'+'][1]+pins[k+'−'][1])/2:h/2;
          const gauge=shape(node,'g',{class:'sim-gauge',transform:'translate('+(w*.66)+' '+y+')'});
          const dial=shape(gauge,'circle',{r:17,fill:'#162937',stroke:'#76d9cb','stroke-width':2});
          const spoke=shape(gauge,'path',{d:'M0 0V-14',stroke:'#ffcf24','stroke-width':4});
          const label=shape(gauge,'text',{y:32,'text-anchor':'middle',fill:'white','font-size':11,
            stroke:'#162937','stroke-width':3,'paint-order':'stroke'});
          overlays.push({id:c.key,node:gauge,dial,spoke,label});
        }
      } else if (servos.some(s=>s.id===id)) {
        const gauge=shape(node,'g',{class:'sim-gauge',transform:'translate(77 25)'});
        shape(gauge,'circle',{r:20,fill:'#17222d'});
        shape(gauge,'path',{d:'M-16 0 A16 16 0 0 1 16 0',fill:'none',stroke:'#9baebe','stroke-width':2});
        const needle=shape(gauge,'path',{d:'M0 2 V-16',stroke:'#ffcf24','stroke-width':3});
        const label=shape(gauge,'text',{y:13,'text-anchor':'middle',fill:'white','font-size':10});
        overlays.push({id,node:gauge,needle,label});
      }
    }
    refreshBoard();
  }
  function refreshBoard() {
    for (const [node,net] of markers) {
      const signal=sample?level(reading(net)):'Probe';
      if (node.dataset.signal!==signal) node.dataset.signal=signal;
    }
    for (const {id,node,dots,pixels,needle,label,spoke,dial,draw} of [...overlays,...screens]) {
      if (draw) draw(sample);
      else if (pixels) {
        const ram=sample?.oled?.on && sample.oled.ram;
        const path=[];
        if (ram) ram.forEach((v,i)=>{
          for (let b=0;b<8;b++) if (v&(1<<b)) path.push('M'+(i%128)+' '+((i>>7)*8+b+.5)+'h1');
        });
        pixels.setAttribute('d',path.join(''));
      } else if (spoke) {
        const m=sample?.drivetrain?.motors.find(c=>c.key===id);
        spoke.setAttribute('transform','rotate('+(m?.turns||0)*360+')');
        dial.setAttribute('stroke',m?.status==='Stalled'?'#ff8b67':'#76d9cb');
        text(label,m?.status==='Stalled'?'Stalled':Math.round(m?.rpm||0)+' rpm');
      } else if (needle) {
        const s=sample?.servos.find(p=>p.id===id);
        const width=sample?.released?null:s?.width;
        const angle=s?.angle??(width?(width-1500)*.36:null);
        needle.setAttribute('visibility',angle==null?'hidden':'visible');
        if (angle!=null) needle.setAttribute('transform','rotate('+angle+')');
        text(label,s?.angle==null?String(width||'—'):s.angle.toFixed(0)+'°');
      } else if (!dots) node.dataset.lit=String(!!sample?.readings?.find(v=>v.id===id)?.lit);
      else {
        const rows=sample?.screens?.find(v=>v.id===id)?.rows;
        dots.forEach((dot,i)=>{ dot.dataset.lit=String(!!(rows?.[i>>3]&(128>>(i%8)))); });
      }
    }
    for (const meter of meters) {
      const v=sample?.readings.find(v=>v.id===meter.id);
      meter.row.dataset.lit=String(!!v?.lit);
      text(meter.value,!v?'—':(meter.led?(v.lit?'On · ':'Off · '):'')+(v.ma===null?'Open':v.ma.toFixed(2)+' mA'));
    }
  }

  function probe(id) {
    if (!plan?.index?.has(id)) return false;
    probeId = id;
    el('probe').value = id;
    const n=plan.index.get(id);
    const points=plan.group(n).pins;
    text(el('path'),points.slice(0,8).join(' · ')+(points.length>8?' +'+(points.length-8):''));
    let first = plan.traces[0];
    const second = plan.traces.find(t=>t.id===id) || {id,name:id,net:n};
    if (duo()) {
      const output=Object.entries(plan.routing.gpio).find(([,net])=>net===n);
      if (output) {
        const [pin,net]=output;
        first={id:plan.controller+'/'+plan.routing.contacts[pin],net,name:'Pico GP'+pin};
      }
    } else if (stride()) {
      const output=Object.entries(plan.routing.gpio).find(([,net])=>net===n);
      const pin=output?Number(output[0]):plan.routing.openedPin||9;
      first={id:plan.controller+'/'+(pin+3),net:plan.routing.gpio[pin],name:'Nano D'+pin};
    } else if (imu()) {
      const line=plan.routing.bus.findIndex(l=>l.upstream===n);
      if (line!==-1) first=plan.traces[line];
      else if (second===first) first=plan.traces[1];
    }
    traces = [first,second];
    text(el('trace-out'),first.name);
    text(el('trace-d9'),second.name);
    markBoard();
    render();
    return true;
  }
  el('probe').onchange=()=>probe(el('probe').value);
  el('trace-out').onclick=()=>probe(traces[0].id);
  el('trace-d9').onclick=()=>probe(traces[1].id);

  function windowRange() {
    const sonar=plan.routing.sensors?.some(s=>s.kind==='sonar');
    const io=plan.routing.io;
    const span=matrix() ? .5 :io?.uart || io?.tx || io?.rx?150:plan.routing.dc && !sonar?20:sonar?600:stride() || duo() || components() && plan.routing.servos.length?40:imu()?1:4000;
    const now=imu()?(sample?.transactions.at(-1)?.end||0)/1000:sample?.now||0;
    return {span,now,begin:Math.max(0,now-span)};
  }
  function wave(net,value) {
    if (!sample || value===undefined) return '';
    const {span,now,begin}=windowRange();
    const x=t=>(260*(t-begin)/span).toFixed(2);
    const y=v=>v==null?15:25-Math.min(1,Math.max(0,v/(motion()?3.3:5)))*20;
    let previous = value, path = '', known=false;
    for (const edge of sample.edges) {
      if (motion()?net!==plan.routing.outputNet:net!==edge.net) continue;
      const v = motion() ? (edge.level?3.3:0) : edge.value;
      if (edge.ms<=begin) { previous=v; known=true; }
      else {
        if (!known && !path) previous=imu()?(plan.routing.bus.some(l=>l.upstream===net)?5:3.3):motion()?0:previous;
        path+='H'+x(edge.ms)+'V'+y(v);
      }
    }
    return 'M0 '+y(previous)+path+'H'+x(now);
  }
  const time = ms=>matrix()?Math.round(ms*1000)+' µs':(ms/1000).toFixed(3)+' s';
  function bench(disabled,replay) {
    rig.render(sample?.leg,!!worker,panel.hidden);
    const robot=plan.options.leg?.side==='robot', reference=robot && plan.options.leg.playback;
    el('push-left').disabled=el('push-right').disabled=disabled || !robot || !sample?.leg || sample.leg.held;
    el('export-trace').disabled=!sample?.trace?.length;
    if (robot) text(el('raw'),sample?.imuBytes?.length?sample.imuBytes.map(n=>n.toString(16).padStart(2,'0')).join(' ').toUpperCase():'Waiting for an IMU read');
    disabled ||= !!sample?.released && !sample.active;
    el('cycles').disabled=el('scale').disabled=!!worker || !!reference;
    el('level').disabled=disabled;
    for (const [i,name] of attitude.entries()) {
      const slider=el(name);
      slider.disabled=disabled;
      if (disabled || replay) slider.value=String(sample?.input[i]||0);
      text(el(name+'-value'),slider.value+(i===2?'°/s':'°'));
    }
    const count=sample?.calibration||0;
    el('imu-progress').value=count;
    text(el('phase'),sample?.phase || (needsRuntime()?'Loading MicroPython':'Ready'));
    text(el('pwm'),sample?.active?sample.active+(worker?' PWM on':' attached at stop'):sample?.released?sample.released+' released':'PWM off');
    text(el('samples'),count+'/100 samples · '+(sample?.feedback||0)+' updates'+
      (sample?.interval?' · '+sample.interval+' ms':''));
    const bus=plan.routing.bus;
    const address=plan.routing.address.toString(16);
    const range=sample?.rangeConnected===false || !bus.every(l=>l.range===l.upstream)?
      'disconnected':sample?.environment?.sensors[0].reading||'idle';
    text(el('devices'),'IMU 0x'+address+(bus.some(l=>!l.connected)?' open':sample?.failure.startsWith('No reply')?' NACK':sample?.identity===104?' ACK':'')+
      ' · Range 0x29 '+range);
    const [roll,pitch,rate]=sample?.observed||[0,0,0];
    el('horizon').setAttribute('transform','rotate('+(-roll)+' 32 32) translate(0 '+pitch*.8+')');
    el('attitude').hidden=!count || sample.invalid;
    text(el('attitude-value'),'Roll '+roll+'° · Pitch '+pitch+'°\nRate '+rate+'°/s');
    text(el('reason'),sample?.failure || '');
    text(el('guidance'),sample?.power?.trip?'The supply test ended the run. Outputs show the final command.':sample?.phase==='Outputs attached'?'Check the cleanup path in your program. PWM was still configured at the final simulated instant.':
      robot?(sample?.released?'All drives are off. Passive motion continues for 1.2 s.':
      reference?'Recorded commands drive the pins. The IMU is observed without correcting the gait.':
      'The controller reads the mounted sensor. Compare its apparent tilt with the actual body angles.'):
      !sample?'Run with level input. After calibration, change roll to test feedback.':
      sample.failure?sample.enabled?'The program released its outputs.':'The program stopped before PWM startup.':
      !worker && sample.phase!=='Complete'?'Stopped manually. Readings show the last simulated instant.':
      sample.phase==='Calibration'?'Stay level and still until calibration finishes.':
      sample.phase==='Released'?'PWM is off. Watch the leg move under load for 600 ms.':
      sample.phase==='Complete'?'Program complete. PWM is off.':
      sample.phase==='Centering'?'Returning all six outputs to neutral.':
      'Try ±10° roll and compare the ankle inputs. Level & still resets the sensor.');
  }
  function setupInputs() {
    const box=el('inputs');
    box.replaceChildren();
    inputs=[];
    addresses=[];
    const r=plan.routing;
    el('instruments').hidden=!(r.instruments || r.fan || r.relay || r.sts || r.connectionTest);
    text(el('instrument-title'),r.connectionTest?.title || 'Device readings');
    el('polarity').hidden=!r.relay || !changeSettings;
    el('active-low').checked=!!r.relay?.activeLow;
    el('active-low').onchange=()=>changeSettings({...settings,activeLow:el('active-low').checked});
    const pattern=el('pattern'),media=r.connectionTest?.media;
    pattern.hidden=!media;
    pattern.onclick=null;pattern.removeAttribute('tabindex');
    pattern.setAttribute('aria-label','Synthetic '+(media||'')+' pattern');
    pattern.onkeydown=null;
    if (media && media!=='CSI') {
      pattern.tabIndex=0;
      pattern.setAttribute('aria-label','Touch test. Click or move with arrow keys.');
      const touch=values=>{
        if (!el('trigger').disabled) send('trigger',{touch:values.map(x=>Math.max(0,Math.min(100,Math.round(x))))});
      };
      pattern.onclick=e=>{
        const rect=pattern.getBoundingClientRect();
        touch([(e.clientX-rect.left)*100/rect.width,(e.clientY-rect.top)*100/rect.height]);
      };
      pattern.onkeydown=e=>{
        const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
        if (!delta) return;
        e.preventDefault();
        touch((sample?.media?.touch||[50,50]).map((v,i)=>v+5*delta[i]));
      };
    }
    text(el('instrument-note'),media?(media==='CSI'?'Synthetic frames only.':'Click the pattern or use the arrow keys to test touch.') :
      r.fan?'12 V trial · average PWM voltage and relative speed. No airflow or tachometer model.':
      r.relay?'Unloaded contacts. Check the real input polarity separately.':
      r.sts?'Single virtual servo · position counts only. No torque model.':
      r.connectionTest?plan.support.accuracy:'Virtual registers · ideal test loads and bus levels.');
    box.hidden=!components();
    if (!components()) return;
    for (const {id,pin} of plan.routing.pirs) {
      const button=add(box,'button','btn','Trigger '+id+' · '+plan.routing.labels[pin]);
      button.onclick=()=>send('trigger',{id,motion:true});
      inputs.push(button);
    }
    for (const {id,address} of plan.routing.imus) {
      const group=add(box,'fieldset');
      add(group,'legend','',id+' · 0x'+address.toString(16)+' · °/s');
      const outputs=[];
      const sliders=axes.map(axis=>{
        const label=add(group,'label','',axis.toUpperCase());
        const input=add(label,'input');
        Object.assign(input,{type:'range',min:-250,max:250,value:0});
        const value=add(label,'output','','0');
        outputs.push(value);
        input.oninput=()=>{
          text(value,input.value);
          send('trigger',{id,gyro:sliders.map(s=>Number(s.value))});
        };
        inputs.push(input);
        return input;
      });
      addresses.push({address,sliders,outputs,status:add(group,'p')});
    }
    box.hidden=!inputs.length;
  }
  function instruments(disabled,replay) {
    if (!el('instruments').hidden) {
      el('active-low').disabled=!!worker;
      const readings=Object.entries(sample?.instruments||{});
      text(el('instrument-values'),readings.map(([id,value])=>id+' · '+value).join('\n') ||
        (sample?'Waiting for device activity':'Run or step to see readings'));
      const canvas=el('pattern');
      if (!canvas.hidden) {
        const c=canvas.getContext('2d'),frame=sample?.media;
        c.fillStyle='#192330';c.fillRect(0,0,320,160);
        if (frame) {
          ['#eee','#edc641','#29cdd5','#35b875','#d753b2','#eb5959','#415fc9','#202430'].forEach((color,i)=>{
            c.fillStyle=color;c.fillRect(i*40,0,40,130);
          });
          c.fillStyle='white';c.fillRect(frame.frame%320,0,2,130);
          c.font='14px monospace';c.fillText(plan.routing.connectionTest.media+' · TEST   '+frame.frame,10,150);
          if (frame.touch) {
            c.beginPath();c.arc(frame.touch[0]*3.2,frame.touch[1]*1.6,8,0,2*Math.PI);
            c.lineWidth=5;c.strokeStyle='#121923';c.stroke();c.lineWidth=2;c.strokeStyle='white';c.stroke();
          }
        }
      }
    }
    interfaces.draw(sample,disabled,replay);
    power.draw(sample,!!worker);
    mobile.draw(sample,!!worker);
    mechanism.draw(sample);
    shafts.draw(sample,probeId,!!worker);
    scene.draw(sample,!!worker,replay);
    drivetrain.draw(sample,!!worker,replay);
    for (const input of inputs) input.disabled=disabled;
    for (const {address,status,sliders,outputs} of addresses) {
      const event=sample?.transactions?.findLast(t=>t.address===address);
      text(status,event?(event.read?'Read '+event.data.length+' B':'Write')+' · '+(event.ack?'ACK':'NACK')+
        ' · '+time(event.ms):'Waiting for I²C');
      if (!sample || replay) sliders.forEach((s,i)=>{
        s.value=sample?.rates?.[address]?.[i]??0;
        text(outputs[i],String(s.value));
      });
    }
    if (duo()) bench(disabled,replay);
    if (stride() || duo() || components()) {
      for (const id of ['one','four','center-servos']) el(id).disabled=disabled;
      for (const [i,m] of servos.entries()) {
        const s=sample?.servos[i];
        m.row.setAttribute('aria-pressed',String(m.id+'/PWM'===probeId));
        const pin=s?.pin??Object.keys(plan.routing.gpio).find(k=>plan.routing.gpio[k]===plan.routing.servos[i].input);
        const width=sample?.released && s?.command==null?null:s?.width;
        const channel=plan.routing.servos[i].channel;
        const name=channel!=null?'PCA9685 CH'+channel:plan.routing.labels?.[pin] || (python()?'GP':'D')+pin;
        const target=s?.angle!=null && width?' µs · '+s.angle.toFixed(1)+'°':'';
        text(m.value,pin==null && channel==null?'Open':name+' · '+(width?Math.round(width):sample?.released?'Off':'—')+target);
        m.row.style.setProperty('--pulse',width?Math.max(0,Math.min(100,components()?(width-500)/20:(width-1250)/5))+'%':'0%');
      }
      const input=sample?.servos.find(p=>p.id+'/PWM'===probeId);
      text(el('period'),input?.period?input.count+' pulses · last interval '+Math.round(input.period)+' µs · range '+Math.round(input.min)+'–'+Math.round(input.max)+' µs':
        input?.pin===null && input.channel==null?'No controller output reaches this input.':'Select a servo to inspect its pulse timing.');
    } else if (imu()) {
      el('still').disabled=disabled || !!sample?.halted;
      for (const [i,name] of axes.entries()) {
        const slider=el(name);
        slider.disabled=el('still').disabled;
        if (!sample || replay || disabled) slider.value=String(sample?.gyro[i]||0);
        text(el('rate-'+name),slider.value);
      }
      const t=sample?.transactions.at(-1);
      const rates=sample?.serial.at(-1)?.text;
      text(el('rates'),sample?.reads && /^-?[\d.]+\s+-?[\d.]+\s+-?[\d.]+$/.test(rates)?rates:'—');
      const hex=n=>n.toString(16).padStart(2,'0').toUpperCase();
      text(el('reads'),(sample?.reads||0)+' reads');
      text(el('bus'),t?'0x'+hex(t.address)+(t.ack?' ACK':' NACK')+(t.restart?' · repeated START':'')+
        (t.ack && t.register!=null?' · '+(t.read?'Read':'Write')+' 0x'+hex(t.register):''):'Sensor at 0x'+hex(plan.routing.address));
      text(el('packet'),!t?'Run to inspect the last transfer.':t.ack?
        t.bytes.map(hex).join(' ')+(t.read && sample.sampled>=0?' · sampled at '+(sample.sampled/1000).toFixed(3)+' ms':''):
        'No reply · '+(plan.routing.bus.filter(l=>!l.connected).map(l=>l.name+' open or crossed').join(', ')||
          'sensor at 0x'+hex(plan.routing.address)));
    }
  }
  function render() {
    const active=!!worker, paused=active && sample?.paused, playing=active && !paused;
    const replay=active && sample?.replaying;
    const floating=motion() && plan.routing.inputNet!==plan.routing.outputNet;
    text(el('state'),sample?.power?.trip?'Power stop':paused?'Paused':replay?'Replaying':active?'Running':sample?'Stopped':'Idle');
    text(el('clock'),time(sample?.now||0));
    text(el('run'),playing?'Pause':paused?'Resume':'Run');
    el('run').disabled=needsRuntime();
    el('step').disabled=!!playing || needsRuntime();
    el('stop').disabled=!active;
    el('reset').disabled=!active && !sample;
    el('trigger').disabled=!active || !!replay || !sample;
    instruments(el('trigger').disabled,replay);
    study.draw(active,recording);
    el('replay').disabled=active || !recording;
    el('save').disabled=!ready || saving || active || !recording;
    el('restore').disabled=active || saving || needsRuntime();
    text(el('trigger'),sample?.out?'Extend motion':'Trigger motion');
    for (const [id,val] of [['high',true],['low',false],['release',null]]) {
      el(id).disabled=!sample || !active || !!replay;
      el(id).setAttribute('aria-pressed',String(sample?.level===val));
    }
    for (const [i,name] of ['out','d9'].entries()) {
      const net=traces[i].net, v=reading(net);
      const label=sample ? (motion() && [plan.routing.outputNet,plan.routing.inputNet].includes(net)?level(v):format(v)) : '—';
      text(el(name),label);
      el(name).dataset.signal=el('wave-'+name).dataset.signal=sample?level(v):'Probe';
      el('wave-'+name).setAttribute('d',wave(net,v));
    }
    const {begin,span}=windowRange();
    for (const [i,name] of ['left','center','right'].entries())
      text(el(name),imu()?(begin+span*i/2).toFixed(2)+' ms':time(begin+span*i/2));
    let tip;
    if (floating) tip='D9 is floating. Only OUT is simulated. Restore the signal path to run the sketch.';
    else if (plan.routing.supply?.closed===false) tip='Drive switch open. Sensors and logic are active. Select drive-on to test motion.';
    else if (plan.routing.pip && !plan.program) tip='The example checks range before each drive interval. Try a close target, then compare the cam lift and accelerometer during a hop.';
    else if (plan.routing.pixelSweep) tip='The example changes all 64 pixels every half second. Compare peak draw and time above the test budget in Power.';
    else if (plan.routing.io?.rx) tip='The virtual transmitter sends D2A5 once at startup. Try a different word and compare the serial monitor.';
    else if (plan.routing.io?.uart?.kind==='gnss') tip='Apply a position, then wait for the next one-second fix. Compare the GGA sentence with the serial monitor.';
    else if (plan.routing.io?.tx) tip='The monitor decodes the GPIO pulses. Edit 0xD2A5 in the program to send another word.';
    else if (plan.routing.io?.uart) tip='The example sets volume at 3 s and requests track 01/001.mp3 at 3.3 s. Playback is silent.';
    else if (plan.routing.io?.lcd && plan.routing.sensors.some(d=>d.kind==='light')) tip='Change Illuminance to update the LCD. Open I²C transactions to compare sensor reads with display writes.';
    else if (plan.routing.io?.cyd) tip='This virtual companion assumes custom I²C text firmware at address 0x42.';
    else if (plan.routing.connectionTest) tip='Connection test only. Change the wiring or circuit state and run again.';
    else if (components()) tip='Probe a contact to follow its voltage. Program delays leave devices and joints running.';
    else if (motion()) tip=active?'Trigger motion after Ready. Each rising edge prints one message.':'Run the sketch, then trigger motion.';
    else if (duo()) tip='Choose a fault below and run again to test shutdown. Only the test wiring changes.';
    else if (stride()) tip='Run and send 1 or 4. Compare the pulse widths with shaft angles. Send x to center the outputs.';
    else if (imu()) tip=sample?.halted?'The sketch is waiting after a failed startup. Check the address and both bus lines.':
      'Run, change the rates and watch the serial monitor. The traces show the last millisecond of bus activity.';
    else if (matrix()) {
      tip=sample ? sample.pulses+' Nano clock pulses · '+sample.screens.map(s=>s.frames).join(' / ')+' latched words' :
        'Watch setup in slow motion. Each display receives a 16-bit word per load.';
      if (sample?.now>=.5 && sample.screens.some(s=>!s.enabled)) tip+=' · Display off. Check DIN, CLK and CS.';
    } else if (plan.mode==='blink') tip=plan.program?'Watch D9 and the LED current. Probe either side of the resistor.':'D9 switches once per second. Probe either side of the resistor.';
    else tip=plan.options.drive?'Run, then switch the test lead between 5 V, ground and disconnected.':'Probe a terminal to measure its voltage relative to the DC return.';
    if (plan.program && !floating && motion()) tip='Trigger motion to drive the sensor output high for one second.';
    if (plan.program && stride()) tip='Send 1, 4 or x to the sketch and watch pulse widths in µs.';
    if (plan.routing.serialServo && !plan.program) tip='Run and send L, C or R in the Serial monitor. Compare the command with the simulated shaft angle.';
    if (sample?.warning) tip=sample.warning;
    if (plan.issues?.length) tip+=' · Wiring checks · '+plan.issues.join(', ');
    if (sample?.complete===false) tip+=' Input limit reached. This run cannot be saved or replayed.';
    if (components() && sample?.transactions?.at(-1)?.ack===false)
      tip='No response at I²C address 0x'+sample.transactions.at(-1).address.toString(16)+'.';
    if (sample?.power?.trip) tip=sample.power.trip.message+'. Adjust the supply or load and start a new run.';
    text(el('tip'),tip);
    const input=components() && !python();
    el('serial-controls').hidden=!input;
    if (input) {
      for (const id of ['serial-input','serial-ending','serial-send']) el(id).disabled=!active || !!replay || !sample;
      text(el('serial-status'),(sample?.queued||0)+' / 64 bytes queued'+(sample?.dropped?' · '+sample.dropped+' dropped':'')+
        (replay?' · Replay':!active?' · Run to send':''));
    }
    if (!el('console').hidden) {
      const log=el('serial');
      const output=sample?.serial.map(line=>time(line.ms)+'  '+line.text).join('\n') ||
        (duo()?'duo.run('+plan.options.cycles+', '+plan.options.scale+')':floating?'Sketch suspended · D9 floating':'Waiting for serial output…');
      if (log.textContent!==output) { text(log,output); log.scrollTop=log.scrollHeight; }
    }
  }

  function sendSerial() {
    if (el('serial-send').disabled) return;
    const field=el('serial-input');
    const serial=field.value+({none:'',lf:'\n',cr:'\r',both:'\r\n'})[el('serial-ending').value];
    if (!DeckSerialInput(serial)) {
      field.setCustomValidity('Enter printable ASCII text or select a line ending.');
      field.reportValidity();
      return;
    }
    field.setCustomValidity('');
    send('trigger',{serial});
    field.value='';
    field.focus();
  }
  el('serial-send').onclick=sendSerial;
  el('serial-input').oninput=e=>e.target.setCustomValidity('');
  el('serial-input').onkeydown=e=>{
    if (e.key==='Enter' && !e.isComposing) {e.preventDefault();sendSerial();}
  };
  let epoch=0, watchdog, binding, assignment, storageId, fetching;
  function terminate() {
    epoch++;
    clearTimeout(watchdog);
    worker?.terminate();
    worker=null;
  }
  function guard() {
    clearTimeout(watchdog);
    if (worker && plan.program) watchdog=setTimeout(()=>fail('The program stopped responding. Check loops and delays.'),8000);
  }
  function useProgram(program) {
    plan.program=program;
    study.refresh?.();
    text(el('console-port'),python()?'MicroPython':program || studio?'Virtual serial':'115200 baud');
    text(el('code'),program?.source??(studio?'':DeckSimulation.program(plan.mode,plan.routing)?.source??''));
    el('console').hidden=!(program || motion() || stride() || imu() || duo() || components());
    const info=plan.support;
    if (info) {
      text(el('program-name'),program?.path||(studio?'Active editor tab':info.program)||'Unavailable');
      text(el('runtime-name'),(program || studio) && !python() && !components()?'Arduino subset · simulation bytecode':info.runtime||'Unavailable');
    }
    history();
  }
  function fileBusy(busy) {
    for (const id of ['source','copy-source','refresh']) el(id).disabled=busy;
  }
  async function refreshFiles(action,path) {
    const current=plan;
    const target=doc.id;
    fileBusy(true);
    assignment=undefined;
    text(el('file-label'),'Controller program');
    text(el('assignment'),'Reading workspace…');
    try {
      if (action==='copy') await binding.copy();
      if (action==='assign') await binding.assign(path);
      if (plan!==current) return;
      const link=DeckSources.open(await window.vfsReady,target,current);
      if (plan!==current) return;
      binding=link;
      const files=await link.files();
      if (plan!==current) return;
      const select=el('source');
      const starter=components()?'Generated':'Bundled';
      select.replaceChildren(new Option(starter+' program',''));
      text(el('copy-source'),'Copy '+starter.toLowerCase()+' program');
      for (const file of files) select.add(new Option(file,file));
      const selected=await link.read();
      if (plan!==current) return;
      if (selected && !files.includes(selected)) select.add(new Option('Missing · '+selected,selected));
      select.value=assignment=selected;
      let program;
      if (selected) {
        const source=await link.source(selected);
        program={source,path:selected,inputs:await DeckSources.revision(current.mode,selected,source)};
      }
      if (plan!==current) return;
      useProgram(program);
      render();
      text(el('file-label'),'Controller program · '+(selected?selected.split('/').at(-1):starter));
      text(el('assignment'),selected?'Run reads the saved file. Edit it in Code Studio.':'Copy the example or choose a saved '+DeckSources.extension(current.mode)+' file.');
    } catch (error) {
      if (plan!==current) return;
      if (assignment===undefined) el('source').selectedIndex=-1;
      text(el('assignment'),error.message);
      text(el('file-label'),'Controller program · Check assignment');
      el('files').open=true;
      text(el('code'),'');
      el('restore').hidden=true;
    } finally { if (plan===current) fileBusy(false); }
  }
  function files(action,path) {
    reset();
    fetching=refreshFiles(action,path);
  }
  el('source').onchange=()=>files('assign',el('source').value);
  el('refresh').onclick=()=>files();
  el('copy-source').onclick=()=>files('copy');
  if (studio) {
    el('save').hidden=el('history').hidden=true;
  }

  function reset() {
    study.cancel();
    terminate();
    sample=recording=null;
    el('problem').hidden=!plan.problem;
    text(el('problem'),plan.problem || '');
    el('test').hidden=!!plan.problem;
    if (!plan.problem) render();
    markBoard();
  }
  function inspect(circuit,selectedState,config) {
    if (doc && doc.id!==circuit.id) {options={};probeId=undefined;}
    if (JSON.stringify(settings)!==JSON.stringify(config)) {
      // Editing a target on DUO shouldn't drop the selected leg or robot.
      const sameRig=JSON.stringify(settings?.duo)===JSON.stringify(config?.duo) &&
        settings?.assembly?.model===config?.assembly?.model;
      options=sameRig && plan?.mode==='duo' && plan.options && doc?.id===circuit.id && !config?.components?
        {leg:plan.options.leg,cycles:plan.options.cycles,scale:plan.options.scale}:{};
    }
    settings=config;
    doc=circuit;
    state=selectedState;
    const next=JSON.stringify([doc,state,settings]);
    if (next!==signature) {
      signature=next;
      el('serial-input').value='';
      fault.checked=false;
      rewire();
      if (!studio && storageId!==doc.id) loadSaved();
    } else {
      markBoard();
      if (!plan.problem) render();
    }
  }
  function rewire() {
    terminate();
    sample=recording=null;
    try { plan=DeckSimulation.plan(doc,DeckCircuitCatalog,state,fault.checked,{...options,...settings}); }
    catch (error) { plan={problem:error.message}; }
    rig.configure(plan);
    mechanism.configure(doc,plan,settings);
    shafts.configure(plan,settings);
    scene.configure(plan,settings);
    drivetrain.configure(plan,settings);
    power.configure(doc,plan,settings);
    mobile.configure(plan,settings);
    study.configure(plan,doc.id);
    const info=plan.support;
    el('support').hidden=!info;
    if (info) {
      const list=el('coverage');
      list.replaceChildren();
      for (const [heading,value] of [
        ['State',info.state+' · catalog v'+info.catalog],['Connections',info.connectivity||'Unchecked'],
        ['Controller',info.controller],['GPIO · header',info.pins],
        ['Sketch API',plan.routing?.softwarePWM?'GPIO, software PWM, Serial, SoftwareSerial, Wire and Servo subsets':plan.mode==='esp32'?'GPIO, ADC1, LEDC, Serial, Serial1, Wire and ESP32Servo subsets':''],
        ['Peripherals',info.interfaces],['I²C',info.bus],['Program',info.program||'Unavailable'],['Runtime',info.runtime||'Unavailable'],
        ['Devices',info.devices.join(', ')||'None'],['Unsupported',info.missing.join(', ')],
        ['Hardware accuracy',info.accuracy]
      ]) if (value) {
        add(list,'dt','',heading);
        const item=add(list,'dd','',value);
        if (heading==='Program') controls.set('sim-program-name',item);
        if (heading==='Runtime') controls.set('sim-runtime-name',item);
      }
    }
    if (plan.problem) {
      text(el('title'),'Breadboard simulator');
      fault.checked=false;
      reset();
      return;
    }
    const titles={nano:'Nano V3 · Components',pico:'Pico 2 · Components',motion:'Nano V3 · HC-SR501',blink:'Nano V3 · Blink D9',matrix:'Nano V3 · MAX7219',chain:'Nano V3 · Two MAX7219s',
      bench:'Breadboard · DC test',stride:'STRIDE · Nano V3',imu:'Nano V3 · GY-521',duo:'DUO · Pico 2 virtual bench'};
    text(el('title'),plan.routing.connectionTest?.title||titles[plan.mode]||plan.support.controller+' · Components');
    text(el('step'),matrix()?'Step 10 µs':'Step 10 ms');
    el('console').hidden=!(motion() || stride() || imu() || duo() || components());
    text(el('console-title'),duo()?'Bench log':'Serial monitor');
    text(el('console-port'),python()?'MicroPython':'115200 baud');
    el('serial').setAttribute('aria-label',duo()?'Bench events':'Serial output');
    el('duo').hidden=!duo();
    if (duo()) {
      el('cycles').value=String(plan.options.cycles);
      el('scale').value=String(plan.options.scale);
    }
    el('trigger').hidden=!motion();
    setupInputs();
    el('stride').hidden=!plan.routing.servos?.length;
    text(el('width-range'),plan.routing.drives?'Pulse · shaft':'1250 – 1750 µs');
    el('commands').hidden=!stride();
    el('imu').hidden=!imu();
    el('servos').replaceChildren();
    servos=(plan.routing.servos||[]).map(({id})=>{
      const row=add(el('servos'),'button','sim-channel');
      add(row,'span','',id);
      row.onclick=()=>probe(id+'/PWM');
      return {id,row,value:add(row,'strong','')};
    });
    el('fault').hidden=!!plan.routing.connectionTest || plan.mode==='bench' || components();
    el('sketch').hidden=!!plan.routing.connectionTest || !!studio || plan.mode==='bench';
    el('leads').hidden=!plan.options?.drive;
    text(el('code'),DeckSimulation.program(plan.mode,plan.routing)?.source || '');
    el('failure').hidden=!plan.faults;
    el('failure').replaceChildren();
    if (plan.faults) {
      for (const [value,name] of plan.faults) el('failure').add(new Option(name,value));
      el('failure').value=plan.options.failure;
    }
    text(el('fault-label'),duo()?'Inject a DUO fault':stride()?'Disconnect a servo input':imu()?'Inject a bus fault':
      'Simulate a broken '+(motion()?'OUT':matrix()?'clock':'D9')+' lead');
    text(el('assumptions'),plan.routing.connectionTest?plan.support.accuracy+'. Simulation cannot establish hardware safety.':(plan.mode==='pi'?
      'BCM GPIO via a simulation-only MicroPython machine API. No Linux, OS drivers or native Pi timing. ':plan.routing.softwarePWM?
      'Arduino-ESP8266 3.x API subset. '+(plan.mode==='esp12e'?'Use GPIO numbers. Startup wiring checked. ':'Use GPIO numbers or D0–D2 and D5–D7. ')+
      'No CPU, Wi-Fi, flash or boot timing simulation. ':plan.mode==='esp32'?'Arduino-ESP32 API subset. Use GPIO numbers. No CPU, RTOS, onboard radio or networking simulation. ':'')
      +(plan.routing.io?'Peripheral API models. No RF propagation, audio or high-speed bus waveforms. ':'')
      +(plan.routing.mobile?.enabled?'Estimated motion. No thermal protection or self-collisions.':
      plan.routing.dc?'Ideal bridges. Estimated inertia and grip. No thermal protection.':
      components()?'Ideal bus transactions. Linked models use a fixed base, estimated inertia and gravity. No collision response.':
      motion()?'USB power and a stabilized sensor. One-second motion pulse.':
      duo()?'MicroPython API simulation. USB powers the Pico, the holder is disconnected and the separate servo supply is nominally 4.8 V. Explicit rail links and intact fuses are assumed. Chip timing and current limits are unmodeled.':
      stride()?'Arduino API model with a 20 ms frame. The gait runs on a fixed chassis. No foot contact, balance or forward motion.':
      imu()?'Arduino API model with synthetic angular rates, ideal bus levels and approximate timing.':
      matrix()?'Nominal 5 V supply and digital lines.':
      'LEDs use a 2 V forward drop and 10 Ω slope resistance. Current estimates omit pin limits.')+' Use Power to set supply feedback. Simulation cannot establish hardware safety.');
    const sockets=doc.instances.filter(DeckBoard.socket).map(p=>p.id+'/');
    const contacts=[...plan.index.keys()];
    unknown.clear();
    const supportedPins = new Set(duo()?plan.supported:['4','29','ICSP.6','27','ICSP.2',...(plan.supported || (matrix()?['6','12','13']:['12']))]);
    for (const id of contacts) {
      const [part,pin]=id.split('/');
      if (pin==='usb' || (part===plan.controller && !supportedPins.has(pin))) unknown.add(plan.index.get(id));
      if (duo() && plan.routing.bus.some(l=>l.upstream===plan.index.get(id))) unknown.add(plan.index.get(id));
    }
    for (const name of ['probe','drive','ground']) {
      if (name!=='probe' && el('leads').hidden) continue;
      const select=el(name);
      select.replaceChildren();
      for (const id of contacts) {
        const board=sockets.find(prefix=>id.startsWith(prefix));
        if (name!=='probe' && !board) continue;
        select.add(new Option(board && sockets.length===1?id.slice(board.length):id,id));
      }
      if (name!=='probe') select.value=plan.options[name];
    }
    el('displays').replaceChildren();
    el('readings').replaceChildren();
    screens=(plan.routing.panels||[]).map(p=>{
      const figure=add(el('displays'),'figure','sim-display');
      const screen=display(figure,p.id,104);
      add(figure,'figcaption','',p.id);
      return screen;
    });
    if (plan.routing.oled) {
      const figure=add(el('displays'),'figure','sim-display');
      screens.push(oledDisplay(figure,plan.routing.oled.id));
      add(figure,'figcaption','',plan.routing.oled.id+' · SSD1306 · virtual 0x3C');
    }
    interfaces.setup(el('displays'),components()?plan.routing:{});
    meters=[...(plan.routing.leds||[]),...(plan.routing.resistors||[])].map(p=>{
      const row=add(el('readings'),'div','sim-line');
      add(row,'span',p.ohm?'':'sim-led',p.id+(p.ohm?' · '+p.ohm+' Ω':''));
      return {id:p.id,led:!p.ohm,row,value:add(row,'strong','')};
    });
    const target=stride()?plan.options.failure+'/PWM':plan.routing.drives?plan.routing.drives[0].id+'/PWM':plan.traces[1]?.id || plan.options?.ground || plan.traces[0].id;
    probe(plan.index.has(probeId)?probeId:target);
    reset();
    el('files').hidden=!!studio || !plan.controller;
    if (!el('files').hidden) files();
    else if (studio) useProgram();
    else history();
    loadRuntime();
  }
  function fail(message) {
    reset();
    text(el('problem'),message);
    el('problem').hidden=false;
    render();
    studio?.error(message);
  }
  async function start(step=false,replay=null,expected=plan.program?.inputs) {
    reset();
    if (plan.problem) return;
    let url;
    const run=epoch;
    try {
      let program;
      if (studio) program=await studio.build();
      else if (plan.controller) {
        await fetching;
        if (epoch!==run) return;
        const link=DeckSources.open(await window.vfsReady,doc.id,plan);
        const path=await link.read();
        if (epoch!==run) return;
        if (path!==assignment) throw Error('Program assignment changed. Refresh files before running.');
        if (path) {
          text(el('code'),'');
          const source=await link.source(path);
          if (epoch!==run) return;
          text(el('code'),source);
          program=await DeckSources.build(plan.mode,path,source);
        }
      }
      if (epoch!==run) return;
      if (replay && expected!==program?.inputs) throw Error('The program changed. Start a new run.');
      useProgram(program);
      url=URL.createObjectURL(new Blob([DeckSimulation.workerSource(plan.mode,!!program)],{type:'text/javascript'}));
      const instance=worker=new Worker(url);
      instance.onmessage=({data})=>{
        if (worker!==instance) return;
        if (data.error) return fail(data.error);
        clearTimeout(watchdog);
        if (!data.done && !data.paused) guard();
        const changed=!sample || sample.out!==data.out || sample.edges.length!==data.edges.length ||
          sample.edges.at(-1)?.ms!==data.edges.at(-1)?.ms || matrix();
        sample=data;
        if (data.done) {
          terminate();
          if (data.complete) recording={actions:data.actions,now:data.now};
        }
        render();
        // Display writes can complete without a change on the DC nets.
        // Render the TFT canvas before transferring it to the board.
        if (changed || plan.routing.drives || plan.routing.dc || plan.routing.io || plan.routing.oled) refreshBoard();
        if (!data.done) send('displayed');
      };
      instance.onerror=e=>{
        if (worker===instance) fail(e.message || 'This browser could not start the local simulation worker.');
      };
      instance.postMessage({type:'start',routing:plan.routing,step,replay,program});
      guard();
      render();
    } catch (error) { if (epoch===run) fail(error.message); }
    finally { if (url) URL.revokeObjectURL(url); }
  }
  function send(type,value) {
    if (type==='step' || type==='resume') guard();
    worker?.postMessage({type,value});
  }
  el('push-left').onclick=()=>send('trigger',-1);
  el('push-right').onclick=()=>send('trigger',1);
  el('export-trace').onclick=()=>{
    if (!sample?.trace?.length) return;
    const data={version:1,inputs:DeckRecording.inputs(doc,state,plan,fault.checked),
      now:sample.now,failure:sample.failure,actions:sample.actions,rows:sample.trace};
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
    link.download='duo-robot-trace.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),1000);
  };
  el('run').onclick=()=>worker ? send(sample?.paused?'resume':'pause') : start();
  el('stop').onclick=()=>{
    send('stop');
    if (plan.program) {
      clearTimeout(watchdog);
      watchdog=setTimeout(()=>fail('Stopped an unresponsive program.'),500);
    }
  };
  el('step').onclick=()=>worker ? send('step') : start(true);
  el('trigger').onclick=()=>send('trigger');
  el('replay').onclick=()=>start(false,recording);
  el('reset').onclick=reset;
  fault.onchange=()=>{
    if (stride()) probeId=el('failure').value+'/PWM';
    rewire();
  };
  el('failure').onchange=()=>{
    options={...plan.options,failure:el('failure').value};
    fault.checked=true;
    fault.onchange();
  };
  el('cycles').onchange=el('scale').onchange=()=>{
    setDuo(plan.options.leg,Number(el('cycles').value),Number(el('scale').value));
  };
  function updateAttitude() {
    const values=attitude.map(name=>Number(el(name).value));
    for (const [i,name] of attitude.entries()) text(el(name+'-value'),values[i]+(i===2?'°/s':'°'));
    send('trigger',values);
  }
  for (const name of attitude) el(name).oninput=updateAttitude;
  el('level').onclick=()=>{
    for (const name of attitude) el(name).value='0';
    updateAttitude();
  };
  for (const [id,value] of [['one','1'],['four','4'],['center-servos','x']])
    el(id).onclick=()=>send('trigger',value);
  for (const name of axes) el(name).oninput=()=>{
    text(el('rate-'+name),el(name).value);
    send('trigger',axes.map(axis=>Number(el(axis).value)));
  };
  el('still').onclick=()=>{
    for (const name of axes) el(name).value='0';
    el('x').oninput();
  };
  for (const [id,v] of [['high',true],['low',false],['release',null]]) el(id).onclick=()=>send('trigger',v);
  el('drive').onchange=el('ground').onchange=()=>{
    options={drive:el('drive').value,ground:el('ground').value};
    probeId=options.ground;
    rewire();
  };
  function sameMechanics(snapshot) {
    const o=snapshot.options;
    return JSON.stringify(o?.assembly)===JSON.stringify(settings?.assembly) &&
      o?.activeLow===plan.options?.activeLow &&
      o?.inertiaRevision===plan.options?.inertiaRevision &&
      (o?.powerVersion===undefined || o.powerVersion===plan.options?.powerVersion) &&
      JSON.stringify(o?.power)===JSON.stringify(plan.options?.power) &&
      o?.mobileVersion===plan.options?.mobileVersion &&
      JSON.stringify(o?.mobile)===JSON.stringify(plan.options?.mobile) &&
      JSON.stringify(o?.tuning)===JSON.stringify(plan.options?.tuning) &&
      o?.dcVersion===plan.options?.dcVersion && o?.stopAtRange===plan.options?.stopAtRange &&
      JSON.stringify(o?.drivetrain)===JSON.stringify(plan.options?.drivetrain) &&
      o?.worldVersion===plan.options?.worldVersion &&
      JSON.stringify(o?.terrain)===JSON.stringify(plan.options?.terrain) &&
      JSON.stringify(o?.environment)===JSON.stringify(plan.options?.environment) &&
      JSON.stringify(o?.followers)===JSON.stringify(plan.options?.followers) &&
      o?.guard===plan.options?.guard && o?.obstacle===plan.options?.obstacle &&
      o?.serialServo===plan.options?.serialServo &&
      (snapshot.mode==='duo' && o?.leg || o?.driveVersion===plan.options?.driveVersion &&
        JSON.stringify(o?.drives)===JSON.stringify(plan.options?.drives));
  }
  function history() {
    if (!ready || storageId!==doc.id || plan.problem) return;
    const matches=saved && JSON.stringify(saved.snapshot.circuit)===JSON.stringify(doc) && saved.snapshot.state===state &&
      saved.snapshot.behaviorVersion===1 && saved.snapshot.mode===plan.mode &&
      sameMechanics(saved.snapshot) && saved.snapshot.program?.revision===(plan.program||DeckSimulation.program(plan.mode,plan.routing))?.inputs;
    el('restore').hidden=!matches;
    text(el('saved'),!saved?'':matches?'Saved '+new Date(saved.saved).toLocaleString():'Saved run uses different wiring, settings or program.');
  }
  async function loadSaved() {
    const id=storageId=doc.id;
    ready=false;
    try {
      const store=DeckRecording.open(await window.vfsReady,id);
      const project=await store.read();
      if (id!==storageId) return;
      storage=store;
      saved=project;
      ready=true;
      history();
      if (!plan.problem) render();
    } catch (error) { text(el('saved'),error.message); }
  }
  el('save').onclick=async()=>{
    if (!recording || saving) return;
    const snapshot=DeckRecording.inputs(doc,state,plan,fault.checked), run=recording;
    saving=true;
    render();
    try {
      if (!await persistence.flush()) throw Error('Save the circuit first.');
      saved=await storage.save(snapshot,run);
      history();
    } catch (e) {
      text(el('saved'),['EEXIST','ESTALE'].includes(e.code)?'Saved run changed elsewhere. Reload before replacing it.':e.message);
    } finally { saving=false; if (!plan.problem) render(); }
  };
  el('restore').onclick=async()=>{
    if (!sameMechanics(saved.snapshot)) {
      text(el('saved'),'The model or simulation settings changed.');
      return;
    }
    options=components()?{}:saved.snapshot.options;
    fault.checked=saved.snapshot.fault;
    if (stride() && fault.checked) probeId=options.failure+'/PWM';
    rewire();
    const current=plan;
    if (plan.controller) await fetching;
    if (current!==plan) return;
    // A recording from before the meter has no power inputs. Rebuild the
    // display from defaults without altering the file or overriding settings.
    const expected=saved.snapshot;
    const comparison=expected.options?.powerVersion===undefined?
      {...expected,options:{...expected.options,powerVersion:1}}:expected;
    if (!plan.problem && JSON.stringify(DeckRecording.inputs(doc,state,plan,fault.checked))===JSON.stringify(comparison))
      start(false,saved.run);
    else text(el('saved'),'The stored test conditions no longer match.');
  };
  function pause() {
    if (worker) send('pause');
    else epoch++; // A late compile must not start a hidden simulation.
  }
  function hide() { study.cancel(); rig.hide(); clearMarkers(); pause(); }
  window.addEventListener('pagehide',()=>{study.cancel();terminate();});
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) pause(); });
  function invalidate() {
    if (!plan) return;
    if (!worker && !sample && !plan.program && el('problem').hidden) {epoch++;return;}
    reset();
    if (!plan.problem) useProgram();
  }
  return {inspect,hide,probe,invalidate,run:()=>start()};
}
