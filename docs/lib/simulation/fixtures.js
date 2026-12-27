'use strict';
// Non-programmable tests. Require the selected state's actual contact groups
// and cable ends, even for a renamed or rewired copy of a reference design.
function DeckFixturePlan(resolved,lib,options,inventory) {
  const mode='fixture';
  const {document:doc,state,parts,net,nets,index}=resolved;
  const {kind,find,hosts,get,missing}=inventory,[host]=hosts;
  const support={state,catalog:lib.version,controller:get(host)?.label||'Disconnected',
    devices:[],missing,program:'Connection test',accuracy:'Nominal voltages only · no load, protection or charging model',
    runtime:'Virtual test equipment',connectivity:'Check wiring'};
  try {
    const check=(ok,message)=>{if (!ok) throw Error(message);};
    check(!missing.length,'No simulation model for '+missing.join(', ')+'.');
    check(hosts.length<=1,'Use at most one controller in this test.');
    check(!options.firmware && !options.assembly,'Disconnect the program or robot to run a connection test.');
    const problem=DeckWiringProblem(resolved,mode);
    if (problem) return {mode,problem,support};
    const key=DeckCircuit.key;
    const used=new Set(),allowed=new Set(),checked=new Set(),rails={},instruments={};
    const one=k=>{
      check(find(k).length===1,'Expected one '+k+' in this test.');
      return find(k)[0];
    };
    function allow(p,...pins) {
      used.add(p);
      for (const k of pins) allowed.add(p.id+'/'+k);
    }
    function rail(p,k,v) {
      const n=net(p,k);
      check(n!=null && (!(n in rails) || rails[n]===v),'Check polarity and separate supply rails at '+p.id+'/'+k+'.');
      rails[n]=v;
      allow(p,k);
    }
    function join(a,k,b,j,v) {
      check(a && b && net(a,k)!=null && net(a,k)===net(b,j),'Connect '+a?.id+'/'+k+' to '+b?.id+'/'+j+'.');
      allow(a,k);allow(b,j);
      if (v!=null) rail(a,k,v);
    }
    function cable(a,k,b,j) {
      const l=resolved.cable(a,k);
      check(resolved.cabled(a,k,b,j),'Check cable from '+a.id+'/'+k+' to '+b.id+'/'+j+'.');
      checked.add(l);allow(a,k);allow(b,j);
    }
    function usb(p,k='usb') {
      const id=resolved.powerSource(p,k);
      const source=find('usb').find(s=>!used.has(s) && s.id===id);
      check(source,'Connect a separate USB supply to '+p.id+'/'+k+'.');
      cable(source,'usb',p,k);
    }
    const voltage=(p,v)=>check((kind(p)==='dc'?p.parameters?.voltageV:p.parameters?.outputV)===v,
      'Check the '+v+' V setting on '+p.id+'.');
    function seriesFuse(input,pad,side) {
      const fuse=find('fuse').find(p=>net(p,side)===net(input,pad));
      check(fuse && net(fuse,1)!==net(fuse,2),'Connect the fuse in series without a bypass.');
      return fuse;
    }
    function measure(p,k,g,j,v) {
      const m=find('meter').find(s=>net(s,'+')===net(p,k));
      check(m,'Check the positive meter lead at '+p.id+'/'+k+'.');
      join(p,k,m,'+',v);join(g,j,m,'−',0);
      instruments[m.id]=v+' V · nominal, open circuit';
    }
    function feed(p,k,j,v) {
      check(host,'Connect the controller or select the meter state.');
      if (kind(host)==='pi') {
        const adapter=one('adapter');
        join(p,k,adapter,'IN+',v);join(p,j,adapter,'IN−',0);
        cable(adapter,'usb',host,'usb');
      } else {
        const {dcInput,g}=lib.definitions[host.definition].routes;
        join(p,k,host,dcInput,v);join(p,j,host,g,0);
        if (kind(host)==='esp12e') {
          const tap=one('junction');
          join(tap,'+',host,'8',v);join(tap,'−',host,'15',0);
          check(tap.parameters?.voltageV===v,'Check ESP-12E supply junction.');
          DeckESP12Harness({find,pin:no=>net(host,no),net,nets,check,rails,external:new Set([net(host,8)]),caps:new Set(find('bypass')),kind});
          allow(host,1,3,16,17,18,21,22);
          for (const p of [...find('resistor'),...find('bypass')]) allow(p,1,2);
          allow(one('console'),'GND','TX','RX');
        }
      }
      instruments[host.id]=v+' V · nominal supply path';
    }
    const idle=new Set(),park=(...kinds)=>kinds.forEach(k=>idle.add(k));
    const checks=[];
    function observation(p,key,label,unit,value) {
      checks.push({id:p.id+'/'+key,label:p.id+' · '+label,unit,value});
    }
    let media,title;
    if (doc.scope==='continuity') {
      const headers=find('clips').filter(p=>p.definition!==DeckBoard.board);
      check(host && headers.length===1,'Use one header and one unpowered controller.');
      const h=headers[0],ground=Object.values(lib.definitions[host.definition].contacts)
        .find(c=>c.role==='ground' && net(host,c.id)===net(h,1));
      check(ground,'Check continuity between header pin 1 and controller ground.');
      join(host,ground.id,h,1);
      title='Unpowered continuity';
      observation(h,'continuity','pin 1 to ground','0/1',1);
      instruments[h.id]='Pin 1 → GND · continuous, other pins isolated';
      support.accuracy='Ideal conductor groups · no voltage applied';
    } else if (find('cell').length || find('holder').length && !find('pack3').length) {
      title='Isolation check';
      for (const p of [...find('cell'),...find('holder')]) {
        allow(p);
        observation(p,'isolated','isolated','0/1',1);
        instruments[p.id]='Isolated · no circuit current';
      }
      support.accuracy='Loose cells and empty holders must remain isolated';
    } else if (find('camera').length || find('hdmi').length || find('dsi').length) {
      check(kind(host)==='pi','Use a Raspberry Pi with the required connectors.');
      usb(host);
      if (find('camera').length) {
        cable(one('camera'),'CSI',host,'camera');media='CSI';
      } else if (find('dsi').length) {
        const lcd=one('dsi');
        cable(lcd,'DSI',host,'display');join(lcd,'5V',host,2,5);join(lcd,'GND',host,6,0);
        media='DSI';
      } else {
        const lcd=one('hdmi'),v=one('video'),t=one('touchboard');
        cable(host,'hdmi',v,'HDMI');cable(v,'TTL',lcd,'LCD');cable(v,'LED',lcd,'LED');
        cable(v,'Keys',one('keys'),'Keys');cable(t,'Tail',lcd,'tail');cable(host,'host',t,'USB');usb(v,'USB');
        media='HDMI';
      }
      title=media+' link test';
      instruments[media]=checked.size+' cables connected · synthetic pattern';
      support.accuracy='Connector test only · no Linux, camera capture or video protocol';
    } else if (find('shield').length || find('lead').length) {
      const p=one(find('lead').length?'lead':'shield');
      check(host,'Connect a USB load.');
      cable(p,'usb',host,'usb');
      if (kind(p)==='lead') {
        const src=one('dc');voltage(src,5);join(p,'+',src,'+',5);join(p,'−',src,'−',0);
      }
      title='USB supply test';
      observation(p,'usbVolts','nominal USB supply','V',5);
      instruments[p.id]='5 V nominal → '+host.id;
    } else if (find('charger').length) {
      const c=one('charger'),pack=one('pack');
      join(c,5,pack,'+',3.7);join(c,4,pack,'−',0);
      check(state==='charge'?!host:state==='discharge' && host,'Separate the charging and load paths.');
      if (host) {
        const boost=one('boost');voltage(boost,5);
        join(c,6,boost,'VIN+',3.7);join(c,3,boost,'VIN−',0);cable(boost,'usb',host,'usb');
      } else usb(c);
      title='TP4056 path test';
      instruments[c.id]=host?'3.7 V trial → boost → 5 V USB':'USB input connected · load detached';
    } else if (find('pd').length) {
      const p=one('pd');
      check(!host && state==='measure','Disconnect the controller for measurement.');
      voltage(p,5);usb(p);measure(p,'+',p,'−',5);
      park('translator','usb','resistor','bypass','console','junction','dc');
      title='HUSB238 output test';
    } else {
      const convert=one(find('stepup').length?'stepup':find('stepdown').length?'stepdown':'buck');
      const buck=kind(convert)==='buck',dip=find('dip').length>0,pack=find('pack3').length>0;
      check(!(pack && dip) && (!(pack || dip) || buck),'Use one supported input source and regulator.');
      const vin=dip?9:pack?11.1:kind(convert)==='stepup'?3.7:12;
      const vout=doc.instances.some(p=>DeckCapabilities.device(lib.version,p.definition)?.kind==='esp12e')?3.3:5;
      const [a,b,c,d]=buck?[2,3,5,4]:[1,2,3,4];
      const input=one(dip?'dip':pack?'pack3':'dc'),plus=pack?'P+':'+',minus=pack?'P−':'−';
      if (dip) {voltage(input,vin);usb(input);}
      else if (!pack) voltage(input,vin);
      check((state==='run' && host) || (!host && ['verify-input','verify-output'].includes(state)),'Check the selected supply state and controller isolation.');
      park('meter','fuse','holder','adapter','junction','resistor','bypass','console');
      title=state==='run'?'Controller supply':state==='verify-input'?'Input voltage':'Output voltage';
      if (state==='verify-input') {
        check(pack || dip,'Select output measurement.');
        if (pack) {
          const fuse=seriesFuse(input,plus,2);
          join(input,plus,fuse,2,vin);measure(fuse,1,input,minus,vin);
        } else measure(input,plus,input,minus,vin);
        park('buck');
      } else {
        voltage(convert,vout);
        if (pack || dip) {
          const fuse=seriesFuse(input,plus,1);
          join(input,plus,fuse,1,vin);join(fuse,2,convert,a,vin);
        } else join(input,plus,convert,a,vin);
        join(input,minus,convert,b,0);
        instruments[convert.id]=vin+' V nominal → '+vout+' V · ideal conversion';
        if (host) feed(convert,c,d,vout);
        else measure(convert,c,convert,d,vout);
      }
    }
    for (const p of parts) {
      if (p.definition===DeckBoard.board) continue;
      check(used.has(p)||idle.has(kind(p)),'Unexpected device in this test · '+p.id);
      if (used.has(p) && p!==host) support.devices.push(get(p).label);
    }
    check(checked.size===resolved.cables.length,'Unexpected cable in this test.');
    for (const l of resolved.usedLinks) {
      for (const end of [l.a,l.b,l.through].filter(Boolean)) {
        if (parts.some(p=>p.id===end[0] && p.definition===DeckBoard.board)) continue;
        check(allowed.has(key(end)),'Disconnect unused contact '+key(end)+' before testing.');
      }
    }
    const traces=[...allowed].filter(id=>index.has(id)).map(id=>({id,net:net(id),name:id}));
    traces.sort((a,b)=>Number(b.net in rails)-Number(a.net in rails));
    if (!traces.length) {
      const p=[...used][0],id=p.id+'/'+Object.keys(lib.definitions[p.definition].contacts)[0];
      traces.push({id,net:net(id),name:id});
    }
    support.program=title;support.connectivity='Resolved';
    const routing={mode,connectionTest:{title,media,instruments,checks},rails,leds:[],resistors:[],gpio:{}};
    return {mode,support,routing,traces,options:{}};
  } catch (e) {return {mode,problem:e.message,support};}
}

function DeckFixtureRun(spec) {
  const {media,instruments}=spec.connectionTest;
  let now=0,touch;
  const devices=DeckDeviceSet({get now(){return now;}});
  if (media && media!=='CSI') devices.onInput('touch',point=>{touch=point;});
  devices.observe('instruments',()=>touch?{...instruments,Touch:touch.join('%, ')+'%'}:instruments);
  devices.observe('media',()=>media?{frame:Math.floor(now/100),touch}:null);
  return {actions:devices.actions,trigger:devices.trigger,get now(){return now;},advance(ms){now+=ms;},
    snapshot() {
      return {now,complete:devices.complete,voltage:spec.rails,readings:[],serial:[],edges:[],screens:[],
        ...devices.snapshot()};
    }};
}
