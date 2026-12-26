'use strict';
const DeckFixtures={
 entries:[
  ['meter','meter','Voltmeter'],['junction','junction','Supply junction'],['pack','pack','Protected single cell'],
  ['protected-3s','pack3','Protected 3S pack'],['boost','boost','Boost to USB'],
  ['driver','video','LCD driver'],['keys','keys','Display keys'],['touchboard','touchboard','USB touch'],
  ['electronics_18650_cell','cell','Isolated 18650 cell'],['electronics_3s_18650_holder','holder','Empty three-cell holder'],
  ...['v3','v8','v9'].map(v=>['electronics_18650_battery_shield_'+v,'shield','Battery shield '+v.toUpperCase()]),
  ['electronics_lm2596','stepdown','LM2596'],['electronics_mt3608','stepup','MT3608'],
  ['electronics_tp4056_usb_c','charger','TP4056'],['electronics_usb_c_pd_trigger_dip','dip','PD trigger · switches'],
  ['electronics_usb_a_2_wire','lead','USB power lead'],['electronics_ov5647_wide','camera','CSI camera'],
  ...['','_compact'].map(v=>['display_hdmi_9inch_pcb800168'+v,'hdmi','9″ HDMI display']),
  ...[5,7].map(n=>['display_raspberry_pi_touch_2_'+n+'inch','dsi',n+'″ DSI display'])
 ],
 matches(doc,parts,registry) {
   const kinds=new Set(parts.map(p=>registry.get(p.definition)?.kind));
   const has=k=>kinds.has(k);
   return doc.scope==='continuity' || ['cell','holder','pack','pack3','boost','video','keys','touchboard','shield','stepdown','stepup',
    'charger','dip','lead','camera','hdmi','dsi','junction'].some(has) || has('meter') && !(has('pd') && parts.some(p=>DeckBehaviors.component(registry.get(p.definition)?.kind)));
 },
 plan:DeckFixturePlan
};

