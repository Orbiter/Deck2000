'use strict';

// Bound once by the circuit workspace. Keep probe assignments local to this visit.
// No per-instrument timers, worker messages or copies of numerical history.
function DeckLabView(workspace,revealBoard) {
  const {canvas,panel,tools}=workspace;
  const lab=DeckLab, $=key=>document.getElementById('lab-'+key);
  const dock=document.getElementById('wb-center');
  const letters='ABCDEFGH',colors=['#ffc95c','#53e4e0','#ffa0ca','#b3dc71','#96bfff','#ef9c65','#cbadff','#a0d8bd'];
  const fmt=(n,unit='')=>Number.isFinite(n)?String(+n.toPrecision(6))+(unit?' '+unit:''):'—';
  const time=ms=>ms>0 && ms<1?fmt(ms*1000,'µs'):ms>=1000?fmt(ms/1000,'s'):fmt(ms,'ms');
  const hex=n=>Number.isInteger(n)?'0x'+n.toString(16).padStart(2,'0').toUpperCase():'—';
  const pins=Array(8).fill('');
  let previousTool;
  let live,plan,resolved,contacts,visible=false,picking=-1,expanded=false,logged=[],csv,activeCount=0,ohms;
  function add(parent,kind,text) {
    const node=document.createElement(kind);
    if (text!=null) node.textContent=text;
    parent.append(node);
    return node;
  }
  function rows(header,values) {
    const table=add($('results'),'table');
    const head=add(add(table,'thead'),'tr');
    for (const name of header) add(head,'th',name).scope='col';
    const body=add(table,'tbody');
    for (const valuesRow of values) {
      const row=add(body,'tr');
      for (const value of valuesRow) add(row,'td',value);
    }
    return body;
  }
  $('probes').replaceChildren();
  $('base').replaceChildren();
  const probes=pins.map((_,i)=>{
    const b=add($('probes'),'button');
    b.style.setProperty('--probe',colors[i]);
    b.onclick=()=>arm(picking===i?-1:i);
    return b;
  });
  const bases=[.001,.002,.005,.01,.02,.05,.1,.2,.5,1,2,5,10,20,50,100,200,500,1000,2000];
  for (const ms of bases) $('base').add(new Option(time(ms),String(ms)));
  function mark() {
    canvas.probes(pins.slice(0,visible?activeCount:0).map((id,i)=>({id,label:letters[i],color:colors[i]})));
  }
  function enlarge(on) {
    expanded=on;
    dock.toggleAttribute('data-lab-expanded',on);
    $('size').textContent=on?'Restore':'Expand';
    $('size').setAttribute('aria-pressed',on);
  }
  function arm(i) {
    picking=i;
    $('picker').hidden=i<0;
    if (i>=0) {
      previousTool??=tools.mode;
      revealBoard();
      tools.use('probe');
      $('pin').value=pins[i];
      enlarge(false);
    } else if (previousTool) {
      // Arming a clip temporarily borrows the pointer. Do not leave a
      // breadboard in probe mode when the user returns to editing.
      const restore=previousTool;
      previousTool=undefined;
      if (tools.mode==='probe') tools.use(restore);
    }
    probes.forEach((b,k)=>b.setAttribute('aria-pressed',i===k));
  }
  function assign(id) {
    if (picking<0 || !visible || id && !plan.index.has(id)) return;
    pins[picking]=id;
    arm(-1);
    setup();
    draw();
  }
  // An explicit inspector action replaces probe A only. Opening Lab via
  // navigation leaves every assignment and instrument choice intact.
  function measure(id) {
    if (!visible || !plan.index.has(id)) return;
    if (!activeCount) {
      $('tool').value='meter';
      $('mode').value='volts';
    }
    picking=0;
    assign(id);
  }
  $('pin').onchange=()=>{
    const id=$('pin').value;
    assign(id);
    if (id) panel.probe(id);
  };
  $('use').onclick=()=>assign(live.probeId);
  $('close').onclick=()=>arm(-1);
  $('size').onclick=()=>enlarge(!expanded);
  $('export').onclick=()=>{
    if (!csv) return;
    const name='lab-'+$('tool').value+'-'+live.frame.now+'ms.csv';
    DeckResources.download(name,new Blob([lab.csv(csv())],{type:'text/csv;charset=utf-8'}));
  };
  function configure() {
    const first=!plan;
    plan=live.plan;
    resolved=plan.resolved;
    contacts=DeckBoardContacts.forResult(resolved);
    ohms=null;
    const {routing:r,traces,channels}=plan;
    const matrix=r.panels?.find(p=>p.data!=null)||r.panels?.[0],port=r.io?.uart;
    const defaults=traces.map(t=>t.id);
    // The channel order of the SPI decoder is data, clock, active-low select.
    const pin=net=>traces.find(t=>t.net===net)?.id ||
      plan.resolved.group(net)?.pins.find(id=>id.startsWith(plan.controller+'/'));
    if (matrix) defaults.splice(0,3,pin(matrix.din),pin(matrix.clk),pin(matrix.cs));
    if (port) {
      const links=port.kind==='gnss'?[port.rx,port.tx]:[port.tx,port.rx];
      defaults.splice(0,2,...links.map(l=>pin(l.n)||pin(r.gpio[l.pin])));
    }
    if (plan.options?.ground) {
      // Prefer a real junction in a passive divider when one is present.
      const middle=r.resistors.find(p=>[p.a,p.b].includes(r.drive));
      const net=middle && (middle.a===r.drive?middle.b:middle.a);
      const socket=net!=null && net!==r.ground && plan.resolved.group(net).pins.find(id=>
        id.startsWith(contacts.get(plan.options.drive).id+'/A'));
      if (socket) defaults.unshift(socket);
      defaults[1]=plan.options.ground;
    }
    const fill=[...new Set([...defaults,...traces.map(t=>t.id)].filter(id=>plan.index.has(id)))];
    for (let i=0;i<8;i++) {
      // Removing a component disconnects its probes. Never silently move a
      // measurement to a different contact after the user edits the board.
      if (first) pins[i]=fill[i]||'';
      else if (!plan.index.has(pins[i])) pins[i]='';
    }
    if (r.io?.tft && !$('spi-device')) {
      const opt=new Option('SPI · ST7789 transfers','display');
      opt.id='lab-spi-device';
      $('protocol').add(opt);
    }
    if ($('spi-device')) $('spi-device').disabled=!r.io?.tft;
    if (!r.io?.tft && $('protocol').value==='display') $('protocol').value='i2c';
    if (first) {
      $('base').value=String(matrix?0.05:plan.mode==='imu'?0.2:plan.mode==='motion'?500:port?2:10);
      $('protocol').value=matrix?'spi':port?'uart':r.io?.tft?'display':'i2c';
      $('tool').value=matrix?'logic':r.servos?.length?'scope':port || r.io?.tft || r.i2c || plan.mode==='imu'?'bus':'meter';
    }
    const contact=$('pin');
    contact.replaceChildren(new Option('Disconnect probe',''));
    for (const id of new Set([...traces.map(t=>t.id),...plan.index.keys()])) {
      if (plan.index.has(id)) contact.add(new Option(contacts.endpoint(id),id));
    }
    const current=$('current'),channel=$('channel'),old=current.value;
    current.replaceChildren();channel.replaceChildren();
    for (const {id,label,unit} of channels.outputs.values()) {
      channel.add(new Option(label+' ('+unit+')',id));
      if (unit==='mA' && !/\/(peak|avg)$/.test(id)) current.add(new Option(label,id));
    }
    if (channels.outputs.has(old)) current.value=old;
    logged=logged.filter(id=>channels.outputs.has(id));
    if (first) logged=[...channels.outputs.keys()].slice(0,3);
    arm(-1);
    setup();
  }
  function setup() {
    const tool=$('tool').value,mode=$('mode').value,protocol=$('protocol').value;
    const wave=tool==='scope'||tool==='logic'||tool==='pwm';
    for (const id of ['meter','bus','logger','generator']) $(id).hidden=tool!==id;
    $('wave').hidden=!wave;
    $('scale').hidden=tool!=='scope';
    $('current').hidden=mode!=='current';
    $('spi').hidden=protocol!=='spi';
    $('uart').hidden=protocol!=='uart';
    $('bus-level').hidden=protocol==='i2c' || protocol==='display';
    activeCount=tool==='scope'?2:wave?8:tool==='meter'?mode==='current'?0:mode==='volts'?1:2:
      tool==='bus'?{spi:3,uart:1,i2c:0,display:0}[protocol]:0;
    $('probes').hidden=!activeCount;
    probes.forEach((b,i)=>{
      b.hidden=i>=activeCount;
      b.textContent=letters[i]+(pins[i]?' · '+contacts.label(pins[i]):' +');
      b.title='Set probe '+letters[i]+(pins[i]?' · '+contacts.describe(pins[i]):'');
    });
    if (picking>=activeCount) arm(-1);
    mark();
  }
  function meter() {
    const {reading,frame}=live;
    const mode=$('mode').value;
    const [a,b]=pins.map(id=>id?plan.resolved.net(id):undefined);
    const left=pins[0]?contacts.label(pins[0]):'A',right=pins[1]?contacts.label(pins[1]):'B';
    let value,unit='',label,detail='',note='';
    const ok=a!=null && b!=null;
    const relative=mode==='difference';
    if (mode==='current') {
      const id=$('current').value;
      label=plan.channels.outputs.get(id)?.label||'No modeled current channel';
      if (frame && id) value=plan.channels.read(id,frame);
      unit='mA';note='Uses an existing branch or supply reading. Incomplete supply totals are omitted.';
    } else if (mode==='continuity' || mode==='resistance') {
      label=left+' ↔ '+right;
      if (!ok) note='Assign two contacts.';
      else if (mode==='continuity') {
        value=a===b?1:0;detail=value?'Same net':'Separate nets';
        note='Direct connectivity in this state, including clips and temporary faults. Components can still join different nets.';
      } else {
        if (ohms?.a!==a || ohms?.b!==b) ohms={a,b,value:lab.resistance(plan,a,b,DeckNetwork)};
        value=ohms.value;
        unit='Ω';
        if (value===Infinity) detail='Open';
        note=value==null?'Requires a breadboard with only resistors and jumpers.':'Equivalent resistance on an isolated copy with the test leads removed.';
      }
    } else {
      label=left+' − '+(relative?right:'0 V');
      const x=frame && a!=null?reading(a):undefined,y=relative?(frame && b!=null?reading(b):undefined):0;
      value=lab.difference(x,y);
      if (frame && value==null) detail=x===null || y===null?'Floating':'Unknown';
      unit='V';note='Instantaneous modeled voltage. Select a probe above to place it on a contact.';
    }
    $('value').textContent=detail||fmt(value,unit);
    $('detail').textContent=label;
    if (frame && (Number.isFinite(value)||detail==='Open'))
      csv=()=>[['ms',label+' ('+(unit||'connected')+')'],[frame.now,value===Infinity?'Open':value]];
    return note;
  }

  function drawPlot(signals,start,end,hit,logic,threshold) {
    const svg=$('plot');
    const height=logic?Math.max(90,signals.length*31+12):160;
    const x=ms=>48+584*(ms-start)/(end-start||1);
    const top=10,bottom=height-10;
    const layers=[];
    function shape(tag,attributes,text) {
      const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for (const [k,v] of Object.entries(attributes)) node.setAttribute(k,v);
      if (text!=null) node.textContent=text;
      layers.push(node);
    }
    svg.setAttribute('viewBox','0 0 640 '+height);
    svg.setAttribute('aria-label',(logic?'Logic levels':'Voltage')+' from '+time(start)+' to '+time(end));
    let grid='',peak=0;
    for (const {points} of signals) for (const [,v] of points) if (Number.isFinite(v)) peak=Math.max(peak,v);
    const gain=+$('gain').value||Math.max(.5,Math.ceil(peak/4)/2);
    const level=(v,i)=>logic?top+i*31+(v?0:19):bottom-Math.min(8,Math.max(0,v/gain))*(bottom-top)/8;
    for (let i=0;i<=10;i++) grid+='M'+(48+58.4*i)+' 5V'+(height-4);
    if (!logic) {
      for (let i=0;i<=8;i++) {
        const y=level(i*gain);
        grid+='M48 '+y+'H632';
        if (!(i%2)) shape('text',{x:40,y:y+4,'text-anchor':'end',fill:'#b7c8db'},fmt(i*gain));
      }
      if (threshold>=0 && threshold<=gain*8)
        shape('path',{stroke:'#c3cfde','stroke-dasharray':'3 5',d:'M48 '+level(threshold)+'H632'});
    }
    shape('path',{d:grid,stroke:'#31445a','stroke-width':1});
    signals.forEach(({points,i},row)=>{
      const color=colors[i];
      if (logic) shape('text',{x:12,y:top+row*31+14,fill:color},letters[i]);
      let d='',last;
      for (const [ms,v] of points) {
        const px=x(ms).toFixed(2);
        if (last!=null) d+='H'+px;
        if (Number.isFinite(v)) {
          d+=(last==null?'M'+px+' ':'V')+level(v,row).toFixed(2);
          last=v;
        } else last=null;
      }
      if (last!=null) d+='H632';
      shape('path',{d,stroke:color,fill:'none','stroke-width':1.8});
    });
    const cursor=(ms,color)=>shape('path',{d:'M'+x(ms)+' 4V'+(height-3),stroke:color,'stroke-width':1.4});
    if (hit!=null) cursor(hit,'#ff815e');
    if ($('cursors').open) {
      const [a,b]=['x1','x2'].map(key=>start+(end-start)*Number($(key).value)/1000);
      cursor(a,'#fff');cursor(b,'#9cc6ff');
      const values=signals.map(({i,points})=>{
        const x=lab.at(points,a),y=lab.at(points,b);
        return letters[i]+' '+fmt(x)+' → '+fmt(y)+(logic?'':' V (Δ '+fmt(lab.difference(y,x),'V')+')');
      });
      $('delta').textContent=['X1 '+time(a),'X2 '+time(b),'Δt '+time(b-a),...values].join(' · ');
    }
    svg.replaceChildren(...layers);
    $('left').textContent=time(start);$('right').textContent=time(end);
    $('scale-note').textContent=(logic?'Digital':fmt(gain,'V/div')+(peak>8*gain?' · Clipped':''))+
      ' · '+time((end-start)/10)+'/div'+($('trigger').value==='free'?'':hit==null?' · Waiting for A':' · Trigger '+time(hit));
  }
  function trace(id) {
    return live.frame?lab.trace(plan,live.frame,id,live.reading):[];
  }
  function voltageThreshold(id) {
    const v=$(id).valueAsNumber;
    if (!Number.isFinite(v) || Math.abs(v)>24) throw Error('Enter a threshold between −24 V and 24 V.');
    return v;
  }
  function wave(tool) {
    const threshold=voltageThreshold('threshold'),span=+$('base').value*10;
    const data=pins.slice(0,activeCount).map(trace);
    const now=live.frame?.now??0;
    const {start,end,hit}=lab.windowFor(data[0],now,span,threshold,$('trigger').value);
    const logic=tool!=='scope',signals=[];
    const values=[];
    for (const [i,raw] of data.entries()) {
      if (!pins[i]) continue;
      const volts=lab.clip(raw,start,end);
      const points=logic?lab.digital(volts,threshold):volts;
      const stats=lab.statistics(volts,end,threshold);
      const {min,max,average,rms,period,hz,duty,width,cycles}=stats;
      signals.push({points,i});
      const name=letters[i]+' · '+contacts.label(pins[i]);
      values.push(tool==='pwm'?[name,fmt(hz),fmt(period),fmt(width==null?null:width*1000),fmt(duty),cycles]:
        logic?[name,fmt(lab.at(points,end)),points.filter((p,j)=>j && p[1]!=null && points[j-1][1]!=null).length,fmt(hz),fmt(duty)]:
          [name,fmt(min),fmt(max),fmt(average),fmt(rms),fmt(hz)]);
    }
    drawPlot(signals,start,end,hit,logic,threshold);
    const header=tool==='pwm'?['Probe','Hz','Period (ms)','Last high (µs)','Duty (%)','Full periods']:
      logic?['Probe','Level','Edges','Hz','Duty (%)']:['Probe','Min V','Max V','Mean V','RMS V','Hz'];
    rows(header,values);
    if (live.frame && signals.length) csv=()=>[
      ['ms',...signals.map(({i})=>letters[i]+' '+pins[i]+(logic?' (bit)':' (V)'))],
      ...lab.sampleRows(signals.map(s=>s.points),end)];
    return (tool==='pwm'?'Period and duty use the last complete cycle. ':'')+
      'Gaps indicate unavailable voltage. Statistics use observed intervals only. CSV includes the visible transitions.';
  }
  function bus() {
    const protocol=$('protocol').value;
    if (!live.frame) return '';
    if (protocol==='display') {
      const header=['Time (ms)','Operation','Bytes','First 16 bytes (hex)'];
      const values=(live.frame.visual?.tft?.transfers||[]).map(e=>[e.ms,e.operation,e.length,
        e.bytes.map(n=>hex(n).slice(2)).join(' ')]);
      rows(header,values.slice().reverse());
      if (values.length) csv=()=>[header,...values];
      return 'Latest 32 completed SPI transfers. Drawing calls report modeled byte counts only.';
    }
    const isBus=protocol==='i2c';
    const t=isBus?null:voltageThreshold('bus-v');
    const events=isBus?lab.i2c(live.frame):protocol==='spi'?
      lab.spi(trace(pins[0]),trace(pins[1]),trace(pins[2]),t,+$('phase').value):
      lab.uart(trace(pins[0]),live.frame.now,t,+$('baud').value);
    const header=['Time (ms)',...(isBus?['Address','Register','Direction']:[]),'Status','Data (hex)'];
    const values=events.map(e=>[+e.ms.toFixed(7),...(isBus?[hex(e.address),hex(e.register),e.direction]:[]),
      e.status,e.bytes.map(n=>hex(n).slice(2)).join(' ')]);
    rows(header,values.slice(-64).reverse());
    if (events.length) csv=()=>[header,...values];
    const hint=isBus?'Completed transfers from the simulated adapter. Data shows the read result or written bytes.':
      protocol==='spi'?'8-bit MSB first. Requires clock edges and an observed falling select.':
      'Samples the selected line at bit centers. Console text is separate.';
    return (events.length?'Latest '+Math.min(64,events.length)+' of '+events.length+' captured. ':'No complete transfers captured. ')+hint;
  }
  function logger() {
    const series=logged.map(id=>({channel:plan.channels.outputs.get(id),points:live.points(id)}));
    const values=series.map(({channel,points})=>{
      const v=points.map(p=>p[1]).filter(Number.isFinite);
      return [channel.label,channel.unit,fmt(points.at(-1)?.[1]),v.length?fmt(Math.min(...v)):'—',
        v.length?fmt(Math.max(...v)):'—',v.length];
    });
    rows(['Channel','Unit','Latest','Min','Max','Samples'],values);
    if (series[0]?.points.length) csv=()=>[
      ['ms',...series.map(({channel:c})=>c.id+' ('+c.unit+')')],
      ...series[0].points.map(([ms],i)=>[ms,...series.map(s=>s.points[i][1])])];
    $('add').disabled=!$('channel').value || logged.length>=8 || logged.includes($('channel').value);
    $('clear').disabled=!logged.length;
    return 'Up to eight channels and 500 display frames through the selected time. Missing values stay empty. Short pulses can occur between samples.';
  }
  function drive() {
    const {drive,ground}=plan.options||{};
    const ready=plan.mode==='bench' && drive && plan.routing.drive!==plan.routing.ground;
    $('burst').disabled=!ready || live.active || live.frame!==live.latest;
    $('drive').textContent=ready?'5 V / 0 V · '+drive+' relative to '+ground:
      'Use a breadboard without a controller or supply. Set separate drive and return clips under Controls.';
    if (!ready) return 'Signal generation is unavailable for this circuit.';
    const run=burst();
    return fmt(1000*+$('count').value/run.now,'Hz')+' · '+fmt(100*+$('high').value*+$('count').value/run.now,'% duty')+
      ' · '+time(run.now)+'. Starts a new run, then releases the lead. Stop any active run first.';
  }
  function burst() {
    return lab.burst(plan,...['high','low','count'].map(k=>$(k).valueAsNumber));
  }
  $('burst').onclick=()=>{
    try {
      const run=burst();
      const second=pins.find(id=>id && ![plan.routing.drive,plan.routing.ground].includes(plan.resolved.net(id)));
      pins[0]=plan.options.drive;
      pins[1]=second||plan.options.ground;
      for (let i=2;i<pins.length;i++) if (pins[i]===pins[0] || pins[i]===pins[1]) pins[i]='';
      $('tool').value='pwm';
      $('trigger').value='free';
      $('base').value=String(bases.find(ms=>ms*10>=Math.min(run.now,20000))||2000);
      setup();
      panel.stimulate(run);
    } catch (e) {error(e.message);}
  };
  function error(message='') {
    $('error').textContent=message;
    $('error').hidden=!message;
  }
  function draw() {
    if (!visible) return;
    const tool=$('tool').value;
    $('results').replaceChildren();
    csv=null;
    error();
    try {
      const note=tool==='meter'?meter():tool==='bus'?bus():tool==='logger'?logger():tool==='generator'?drive():wave(tool);
      const idle=!live.frame && !['generator','logger'].includes(tool) &&
        !(tool==='meter' && ['continuity','resistance'].includes($('mode').value));
      $('note').textContent=(idle?'Run or step to capture readings. ':'')+note;
    } catch (e) {
      $('note').textContent='';
      $('burst').disabled=true;
      $('plot').replaceChildren();
      error(e.message);
    }
    $('export').disabled=!csv;
  }
  $('add').onclick=()=>{
    const id=$('channel').value;
    if (id && !logged.includes(id) && logged.length<8) logged.push(id);
    draw();
  };
  $('clear').onclick=()=>{logged=[];draw();};
  for (const id of ['tool','mode','protocol']) $(id).onchange=()=>{arm(-1);setup();draw();};
  for (const id of ['base','gain','trigger','baud','phase','channel','current']) $(id).onchange=draw;
  for (const id of ['threshold','x1','x2','bus-v','high','low','count']) $(id).oninput=draw;
  $('cursors').ontoggle=draw;
  function present(snapshot,on) {
    live=snapshot;
    if (!on || live.plan.problem) {
      if (visible) {visible=false;enlarge(false);arm(-1);mark();}
      return;
    }
    const entering=!visible;
    visible=true;
    if (plan!==live.plan || resolved!==live.plan.resolved) configure();
    else if (entering) mark();
    draw();
  }
  function reset() {
    visible=false;
    arm(-1);
    enlarge(false);
    pins.fill('');
    logged=[];
    live=plan=resolved=contacts=csv=ohms=undefined;
    mark();
    $('export').disabled=true;
    $('results').replaceChildren();
    $('plot').replaceChildren();
  }
  return {present,pick:assign,measure,reset};
}
