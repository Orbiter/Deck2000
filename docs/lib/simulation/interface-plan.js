'use strict';

// Resolve each interface through the active nets. Controllers name software
// pins, while the instruments below retain both ends of converted signals.
function DeckInterfacePlan({r,find,check,net,names,signal,claim,trace,occupied,rails,
    power,channels,buffers,caps,busDevices,addresses}) {
  const io={},nano=r.mode==='nano',pico=r.mode==='pico';
  const single=k=>{
    const parts=find(k);
    check(parts.length<=1,'Only one '+k+' peripheral is available per circuit.');
    return parts[0];
  };
  function open(p,...pads) {
    for (const k of pads) check(!occupied.has(net(p,k)),'Leave '+p.id+'/'+k+' open for this model.');
  }
  function line(p,k,role,path='direct') {
    const n=net(p,k);
    let source=n;
    if (path==='up' || path==='down') {
      const pair=channels.find(c=>c[path==='up'?0:1]===n);
      check(pair && !pair.used && !names.has(n),'Check the level converter at '+p.id+' '+role+'.');
      source=pair[path==='up'?1:0];
      claim(n,p.id+' '+role);
      pair.used=true;
    }
    const pin=signal(source,p.id+' '+role);
    trace(p,k,role+' · '+r.labels[pin]);
    return {pin,n};
  }
  function bypass(v,g) {
    const c=[...caps].find(c=>Math.abs(c.parameters?.capacitanceF-1e-7)<1e-13 &&
      [net(c,'1'),net(c,'2')].includes(v) && [net(c,'1'),net(c,'2')].includes(g));
    check(c,'Check the 100 nF supply bypass at each radio and input buffer.');
    caps.delete(c);
  }
  function buffered(p,k,role,rail,via=net(p,k)) {
    const buf=buffers.get(via);
    check(buf && buf.rail===rail,'Check the enabled buffer channel and supply at '+p.id+' '+role+'.');
    buffers.delete(via);
    const pin=signal(buf.n,p.id+' '+role);
    trace(p,k,role+' · buffered '+r.labels[pin]);
    return {pin,n:via};
  }
  for (const [kind,address,pads] of [['lcd',0x3e,['2','1']],['cyd',0x42,['GPIO27','GPIO22']]]) {
    const p=single(kind);
    if (!p || kind==='cyd' && r.pip) continue;
    if (kind==='lcd') power(p,'3','4',r.logic);
    else check(rails[net(p,'GND')]===0,'Connect the companion display return.');
    check(!addresses.has(address),'Display I²C address conflict.');
    addresses.add(address);
    busDevices.push({p,pads,direct:kind==='lcd'});
    io[kind]={id:p.id,address};
  }
  const tft=single('tft');
  if (tft) {
    power(tft,'2','1',3.3,true);
    open(tft,'7');
    const wire=(k,role)=>nano?buffered(tft,k,role,net(tft,'2')):line(tft,k,role);
    io.tft={id:tft.id,clk:wire('3','SCK'),data:wire('4','MOSI'),reset:wire('5','RESET'),dc:wire('6','D/C')};
    const sck=io.tft.clk.pin;
    check(!pico || sck%4===2 && io.tft.data.pin===sck+1,'Select a Pico SPI clock and MOSI pair.');
  }
  const digits=single('digits');
  if (digits) {
    power(digits,'3','4',5,!nano);
    const path=nano?'direct':'up';
    io.digits={id:digits.id,clk:line(digits,'1','CLK',path),dio:line(digits,'2','DIO',path)};
  }
  const pixels=single('pixels');
  if (pixels) {
    power(pixels,'+5V','−',5,true);
    open(pixels,'DOUT');
    const v=net(pixels,'+5V'),g=net(pixels,'GND'),din=net(pixels,'DIN');
    const cap=single('bulk');
    check(g===net(pixels,'−') && cap && net(cap,'+')===v && net(cap,'−')===g &&
      cap.parameters?.capacitanceF===.001 && cap.parameters.ratingV>=6.3,'Check the 1000 µF panel capacitor, polarity and return.');
    const resistors=find('resistor').filter(p=>[net(p,'1'),net(p,'2')].includes(din));
    const series=resistors[0];
    check(!names.has(din) && resistors.length===1 && series.parameters?.resistanceOhm===330,
      'Route DIN through the 330 Ω series resistor.');
    claim(din,pixels.id+' DIN');
    const output=[net(series,'1'),net(series,'2')].find(n=>n!==din);
    const data=buffered(pixels,'DIN','DIN',v,output);
    const [rows,cols]=pixels.definition.split('_').at(-1).split('x').map(Number);
    io.pixels={id:pixels.id,rows,cols,data};
  }
  const gnss=single('gnss'),player=single('player'),amp=single('amp'),uart=gnss||player;
  check(!gnss || !player,'Only one peripheral UART is modeled. Separate the receiver and player.');
  check(player || !amp && !find('speaker').length && !find('stereo').length,'Connect the speaker circuit to a player.');
  if (uart) {
    if (gnss) power(gnss,'1','2',3.3,nano);
    else {
      power(player,'1','7',4.2,true);
      open(player,'9','10','11','12','13','14','15','16');
      const speakers=find(amp?'stereo':'speaker');
      check(speakers.length===(amp?2:1) && !find(amp?'speaker':'stereo').length,'Check the number and type of speaker loads.');
      const separate=(p,k,label)=>{
        const n=net(p,k);
        check(!names.has(n),'Keep '+label+' separate from controller GPIO.');
        claim(n,label);
        return n;
      };
      if (amp) {
        power(amp,'6','5',5,true);
        open(player,'6','8');
        check(rails[net(amp,'8')]===0 && net(amp,'7')===separate(player,'4','DAC R') &&
          net(amp,'9')===separate(player,'5','DAC L'),'Check both DAC channels and signal ground.');
        for (const [a,b] of [['3','4'],['2','1']]) {
          const pos=separate(amp,a,'Speaker +'),neg=separate(amp,b,'Speaker −');
          check(speakers.some(s=>net(s,'+')===pos && net(s,'−')===neg),'Keep each amplified speaker pair isolated.');
        }
      } else {
        open(player,'4','5');
        check(net(speakers[0],'A')===separate(player,'6','SPK1') && net(speakers[0],'B')===separate(player,'8','SPK2'),
          'Connect the isolated speaker across both player outputs.');
      }
    }
    const path=nano?'down':'direct';
    const tx=line(uart,gnss?'4':'2','Host TX',path),rx=line(uart,'3','Host RX',path);
    const port=pico?((tx.pin>>2)&1):1;
    check(!pico || [0,4,8,12,16,20].includes(tx.pin) && rx.pin===tx.pin+1,'Select a Pico UART TX/RX pair.');
    io.uart={id:uart.id,kind:gnss?'gnss':'player',stereo:!!amp,ampId:amp?.id,tx,rx,port};
  }
  const antennas=new Set(find('antenna')),gate=single('schmitt');
  const tx=single('radioTX'),rx=single('radioRX');
  check(!!gate===!!(rx && !nano),'Use the 3.3 V input buffer only with the low-voltage radio receiver.');
  for (const p of [tx,rx]) if (p) {
    const send=p===tx,v=send?'2':'1',g=send?'3':'4',ant=net(p,send?'4':'5');
    power(p,v,g,5,true);
    bypass(net(p,v),net(p,g));
    const antenna=[...antennas].find(a=>net(a,'feed')===ant && a.parameters?.lengthMm===170);
    check(antenna && !names.has(ant),'Connect a 170 mm antenna to each radio.');
    claim(ant,p.id+' antenna');
    antennas.delete(antenna);
    if (send) {
      const data=nano?line(p,'1','DATA'):buffered(p,'1','DATA',net(p,v));
      if (nano) check(find('resistor').some(q=>q.parameters?.resistanceOhm===10000 &&
        [net(q,'1'),net(q,'2')].includes(net(p,'1')) && [net(q,'1'),net(q,'2')].includes(net(p,g))),
        'Check the transmitter DATA pull-down.');
      io.tx={id:p.id,data};
    } else {
      if (gate) {
        power(gate,'5','3',3.3);
        bypass(net(gate,'5'),net(gate,'3'));
        open(gate,'1');
        check(net(gate,'2')===net(p,'2') && !names.has(net(p,'2')),'Route receiver DATA through the input buffer.');
        claim(net(p,'2'),p.id+' DATA');
      }
      const data=gate?line(gate,'4','DATA'):line(p,'2','DATA');
      io.rx={id:p.id,data,raw:net(p,'2')};
    }
  }
  check(!antennas.size,'Fit one antenna per radio.');
  if (Object.keys(io).length) r.io=io;
}
