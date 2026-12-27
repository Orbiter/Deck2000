'use strict';

// Retain numbers only. Viewing a different quantity, moving the probe or
// opening a panel must never advance a device or sample a second time.
function DeckChannelHistory(channels) {
  const capacity=500,ms=new Float64Array(capacity);
  const columns=new Map(Array.from(channels.outputs.keys(),id=>[id,new Float64Array(capacity)]));
  let start=0,count=0;
  function clear() {start=count=0;}
  function append(frame) {
    const last=(start+count-1)%capacity;
    if (count && frame.now<ms[last]) clear();
    // A final stop, a pause or another input can share the latest time.
    let index=last;
    if (!count || frame.now!==ms[last]) {
      index=(start+count)%capacity;
      if (count===capacity) start=(start+1)%capacity;
      else count++;
    }
    ms[index]=frame.now;
    for (const [id,column] of columns) column[index]=channels.read(id,frame)??NaN;
  }
  function points(id) {
    const column=columns.get(id);
    return Array.from({length:count},(_,i)=>{
      const index=(start+i)%capacity,value=column[index];
      return [ms[index],Number.isFinite(value)?value:null];
    });
  }
  function csv(id) {
    return 'ms,value\n'+points(id).map(([time,value])=>time+','+(value??'')+'\n').join('');
  }
  return {append,clear,points,csv,capacity};
}

function DeckChannelPanel(el) {
  const box=el('observations'),select=el('channel'),download=el('channel-export');
  const plot=el('channel-plot'),line=el('channel-line');
  let channels,history,until;
  const visible=id=>history?.points(id).filter(([ms])=>until==null || ms<=until)||[];
  const format=n=>String(Number(n.toPrecision(6)));
  function draw() {
    if (box.hidden || !box.open) return;
    const {id,label,unit}=channels.outputs.get(select.value);
    const points=visible(id);
    const values=points.map(p=>p[1]).filter(Number.isFinite);
    const first=points[0]?.[0],last=points.at(-1)?.[0],current=points.at(-1)?.[1];
    const low=Math.min(...values),high=Math.max(...values);
    const quantity=n=>format(n)+' '+unit;
    el('channel-value').textContent=current==null?'—':quantity(current);
    el('channel-time').textContent=points.length?first+' – '+last+' ms':'';
    el('channel-range').textContent=values.length?'Min '+quantity(low)+' · Max '+quantity(high):'';
    const note=!points.length?'Run or step the simulation to see readings.':
      !values.length?'No reading in this interval.':
      (points.length===history.capacity?'Latest ':'')+points.length+' frame samples. Gaps indicate unavailable readings.';
    el('channel-note').textContent=note;
    download.disabled=!values.length || until!=null;
    plot.setAttribute('aria-label',label+' in '+unit+'. '+note);
    let path='',join=false;
    for (const [time,value] of points) {
      if (value==null) {join=false;continue;}
      const x=first===last?150:4+292*(time-first)/(last-first);
      const y=high===low?47:89-84*(value-low)/(high-low);
      path+=(join?'L':'M')+x.toFixed(2)+' '+y.toFixed(2)+(join?'':'h0');
      join=true;
    }
    line.setAttribute('d',path);
  }
  function configure(plan) {
    until=undefined;
    channels=plan.channels;
    box.hidden=!channels?.outputs.size;
    history=null;
    const previous=select.value;
    select.replaceChildren();
    if (box.hidden) return;
    history=DeckChannelHistory(channels);
    const groups=new Map();
    for (const {id,label,unit,group} of channels.outputs.values()) {
      if (!groups.has(group)) {
        const node=document.createElement('optgroup');
        node.label=group;
        select.append(node);
        groups.set(group,node);
      }
      groups.get(group).append(new Option(label+' ('+unit+')',id));
    }
    select.value=channels.outputs.has(previous)?previous:channels.outputs.keys().next().value;
    draw();
  }
  select.onchange=box.ontoggle=draw;
  download.onclick=()=>{
    if (!history || download.disabled) return;
    const name='simulation-'+select.value.replace(/[^a-z0-9_-]+/gi,'-')+'.csv';
    DeckResources.download(name,new Blob([history.csv(select.value)],{type:'text/csv;charset=utf-8'}));
  };
  return {configure,visible,reset(){until=undefined;history?.clear();draw();},
    review(ms){until=ms;draw();},append(frame){until=undefined;history?.append(frame);draw();}};
}
