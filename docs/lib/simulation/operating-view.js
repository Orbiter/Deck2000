'use strict';

// The transport and the breadboard are two views of the same worker frame.
// A gesture belongs to the worker that accepted it, never to the design.
function DeckOperatingPanel(el,shape,listen,send,svg) {
  const box=el('operating'),picker=el('operating-part'),name=el('operating-name');
  const range=el('wiper'),contact=el('contact'),reset=el('operating-default');
  const value=el('operating-value'),reading=el('operating-reading');
  let controls=[],selected,frame,owner,routing;
  const text=(node,s)=>{if (node.textContent!==s) node.textContent=s;};
  const format=v=>typeof v==='boolean'?(v?'Closed':'Open'):v+'%';
  const position=(c,sample)=>sample?.operating?.[controls.indexOf(c)]??c.initial;
  function configure(plan) {
    routing=plan?.problem?null:plan?.routing;
    controls=routing?.controls||[];
    selected=controls[0];
    owner=frame=null;
    box.hidden=!selected;
    range.disabled=contact.disabled=reset.disabled=true;
    picker.replaceChildren(...controls.map(c=>new Option(c.id,c.id)));
    picker.hidden=controls.length<2;
    name.hidden=!picker.hidden;
    show();
  }
  function show() {
    if (!selected) return;
    const c=selected,v=position(c,frame),toggle=c.kind==='closed';
    if (picker.value!==c.id) picker.value=c.id;
    text(name,c.id);
    range.hidden=toggle;
    range.disabled=toggle || !owner;
    contact.hidden=!toggle;
    contact.disabled=!toggle || !owner;
    if (toggle) {
      text(contact,v?'Open switch':'Close switch');
      contact.setAttribute('aria-label',c.id+' switch closed');
      contact.setAttribute('aria-pressed',String(v));
    } else {
      if (range.value==='' || +range.value!==v) range.value=String(v);
      range.setAttribute('aria-valuetext',format(v));
      range.title=c.id+' · Drag the dial in Select or adjust with the arrow keys.';
    }
    text(value,format(v));
    reset.disabled=!owner || v===c.initial;
    text(reset,'Design · '+format(c.initial));
    const volts=frame?.voltage?.[c.net];
    const external=routing.instruments?.find(d=>d.kind==='adc' && d.input===c.net);
    const counts=c.adc!=null?frame?.adc?.[c.adc]:external && frame?.instrumentData?.[external.id]?.counts;
    const label=c.adc!=null?routing.labels[c.adc]:external?'ADS1115':'';
    text(reading,!frame?'Run or step to adjust':
      (Number.isFinite(volts)?volts.toFixed(3)+' V':'Floating')+(label?' · Last '+label+' '+(counts??'—'):''));
  }
  function draw(sample,worker) {
    frame=sample;
    owner=worker;
    show();
  }
  function change(c,v) {
    const input={id:c.id,[c.kind]:v};
    if (owner && DeckOperatingInput(input)) send('trigger',input);
  }
  listen(picker,'change',()=>{
    selected=controls.find(c=>c.id===picker.value)||controls[0];
    show();
  });
  listen(range,'input',()=>{if (!range.disabled) change(selected,Math.round(range.valueAsNumber*10)/10);});
  listen(contact,'click',()=>{if (!contact.disabled) change(selected,!position(selected,frame));});
  listen(reset,'click',()=>{if (!reset.disabled) change(selected,selected.initial);});

  // Keep the generator SVG intact. Only cover the moving portion of the
  // dial, leaving its rim, all wire handles and all three pins accessible.
  function overlay(parent,id) {
    const c=controls.find(item=>item.id===id);
    if (!c) return;
    const node=shape(parent,'g',{}),title=shape(node,'title',{});
    const toggle=c.kind==='closed',{cx,cy,r,angle}=DeckPotentiometer.dial;
    let marker;
    if (toggle) {
      // The KCD1 illustration shows the rear. Stay between its two lugs.
      shape(node,'rect',{x:58,y:148,width:77,height:31,rx:5,fill:'#15202a',stroke:'#9baebe'});
      marker=shape(node,'text',{x:96.5,y:169,'text-anchor':'middle','font-size':15});
    } else {
      shape(node,'circle',{cx,cy,r,fill:'#202c39'});
      marker=shape(node,'path',{d:'M'+cx+' '+cy+'v-19',stroke:'#ffcf24','stroke-width':4.5,'stroke-linecap':'round'});
    }
    return {node,draw(sample) {
      const v=position(c,sample);
      node.setAttribute('display',sample?'inline':'none');
      node.setAttribute('pointer-events',owner?'all':'none');
      if (owner) node.setAttribute('data-operate',id);
      else node.removeAttribute('data-operate');
      text(title,id+' · '+format(v)+(owner?(toggle?' · Click to toggle':' · Drag to turn'):''));
      if (toggle) {
        text(marker,format(v));
        marker.setAttribute('fill',v?'#6bf5bc':'#ffcf24');
      } else {
        marker.setAttribute('data-position',v);
        marker.setAttribute('transform','rotate('+angle(v)+' '+cx+' '+cy+')');
      }
    }};
  }
  function operate(node) {
    const c=controls.find(item=>item.id===node.dataset.operate),run=owner;
    if (!run || !c) return;
    selected=c;
    show();
    if (c.kind==='closed') return {finish(e,moved) {
      if (!moved && run===owner) change(c,!position(c,frame));
    }};
    let last=position(c,frame);
    function turn(e) {
      const matrix=node.getScreenCTM();
      if (run!==owner || !matrix) return;
      const p=svg.createSVGPoint();
      p.x=e.clientX;p.y=e.clientY;
      const next=DeckPotentiometer.dial.turn(p.matrixTransform(matrix.inverse()),last);
      if (next!==last) change(c,last=next);
    }
    return {move:turn,finish:(e,moved)=>{if (!moved) turn(e);}};
  }
  // The switch's signal and ground remain distinct solver nodes even
  // when the contact is held closed. This is not a broken jumper.
  function describe(net) {
    if (net==null) return;
    const matches=controls.filter(c=>c.net===net || c.ground===net);
    if (!matches.length) return;
    if (!frame) return '';
    return matches.map(c=>c.id+' · '+format(position(c,frame))+' · Design '+format(c.initial)).join(' / ');
  }
  return {configure,draw,overlay,operate,describe};
}
