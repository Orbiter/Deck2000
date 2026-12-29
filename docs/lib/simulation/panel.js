'use strict';

function DeckSimulationPanel(canvas,saveCircuit,studio=null,changeSettings=null,workspace=null,{observe,beforeStart,trial,showProgram,showDebug}={}) {
  const {svg}=canvas;
  const lifetime=new AbortController(),{signal}=lifetime;
  const listen=(target,type,fn)=>target?.addEventListener(type,fn,{signal});
  const {level,voltage}=DeckBoardContacts;
  const experiment=DeckExperiment;
  // Any workspace can review a captured frame. The worker always owns the
  // live clock. Reviewing never sends a command or appends a sample.
  let latest;
  const reviewing=()=>!!workspace && sample!==latest;
  // The transport remains mounted outside the optional instrument panel.
  const controls=new Map(['simulate','sim-transport','wb-model','wb-mechanics','wb-world'].flatMap(id=>
    [...document.getElementById(id).querySelectorAll('[id]')].map(node=>[node.id,node])));
  const el = name=>controls.get('sim-'+name);
  const fault = el('break');
  const runs=DeckSimulationSync.scope(),projects=DeckSimulationSync.scope();
  const sync=DeckSimulationSync.create({canvas,configure,relabel,repaint,suspend,invalidate,release});
  let doc,base,plan,worker,sample,snapshot,recording,options={},probeId;
  let starting=false,launchEnabled=true;
  let overlays=[], meters=[], screens=[], traces=[], servos=[];
  const unknown = new Set();
  let storage, saved, saving=false, ready=false;
  let settings,inputs=[],addresses=[];
  const interfaces=DeckInterfaceView(add,shape,send);
  const power=DeckPowerPanel(el,add,shape,changeSettings);
  const mobile=DeckMobilePanel(el,add,changeSettings);
  const temporary=!!studio || !!trial;
  // A model trial can apply a temporary load to its own snapshot without
  // gaining access to model replacement or the personal model store.
  const mechanism=DeckMechanismPanel(el,add,temporary?null:changeSettings,workspace?.selection,signal,
    workspace?.selection?.surface?changeSettings:undefined);
  const shafts=DeckServoPanel(el,add,changeSettings);
  const drivetrain=DeckDCPanel(el,add,shape,changeSettings,send);
  const programs=DeckProgramWorkspace({el,listen,signal,studio,trial,target:()=>plan,showProgram,
    debug,change:invalidate,reset,use:useProgram,render});
  const debuggerView=DeckDebugPanel(el,add,programs,debug,send,!!workspace?.selection?.surface);
  const electrical=DeckElectricalPanel(el,add,changeSettings);
  const operating=DeckOperatingPanel(el,shape,listen,send,svg);
  const scene=DeckWorldPanel(el,add,shape,changeSettings,send);
  const observations=DeckChannelPanel(el);
  // A draft may change simulation settings in memory. Study archives,
  // measurements and calibration need a persistent circuit identity.
  const studyChange=temporary?null:changeSettings;
  const tolerances=DeckTolerancePanel(el,add,shape,studyChange?()=>currentProgram(true):null);
  const experimentUI={
    signal,measurements:workspace?.measurements,change:studyChange,settings:()=>settings,inputs:()=>experiment.capture(plan),
    program:()=>currentProgram(true),
    replay:async record=>{
      const current=runs.current();
      await programs.ready;
      if (current() && !worker && sync.visible) await start(false,record);
    }
  };
  const study=DeckStudyPanel(el,add,shape,experimentUI);
  const optimizer=DeckOptimizationPanel(el,add,shape,experimentUI,tolerances);
  const components=()=>DeckCapabilities.component(plan.mode);
  const python=()=>DeckCapabilities.python(plan.mode);
  const motion = ()=>plan.mode==='motion';
  const stride = ()=>plan.mode==='stride';
  const duo = ()=>DeckCapabilities.isDuo(plan.mode);
  // A new interactive session starts in continuous mode, including older
  // designs that store the cycle count used for bounded bench tests.
  let continuousDuo=true;
  const liveGait=()=>continuousDuo && !plan.options.leg?.playback;
  function setDuo(leg,cycles=plan.options.cycles,scale=plan.options.scale,target=plan.options.duoTarget) {
    const duoTarget=target && target!==DeckRobotConfigs.duo.controller?target:undefined;
    if (changeSettings && (workspace?.persistDuo || settings?.duo || settings?.assembly?.source===DeckRobotConfigs.duo.source)) {
      changeSettings({...settings,duo:{cycles,scale,...(duoTarget?{duoTarget}:{}),...(leg?{leg}:{})}});
    } else {
      options={...plan.options,leg,cycles,scale,duoTarget};
      rewire();
    }
  }
  const rig=DeckLegPanel(leg=>setDuo(leg),workspace?.selection);
  const attitude=['roll','pitch','roll-rate'];
  const needsRuntime=()=>!DeckFirmware.ready(plan.mode);
  function loadRuntime() {
    if (!needsRuntime()) return;
    const current=plan;
    DeckFirmware.load(current.mode).then(()=>{
      if (current===plan) render();
    },error=>{
      if (current===plan) fail(error.message);
    });
  }
  const imu = ()=>plan.mode==='imu';
  const axes=['x','y','z'];
  const matrix = ()=>!!DeckCapabilities.firmware(plan.mode)?.matrix;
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
    canvas.mark();
    for (const overlay of overlays) overlay.node.remove();
    overlays = [];
  }
  function reading(net) {
    if (!sample || unknown.has(net)) return;
    if (motion() && net!==plan.routing.outputNet && net!==plan.routing.inputNet) {
      const power=plan.routing.power;
      const i=power.owners[net]??power.main;
      const feed=sample.power?.feeds[i];
      return feed && plan.rails[net]>0?plan.rails[net]*feed.volts/power.sources[i].v:plan.rails[net]??null;
    }
    return plan.channels.voltage(net,sample);
  }
  function markBoard() {
    clearMarkers();
    if (!sync.visible || plan.problem) return;
    canvas.mark(plan.resolved,DeckBoardContacts.signals(plan,probeId));
    for (const node of svg.querySelectorAll('[data-part]')) {
      const id=node.dataset.part;
      const live=operating.overlay(node,id)||interfaces.overlay(node,id);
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
    if (sync.visible) canvas.refresh(sample?reading:null);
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
      if (meter.track) text(meter.track,meter.id+' · '+Number((v?.ohm??meter.ohm).toPrecision(6))+' Ω');
      meter.row.dataset.lit=String(!!v?.lit);
      text(meter.value,!v?'—':(meter.led?(v.lit?'On · ':'Off · '):'')+(v.ma===null?'Open':v.ma.toFixed(2)+' mA'));
    }
  }

  function probe(id,initial=false) {
    if (plan?.problem || !plan?.index?.has(id)) return false;
    probeId = id;
    el('probe').value = id;
    const n=plan.resolved.net(id);
    const contacts=DeckBoardContacts.forResult(plan.resolved);
    text(el('path'),contacts.path(id,8));
    let first = plan.traces[0];
    const second = plan.traces.find(t=>t.id===id) || {id,name:contacts.label(id),net:n};
    if (duo()) {
      const output=Object.entries(plan.routing.gpio).find(([,net])=>net===n);
      if (output) {
        const [pin,net]=output;
        first={id:plan.controller+'/'+plan.routing.contacts[pin],net,name:plan.routing.labels[pin]};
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
    if (!initial) repaint(true);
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
    rig.render(sample?.leg,!!worker,!sync.visible);
    const robot=plan.options.leg?.side==='robot', reference=robot && plan.options.leg.playback;
    el('push-left').disabled=el('push-right').disabled=disabled || !robot || !sample?.leg || sample.leg.held;
    el('export-trace').disabled=!sample?.trace?.length;
    text(el('export-trace'),sample?.traceOmitted?'Download latest 10,000 events':'Download robot trace');
    if (robot) text(el('raw'),sample?.imuBytes?.length?sample.imuBytes.map(n=>n.toString(16).padStart(2,'0')).join(' ').toUpperCase():'Waiting for an IMU read');
    disabled ||= !!sample?.released && !sample.active;
    el('cycles').disabled=el('scale').disabled=!!worker || !!reference;
    el('fast-walk').hidden=!robot;
    if (robot) text(el('fast-walk'),(plan.options.leg.highStep===false?'Fast walk':'High step')+' · Continuous at 100%');
    el('fast-walk').disabled=!!worker;
    el('duo-target').disabled=!!worker;
    const continuous=replay?latest.continuous:liveGait();
    const length=continuous?'continuous':String(plan.options.cycles);
    if (el('cycles').value!==length) el('cycles').value=length;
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
    text(el('samples'),(sample?.continuous?'Continuous · ':'')+count+'/100 samples · '+(sample?.feedback||0)+' updates'+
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
    mechanism.draw(sample,!!worker);
    shafts.draw(sample,probeId,!!worker);
    electrical.draw(sample,!!worker);
    scene.draw(sample,!!worker,replay,reviewing());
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
  // The launch controls remain visible even when the instruments cannot
  // be configured. Never leave a previous run's clock or actions enabled.
  function transport() {
    const active=!!worker, paused=active && latest?.paused, playing=active && !paused;
    const blocked=!!plan.problem, loading=!blocked && needsRuntime();
    const disabled=blocked || programs.blocked || loading || starting || reviewing() || (!active && !launchEnabled);
    const state=blocked?'Blocked':loading?(el('problem').hidden?'Loading MicroPython…':'Unavailable'):
      starting?'Starting…':reviewing()?'Review':sample?.power?.trip?'Power stop':paused?'Paused':active && latest?.replaying?'Replaying':
      active?'Running':sample?'Stopped':'Idle';
    text(el('state'),state);
    text(el('clock'),blocked || loading?'':time(sample?.now||0));
    const phase=blocked || sample?.power?.trip?'blocked':reviewing() || paused?'paused':playing?'live':'idle';
    if (el('state').dataset.phase!==phase) el('state').dataset.phase=phase;
    const primary=playing?'Pause':paused?'Resume':'Run';
    text(el('run'),primary);
    // Both mounts use the same commands and the same interlocks, including
    // launch-only updates that do not produce a new simulation frame.
    const actions={
      play:disabled?null:toggleRun,
      step:disabled || playing?null:stepRun,
      stop:active || starting?stopRun:null,
      reset:active || sample || starting?reset:null,
      replay:!disabled && !active && recording?replayRun:null
    };
    for (const [id,action] of Object.entries(actions)) el(id==='play'?'run':id).disabled=!action;
    workspace?.transport?.controls({primary,phase,actions,stepTitle:'Advance the simulation one step',
      message:'Controller · '+state+(reviewing()?' · Return to Latest to run':playing?' · Pause to review frames':'')});
    el('trigger').hidden=blocked || !motion();
    el('trigger').disabled=disabled || !active || !!latest?.replaying || !sample;
    operating.draw(sample,el('trigger').disabled?null:worker);
    if (blocked) el('power-warning').hidden=true;
    const enabled=launchEnabled && !blocked && !loading;
    if (!blocked) debuggerView.draw(plan,sample,active,reviewing(),!enabled || starting || programs.blocked);
    programs.update({active,review:reviewing(),starting,enabled,debugging:active && !!latest?.debug});
  }
  function setLaunchEnabled(enabled) {
    launchEnabled=enabled;
    if (plan) transport();
  }
  function render() {
    const active=!!worker, replay=active && latest?.replaying;
    const floating=motion() && plan.routing.inputNet!==plan.routing.outputNet;
    transport();
    instruments(el('trigger').disabled,replay);
    study.draw(active,recording);
    tolerances.draw(active,recording);
    optimizer.draw(active,recording);
    el('save').disabled=!ready || saving || active || !recording || !programs.persistable;
    el('save').title=programs.persistable?'':'Save the program and run it again before storing a recording.';
    el('restore').disabled=active || saving || needsRuntime();
    text(el('trigger'),sample?.out?'Extend motion':'Trigger motion');
    for (const [id,val] of [['high',true],['low',false],['release',null]]) {
      el(id).disabled=!sample || !active || !!replay;
      el(id).setAttribute('aria-pressed',String(sample?.level===val));
    }
    for (const [i,name] of ['out','d9'].entries()) {
      const net=traces[i].net, v=reading(net);
      const label=sample ? (motion() && [plan.routing.outputNet,plan.routing.inputNet].includes(net)?level(v):voltage(v)) : '—';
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
    else if (plan.routing.controls) tip='Use Select to turn a dial or click a switch on the board. The simulation bar adjusts the same inputs for this run.';
    else if (components()) tip='Probe a contact to follow its voltage. Program delays leave devices and joints running.';
    else if (motion()) tip=active?'Trigger motion after Ready. Each rising edge prints one message.':'Run the sketch, then trigger motion.';
    else if (duo()) {
      if (sample?.failure) tip=sample.failure;
      else if (replay) tip='Replay ends at the recorded stop time.';
      else if (plan.options.leg?.playback) tip='Recorded commands cover one cycle. Select Live IMU feedback for continuous motion.';
      else if (liveGait() && plan.options.leg?.side==='robot' && plan.program)
        tip='The saved program controls the gait. Choose Bundled program under Saved source file to try the latest high steps.';
      else if (liveGait()) tip='Continuous gait starts after calibration. Pause freezes the simulation. Stop ends the run. Firmware and fault checks can still stop motion.';
      else tip='This test ends after the selected cycles. Choose Continuous under Run length to keep walking.';
    }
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
    if (plan.diagnostics.length) tip+=' · Wiring checks · '+plan.diagnostics.map(d=>DeckCircuit.describe(d,DeckBoardContacts.forResult(plan.resolved).label)).join(' · ');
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
        (duo()?(liveGait()?'Continuous · Pause or Stop to interrupt.':'duo.run('+plan.options.cycles+', '+plan.options.scale+')'):floating?'Sketch suspended · D9 floating':'Waiting for serial output…');
      if (log.textContent!==output) { text(log,output); log.scrollTop=log.scrollHeight; }
    }
    present({plan,frame:sample,latest,active,probeId,reading,operating:operating.describe,points:observations.visible});
  }

  function present(snapshot) {
    observe?.(snapshot);
    workspace?.present(snapshot);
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
  let watchdog,storageId;
  function terminate() {
    runs.cancel();
    starting=false;
    clearTimeout(watchdog);
    worker?.terminate();
    worker=null;
  }
  function guard() {
    clearTimeout(watchdog);
    if (worker && plan.program) {
      const current=runs.current();
      watchdog=setTimeout(()=>{
        if (current()) fail('The program stopped responding. Check loops and delays.');
      },8000);
    }
  }
  function useProgram(program) {
    plan.program=program;
    study.refresh?.();optimizer.refresh?.();
    text(el('console-port'),python()?'MicroPython':program || programs.draft?'Virtual serial':'115200 baud');
    text(el('code'),program?.source??(programs.draft?'':DeckSimulation.program(plan.mode,plan.routing)?.source??''));
    el('console').hidden=!(program || motion() || stride() || imu() || duo() || components());
    const info=plan.support;
    if (info) {
      text(el('program-name'),program?.path||(programs.draft?'Open draft':info.program)||'Unavailable');
      text(el('runtime-name'),DeckFirmware.label(plan.mode,!!(program || programs.draft))||info.runtime||'Unavailable');
    }
    history();
  }
  if (temporary) el('save').hidden=el('history').hidden=true;

  function reset() {
    study.cancel();tolerances.cancel();optimizer.cancel();
    observations.reset();
    terminate();
    latest=sample=snapshot=recording=null;
    el('problem').hidden=!plan.problem;
    text(el('problem'),plan.problem || '');
    el('test').hidden=!!plan.problem;
    if (!plan.problem) render();
    else {
      transport();
      present({plan,active:false});
    }
    markBoard();
  }
  function repaint(show) {
    markBoard();
    if (show && !plan.problem) render();
  }
  function relabel(result) {
    // Keep the worker, draft target and frame history. Rebind the contact
    // descriptions to the published document, including a simulated open.
    const resolved=plan.resolved===base?result:DeckSimulationSync.plan(result,settings,fault.checked,options).resolved;
    doc=result.document;
    base=result;
    Object.assign(plan,{base,resolved,index:resolved.index,group:resolved.group,diagnostics:resolved.diagnostics});
    if (plan.problem) present({plan,active:false});
    else repaint(true);
  }
  function configure(resolved,config,{replace,settingsChanged}) {
    base=resolved;
    if (replace) {
      continuousDuo=true;
      options={};
      probeId=undefined;
      storageId=undefined;
      ready=false;
    } else if (settingsChanged) {
      // Editing a target on DUO shouldn't drop the selected leg or robot.
      const sameRig=JSON.stringify(settings?.duo)===JSON.stringify(config?.duo) &&
        settings?.assembly?.model===config?.assembly?.model;
      // Changing solver settings must not silently move the virtual clips.
      if (plan?.mode==='bench' && plan.options?.drive)
        options={drive:plan.options.drive,ground:plan.options.ground};
      else if (sameRig && DeckCapabilities.isDuo(plan?.mode) && plan.options && !config?.components)
        options={leg:plan.options.leg,cycles:plan.options.cycles,scale:plan.options.scale,duoTarget:plan.options.duoTarget};
      else options={};
    }
    settings=config;
    doc=resolved.document;
    el('serial-input').value='';
    fault.checked=false;
    rewire();
    if (!temporary && storageId!==doc.id) loadSaved();
  }
  function rewire() {
    terminate();
    programs.cancel();
    latest=sample=snapshot=recording=null;
    plan=DeckSimulationSync.plan(base,settings,fault.checked,options);
    operating.configure(plan);
    rig.configure(plan);
    mechanism.configure(doc,plan,settings);
    shafts.configure(plan,settings);
    electrical.configure(plan,settings);
    scene.configure(plan,settings);
    drivetrain.configure(plan,settings);
    power.configure(doc,plan,settings);
    mobile.configure(plan,settings);
    observations.configure(plan);
    study.configure(plan,doc.id);
    tolerances.configure(plan,doc.id);
    optimizer.configure(plan,doc.id);
    const info=plan.support;
    el('support').hidden=!info;
    if (info) {
      const list=el('coverage');
      list.replaceChildren();
      for (const [heading,value] of [
        ['State',info.state+' · catalog v'+info.catalog],['Connections',info.connectivity||'Unchecked'],
        ['Controller',info.controller],['GPIO · header',info.pins],
        ['Sketch API',DeckCapabilities.firmware(plan.mode)?.api||''],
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
      programs.configure();
      text(el('title'),'Breadboard simulator');
      fault.checked=false;
      reset();
      return;
    }
    const titles={nano:'Nano V3 · Components',pico:'Pico 2 · Components',motion:'Nano V3 · HC-SR501',blink:'Nano V3 · Blink D9',matrix:'Nano V3 · MAX7219',chain:'Nano V3 · Two MAX7219s',
      bench:plan.routing.electrical?'Breadboard · Transient test':'Breadboard · DC test',stride:'STRIDE · Nano V3',imu:'Nano V3 · GY-521'};
    text(el('title'),duo()?'DUO · '+plan.routing.duo.short+' virtual bench':plan.routing.connectionTest?.title||titles[plan.mode]||plan.support.controller+' · Components');
    text(el('step'),matrix()?'Step 10 µs':'Step 10 ms');
    el('console').hidden=!(motion() || stride() || imu() || duo() || components());
    text(el('console-title'),duo()?'Virtual bench log':'Simulated serial');
    text(el('console-port'),python()?'MicroPython':'115200 baud');
    el('serial').setAttribute('aria-label',duo()?'Virtual bench events':'Simulated serial output');
    el('duo').hidden=!duo();
    if (duo()) {
      const target=plan.routing.duo;
      el('duo-target').value=target.id;
      text(el('duo-adapter'),(target.kind==='pico'?'Reference controller. ':
        'Virtual adapter to the Pico socket. The circuit, mass and power model stay on the reference assembly. ')+
        (target.bridge?'External PCA9685 · CH0–5. ':'')+info.bus+' · '+info.pins+'. Simulation only.');
      el('scale').value=String(plan.options.scale);
    }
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
    el('sketch').hidden=!!plan.routing.connectionTest || temporary || plan.mode==='bench';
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
      duo()?'Virtual controller on the reference USB bench. The cell is a mechanical load only. The separate servo supply is nominally 4.8 V. Chip timing and current limits are unmodeled.':
      stride()?'Arduino API model with a 20 ms frame. The gait runs on a fixed chassis. No foot contact, balance or forward motion.':
      imu()?'Arduino API model with synthetic angular rates, ideal bus levels and approximate timing.':
      matrix()?'Nominal 5 V supply and digital lines.':
      'LEDs use a 2 V forward drop and 10 Ω slope resistance. Current estimates omit pin limits.')+' Use Power to set supply feedback. Simulation cannot establish hardware safety.');
    const descriptions=DeckBoardContacts.forResult(plan.resolved);
    const contacts=[...plan.index.keys()];
    unknown.clear();
    const supportedPins = new Set(duo()?plan.supported:['4','29','ICSP.6','27','ICSP.2',...(plan.supported || (matrix()?['6','12','13']:['12']))]);
    for (const id of contacts) {
      const {id:part,no:pin}=descriptions.get(id);
      if (pin==='usb' || (part===plan.controller && !supportedPins.has(pin))) unknown.add(plan.resolved.net(id));
      if (duo() && plan.routing.bus.some(l=>l.upstream===plan.resolved.net(id))) unknown.add(plan.resolved.net(id));
    }
    for (const name of ['probe','drive','ground']) {
      if (name!=='probe' && el('leads').hidden) continue;
      const select=el(name);
      select.replaceChildren();
      for (const id of contacts) {
        if (name!=='probe' && !descriptions.get(id).board) continue;
        select.add(new Option(descriptions.endpoint(id),id));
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
    meters=[...(plan.routing.leds||[]),...(plan.routing.resistors||[]),...(plan.routing.capacitors||[])].map(p=>{
      const row=add(el('readings'),'div','sim-line');
      const led=!p.ohm && !p.farad;
      const label=p.farad?Number((p.farad*1e6).toPrecision(6))+' µF':p.ohm?p.ohm+' Ω':'';
      const title=add(row,'span',led?'sim-led':'',p.id+(led?'':' · '+label));
      return {id:p.id,led,row,track:p.track && title,ohm:p.ohm,value:add(row,'strong','')};
    });
    const target=stride()?plan.options.failure+'/PWM':plan.routing.drives?plan.routing.drives[0].id+'/PWM':plan.traces[1]?.id || plan.options?.ground || plan.traces[0].id;
    probe(plan.index.has(probeId)?probeId:target,true);
    reset();
    programs.configure();
    if (!plan.controller) history();
    loadRuntime();
  }
  function fail(message) {
    reset();
    text(el('problem'),message);
    el('problem').hidden=false;
    render();
    programs.error(message);
  }
  function currentProgram(compare=false) {
    return programs.resolve(compare,runs.current());
  }
  async function debug() {
    if (starting || reviewing() || !plan || plan.problem || programs.blocked) return;
    el('debug').open=true;
    const current=plan;
    if (!worker) await start(false,null,true);
    if (plan===current && worker) {
      showDebug?.();
      el('debug').scrollIntoView?.({block:'nearest'});
    }
  }
  async function start(step=false,replay=null,debug=false) {
    if (!plan || plan.problem || starting || !launchEnabled || programs.blocked) return;
    beforeStart?.();
    reset();
    starting=true;
    transport();
    const valid=runs.current();
    try {
      const program=await currentProgram();
      if (!valid()) return;
      starting=false;
      useProgram(program);
      const pool=experiment.workers(plan);
      const continuous=duo() && liveGait();
      try { ({worker,snapshot}=pool.start(plan,{step,replay,debug,continuous})); }
      finally { pool.close(); }
      const instance=worker;
      instance.onmessage=({data})=>{
        if (worker!==instance) return;
        if (data.error) return fail(data.error);
        clearTimeout(watchdog);
        if (!data.done && !data.paused) guard();
        const changed=!sample || sample.out!==data.out || sample.edges.length!==data.edges.length ||
          sample.edges.at(-1)?.ms!==data.edges.at(-1)?.ms || matrix();
        latest=sample=data;
        observations.append(data);
        if (data.done) {
          terminate();
          if (data.debug?.fault) {
            text(el('problem'),data.debug.fault);
            el('problem').hidden=false;
            programs.error(data.debug.fault);
          }
          if (data.complete) {
            try { recording=experiment.finish(snapshot,data); }
            catch (error) { return fail(error.message); }
          }
        }
        render();
        // Display writes can complete without a change on the DC nets.
        // Render the TFT canvas before transferring it to the board.
        if (changed || plan.routing.controls || plan.routing.drives || plan.routing.dc || plan.routing.io || plan.routing.oled) refreshBoard();
        else if (sync.visible) canvas.refresh(reading);
        if (!data.done) send('displayed');
      };
      instance.onerror=instance.onmessageerror=e=>{
        if (worker===instance) fail(e.message || 'This browser could not start the local simulation worker.');
      };
      guard();
      render();
    } catch (error) { if (valid()) fail(error.message); }
  }
  function send(type,value) {
    if (reviewing() && ['trigger','step','resume','debugStep','breakpoints'].includes(type)) return;
    if (type==='step' || type==='resume' || type==='debugStep') guard();
    worker?.postMessage({type,value});
  }
  el('push-left').onclick=()=>send('trigger',-1);
  el('push-right').onclick=()=>send('trigger',1);
  el('export-trace').onclick=()=>{
    if (!sample?.trace?.length) return;
    const data={version:1,inputs:snapshot,
      now:sample.now,continuous:sample.continuous,omittedRows:sample.traceOmitted,
      failure:sample.failure,actions:sample.actions,rows:sample.trace};
    DeckResources.download('duo-robot-trace.json',new Blob([JSON.stringify(data)],{type:'application/json'}));
  };
  function toggleRun() {return worker ? send(sample?.paused?'resume':'pause') : start();}
  function stepRun() {return worker ? send('step') : start(true);}
  function replayRun() {return start(false,recording);}
  function stopRun() {
    if (starting) return reset();
    send('stop');
    if (plan.program) {
      clearTimeout(watchdog);
      const current=runs.current();
      watchdog=setTimeout(()=>{if (current()) fail('Stopped an unresponsive program.');},500);
    }
  }
  el('run').onclick=toggleRun;
  el('stop').onclick=stopRun;
  el('step').onclick=stepRun;
  el('trigger').onclick=()=>send('trigger');
  el('replay').onclick=replayRun;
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
  el('cycles').onchange=()=>{
    continuousDuo=el('cycles').value==='continuous';
    const cycles=Number(el('cycles').value);
    if (!continuousDuo && cycles!==plan.options.cycles) setDuo(plan.options.leg,cycles);
    else rewire();
  };
  el('scale').onchange=()=>setDuo(plan.options.leg,plan.options.cycles,Number(el('scale').value));
  for (const {board,label} of DeckCapabilities.controllers) if (board.duo)
    el('duo-target').add(new Option(label+' · '+(board.program.python?'MicroPython':'Arduino'),board.duo.id));
  el('duo-target').onchange=()=>setDuo(plan.options.leg,plan.options.cycles,plan.options.scale,el('duo-target').value);
  el('fast-walk').onclick=()=>{
    continuousDuo=true;
    setDuo({...plan.options.leg,playback:false},plan.options.cycles,1);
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
  function history() {
    if (!ready || storageId!==doc.id || plan.problem) return;
    const problem=saved && experiment.restore(saved.snapshot,plan,settings).problem;
    el('restore').hidden=!saved || !!problem;
    text(el('saved'),!saved?'':problem?'Saved run unavailable. '+problem:'Saved '+new Date(saved.saved).toLocaleString());
  }
  async function loadSaved() {
    const valid=projects.begin();
    const id=storageId=doc.id;
    ready=false;
    storage=saved=null;
    el('restore').hidden=true;
    text(el('saved'),'');
    try {
      const store=DeckRecording.open(await window.vfsReady,id);
      const project=await store.read();
      if (!valid()) return;
      storage=store;
      saved=project;
      ready=true;
      history();
      if (!plan.problem) render();
    } catch (error) { if (valid()) text(el('saved'),error.message); }
  }
  el('save').onclick=async()=>{
    if (!recording || saving || !ready || storageId!==doc.id || !programs.persistable) return;
    const record=recording,store=storage,valid=runs.current();
    saving=true;
    render();
    try {
      if (!await saveCircuit()) throw Error('Save the circuit first.');
      if (!valid() || record!==recording || store!==storage) return;
      const result=await store.save(record);
      if (store!==storage) return;
      saved=result;
      history();
    } catch (e) {
      if (store!==storage) return;
      text(el('saved'),DeckFiles.conflict(e)?'Saved run changed elsewhere. Reload before replacing it.':e.message);
    } finally { saving=false; if (plan && !plan.problem) render(); }
  };
  el('restore').onclick=async()=>{
    if (!saved || storageId!==doc.id || plan.problem) return;
    const record=saved;
    const restored=experiment.restore(record.snapshot,plan,settings);
    if (restored.problem) return history();
    options=restored.options;
    fault.checked=restored.fault;
    if (stride() && fault.checked) probeId=options.failure+'/PWM';
    rewire();
    // start() reads the program again and verifies the entire snapshot.
    await start(false,record);
  };
  function pause() {
    if (worker) { if (!latest?.paused) send('pause'); }
    else if (starting) reset();
    else runs.cancel();
  }
  function suspend() {
    study.cancel();tolerances.cancel();optimizer.cancel();
    rig.hide();clearMarkers();pause();
  }
  function release() {
    terminate();
    programs.detach();
    projects.cancel();
    mechanism.detach();
    rig.detach();
    operating.configure(null);
    plan=base=doc=settings=latest=sample=snapshot=recording=null;
    storage=saved=undefined;
    ready=false;
  }
  listen(window,'pagehide',()=>{
    if (plan) suspend();
    terminate();
  });
  listen(window,'pageshow',event=>{
    // A cached page keeps its last frame, but its worker has been released.
    if (!event.persisted || !plan) return;
    if (sync.visible) repaint(true);
    void programs.check();
  });
  listen(document,'visibilitychange',()=>{ if (document.hidden) pause(); });
  function dispose() {
    sync.detach();
    lifetime.abort();
  }
  function invalidate() {
    if (!plan || plan.problem) return;
    if (!programs.draft) return programs.reload();
    if (!starting && !worker && !sample && !plan.program && el('problem').hidden) {runs.cancel();return;}
    useProgram();
    reset();
  }
  function review(frame) {
    if (!workspace || !latest || worker && !latest.paused) return;
    sample=frame;
    observations.review(reviewing()?frame.now:undefined);
    render();
    refreshBoard();
  }
  // The virtual source uses only the existing passive test leads. A burst
  // is validated and scheduled by exactly the same path as a saved replay.
  function stimulate(run) {
    if (!workspace || reviewing() || worker || plan?.problem || plan?.mode!=='bench' ||
        plan.routing.drive==null || plan.routing.drive===plan.routing.ground)
      throw Error('Stop the bench and select separate test leads first.');
    const record=experiment.finish(experiment.capture(plan),run);
    return start(false,record);
  }
  return {programs,draw:sync.draw,show:sync.show,hide:sync.hide,detach:sync.detach,dispose,programChanged:sync.programChanged,
    get plan(){return plan;},operate:operating.operate,probe,review,stimulate,debug,setLaunchEnabled,run:()=>start()};
}
