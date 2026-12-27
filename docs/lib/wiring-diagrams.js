'use strict';

// Render the circuit compiler’s selected groups as controller-first SVG views.
// Only board and accessory contacts need drawing coordinates. Supply and
// preflight terminals have labels but cannot be rendered as counterparts.
const WiringDiagrams = (() => {
  const {module:part,accessory,controller,esc}=WiringArt;
  function aux(type,name) {
    const terminals={
      power:['+','−'],usb:['usb'],pack:['+','−'],'protected-3s':['P+','P−'],
      meter:['+','−'],'esp-power':['RST','EN','VCC','GND'],'esp-straps':['GPIO0','GPIO2','GPIO15']
    }[type];
    if(!terminals) return Object.assign(accessory(type,name),{type});
    const pins=Object.fromEntries(terminals.map((key,i)=>{
      const label=type.startsWith('esp-')?(i===terminals.length-1?'GND':'3.3 V'):
        type==='meter'?(i?'COM':'V'):type==='usb'?'USB':key;
      return [key,{label}];
    }));
    return {type,name,pins,source:['power','usb','protected-3s','pack'].includes(type),
      setup:['meter','esp-power','esp-straps'].includes(type)};
  }
  const colors={v:'#db323e',g:'#273245',s:'#008764',c:'#2261da',a:'#df6900',b:'#8043bd',
    yellow:'#e5af00',white:'#ffffff',brown:'#81422b',cable:'#576579'};
  // Keep the full notice on every sheet, including standalone SVG downloads.
  const warning=[
    'Verify pin assignments, polarity and electrical ratings against each manufacturer’s original documentation.',
    'Deck2000 provides this diagram without warranty and accepts no responsibility for any resulting injury or damage.'
  ].map((line,i)=>`<tspan x="480" y="${566+i*20}">${esc(line)}</tspan>`).join(' ');
  // The compiler supplies the resolved contact keys for each projection.
  function project(h,groups) {
    const boards=new Map();
    function draw(item) {
      if (!boards.has(item)) {
        const {art,key,name,detail,type}=item;
        const board=art==='controller'?controller(h):art==='module'?part(key,name,detail):
          type?aux(type,name):accessory(key,name,item.pinout,detail);
        if(type) board.type=type;
        if(item.source) board.source=true;
        if(item.railLabel) board.railLabel=item.railLabel;
        boards.set(item,board);
      }
      return boards.get(item);
    }
    return groups.map(group=>{
      const {label,note,kind}=group, left=draw(group.left), right=draw(group.right);
      const paths=group.wires.map(({a,b,color,component})=>{
        if(!left.pins[a] || !right.pins[b] || !colors[color])
          throw Error(h.name+' / '+label+' '+left.name+' '+a+' → '+right.name+' '+b);
        return {from:left.pins[a],to:right.pins[b],color,component};
      });
      return {label,left,right,paths,note,kind};
    });
  }

  // The circuit also describes supply and meter connections for validation.
  // Publish signal wiring, with local supply requirements on the same drawing.
  // A regulator or USB accessory has only a power port on the controller.
  function views(h,plan,groups) {
    if (plan.reason) return [];
    const host=groups.find(p=>p.left.name===h.name).left;
    const sheets=groups.filter(p=>p.kind==='connection');
    const rails=groups.filter(p=>p.kind==='rail');
    const start=sheets.findIndex(p=>p.left===host);
    if(start<0) throw Error('Missing controller wiring for '+h.name);
    const [first]=sheets.splice(start,1);
    sheets.unshift(first);

    // A translated signal has two distinct wires. Keep the physical chip
    // drawings as detail views, and join only documented channel pairs in
    // the overview. Never draw a continuous wire across a translator.
    const via=first.right;
    const gate=[[2,3],[5,6],[9,8],[12,11]];
    const channels={
      buffer:gate,lvc125:gate,lvc1g17:[[4,2,'←']],tc4420:[[2,7]],
      level:plan.channels ?
        [['HV1','LV1',h.tx===plan.channels[0]?'→':'↔'],['HV2','LV2',h.tx===plan.channels[0]?'←':'↔']] :
        [['LV1','HV1','→'],['LV2','HV2','↔']]
    }[via.type];
    if(via.type==='boost' || via.type==='usb-adapter') {
      // Only the USB side of this interface goes to the controller. Never
      // depict the raw battery output or regulator pads as a USB cable.
      const adapter=sheets.find(p=>p.left===via);
      const note=via.type==='boost'?
        'Discharge only. Unplug the charger. Keep B− isolated from OUT−. Verify 5 V under load before connecting the controller.':
        'Use a rated USB source adapter. Verify 5 V at the plug under load first. Never wire raw DC to the Pi header.';
      sheets.splice(0,sheets.length,{...first,label:'Via '+via.name,right:adapter.right,adapter,note});
    }
    if(channels) {
      const out=sheets.find(p=>p.left===via);
      const paths=[];
      for(const [a,b,direction='→'] of channels) {
        const input=first.paths.find(w=>w.to===via.pins[a]);
        const output=out.paths.find(w=>w.from===via.pins[b]);
        if(!input && !output) continue;
        if(!input || !output) throw Error('Incomplete '+via.name+' channel '+a);
        const mid=input.to.label+' '+direction+' '+output.from.label+
          (output.component?' · '+output.component:'');
        paths.push({from:input.from,to:output.to,color:input.color,mid});
      }
      const common=first.paths.find(w=>w.from===host.pins[h.g]);
      const ground=out.right.pins.GND || out.right.pins['−'];
      if(common && ground && via.type!=='level') {
        paths.push({from:common.from,to:ground,color:'g',mid:'Common · '+common.to.label});
      }
      const note=via.type==='buffer' ?
        'Use 5 V logic after the buffer. Join grounds. Fit 10 kΩ from each used A input to GND and 100 nF across 14 and 7.' :
        'Use the indicated interface between the boards. Join grounds. Check the following pin views before connecting power.';
      sheets.unshift({label:'Via '+via.name,left:host,right:out.right,paths,note,via});
    }

    return sheets.map(p=>{
      // Preserve polarity and terminal names, including active-low enables,
      // even when a downloaded drawing is viewed outside the guide.
      const keys=[];
      for(const r of rails) {
        if(p.adapter && p.adapter.left.type==='boost' && r.left.type==='usb') continue;
        const reverse=r.right.source && !r.left.source;
        const target=reverse?r.left:r.right;
        if(target!==p.right && target!==p.left && target!==p.via) continue;
        const source=reverse?r.right:r.left;
        const terminals=new Map();
        for(const wire of r.paths) {
          const pin=reverse?wire.to:wire.from;
          if(!terminals.has(pin)) terminals.set(pin,[]);
          terminals.get(pin).push((wire.component?wire.component+' → ':'')+(reverse?wire.from:wire.to).label);
        }
        const label=source.railLabel || source.name;
        keys.push(target.name+' · '+label+'   '+Array.from(terminals,([pin,to])=>
          pin.label+' to '+to.join(', ')).join('    /    '));
      }
      if(p.right.type==='esp-uart') keys.push('ESP-12E · 3.3 V only. Pull RST, EN, GPIO0 and GPIO2 up and GPIO15 down. Use one 10 kΩ resistor per pin.');
      return {...p,keys};
    });
  }

  // Leave the inner row of a Pi header between the outer pins. Fan horizontal
  // headers out vertically first so no wire runs along a row of contacts.
  function lead(p,side,y,peers,lane,board,cable){
    const x=(side===1?26:654)+p.x, start=80+p.y;
    const across=peers.filter(q=>q.y===p.y && q.x!==p.x && !q.inner && !p.inner);
    // A single wire can still cross unused contacts in the same row.
    const blocked=Object.values(board.pins).some(q=>q.y===p.y && (q.x-p.x)*side>0 && !q.inner && !p.inner);
    const vertical=(across.length>0 || blocked) && !p.across && !p.bank;
    const u=x+(vertical?0:side*(p.bank?28:12));
    const offset=vertical ? (p.y>220?1:-1)*(17+across.filter(q=>(q.x-p.x)*side>0).length*12) : 0;
    const opposite=p.bank && (140-p.x)*side>0;
    // Take broad ribbon and USB cables around the Pi's GPIO header.
    const wrap=cable && side===1 && p.x<155;
    const v=wrap?(p.y<130?78:521):start+(opposite?-p.bank:p.inner?7:p.across || offset);
    // Terminate on separate tracks, even when two leads share a supply.
    const track=side===1?lane:960-lane;
    const end=side===1?372:588;
    const r=Math.min(9,Math.abs(y-v)/2), dy=Math.sign(y-v)*r;
    const first=wrap?`H14 V${v}`:opposite?`H${u} V${v}`:`L${u} ${v}`;
    const path=`M${x} ${start} ${first} H${track-side*r} Q${track} ${v} ${track} ${v+dy} V${y-dy} Q${track} ${y} ${track+side*r} ${y} H${end}`;
    return {path,x,y:start};
  }

  function render(page,index,count) {
    const {left,right,paths,note,label,keys=[]}=page;
    const text=(x,y,s,size=18,c='#152e46',attrs='')=>
      `<text x="${x}" y="${y}" fill="${c}" font-size="${size}" ${attrs}>${esc(s)}</text>`;
    const named=(x,y,s)=>text(x,y,s,Math.min(18,158/String(s).length),'#162e43');
    const order=[...paths].sort((a,b)=>a.from.y-b.from.y || b.from.x-a.from.x || a.to.y-b.to.y || a.to.x-b.to.x);
    const levels=order.map((_,i)=>(page.via?280:317)+(i-(order.length-1)/2)*Math.min(page.via?86:72,386/order.length));
    function lanes(key) {
      const sorted=order.map((w,i)=>({i,delta:levels[i]-80-w[key].y}));
      // Outermost tracks serve the shorter downward bends first.
      sorted.sort((a,b)=>(a.delta<0)-(b.delta<0) || (a.delta<0?b.i-a.i:a.i-b.i));
      return order.map((_,i)=>359-11*sorted.findIndex(t=>t.i===i));
    }
    const lhs=lanes('from'),rhs=lanes('to');
    function trace(path,ends,color,title,labels='') {
      const c=colors[color],w=color==='cable'?12:5;
      const stroke=(width,shade)=>`<path d="${path}" fill="none" stroke="${shade}" stroke-width="${width}"/>`;
      const contacts=ends.map(p=>`<circle cx="${p.x}" cy="${p.y}" r="5.6" fill="${c}" stroke="white" stroke-width="1.8"/>`).join('');
      return `<g class="trace" role="button" aria-label="${esc(title)}" tabindex="0"><title>${esc(title)}</title>
        ${stroke(18,'transparent')}${stroke(w+4,color==='white'?'#506480':'#fff')}${stroke(w,c)}${contacts}${labels}</g>`;
    }
    function adapterWiring({left:adapter,paths}) {
      const usb=order[0].from;
      const a=lead(usb,1,286,[usb],359,left,true);
      const input=trace(a.path+' H389',[a],'cable',usb.label+' to '+adapter.name,
        text(466,210,usb.label,13,'white'));
      const outputs=paths.map(({from,to,color},i)=>{
        const y=227+i*118;
        const b=lead(to,-1,y,paths.map(w=>w.to),359-i*12,right);
        return trace(b.path+' H543',[b],color,from.label+' to '+to.label,
          text(503,y+5,from.label,16,'white')+text(571,y-16,to.label,Math.min(16,87/to.label.length)));
      }).join('');
      return '<rect x="389" y="185" width="154" height="202" rx="12" fill="#183653"/>'+
        text(421,292,'USB',16,'white')+outputs+input;
    }
    const wires=page.adapter?adapterWiring(page.adapter):order.map(({from,to,color,component,mid},i)=>{
      const y=levels[i];
      const a=lead(from,1,y,order.map(w=>w.from),lhs[i],left,color==='cable'), b=lead(to,-1,y,order.map(w=>w.to),rhs[i],right);
      if(mid) {
        const title=from.label+' · '+page.via.name+' '+mid+' · '+to.label;
        const gate=`<rect x="380" y="${y-17}" width="200" height="34" rx="6" fill="#183653"/>`;
        return trace(a.path+' H380 '+b.path+' H580',[a,b],color,title,
          gate+text(480,y+6,mid,Math.min(17,310/mid.length),'#fff')+
          named(416,y-26,from.label)+named(544,y-26,to.label));
      }
      const path=`${a.path} H588 ${b.path}`;
      const part=component?`<rect x="440" y="${y-13}" width="80" height="26" rx="8" fill="#ffdc97" stroke="#985300"/>${text(480,y+5,component,15)}`:'';
      return trace(path,[a,b],color,from.label+' → '+to.label,
        part+named(416,y-15,from.label)+named(544,y-15,to.label));
    }).join('');
    // Give the short GY-521 address strap a visible junction on the return wire.
    let jumper='', junction='';
    if(right.pins.AD0) {
      const [a,b]=[right.pins.GND,right.pins.AD0].map(p=>({x:654+p.x,y:80+p.y}));
      jumper=trace(`M${a.x} ${a.y} h-29 V${b.y} H${b.x}`,[a,b],'g','GND → AD0');
      junction=`<circle cx="${a.x-29}" cy="${a.y}" r="5" fill="${colors.g}" pointer-events="none"/>`;
    }
    const railKey=keys.map((line,i)=>text(480,546-(keys.length-1-i)*21,line,Math.min(16,1570/line.length),'#183653')).join('');
    const diagram=keys.length?`<g transform="translate(${18*keys.length} 0) scale(${1-keys.length*.0375})">`:'';
    return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600" viewBox="0 0 960 600" role="group"
      aria-label="${esc(label+' · '+left.name+' to '+right.name)}" stroke="none" stroke-linejoin="round" stroke-linecap="round"
      text-anchor="middle" font-family="Arial, sans-serif" font-weight="bold">
      <rect width="960" height="600" fill="#f8fafc"/>
      ${text(166,26,left.name,Math.min(24,422/left.name.length))}${text(794,26,right.name,Math.min(24,422/right.name.length))}
      ${text(480,25,(count>1?(index+1)+' / '+count+'    ·    ':'')+label,18,'#506480')}
      <g transform="translate(0 -30)">
      ${diagram}<g transform="translate(26 80)">${left.svg}</g><g transform="translate(654 80)">${right.svg}</g>
      ${jumper}${wires}${junction}${keys.length?'</g>':''}
      ${keys.length?`<g>${railKey}</g>`:'<path d="M32 538H928" stroke="#d7dee5"/>'}
      </g>
      ${text(480,keys.length?536:530,note,Math.min(keys.length?16:18,(keys.length?1550:1660)/note.length),'#36485a')}
      <text fill="#92400e" font-size="15">${warning}</text></svg>`;
  }
  // The standalone cell has no permitted wiring partners. Show both
  // open terminals without suggesting a connection to a controller.
  function cellIsolation() {
    const cell=part('18650_cell','18650 battery cell');
    const label=(x,y,s,size=21)=>`<text x="${x}" y="${y}" font-size="${size}">${s}</text>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="960" height="600" viewBox="0 0 960 600">
      <title>18650 battery cell · Leave both terminals disconnected</title>
      <rect width="960" height="600" rx="18" fill="#f3f6f9"/>
      <g font-family="system-ui,sans-serif" fill="#20364e" text-anchor="middle" font-weight="600">
      ${label(480,63,'18650 battery cell',32)}
      <g transform="translate(340 71)">${cell.svg}
      ${Object.values(cell.pins).map(p=>`<circle cx="${p.x}" cy="${p.y}" r="8" fill="#fff" stroke="#20364e" stroke-width="3"/>`).join('')}</g>
      ${label(260,146,'Positive (+) · open')}${label(704,448,'Negative (−) · open')}
      ${label(480,509,'Keep both terminals isolated.',26)}
      ${label(480,551,'No connection to a controller, breadboard or charger.',20)}</g></svg>`;
  }
  return {project,views,render,cellIsolation};
})();