// Non-programmable tests. Require the selected state's actual contact groups
// and cable ends, even for a renamed or rewired copy of a reference design.
function DeckFixturePlan(doc,lib,state,options,registry) {
  const mode='fixture',parts=doc.instances.filter(p=>!p.disconnectedIn?.includes(state));
  const role=new Map(parts.map(p=>[p.id,registry.get(p.definition)?.kind]));
  const kind=p=>role.get(p?.id),find=k=>parts.filter(p=>kind(p)===k);
  const hosts=parts.filter(p=>DeckBehaviors.component(kind(p))),[host]=hosts;
  const support={state,catalog:lib.version,controller:registry.get(host?.definition)?.label||'Disconnected',
    devices:[],missing:[],program:'Connection test',accuracy:'Nominal voltages only · no load, protection or charging model',
    runtime:'Virtual test equipment',connectivity:'Check wiring'};
  try {
    const check=(ok,message)=>{if (!ok) throw Error(message);};
    check(hosts.length<=1,'Use at most one controller in this test.');
    check(!options.firmware && !options.assembly,'Disconnect the program or robot to run a connection test.');
    const {index,nets,links,cables,diagnostics}=DeckCircuit.resolve(doc,lib,state);
    check(!diagnostics.length,'Resolve '+diagnostics[0]?.rule+' in Checks first.');
    const key=DeckCircuit.key,net=(p,k)=>index.get(p.id+'/'+k);
    const group=n=>({pins:nets[n],wires:links.filter(l=>index.get(key(l.a))===n).map(l=>l.id)});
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
      const l=cables.find(l=>[l.a,l.b].some(e=>key(e)===a.id+'/'+k) &&
        [l.a,l.b].some(e=>key(e)===b.id+'/'+j));
      check(l,'Check cable from '+a.id+'/'+k+' to '+b.id+'/'+j+'.');
      checked.add(l);allow(a,k);allow(b,j);
    }
    function usb(p,k='usb') {
      const source=find('usb').find(s=>!used.has(s) && cables.some(l=>{
        const ends=[key(l.a),key(l.b)];
        return ends.includes(s.id+'/usb') && ends.includes(p.id+'/'+k);
      }));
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
        const pads={nano:['27','4'],pico:['39','8'],esp12e:['8','15'],
          esp8266:[host.definition==='electronics_nodemcu_lolin_v3'?'L15':'R8','R7'],
          esp32:host.definition==='electronics_heltec_wifi_lora_32_v4'?['J2.2','J2.1']:['J1.21','J1.22']}[kind(host)];
        join(p,k,host,pads[0],v);join(p,j,host,pads[1],0);
        if (kind(host)==='esp12e') {
          const tap=one('junction');
          join(tap,'+',host,'8',v);join(tap,'−',host,'15',0);
          check(tap.parameters?.voltageV===v,'Check ESP-12E supply junction.');
          DeckESP12Harness({find,pin:no=>net(host,no),net,nets,check,rails,external:new Set([net(host,8)]),caps:new Set(find('bypass')),role});
          allow(host,1,3,16,17,18,21,22);
          for (const p of [...find('resistor'),...find('bypass')]) allow(p,1,2);
          allow(one('console'),'GND','TX','RX');
        }
      }
      instruments[host.id]=v+' V · nominal supply path';
    }
    const idle=new Set(),park=(...kinds)=>kinds.forEach(k=>idle.add(k));
    let media,title;
    if (doc.scope==='continuity') {
      const headers=find('clips').filter(p=>p.definition!==DeckBoard.board);
      check(host && headers.length===1,'Use one header and one unpowered controller.');
      const h=headers[0],ground=Object.values(lib.definitions[host.definition].contacts)
        .find(c=>c.role==='ground' && net(host,c.id)===net(h,1));
      check(ground,'Check continuity between header pin 1 and controller ground.');
      join(host,ground.id,h,1);
      title='Unpowered continuity';
      instruments[h.id]='Pin 1 → GND · continuous, other pins isolated';
      support.accuracy='Ideal conductor groups · no voltage applied';
    } else if (find('cell').length || find('holder').length && !find('pack3').length) {
      title='Isolation check';
      for (const p of [...find('cell'),...find('holder')]) {
        allow(p);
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
      const vout=doc.instances.some(p=>registry.get(p.definition)?.kind==='esp12e')?3.3:5;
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
      if (used.has(p) && p!==host) support.devices.push(registry.get(p.definition).label);
    }
    check(checked.size===cables.length,'Unexpected cable in this test.');
    for (const l of DeckBoard.inUse(links,lib)) {
      for (const end of [l.a,l.b,l.through].filter(Boolean)) {
        if (parts.some(p=>p.id===end[0] && p.definition===DeckBoard.board)) continue;
        check(allowed.has(key(end)),'Disconnect unused contact '+key(end)+' before testing.');
      }
    }
    const traces=[...allowed].filter(id=>index.has(id)).map(id=>({id,net:index.get(id),name:id}));
    traces.sort((a,b)=>Number(b.net in rails)-Number(a.net in rails));
    if (!traces.length) {
      const p=[...used][0],id=p.id+'/'+Object.keys(lib.definitions[p.definition].contacts)[0];
      traces.push({id,net:index.get(id),name:id});
    }
    support.program=title;support.connectivity='Resolved';
    const routing={mode,connectionTest:{title,media,instruments},rails,leds:[],resistors:[],gpio:{}};
    return {mode,support,routing,index,group,issues:[],traces,options:{}};
  } catch (e) {return {mode,problem:e.message,support};}
}

function DeckFixtureRun(spec) {
  const {media,instruments}=spec.connectionTest,actions=[];
  let now=0,touch,complete=true;
  return {actions,get now(){return now;},advance(ms){now+=ms;},
    trigger(value) {
      if (!media || media==='CSI' || !Array.isArray(value?.touch) || value.touch.length!==2 ||
        !value.touch.every(n=>Number.isInteger(n) && n>=0 && n<=100)) throw Error('Invalid display touch point.');
      touch=value.touch;
      if (actions.length<4096) actions.push({ms:now,value});
      else complete=false;
    },
    snapshot() {
      return {now,complete,voltage:spec.rails,readings:[],serial:[],edges:[],screens:[],
        instruments:touch?{...instruments,Touch:touch.join('%, ')+'%'}:instruments,
        media:media?{frame:Math.floor(now/100),touch}:null};
    }};
}
