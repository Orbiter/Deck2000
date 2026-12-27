'use strict';

function DeckTwinView(vfs,id) {
  const T=DeckTwin, store=T.open(vfs,id),$=key=>document.getElementById('twin-'+key);
  const number=x=>Number.isFinite(x)?String(+x.toPrecision(5)):'—';
  const save=(file,content,type='text/csv')=>DeckResources.download(file,new Blob([content],{type:type+';charset=utf-8'}));
  let plan,program,active,busy=false,pool,book,report,score,revision=0;
  function add(parent,tag,text) {
    const node=document.createElement(tag);
    if (text!==undefined) node.textContent=text;
    parent.append(node);
    return node;
  }
  function table(parent,head) {
    const wrap=add(parent,'div');
    wrap.className='twin-table';
    const table=add(wrap,'table');
    const header=add(add(table,'thead'),'tr');
    for (const label of head) add(header,'th',label);
    const body=add(table,'tbody');
    return (...values)=>{
      const row=add(body,'tr');
      return values.map(value=>add(row,'td',value));
    };
  }
  const limits=table($('limits'),['Worst error','Uncertainty ±','Limit']);
  const inputs=T.metrics.map(({key,label,unit})=>{
    const title=label+' ('+unit+')';
    const [,u,l]=limits(title,'','');
    function input(cell,what) {
      const field=add(cell,'input');
      field.type='number'; field.step='any'; field.min=0;
      field.setAttribute('aria-label',title+' '+what);
      return field;
    }
    return {key,uncertainty:input(u,'uncertainty'),limit:input(l,'limit')};
  });
  const benefit=add($('limits'),'label','Minimum useful reduction in peak roll (°)');
  const minChange=add(benefit,'input');
  minChange.type='number';minChange.min=0;minChange.step='any';
  function controls() {
    $('run').disabled=busy || active;
    $('cancel').hidden=!pool;
    $('reload').disabled=busy;
    $('trace').disabled=!report;
    $('export').disabled=busy || !score;
    $('form').disabled=busy || active || !score || !!book;
    $('import').disabled=busy || active || !book || !score || book.trials.length>=12;
  }
  function render() {
    const root=$('result');
    root.replaceChildren();
    $('log').replaceChildren();
    $('state').textContent=score?'Software checks passed · '+score.status+' · '+score.decision:
      book?'Protocol registered · Run comparison to verify the saved conditions.':'Physical validation pending · Run the software checks first.';
    $('locked').textContent=book?'Registered '+new Date(book.registered).toLocaleString()+' · '+book.trials.length+' of 12 records saved.':'';
    if (book) {
      minChange.value=book.protocol.minChange;
      $('setup').value=book.protocol.setup;
      $('basis').value=book.protocol.basis;
      for (const {key,limit,uncertainty} of inputs) {
        const pair=book.protocol.limits[key];
        limit.value=pair.limit;uncertainty.value=pair.uncertainty;
      }
    }
    controls();
    if (!score) return;
    const {A,B,mass}=report;
    add(root,'p','Modeled mass '+number(mass.modelG)+' g including payload. The catalog has measured weights for '+
      mass.measured+' of '+mass.placements+' placements ('+number(mass.measuredG)+' g). Other weights are estimated. '+
      (mass.overrides?mass.overrides+' group weights overridden.':''));
    const {calibration,feedback,released}=A.summary;
    add(root,'p',report.record.run.now+' ms · '+calibration+' calibration samples · '+feedback+' feedback updates · '+
      released+' outputs released. Replay matched. The push changed the IMU and '+
      report.control.changed.length+' servo commands at '+report.control.afterMs+' ms.');
    const row=table(root,['Simulation','A · 25%','B · 50%','B − A']);
    for (const [k,name] of [['peak','Sampled peak |roll| (°)'],['delay','Left roll response (ms)'],
      ['slipLeft','Left slip (mm)'],['slipRight','Right slip (mm)'],['current','Peak servo supply (mA)'],['energy','Energy (mWh)']]) {
      const a=A.summary[k],b=B.summary[k];
      row(name,number(a),number(b),a===null || b===null?'—':number(b-a));
    }
    const contacts=s=>s.contacts.map(c=>c.events.length || (c.start?'loaded':'unloaded')).join(' / ');
    row('Foot transitions · L / R',contacts(A.summary),contacts(B.summary),'');
    chart(root,A.data.roll,B.data.roll);
    add(root,'p','Peak roll difference '+number(Math.abs(score.gap))+'°. '+
      (score.margin==null?'A ranking requires two independent runs per gait within the registered limits.':
        'Combined observed error and uncertainty ±'+number(score.margin)+'°. The remaining difference must exceed '+number(score.minChange)+'°.'));
    if (book) {
      const {bounds,counts}=score;
      const worst=table(root,['Error + uncertainty','A · '+counts.A+' trials','B · '+counts.B+' trials','Limit']);
      for (const {key,label,unit} of T.metrics) {
        const {limit}=book.protocol.limits[key];
        const values=[bounds.A?.[key],bounds.B?.[key]];
        const cells=worst(label+' ('+unit+')',...values.map(v=>v==='mismatch'?v:v===null?'untested':number(v)),number(limit));
        values.forEach((v,i)=>cells[i+1].toggleAttribute('data-outside',v==='mismatch' || v>limit));
      }
      for (const [i,t] of score.trials.entries()) {
        const {date,notes}=book.trials[i];
        const detail=add($('log'),'details');
        add(detail,'summary',t.gait+' · '+t.name+' · '+date+' · peak '+number(t.peak)+'°');
        add(detail,'p',notes);
        chart(detail,report[t.gait].data.roll,T.read(book.trials[i].text).roll,t.gait);
        const row=table(detail,['Signal','Worst error','Channel','Time (ms)','Model','Measured']);
        for (const {key,label,unit} of T.metrics) {
          const value=t.errors[key],point=t.worst[key];
          row(label,value===null?'untested':value==='mismatch'?value:number(value)+' '+unit,
            point?.id||'—',point?.ms??'—',number(point?.expected),number(point?.actual));
        }
      }
    }
  }
  function chart(root,a,b,gait) {
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 640 164');
    svg.setAttribute('role','img');
    svg.setAttribute('aria-label',(gait?'Simulated and measured':'Simulated')+
      ' torso roll in degrees over time. The shaded interval shows the lateral push.');
    root.append(svg);
    const max=Math.max(1,Math.ceil(Math.max(...a.map(Math.abs),...b.map(Math.abs))));
    const x=t=>42+(t-1450)*580/4910,y=v=>85-53*v/max;
    function draw(tag,attrs,text) {
      const node=document.createElementNS(svg.namespaceURI,tag);
      for (const [k,v] of Object.entries(attrs)) node.setAttribute(k,v);
      if (text) node.textContent=text;
      svg.append(node);
    }
    const label=(x,y,text,fill='#dce6f6')=>draw('text',{x,y,fill},text);
    draw('rect',{x:x(2300),y:29,width:x(2420)-x(2300),height:112,fill:'#fff',opacity:.12});
    for (const n of [-max,0,max]) {
      draw('line',{x1:42,y1:y(n),x2:622,y2:y(n),stroke:'#506078'});
      label(6,y(n)+4,n+'°');
    }
    for (const [v,color,name,pos] of [[a,'#69dfd2',gait?'Model '+gait:'A · 25%',42],[b,'#ffb567',gait?'Measured':'B · 50%',152]]) {
      label(pos,18,name,color);
      draw('polyline',{fill:'none',stroke:color,'stroke-width':1.7,
        points:v.map((n,i)=>x(T.times[i]).toFixed(2)+','+y(n).toFixed(2)).join(' ')});
    }
    label(286,18,'Torso roll · push at 2.30 s');
    for (const t of [1450,3000,4500,6360]) label(x(t)-23,157,(t/1000).toFixed(2)+' s');
  }

  async function task(action) {
    if (busy) return;
    busy=true;
    $('message').textContent='';
    controls();
    const epoch=revision;
    const current=()=>{
      if (epoch!==revision || program!==plan.program) throw Error('Circuit changed. Run the comparison again.');
    };
    try {await action(current);}
    catch (error) {$('message').textContent=error.message;}
    finally {
      pool?.close();
      pool=null;busy=false;
      render();
    }
  }
  const calibration=()=>DeckStudy.open(vfs,id).read();
  $('run').onclick=()=>task(async current=>{
    report=score=null;
    render();
    book=await store.read();
    current();
    pool=DeckStudy.runner(plan);
    controls();
    const next=await T.run(plan,pool.evaluate,text=>{$('state').textContent=text;});
    const result=T.assess(next,book,book?await calibration():null);
    current();
    report=next;score=result;
  });
  $('cancel').onclick=()=>pool?.close();
  $('reload').onclick=()=>task(async current=>{
    score=report=book=null;
    book=await store.read();
    current();
  });
  async function persist(next,current) {
    const result=T.assess(report,next,await calibration());
    current();
    await store.save(next);
    book=next;
    current();
    score=result;
  }
  $('lock').onclick=()=>task(async current=>{
    const limits=Object.fromEntries(inputs.map(({key,limit,uncertainty})=>[key,{limit:limit.valueAsNumber,uncertainty:uncertainty.valueAsNumber}]));
    const protocol={limits,minChange:minChange.valueAsNumber,setup:$('setup').value.trim(),basis:$('basis').value.trim()};
    await persist(T.register(report,protocol),current);
    $('protocol').open=false;
    $('evidence').open=true;
  });
  $('trial').onclick=()=>task(async current=>{
    const file=$('file').files[0];
    if (!file || file.size>DeckMeasurements.limit) throw Error('Select a physical CSV up to 256 KiB.');
    const t={gait:$('gait').value,name:$('name').value.trim(),date:$('date').value,notes:$('notes').value.trim(),
      physical:$('real').checked,saved:Date.now(),text:await file.text()};
    current();
    await persist({...book,trials:book.trials.concat(t)},current);
    $('real').checked=false;
    $('name').value=$('file').value=$('gait').value='';
  });
  $('template').onclick=()=>save('duo-measurement.csv',T.csv());
  $('trace').onclick=()=>save('duo-simulated.csv',T.csv(report));
  $('export').onclick=()=>save('duo-validation.json',JSON.stringify({assessment:score,
    ...book?{evidence:book}:{simulation:report}},null,2),'application/json');
  function present(live,visible) {
    if (plan!==live.plan || program!==live.plan.program) {
      revision++;
      pool?.close();
      plan=live.plan;program=plan.program;
      report=score=null;
      render();
    }
    if (visible && active!==live.active) {
      active=live.active;
      controls();
    }
  }
  return {present};
}
