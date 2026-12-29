'use strict';

// Measurements consume complete timestamped CSV rows. The transport owns
// port selection, locking, byte delivery and cleanup. No output is requested.
function DeckInstrumentStream(hardware,baudRate,report,signal) {
  const decoder=new TextDecoder('utf-8',{fatal:true});
  let bytes=0,tail='',text='',lines=0;
  function receive(value) {
    bytes+=value.byteLength;
    if (bytes>DeckMeasurements.limit) throw Error('Capture stopped at 256 KiB. Check the last complete row.');
    const parts=(tail+decoder.decode(value,{stream:true})).split('\n');
    tail=parts.pop();
    if (!parts.length) return;
    for (const line of parts) {
      if (lines===501) throw Error('Capture stopped after 501 lines. Use up to 500 data rows.');
      text+=line+'\n';
      lines++;
    }
    report(text,lines);
  }
  const session=hardware.connect({owner:'Measurement capture',baudRate,receive,signal});
  return {stop:session.stop,done:session.done.then(()=>{
    try {return {tail:!!(tail+decoder.decode())};}
    catch {return {tail:true};} // Stopped within a multibyte character.
  })};
}

function DeckMeasurementView(calibrate,signal) {
  const M=DeckMeasurements,S=DeckStudy,E=DeckExperiment;
  const $=key=>document.getElementById('me-'+key);
  const dock=document.getElementById('wb-center');
  const fmt=n=>Number.isFinite(n)?String(+n.toPrecision(6)):'—';
  const date=new Date();
  const today=new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,10);
  const hardware=DeckHardware.browser();
  let api,state,preview,job,saving=false,acquiring,stream,visible=false,expanded=false;
  let table,rows=[],sample=false,source='Manual entry',raw;
  const readings=()=>raw??$('text').value;
  const ui={available:false,bind:bridge=>{api=bridge;},sync,show};
  function el(parent,tag,text) {
    const node=document.createElement(tag);
    if (text!=null) node.textContent=text;
    parent.append(node);
    return node;
  }
  function button(parent,title,click) {
    const b=el(parent,'button',title);
    b.className='btn';b.onclick=click;
    return b;
  }
  function options(select,items,value) {
    select.replaceChildren();
    for (const [k,v] of items) select.add(new Option(v,String(k)));
    if (value!=null && items.some(([k])=>String(k)===String(value))) select.value=String(value);
  }
  function notice(text='',error=false) {
    $('message').textContent=text;
    $('message').dataset.error=String(error);
  }
  function fail(e) {
    notice(e.message||'Unable to complete the measurement.',true);
    $('message').scrollIntoView?.({block:'nearest'});
  }
  function expand(value) {
    expanded=value;
    dock.toggleAttribute('data-lab-expanded',expanded);
    $('size').setAttribute('aria-pressed',expanded);
    $('size').textContent=expanded?'Restore':'Expand';
  }
  function show(on,reviewing) {
    if (reviewing) stream?.stop();
    if (on===visible) return;
    visible=on;
    if (!on) {expand(false);stream?.stop();}
    else if (!state?.book && !state?.busy) api.reload();
  }
  function cancel() {
    job?.runner?.close();
    job=null;
    preview=null;
    $('review').hidden=true;
    $('export').onclick=null;
    $('results').replaceChildren();
    $('real').checked=false;
    notice();
  }
  function controls() {
    if (!state) return;
    const locked=!!(job || acquiring || saving || state.busy);
    const unavailable=!!(state.active || locked || !state.book || state.issue);
    const invalid=!state.record || state.record.snapshot.fault || state.record.run.now>60000;
    for (const id of ['form','map','context','reload','parse']) $(id).disabled=locked;
    $('raw').disabled=locked || !$('text').value || sample;
    $('open').disabled=$('example').disabled=locked || !!$('text').value;
    $('calibrate').hidden=!state.model?.fields.size;
    $('calibrate').disabled=locked;
    $('preview').disabled=unavailable || invalid;
    $('cancel').hidden=!job;
    $('save').disabled=unavailable || !$('real').checked || sample || !preview?.source;
    $('connect').disabled=locked || !!hardware.unavailable || hardware.state.phase!=='idle' || !!$('text').value;
    $('disconnect').disabled=!stream;
    $('baud').disabled=locked;
    $('add').disabled=rows.length>=Math.min(8,(table?.columns.length||1)-1,state.model?.outputs.size||0);
    for (const b of $('log').querySelectorAll('button[data-edit]')) b.disabled=unavailable;
  }
  function sync(next) {
    const changed=state?.plan!==next.plan,changedBook=state?.book!==next.book;
    if (changed || changedBook || state?.record!==next.record || state?.active!==next.active) cancel();
    state=next;
    const {plan,model,record,active,issue}=next;
    if (!ui.available || !model || plan?.problem) {stream?.stop();return;}
    if (changed) {
      stream?.stop();
      unmap();
      options($('feed'),model.sources.map(s=>[s.id,s.label+' · '+s.v+' V nominal']));
      $('volts').value='';
    }
    $('run').textContent=active?'Simulation active':record?'Stopped · '+record.run.now+' ms':'No stopped simulation';
    $('state').textContent=issue || (active?'Stop the simulation to compare readings.':
      !record?'Run and stop the simulation to record its inputs, or compare an archived run below.':
      record.snapshot.fault || record.run.now>60000?'Use a fault-free simulation of up to 60 seconds.':
      record.run.actions.length+' timed inputs · '+(model.fields.size?'Compare readings here and fit saved runs under Calibration.':
        'Comparison only. This setup has no adjustable calibration parameters.'));
    if (changed || changedBook) archive();
    if (table) range();
    controls();
  }
  function invalidate() {
    if (saving || job) return;
    cancel();controls();
  }
  function unmap() {
    table=null;rows=[];
    $('fields').replaceChildren();
    $('map').hidden=$('context').hidden=true;
    invalidate();
  }
  function reset() {
    sample=false;raw=undefined;
    $('text').value='';
    $('text').readOnly=false;
    $('date').value=today;
    $('received').textContent='';
    for (const id of ['name','instrument','notes','specimen','volts']) $(id).value='';
    $('role').value='fit';
    $('unit').value='ms';$('shift').value=$('zero').value='0';
    $('source').textContent=source='Manual entry';
    unmap();
  }
  function download(name,content,type='text/csv') {
    DeckResources.download(name,new Blob([content],{type:type+';charset=utf-8'}));
  }
  function archive() {
    const {book}=state;
    const list=$('log');
    list.replaceChildren();
    const records=book?.captures||[];
    $('count').textContent=book?records.length+(records.length===1?' physical run':' physical runs')+
      ' · '+book.trials.length+' / 16 calibration trials':'';
    for (const c of records) {
      const trials=book.trials.filter(t=>t.capture===c.name);
      const entry=el(list,'details');
      el(entry,'summary',c.name+' · '+(c.role==='fit'?'Fit':'Check')+' · '+c.date+' · '+trials.length+' channels');
      el(entry,'p',[c.specimen,c.instrument,c.source,c.feed+' · '+c.volts+' V',c.notes].join(' · '));
      const {column,unit,zero,shift}=c.clock;
      const {columns}=M.parse(c.text);
      el(entry,'p',columns[column]+' in '+unit+' · program start '+zero+' · offset '+shift+' ms · '+trials[0].run.now+' ms run');
      c.mapping.forEach((m,i)=>el(entry,'p',columns[m.column]+' ('+m.input+') → '+m.label+
        ' · ±'+fmt(m.tolerance)+' '+m.unit+' · '+trials[i].points.length+' readings'));
      const bar=el(entry,'div');bar.className='lab-row';
      button(bar,'Compare again',()=>compare(c,trials)).dataset.edit='';
      button(bar,'Original text',()=>download('measurements.txt',c.text,'text/plain'));
      const remove=button(bar,'Remove run',async()=>{
        if (remove.textContent!=='Confirm removal') {remove.textContent='Confirm removal';return;}
        await persist(null,trials,book);
      });
      remove.dataset.edit='';
    }
  }
  async function persist(c,trials,book) {
    if (saving || job) return;
    saving=true;controls();
    try {
      if (c) {
        const p=await api.program();
        if (!preview || !E.matches(trials[0].snapshot,E.capture({...state.plan,program:p})))
          throw Error('Setup changed. Compare again.');
      }
      await api.save(c,trials,book);
      if (c) {reset();$('entry').open=false;}
      $('log').scrollIntoView?.({block:'start'});
      notice(c?'Saved '+c.name+' with its original readings and timed inputs.':'Physical run removed.');
    } catch (e) {fail(e);}
    finally {saving=false;controls();}
  }
  $('save').onclick=()=>{
    if (!$('save').disabled && preview?.source && !sample) return persist(preview.source,preview.trials,preview.book);
  };
  $('real').onchange=controls;
  $('reload').onclick=()=>api.reload();
  $('calibrate').onclick=calibrate;
  $('size').onclick=()=>expand(!expanded);
  $('cancel').onclick=()=>{cancel();controls();notice('Comparison cancelled.');};
  $('entry').addEventListener('input',invalidate,{signal});
  $('text').oninput=()=>{raw=undefined;$('source').textContent=source='Manual entry';unmap();};
  $('clear').onclick=reset;
  $('raw').onclick=()=>download('measurement-log.txt',readings(),'text/plain');
  $('template').onclick=()=>download('measurement-template.csv','ms,value\r\n');
  $('open').onclick=()=>$('file').click();
  $('file').onchange=async()=>{
    const file=$('file').files[0];
    if (!file) return;
    acquiring=true;controls();
    try {
      if (file.size>M.limit) throw Error('Select a file up to 256 KiB.');
      const text=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await file.arrayBuffer());
      $('text').value=raw=text;
      $('source').textContent=source='File · '+file.name.slice(0,160);
      map();
    } catch (e) {fail(e);}
    finally {acquiring=false;$('file').value='';controls();}
  };
  options($('baud'),DeckHardware.rates.map(n=>[n,n]),115200);
  const support=$('support').textContent;
  hardware.observe(({phase,owner,device})=>{
    $('support').textContent=hardware.unavailable?
      hardware.unavailable+' Import a CSV or paste timestamped readings instead.':
      owner && owner!=='Measurement capture'?owner+' is using the serial connection. Disconnect it first.':support;
    if (phase==='connected' && owner==='Measurement capture')
      $('received').textContent=device+' · Waiting for timestamped rows…';
    controls();
  },signal);
  $('connect').onclick=async()=>{
    if ($('connect').disabled || acquiring || $('text').value) return;
    acquiring=true;
    const baud=Number($('baud').value);
    notice();
    $('received').textContent='Select the instrument port…';
    try {
      stream=DeckInstrumentStream(hardware,baud,(text,count)=>{
        $('source').textContent=source='Serial · '+baud+' baud';
        $('text').value=raw=text;
        $('received').textContent=count+' complete lines';
      },signal);
      controls();
      const end=await stream.done;
      if (signal.aborted) return;
      if ($('text').value) map();
      notice(end.tail?'Discarded an incomplete final line. Review the captured readings.':'Port closed.');
    } catch (error) {
      if (!signal.aborted) notice(DeckHardware.message(error),error.name!=='NotFoundError');
    } finally {
      acquiring=false;stream=null;
      if (!signal.aborted) {
        if (!$('text').value) $('received').textContent='No complete rows received.';
        controls();
      }
    }
  };
  $('disconnect').onclick=()=>stream?.stop();
  signal.addEventListener('abort',cancel,{once:true});
  window.addEventListener('pagehide',cancel,{signal});
  function clock() {
    return {column:+$('time').value,unit:$('unit').value,zero:$('zero').valueAsNumber,shift:$('shift').valueAsNumber};
  }
  function range() {
    try {
      const times=M.align(table,clock(),state.record?.run.now??60000);
      $('range').textContent=times.length+' rows · '+times[0]+' – '+times.at(-1)+' ms';
    } catch (e) {$('range').textContent=e.message;}
  }
  function addChannel(preferred,tolerance) {
    const row=el($('fields'),'div');
    row.className='me-fields';
    function select(label) {return el(el(row,'label',label),'select');}
    const col=select('Data column'),out=select('Simulation channel'),input=select('Input unit');
    const limit=el(row,'label');
    const title=el(limit,'span','Tolerance');
    const error=el(limit,'input');error.type='number';error.min=0;error.step='any';
    const used=new Set([+$('time').value,...rows.map(r=>+r.col.value)]);
    const column=table.columns.findIndex((_,i)=>!used.has(i));
    options(col,table.columns.map((name,i)=>[i,name]).filter(([i])=>i!==+$('time').value),column);
    const outputs=state.model.outputs;
    const hint=table.columns[column]?.replace(/ \([^)]+\)$/,'');
    options(out,[['','Choose a channel…'],...[...outputs.values()].map(q=>[q.id,q.label+' ('+q.unit+')'])],
      preferred || (outputs.has(hint)?hint:''));
    function units() {
      const unit=outputs.get(out.value)?.unit;
      options(input,unit?M.units(unit).map(u=>[u,u]):[]);
      title.textContent='Tolerance'+(unit?' ('+unit+')':'');
      error.value='';
    }
    out.onchange=units;units();
    if (tolerance) error.value=String(tolerance);
    const map={col,read(){
      const q=outputs.get(out.value);
      if (!q) throw Error('Choose a simulation channel for each column.');
      return {column:+col.value,metric:q.id,label:q.label,unit:q.unit,input:input.value,tolerance:error.valueAsNumber};
    }};
    rows.push(map);
    button(row,'Remove',()=>{
      row.remove();rows=rows.filter(r=>r!==map);invalidate();
    });
    controls();
  }
  function map(preferred,tolerance) {
    unmap();
    table=M.parse(readings());
    options($('time'),table.columns.map((v,i)=>[i,v]));
    $('map').hidden=$('context').hidden=false;
    range();
    addChannel(preferred,tolerance);
  }
  $('parse').onclick=()=>{try {map();} catch (e) {fail(e);}};
  $('first').onclick=()=>{
    $('zero').value=String(table.rows[0][+$('time').value]??'');
    $('shift').value='0';
    invalidate();range();
  };
  $('time').onchange=()=>{
    rows=[];$('fields').replaceChildren();addChannel();range();
  };
  for (const id of ['unit','shift','zero']) $(id).oninput=range;
  $('add').onclick=()=>{addChannel();invalidate();};
  $('example').onclick=()=>{
    const outputs=state.model.outputs;
    const key=['voltage/breadboard/A5','pan/angle','servo/angle','feed/@lead/ma'].find(id=>outputs.has(id))||outputs.keys().next().value;
    const unit=outputs.get(key).unit;
    const end=Math.max(2,state.record?.run.now||100);
    const values=unit==='°'?[90,91,92]:unit==='V'?[2.48,2.52,2.47]:[1,2,3];
    raw=undefined;
    $('text').value=['ms,sample',...values.map((v,i)=>Math.floor(end*i/2)+','+v)].join('\n');
    sample=true;$('text').readOnly=true;
    $('source').textContent=source='Synthetic sample · preview only';
    $('name').value='Example';
    $('specimen').value='Synthetic';
    $('instrument').value='Illustration';
    $('notes').value='Generated for preview only';
    $('volts').value=String(state.model.sources[0].v);
    map(key,unit==='V'?.05:1);
    notice('Synthetic data cannot be saved as measurements. Clear the form to start your own test.');
  };
  function sourceData() {
    const value=id=>$(id).value.trim();
    return {name:value('name'),role:value('role'),instrument:value('instrument'),date:value('date'),
      notes:value('notes'),specimen:value('specimen'),source,text:readings(),feed:value('feed'),
      volts:$('volts').valueAsNumber,saved:Date.now(),clock:clock(),mapping:rows.map(r=>r.read())};
  }
  $('preview').onclick=()=>{
    if ($('preview').disabled) return;
    try {
      const c=sourceData();
      return compare(c,M.trials(c,state.record),true);
    } catch (e) {fail(e);}
  };
  async function compare(c,trials,fresh=false) {
    if (job || acquiring || saving || state.busy || state.active) return;
    cancel();
    const ticket=job={},book=state.book;
    controls();
    notice('Replaying the recorded inputs at the measurement times…');
    try {
      const program=await api.program();
      if (ticket!==job) return;
      const p={...state.plan,program},ref=trials[0].snapshot;
      if (fresh && !E.matches(ref,E.capture(p))) throw Error('Repeat the simulation with the current settings first.');
      const runner=ticket.runner=S.runner(p);
      const data=await S.compare(p,trials,runner.evaluate);
      if (ticket!==job) return;
      const baseline=data.original?null:await S.compare(E.rebuild(ref,program),trials,runner.evaluate);
      if (ticket!==job) return;
      report(c,trials,data,baseline);
      preview={book,trials,source:fresh?c:null};
      $('review').hidden=false;
      $('confirm').hidden=!fresh || sample;
      if (!fresh) $('entry').open=false;
      const v=p.routing.power.sources.find(f=>f.id===c.feed).v;
      notice([fresh && sample?'Synthetic preview only.':'',data.original?'Recorded setup.':'Current settings compared with the recorded setup.',
        'Measured '+c.volts+' V · nominal '+v+' V.',data.partial?'Incomplete power model.':'',data.over?'Simulated supply budget exceeded.':''].filter(Boolean).join(' '));
      $('message').scrollIntoView?.({block:'nearest'});
    } catch (e) {if (ticket===job) fail(e);}
    finally {
      ticket.runner?.close();
      if (ticket===job) {job=null;controls();}
    }
  }

  function report(c,trials,data,baseline) {
    const csv=[['run','role','channel','unit','ms','measured','original model','current model','current − measured','tolerance','within tolerance']];
    $('title').textContent=c.name+' · '+(c.role==='check'?'Independent check':'Fitting')+' · '+data.results.filter(r=>r.pass).length+' / '+trials.length+' within tolerance';
    const times=M.align(M.parse(c.text),c.clock,trials[0].run.now);
    data.results.forEach((result,i)=>{
      const t=trials[i],before=baseline?.results[i],unit=t.unit;
      const block=el($('results'),'article');
      el(block,'strong',t.label+' ('+unit+') · '+(result.pass?'Within tolerance':'Review'));
      const measured=t.points.map(p=>p[1]);
      const mean=measured.reduce((a,b)=>a+b)/measured.length;
      el(block,'p',measured.length+' readings · '+(times.length-measured.length)+' missing · mean '+fmt(mean)+
        ' · range '+fmt(Math.min(...measured))+' to '+fmt(Math.max(...measured)));
      el(block,'p','RMSE '+(before?fmt(before.rmse)+' → ':'')+fmt(result.rmse)+' · bias '+fmt(result.bias)+
        ' · max |error| '+fmt(result.max)+' · tolerance ±'+fmt(t.tolerance)+' '+unit);
      const index=new Map(t.points.map(([ms],i)=>[ms,i]));
      const points=times.map(ms=>{
        const j=index.get(ms);
        if (j==null) {
          csv.push([c.name,c.role,t.metric,unit,ms,null,null,null,null,t.tolerance,'missing']);
          return [ms,null,null,null];
        }
        const value=measured[j],prediction=result.values[j],original=before?.values[j]??prediction;
        const error=prediction-value,pass=Math.abs(error)<=t.tolerance;
        csv.push([c.name,c.role,t.metric,unit,ms,value,original,prediction,error,t.tolerance,pass?'yes':'no']);
        return [ms,value,prediction,original];
      });
      plot(block,t,points,!!before);
      const details=el(block,'details');el(details,'summary','Values and signed errors');
      const area=el(details,'div');area.className='me-table';
      const table=el(area,'table'),head=el(el(table,'thead'),'tr'),body=el(table,'tbody');
      for (const key of ['ms','Measured',...(before?['Original']:[]),'Current','Error','Result']) el(head,'th',key).scope='col';
      for (const [ms,v,p,b] of points) {
        const tr=el(body,'tr'),err=v==null?null:p-v;
        const bad=err!=null && Math.abs(err)>t.tolerance;
        if (bad) tr.dataset.outside='';
        for (const n of [ms,v,...(before?[b]:[]),p,err]) el(tr,'td',fmt(n));
        el(tr,'td',v==null?'Missing':bad?'Outside':'Within');
      }
    });
    $('export').onclick=()=>download('measurement-comparison.csv',DeckLab.csv(csv));
  }
  function plot(block,t,points,baseline) {
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    block.append(svg);
    svg.setAttribute('viewBox','0 0 580 202');
    svg.setAttribute('role','img');
    svg.setAttribute('aria-label',t.label+' over time. Read the values and errors in the table below.');
    function draw(tag,attrs,text) {
      const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
      for (const [key,v] of Object.entries(attrs)) n.setAttribute(key,v);
      if (text) n.textContent=text;
      svg.append(n);
    }
    const values=points.flatMap(p=>p.slice(1).filter(Number.isFinite));
    const lo=Math.min(...values)-t.tolerance,hi=Math.max(...values)+t.tolerance;
    const start=points[0][0],end=points.at(-1)[0];
    const x=ms=>end===start?310:74+(ms-start)/(end-start)*482;
    const y=v=>158-(v-lo)/(hi-lo||1)*120;
    const label=(x,y,text,fill='#becbd8',anchor='start')=>draw('text',{x,y,fill,'text-anchor':anchor},text);
    for (let i=0;i<5;i++) {
      const v=lo+i*(hi-lo)/4;
      label(65,y(v)+4,fmt(v),'#becbd8','end');
      draw('path',{d:'M74 '+y(v)+'H556',stroke:'#32455b'});
    }
    label(74,184,start+' ms');
    if (end!==start) label(556,184,end+' ms','#becbd8','end');
    for (const [i,color,name,pos] of [[3,'#b3bde5','Original setup',354],[2,'#53dfcb','Simulation',222],[1,'#ffcb67','Measured',74]]) {
      if (i===3 && !baseline) continue;
      label(pos,21,name,color);
      let path='',move=true;
      for (const point of points) {
        if (point[i]==null) {move=true;continue;}
        const cx=x(point[0]),cy=y(point[i]);
        path+=(move?'M':'L')+cx+' '+cy;
        if (i===1 || move) draw('circle',{cx,cy,r:i===1?2.7:2,fill:color});
        move=false;
      }
      draw('path',{d:path,stroke:color,fill:'none','stroke-width':1.7,'stroke-dasharray':i===3?'6 4':'none'});
    }
  }
  reset();
  return ui;
}
