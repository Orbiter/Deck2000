'use strict';

// Catalog v1 adapters. Resolve each physical endpoint once on the main thread.
// The worker receives only data, with no diagram names or layout coordinates.
const DeckComponents=(()=>{
  // Check 74AHCT125 and 74LVC125 paths shared by displays and motor drivers.
  function bufferOutputs({find,check,net,names,occupied,claim,rails,external,lib,caps}) {
    const buffers=new Map();
    for (const p of [...find('buffer'),...find('lvc')]) {
      const volts=p.definition==='lvc125'?3.3:5;
      const supply=net(p,'14');
      check(external.has(supply) && rails[supply]===volts && rails[net(p,'7')]===0,
        'The simulated buffer needs a separate '+volts+' V rail and common return.');
      const cap=[...caps].find(c=>Math.abs(c.parameters?.capacitanceF-1e-7)<1e-13 &&
        [net(c,'1'),net(c,'2')].includes(net(p,'14')) && [net(c,'1'),net(c,'2')].includes(net(p,'7')));
      check(cap,'Check the 100 nF buffer bypass capacitor.');caps.delete(cap);
      for (const ch of lib.definitions[p.definition].channels) {
        const n=net(p,ch.input),out=net(p,ch.output);
        const disable=net(p,ch.enableLow);
        if (disable===supply) {
          check(rails[n]===0 && !occupied.has(out),'Ground the unused buffer input and leave its output open.');
          continue;
        }
        check(rails[disable]===0,'Enable the buffer channel at '+p.id+'/'+ch.enableLow+'.');
        check(find('resistor').some(q=>q.parameters?.resistanceOhm===10000 &&
          [net(q,'1'),net(q,'2')].includes(n) && [net(q,'1'),net(q,'2')].includes(net(p,'7'))),
          'Check the 10 kΩ pull-down at '+p.id+'/'+ch.input+'.');
        check(!names.has(out),'Do not join a buffer output to GPIO.');
        claim(out,p.id+' output');
        buffers.set(out,{n,rail:net(p,'14')});
      }
    }
    return buffers;
  }
  function plan(doc,lib,state,options,registry) {
    const parts=doc.instances.filter(p=>!p.disconnectedIn?.includes(state));
    const find=kind=>parts.filter(p=>registry.get(p.definition)?.kind===kind);
    const hosts=parts.filter(p=>DeckBehaviors.component(registry.get(p.definition)?.kind)),host=hosts[0];
    const mode=registry.get(host?.definition)?.kind,esp8266=DeckESP8266[host?.definition];
    const esp=esp8266||DeckESP32[host?.definition],bare=esp8266?.bare;
    const pico=mode==='pico',pi=mode==='pi',low=!!esp || pico || pi;
    const missing=parts.filter(p=>!registry.has(p.definition)).map(p=>p.id);
    const devices=parts.filter(p=>!hosts.includes(p)).map(p=>registry.get(p.definition)?.label).filter(Boolean);
    const support={state,catalog:lib.version,controller:registry.get(host?.definition)?.label,missing,
      devices:[...new Set(devices)],program:'Generated from wiring',connectivity:'Blocked',
      accuracy:'Ideal signals · uncalibrated',runtime:pi?'BCM GPIO · virtual MicroPython board':esp8266?'Arduino-ESP8266 subset · simulation bytecode':esp?'Arduino-ESP32 subset · simulation bytecode':pico?'MicroPython · WebAssembly':'Arduino subset · simulation bytecode'};
    function check(ok,msg) { if (!ok) throw Error(msg); }
    try {
      check(hosts.length===1,'Connect one supported Nano, Pico 2, ESP32-S3, ESP8266, ESP8285 or Raspberry Pi controller.');
      check(doc.scope!=='continuity','Keep a continuity test unpowered.');
      check(!missing.length,'No simulation model for '+missing.join(', ')+'.');
      check(!(pico || pi) || typeof WebAssembly!=='undefined','MicroPython requires WebAssembly.');
      const {index,nets,links,cables,diagnostics}=DeckCircuit.resolve(doc,lib,state);
      const issues=[...new Set(diagnostics.map(d=>d.rule))];
      const bad=issues.find(rule=>!rule.startsWith('missing-') && rule!=='open');
      check(!bad,'Resolve “'+bad+'” in Checks before running.');
      const key=DeckCircuit.key;
      const group=n=>({pins:nets[n],wires:links.filter(l=>index.get(key(l.a))===n).map(l=>l.id)});
      const net=(p,no)=>index.get(p.id+'/'+no);
      const pin=no=>net(host,no);
      const usb=find('usb'),sw=find('switch')[0],switched=!!sw && !usb.length && !bare;
      check(!switched || host.definition==='electronics_esp32_s3_devkitc_1','The switched supply model needs an ESP32-S3-DevKitC-1.');
      check(!find('bulk').length || switched!==!!find('pixels').length,'Check the bulk capacitor load.');
      const pip=find('buck').length || find('adapter').length;
      if (!switched && !pip) {
        const feeds=new Set(usb.map(p=>p.id+'/usb'));
        for (const board of [...(bare?[]:[host]),...find('cyd'),...find('pd')]) {
          const cable=cables.find(l=>[l.a,l.b].some(a=>key(a)===board.id+'/usb'));
          check(cable && [cable.a,cable.b].some(a=>feeds.delete(key(a))),'Connect one USB supply to '+board.id+'.');
        }
        check(!feeds.size,'Check the USB supply count.');
      }
      const rails={},gpio={},contacts={},labels={},supported=bare?['1','3','8','16','17','18','21','22']:['usb'],traces=[],external=new Set();
      if (pi && find('stsBridge').length) supported.push('host');
      const names=new Map(),claimed=new Map();
      const routing={mode,rails,gpio,contacts,labels,leds:[],resistors:[],servos:[],pirs:[],sensors:[],panels:[],
        pulls:{},imus:[],bus:[],outputs:[],logic:low?3.3:5,python:pico||pi,wireDefaults:esp?.wire,softwarePWM:!!esp8266};
      const trace=(p,no,name)=>traces.push({name,id:p.id+'/'+no,net:net(p,no)});
      function claim(n,label,shared=false) {
        check(n!=null && !(n in rails) && (!claimed.has(n) || shared && claimed.get(n)===label),
          label+' conflicts with '+(claimed.get(n)||'a power rail')+'. Separate the signals.');
        claimed.set(n,label);
      }
      function rail(n,v) {
        check(n!=null && (!(n in rails)||rails[n]===v),'Supply rails overlap. Check power and return paths.');
        rails[n]=v;
      }
      for (const [no,{label}] of Object.entries(lib.definitions[host.definition].contacts)) {
        const n=pin(no);
        if (pi && !(Number(no)<=40)) continue;
        if (label==='GND') rail(n,0);
        else if (label==='5V' || label==='VBUS' || esp8266 && label==='VU') rail(n,5);
        else if (label==='3V3') rail(n,3.3);
        else if (pi?/^GPIO\d+$/.test(label) && Number(label.slice(4))>=2:esp?/^GPIO\d+$/.test(label) && esp.pins.includes(Number(label.slice(4))):pico?/^GP\d+$/.test(label) && Number(no)<=40:/^(D([2-9]|1[0-3])|A[0-5])$/.test(label)) {
          const number=Number(label.replace(/\D/g,''))+(label.startsWith('A')?14:0);
          if (esp8266) check(esp8266.pads[no]===number,'GPIO map differs from the selected board at '+no+'.');
          gpio[number]=n;
          contacts[number]=no;
          labels[number]=label;
          names.set(n,label);
        } else continue;
        supported.push(no);
      }
      if (pip) supported.push('39');
      const used=DeckBoard.inUse(links,lib);
      const role=new Map(parts.map(p=>[p.id,registry.get(p.definition).kind]));
      const occupied=new Set();
      const unused={range:['5','6'],angle:['2','7'],pressure:['1'],compass:['5'],rain:['1'],vibration:['J2.2','J1.L','J1.R']};
      for (const l of used) for (const [id,no] of [l.a,l.b,...(l.through?[l.through]:[])]) {
        occupied.add(index.get(key([id,no])));
        check(role.get(id)!=='meter','Disconnect meter leads during the controller run.');
        if (id===host.id) check(supported.includes(no),'Controller contact '+no+' ('+lib.definitions[host.definition].contacts[no].label+') is outside the simulated GPIO and supply set.');
        if (role.get(id)==='imu') check(!['5','6','8'].includes(no),'Unsupported GY-521 contact '+no+'.');
        if (role.get(id)==='range' && (esp || pi) && no==='6') continue;
        check(!unused[role.get(id)]?.includes(no),'Unsupported sensor contact '+id+'/'+no+'.');
      }
      const motorCircuit=['drv','tb','l9110','motor','pair'].some(k=>find(k).length);
      const implicit=new Set(),caps=new Set(find('bypass'));
      if (pip) routing.pip=DeckPipHarness({find,check,host,lib,parts,net,nets,cables,rail,rails,external,occupied});
      if (switched) {
        routing.supply=DeckSwitchedSupply({find,check,net,pin,rails,external,rail,links,caps});
        if (!routing.supply.closed) {
          check(!names.has(routing.supply.output),'Keep unpowered VM separate from GPIO.');
          claim(routing.supply.output,'Switched VM');
        }
      }
      for (const p of switched || pip?[]:find('dc')) {
        const n=net(p,'+');
        // Only the generic DRV8833 pair omits a nominal voltage. Its
        // demonstration uses an explicit virtual assumption in the panel.
        if (p.parameters?.voltageV===undefined && find('pair').length && find('drv').some(d=>net(d,'10')===n))
          implicit.add(n);
        const fan=find('fan').some(f=>net(f,'+')===n);
        const v=implicit.has(n)?6:p.parameters?.voltageV??(fan?12:undefined);
        const ret=net(p,'−');
        // PAM8403 power return and line-level reference have distinct
        // contact groups. Never alias speaker outputs to either return.
        if (find('amp').some(a=>net(a,'6')===n && net(a,'5')===ret)) {
          check(v===5 && !(ret in rails) && nets[ret].length===2,'Use an isolated 5 V amplifier feed and its own return.');
          rail(ret,0);
        }
        const bridge=find('stsBridge').find(b=>net(b,'DC +')===n && net(b,'DC −')===ret);
        if (bridge) {
          check(!(ret in rails) && nets[ret].length===2,'Keep the ST adapter supply return on DC −.');
          rail(ret,0);
        }
        const allowed=fan || bridge?[12]:motorCircuit?[3,4.8,5,6,12]:[4.8,5];
        if (bare && n===pin('8') || find('tft').length || find('gnss').length) allowed.push(3.3);
        if (find('player').length) allowed.push(4.2);
        check(allowed.includes(v) && !(n in rails) && rails[net(p,'−')]===0,
          'Check '+p.id+' · use a separate simulated supply with the expected voltage and common return.');
        rail(n,v);
        external.add(n);
      }
      // Propagate intact fuses only from a known supply, rejecting loops,
      // bypasses and multiple feeds instead of silently shorting contacts.
      const fuses=switched || pip?[]:find('fuse').map(p=>[net(p,'1'),net(p,'2')]);
      while (fuses.length) {
        const i=fuses.findIndex(pair=>pair.some(n=>external.has(n)));
        check(i>=0,'A fuse has no supply path.');
        const pair=fuses.splice(i,1)[0],next=pair.find(n=>!(n in rails));
        check(next!=null,'A fuse is bypassed or has multiple feeds.');
        rail(next,rails[pair.find(n=>external.has(n))]);
        external.add(next);
      }
      if (bare) routing.controllerSupply=DeckESP12Harness({find,pin,net,nets,check,rails,external,caps,role});
      else check(!find('console').length,'The ESP-12E serial console requires the bare module.');
      if (sw && !switched) {
        check(find('switch').length===1,'Use a single grounded switch.');
        // Verify the input with the contact opened first. A coincidental
        // short to ground must never authorize an output in the closed state.
        const open=DeckCircuit.resolve({...doc,links:doc.links.filter(l=>l.kind!=='switch')},lib,state).index;
        const pad=no=>open.get(sw.id+'/'+no);
        const io=Object.keys(contacts).find(k=>open.get(host.id+'/'+contacts[k])===pad('tab0'));
        const ground=Object.entries(lib.definitions[host.definition].contacts).some(([no,c])=>
          c.label==='GND' && open.get(host.id+'/'+no)===pad('tab1'));
        const closed=links.some(l=>l.kind==='switch' && l.a[0]===sw.id && l.b[0]===sw.id);
        check(io && (!esp8266 || io!=='16') && ground && pad('tab0')!==pad('tab1') &&
          (closed?rails[gpio[io]]===0:!(gpio[io] in rails)),'Connect switch tab 0 to a free GPIO and tab 1 to ground.');
        routing.button={id:sw.id,pin:Number(io),closed};
        if (!closed) claim(gpio[io],'Switch input');
        trace(sw,'tab0',sw.id+' · '+labels[io]);
      }
      check(names.size===Object.keys(gpio).length && Object.entries(gpio).every(([io,n])=>
        !(n in rails) || routing.button?.pin===Number(io) && routing.button.closed),
        'GPIO outputs overlap each other or a power rail.');
      const number=n=>Number(Object.keys(gpio).find(k=>gpio[k]===n));
      function signal(n,label,shared=false) {
        check(names.has(n),label+' needs a controller GPIO.');
        claim(n,label,shared);
        return number(n);
      }
      function power(p,v,g,volts,separate=false) {
        const n=net(p,v);
        check(rails[net(p,g)]===0 && rails[n]===volts && (!separate || external.has(n)),
          'Check '+p.id+' power and return. Expected '+(separate?'a separate ':'')+volts+' V supply.');
      }
      const settings={components:true};
      const plates=new Set(find('plate')),dividers=new Set(find('divider'));
      for (const [kind,v,g,no] of [
        ['pir','VCC','GND','OUT'],['sound','VCC','GND','OUT'],
        ['vibration','J2.3','J2.4','J2.1'],['rain','4','3','2']
      ]) for (const p of find(kind)) {
        power(p,v,g,kind==='pir'?5:routing.logic);
        if (kind==='rain') {
          const a=net(p,'5'),b=net(p,'6');
          const plate=[...plates].find(q=>[net(q,'A'),net(q,'B')].every(n=>n===a || n===b) && net(q,'A')!==net(q,'B'));
          check(plate && !names.has(a) && !names.has(b),'Wire both rain plate terminals to '+p.id+'.');
          claim(a,p.id+' plate');claim(b,p.id+' plate');
          plates.delete(plate);
        }
        const out=net(p,no),pin=signal(out,p.id+' OUT');
        const input={id:p.id,out,pin,kind};
        if (kind==='pir') routing.pirs.push(input);
        routing.sensors.push(input);
        trace(p,no,p.id+' · '+names.get(out));
      }
      check(!plates.size,'Connect the rain plate to a comparator.');
      for (const p of find('sonar')) {
        power(p,'1','4',5);
        const trig=signal(net(p,'2'),p.id+' TRIG'),out=net(p,'3');
        let echo=out;
        if (low) {
          const divider=[...dividers].find(q=>net(q,'ECHO')===out && rails[net(q,'GND')]===0);
          check((divider || switched) && !names.has(out),'Use the 3.3 V ECHO divider and common ground.');
          dividers.delete(divider);
          const upper=find('resistor').find(q=>[net(q,'1'),net(q,'2')].includes(out));
          echo=divider?net(divider,'tap'):upper && [net(upper,'1'),net(upper,'2')].find(n=>n!==out);
          const ground=divider?net(divider,'GND'):net(p,'4');
          claim(out,p.id+' 5 V ECHO');
          const rs=find('resistor').filter(q=>['1','2'].some(k=>[out,echo].includes(net(q,k))));
          const has=(a,b,ohms)=>rs.some(q=>q.parameters?.resistanceOhm===ohms &&
            q.parameters.tolerancePercent===1 && [net(q,'1'),net(q,'2')].includes(a) &&
            [net(q,'1'),net(q,'2')].includes(b));
          check(rs.length===2 && has(out,echo,330) && has(echo,ground,470) &&
            !find('led').some(q=>['anode','cathode'].some(k=>[echo,out].includes(net(q,k)))),
            'Check the ECHO divider · 330 Ω above the tap and 470 Ω below it, both 1%.');
        }
        const pin=signal(echo,p.id+' ECHO');
        routing.sensors.push({id:p.id,kind:'sonar',pin,out,trig});
        trace(p,'2',p.id+' TRIG');
        trace(host,contacts[pin],p.id+' ECHO · '+labels[pin]);
      }
      check(!dividers.size,'Connect the ECHO divider to a 3.3 V controller.');
      const translators=find('translator'),busDevices=[];
      const addresses=new Set();
      for (const p of find('oled')) {
        check(!routing.oled,'Use one SSD1306 at 0x3C.');
        power(p,'2','1',3.3);
        routing.oled={id:p.id,address:60};
        addresses.add(60);
        busDevices.push({p,pads:['4','3']});
      }
      for (const [kind,base] of [['imu',104],['range',41],['angle',54],['light',35],['pressure',119],['compass',13]]) {
        for (const p of find(kind)) {
          const angle=kind==='angle';
          power(p,kind==='pressure'?'5':'1',angle?'3':'2',kind==='imu'?5:3.3);
          let address=base,xshut;
          if (kind==='range' && occupied.has(net(p,'6'))) {
            xshut=signal(net(p,'6'),p.id+' XSHUT');
            trace(p,'6',p.id+' XSHUT');
            const target=doc.buses?.find(b=>b.kind==='i2c')?.targets?.find(t=>t.instance===p.id);
            address=target?.address7??48+routing.sensors.filter(s=>s.xshut!=null).length;
            check(Number.isInteger(address) && address>=8 && address<=119 && address!==41,'Check the configured range address.');
          }
          if (kind==='imu') {
            const ad=rails[net(p,'7')];
            check(ad===0 || ad===3.3,'Check the AD0 reference at '+p.id+'.');
            if (ad===3.3) address++;
          } else if (angle) check(rails[net(p,'4')]===0,'Ground DIR at '+p.id+' for this AS5600 test.');
          else if (kind==='light') {
            const n=net(p,'5');
            if (rails[n]===3.3) address=92;
            else check(!occupied.has(n) || rails[n]===0,'Check the light sensor ADDR reference.');
          }
          check(!addresses.has(address),'Duplicate I²C address 0x'+address.toString(16)+' · check '+p.id+'.');
          addresses.add(address);
          const input={id:p.id,address,kind,xshut};
          (kind==='imu'?routing.imus:routing.sensors).push(input);
          busDevices.push({p,pads:angle?['6','5']:['4','3']});
        }
      }

      const channels=[];
      for (const p of translators) {
        power(p,'HV','GND',5);
        check(rails[net(p,'LV')]===3.3,'Check '+p.id+' LV reference.');
        for (const c of lib.definitions[p.definition].channels.filter(c=>c.bidirectional))
          channels.push([net(p,c.output),net(p,c.input)]);
      }
      const buffers=bufferOutputs({find,check,net,names,occupied,claim,rails,external,lib,caps});
      DeckInterfacePlan({r:routing,find,check,net,names,signal,claim,trace,occupied,rails,
        power,channels,buffers,caps,busDevices,addresses});
      DeckInstrumentPlan({r:routing,find,host,check,net,names,signal,claim,trace,occupied,rails,rail,external,
        power,buffers,caps,busDevices,addresses,cables,settings,options});
      if (channels.length) {
        const lines=channels.flat();
        check(new Set(lines).size===lines.length && lines.every(n=>!(n in rails)) &&
          channels.every(c=>c.used || !names.has(c[1]) && (!names.has(c[0]) || !low && [gpio[18],gpio[19]].includes(c[0]))),'Level converter channels overlap or bypass translation.');
      }
      if (busDevices.length) {
        const {p:first,pads}=busDevices[0];
        const busPins=low?pads.map(no=>number(net(first,no))):[18,19];
        const [sda,scl]=busPins;
        check(!pi || sda===2 && scl===3,'Use BCM2 and BCM3 for the Pi I²C bus.');
        check(!pico || sda%2===0 && scl===sda+1,'Select a Pico I²C SDA/SCL GPIO pair.');
        check(!esp8266 || !busPins.includes(16),'Use GPIO4, 5, 12, 13 or 14 on the simulated Wire bus.');
        routing.i2c={sda,scl,port:pi?1:pico?(sda>>1)&1:0};
        for (const [i,no] of pads.entries()) {
          const name=i?'SCL':'SDA',upstream=gpio[busPins[i]];
          const translated=!low && busDevices.some(d=>!d.direct);
          const channel=translated && channels.find(c=>!c.used && c[0]===upstream);
          const downstream=translated?channel?.[1]:upstream;
          claim(upstream,name);
          check(downstream!=null && busDevices.every(({p,pads,direct})=>net(p,pads[i])===(direct?upstream:downstream)),
            'Check '+name+' on every device'+(translated?' and its level converter.':'.'));
          if (translated) {claim(downstream,name);channel.used=true;}
          routing.bus.push({name,upstream,downstream,connected:true});
          trace(first,no,name);
        }
      }
      check(!channels.length || channels.some(c=>c.used),'Connect the level converter to a supported interface.');
      check(!caps.size,'Check the bypass capacitor connections.');
      const matrixPins=new Map();
      for (const p of find('matrix')) {
        const input=(k,name)=>{
          const n=net(p,k);
          if (!low) return n;
          if (!matrixPins.has(n)) {
            const buf=buffers.get(n);
            check(buf && buf.rail===net(p,'1'),'Use an enabled 5 V buffer channel on '+name+'.');
            buffers.delete(n);
            matrixPins.set(n,buf);
            (routing.buffers??=[]).push({input:buf.n,output:n});
          }
          const buf=matrixPins.get(n);
          check(buf.rail===net(p,'1'),'Use the same supply for the display chain.');
          return buf.n;
        };
        power(p,'1','2',5,true);
        const [din,cs,clk,dout]=['3','4','5','8'].map(k=>net(p,k));
        signal(input('5','CLK'),'CLK',true); signal(input('4','CS'),'CS',true);
        check(!names.has(dout),'Display output conflicts with GPIO.');
        claim(dout,p.id+' DOUT');
        const first=!low || !find('matrix').some(q=>net(q,'8')===din);
        const data=first?input('3','DIN'):null;
        routing.panels.push({id:p.id,din,cs,clk,dout,data});
        trace(p,'3',p.id+' DIN');
      }
      const visited=new Set();
      routing.chains=[];
      for (const head of routing.panels.filter(p=>names.has(p.data))) {
        const {cs,clk}=head;
        signal(head.data,'DIN',true);
        let panel=head,count=0;
        while (panel) {
          check(!visited.has(panel) && panel.cs===cs && panel.clk===clk,'Invalid display chain.');
          visited.add(panel);
          count++;
          panel=routing.panels.find(p=>p.din===panel.dout);
        }
        routing.chains.push({data:number(head.data),load:number(matrixPins.get(cs)?.n??cs),clock:number(matrixPins.get(clk)?.n??clk),count});
      }
      check(visited.size===routing.panels.length,'Check the display chain input and shared clock and load.');
      check(find('led').length+find('resistor').length<=64,'Use up to 64 resistors and LEDs.');
      for (const p of find('resistor')) {
        const a=net(p,'1'),b=net(p,'2'),ohm=p.parameters?.resistanceOhm;
        check(Number.isFinite(ohm) && ohm>0,'Set a positive resistance for '+p.id+'.');
        routing.resistors.push({id:p.id,a,b,ohm});
        if ((a in rails)!==(b in rails)) routing.pulls[a in rails?b:a]=rails[a in rails?a:b]>0;
      }
      for (const p of find('led')) {
        routing.leds.push({id:p.id,a:net(p,'anode'),b:net(p,'cathode')});
        trace(p,'anode',p.id);
      }
      if (motorCircuit) DeckDCPlan({find,check,net,names,occupied,claim,signal,trace,rails,external,lib,routing,options,settings,implicit,buffers});
      check(!buffers.size,'Connect each enabled buffer to a supported load.');
      for (const n of names.keys()) {
        if (claimed.has(n) || n in rails) continue;
        if ([...routing.resistors,...routing.leds].some(p=>n===p.a || n===p.b)) {
          routing.outputs.push(number(n));
          trace(host,contacts[number(n)],names.get(n));
        }
      }
      if (!traces.length) trace(host,esp?esp.supply:pi?'1':pico?'36':'27','Controller supply');
      if (options.assembly) {
        routing.mechanism=DeckMechanism.prepare(options.assembly,doc.instances);
        const active=new Set(parts.map(p=>p.id));
        routing.mechanism.bindings=routing.mechanism.bindings.filter(b=>active.has(b.device));
        settings.assembly=options.assembly;
      }
      if (pico && options.obstacle && routing.servos[0]?.pin!=null && routing.sensors.some(d=>d.kind==='range')) {
        routing.obstacleServo=routing.servos[0].pin;
        settings.obstacle=true;
      }
      if (esp8266 && !routing.servos.some(s=>s.rds) && options.serialServo && !routing.dc && routing.servos.length===1 && routing.servos[0].pin!=null) {
        settings.serialServo=routing.serialServo=true;
        support.program='Serial servo · L / C / R';
      }
      if (routing.dc) support.accuracy='Ideal bridge · estimated motor and traction dynamics';
      if (esp || pi || routing.io || routing.oled || routing.instruments || routing.sts || routing.fan || routing.relay) {
        support.pins=Object.entries(gpio).filter(([,n])=>occupied.has(n)).map(([k])=>labels[k]+' · '+contacts[k]).join(', ');
        const io=routing.io||{};
        support.interfaces=[
          routing.sts && (routing.sts.usb?'Virtual USB serial':'UART')+' · '+routing.sts?.baud+' baud',
          routing.fan && '25 kHz average PWM',
          io.digits && (routing.python?'tm1637':'TM1637Display'),
          io.pixels && (routing.python?'neopixel':'Adafruit_NeoPixel'),
          io.tft && (routing.python?'machine.SPI':'Adafruit_ST7789'),
          io.uart && ((routing.python?'UART'+io.uart.port:mode==='esp32'?'Serial1':'SoftwareSerial')+' · 9600 8N1'),
          (io.rx || io.tx) && '433 MHz · virtual OOK'
        ].filter(Boolean).join(', ');
        if (routing.i2c) support.bus='SDA '+labels[routing.i2c.sda]+' · SCL '+labels[routing.i2c.scl]+
          [routing.oled,io.lcd,io.cyd,...(routing.instruments||[])].filter(Boolean).map(d=>' · '+d.id+' 0x'+d.address.toString(16).toUpperCase()).join('');
      }
      if (esp8266 && !routing.serialServo) support.program=bare?'Generated from wiring · ESP-12E run harness':'Generated from wiring · ESP8266 core 3.x';
      const intro=pi?'# '+support.controller+' · BCM numbers, simulation-only machine API.\n':esp?'// '+esp.label+' · virtual GPIO numbers. Simulation only.\n':'';
      if (pico && routing.io?.pixels && options.pixelSweep===true) settings.pixelSweep=routing.pixelSweep=true;
      if (routing.dc) DeckControlSettings(routing,options,settings);
      if (pip) {
        check(new Set(routing.servos.map(s=>s.pin)).size===3,'Give the PIP servos independent signals.');
        support.program='PIP · simulated range stop';
      }
      routing.source=pip?DeckPipProgram(routing):intro+starter(routing,options.assembly?.source==='robot-twin-gripper');
      support.connectivity=issues.length?'Check wiring':'Resolved';
      return {mode,controller:host.id,support,routing,supported,index,group,issues,traces,options:settings};
    } catch (e) {return {mode,problem:e.message,support};}
  }

  // Assemble an editable example from the resolved pin and address map.
  function starter(r,gripper) {
    const pins=[...new Set(r.servos.filter(s=>s.pin!=null).map(s=>s.pin))];
    if (r.python) {
      const init=['from machine import Pin, PWM, I2C','from time import sleep_ms','','def run():','    high = False'];
      const loop=['    while True:','        high = not high'];
      for (const pin of pins) {
        init.push('    motor'+pin+' = PWM(Pin('+pin+'), freq=50, duty_ns=1500000)');
        if (r.servos.some(s=>s.pin===pin && s.rds)) loop.push('        motor'+pin+'.duty_ns(1550000 if high else 1450000)');
        else if (r.obstacleServo!==pin) loop.push('        motor'+pin+'.duty_ns('+(gripper?'1625000 if high else 1375000':'1750000 if high else 1250000')+')');
      }
      if (r.button) {
        init.push('    switch = Pin('+r.button.pin+', Pin.IN, Pin.PULL_UP)');
        loop.push('        print("Switch closed", 1 - switch.value())');
      }
      for (const pin of r.outputs) {
        init.push('    led'+pin+' = Pin('+pin+', Pin.OUT)');
        loop.push('        led'+pin+'.value(1 if high else 0)');
      }
      for (const {pin} of r.pirs) loop.push('        print("'+r.labels[pin]+'", Pin('+pin+', Pin.IN).value())');
      if (r.i2c) {
        const {port,sda,scl}=r.i2c;
        init.push('    bus = I2C('+port+', sda=Pin('+sda+'), scl=Pin('+scl+'), freq=100000, timeout=10000)');
        for (const {address:a} of r.imus) {
          init.push('    bus.writeto_mem('+a+', 107, bytes([0]))');
          loop.push('        print("IMU '+a+'", bus.readfrom_mem('+a+', 67, 2))');
        }
      }
      const imports=[];
      DeckInstrumentPrograms(r,imports,init,loop);
      DeckSensorPrograms(r,imports,init,loop);
      if (r.dc) DeckDCPrograms(r,imports,init,loop);
      DeckInterfacePrograms(r,imports,init,loop);
      if (!r.dc?.encoders.length && !r.io?.rx) loop.push(r.dc && r.sensors.some(s=>s.kind==='sonar')?'        sleep_ms(80)':
        r.obstacleServo!=null || r.dc?'        sleep_ms(50)':'        sleep_ms(500)');
      return [...new Set(imports),...init,...loop,''].join('\n');
    }
    const header=[],init=['Serial.begin(115200);'],loop=['high = !high;'];
    const esp=r.mode==='esp32';
    if (pins.length) header.push(esp?'#include <ESP32Servo.h>':'#include <Servo.h>');
    if (r.i2c) header.push('#include <Wire.h>');
    header.push('bool high = false;');
    for (const pin of pins) {
      header.push('Servo motor'+pin+';');
      init.push('motor'+pin+'.attach('+pin+');');
      if (r.serialServo) {
        init.push('Serial.println("Send L, C or R");');
        loop.push('while (Serial.available()) {','  int key = Serial.read();',
          "  if (key == 'L') motor"+pin+".write(45);",
          "  if (key == 'C') motor"+pin+".write(90);",
          "  if (key == 'R') motor"+pin+".write(135);",
          "  if (key == 'L' || key == 'C' || key == 'R') {",
          '    Serial.print("Command (us) ");','    Serial.println(motor'+pin+'.readMicroseconds());','  }','}');
      } else if (r.servos.some(s=>s.pin===pin && s.rds)) loop.push('motor'+pin+'.writeMicroseconds(1450 + 100 * high);');
      else loop.push('motor'+pin+'.writeMicroseconds('+(gripper?'1375 + 250':'1250 + 500')+' * high);');
    }
    for (const {pin} of r.pirs) {
      init.push('pinMode('+pin+', INPUT);');
      loop.push('Serial.print("'+r.labels[pin]+' ");','Serial.println(digitalRead('+pin+'));');
    }
    if (r.button) {
      const pin=r.button.pin;
      init.push('pinMode('+pin+', INPUT_PULLUP);');
      loop.push('Serial.print("'+r.labels[pin]+' switch closed ");','Serial.println(digitalRead('+pin+') == LOW);');
    }
    if (r.i2c) init.push(r.softwarePWM?'Wire.begin('+r.i2c.sda+', '+r.i2c.scl+');':esp?'Wire.begin('+r.i2c.sda+', '+r.i2c.scl+', 100000);':'Wire.begin();');
    for (const {address} of r.imus) {
      const a='0x'+address.toString(16);
      init.push('Wire.beginTransmission('+a+');','Wire.write(107);','Wire.write(0);','Wire.endTransmission();');
      loop.push('Wire.beginTransmission('+a+');','Wire.write(67);','Wire.endTransmission(false);',
        'Wire.requestFrom('+a+', 2);','Serial.print("'+a+' gyro X ");','int msb'+address+' = Wire.read();','Serial.println((int16_t)((msb'+address+' << 8) | Wire.read()));');
    }
    for (const pin of r.outputs) {
      init.push('pinMode('+pin+', OUTPUT);');
      loop.push('digitalWrite('+pin+', high);');
    }
    const outputs=new Set();
    for (const {data,load,clock,count} of r.chains) {
      for (const pin of [data,load,clock]) outputs.add(pin);
      const send=(reg,value)=>['digitalWrite('+load+', LOW);',
        'for (int i = 0; i < '+count+'; i++) {','  shiftOut('+data+', '+clock+', MSBFIRST, '+reg+');',
        '  shiftOut('+data+', '+clock+', MSBFIRST, '+value+');','}','digitalWrite('+load+', HIGH);'];
      init.push(...send(12,1));
      loop.push('for (int row = 1; row <= 8; row++) {',...send('row','85 + 85 * high').map(s=>'  '+s),'}');
    }
    for (const pin of outputs) init.unshift('pinMode('+pin+', OUTPUT);');
    DeckInstrumentPrograms(r,header,init,loop);
    DeckSensorPrograms(r,header,init,loop);
    if (r.dc) DeckDCPrograms(r,header,init,loop);
    if (r.oled) DeckOLEDProgram(r,header,init,loop);
    DeckInterfacePrograms(r,header,init,loop);
    if (!r.dc?.encoders.length && !r.io?.rx) loop.push(r.serialServo?'delay(10);':r.dc && r.sensors.some(s=>s.kind==='sonar')?'delay(80);':r.dc?'delay(50);':'delay(500);');
    return header.join('\n')+'\n\nvoid setup() {\n  '+init.join('\n  ')+'\n}\n\nvoid loop() {\n  '+loop.join('\n  ')+'\n}\n';
  }
  return {plan};
})();
