'use strict';

// Bench allowlists for the reviewed headers only. Keep boot straps, USB,
// console, memory, onboard control and shared radio signals out of the model.
// Board defaults are deliberately not inferred from a selected wiring guide.
const DeckESP32={
  electronics_esp32_s3_devkitc_1:{
    label:'ESP32-S3-DevKitC-1 v1.1',
    pins:[1,2,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,21,39,40,41,42,47,48],
    supply:'J1.1',wire:[8,9]
  },
  electronics_heltec_wifi_lora_32_v4:{
    label:'Heltec WiFi LoRa 32 V4.2',
    pins:[2,4,5,6,15,16,33,47,48],supply:'J3.2'
  }
};

// Pin-based Arduino-ESP32 LEDC subset. Every edge goes through the same
// GPIO path as digitalWrite. Latch duty changes at the next period, even
// when the sketch is sleeping. Stale callbacks cannot drive reused pins.
function DeckLEDC(clock,configure,drive,release,motors) {
  function attach(pin,hz,bits) {
    if (!Number.isInteger(hz) || hz<10 || hz>20000 || !Number.isInteger(bits) ||
        bits<1 || bits>14 || hz*2**bits>40000000)
      throw Error('Use 10–20000 Hz and 1–14 bits within the simulated 40 MHz LEDC clock.');
    configure(pin,2);
    const channel={hz,bits,duty:0};
    motors.set(pin,channel);
    const period=1e6/hz,max=2**bits-1;
    function frame() {
      if (motors.get(pin)!==channel) return;
      const duty=channel.duty;
      drive(pin,duty>0);
      if (duty && duty<max) clock.after(period*duty/(max+1),()=>{
        if (motors.get(pin)===channel) drive(pin,false);
      });
      clock.after(period,frame);
    }
    clock.after(0,frame);
    return 1;
  }
  function channel(pin) {
    const ch=motors.get(pin);
    if (!ch?.bits) throw Error('Attach LEDC to GPIO '+pin+' first.');
    return ch;
  }
  function write(pin,duty) {
    const ch=channel(pin);
    if (!Number.isInteger(duty) || duty<0 || duty>=2**ch.bits)
      throw Error('LEDC duty on GPIO '+pin+' must be 0–'+(2**ch.bits-1)+'.');
    ch.duty=duty;
    return 1;
  }
  return {
    ledcAttach:attach,ledcWrite:write,ledcRead:pin=>channel(pin).duty,
    ledcReadFreq:pin=>channel(pin).hz,
    ledcDetach(pin) {channel(pin);release(pin);return 1;},
    analogWrite(pin,duty) {
      if (!motors.has(pin)) attach(pin,1000,8);
      if (channel(pin).bits!==8) throw Error('analogWrite requires an 8-bit channel.');
      write(pin,duty);
    }
  };
}


// The RAT circuits use two fused feeds and a real series switch. Resolve
// both sides even with an open switch. Never make a floating VM a source.
function DeckSwitchedSupply({find,check,net,pin,rails,external,rail,links,caps}) {
  const switches=find('switch'),sw=switches[0],sources=find('dc'),fuses=find('fuse');
  const drivers=find('drv'),motors=find('motor'),filters=new Set(find('bulk'));
  check(switches.length===1 && sources.length===2 && fuses.length===2 && drivers.length &&
    motors.length===2*drivers.length && !find('usb').length && !find('tb').length && !find('l9110').length,
    'Use separate fused logic and switched motor supplies with DRV8833 drivers. Disconnect USB.');
  const input=net(sw,'tab0'),output=net(sw,'tab1'),logic=pin('J1.21');
  const closed=links.some(l=>l.kind==='switch' && l.a[0]===sw.id && l.b[0]===sw.id &&
    new Set([l.a[1],l.b[1]]).size===2);
  check(closed===(input===output),'Check the switch contacts for a bypass.');
  const takeFeed=target=>{
    const i=fuses.findIndex(f=>net(f,'2')===target);
    check(i>=0,'Check both fuse outputs.');
    const n=net(fuses.splice(i,1)[0],'1'),j=sources.findIndex(s=>net(s,'+')===n);
    check(j>=0 && !(n in rails) && n!==input && n!==output,'A fused supply is missing, bypassed or shorted.');
    const source=sources.splice(j,1)[0];
    check(rails[net(source,'−')]===0,'Check the common supply return.');
    return {n,v:source.parameters?.voltageV};
  };
  check(rails[logic]===5 && !(input in rails) && !(output in rails),'Separate logic and drive rails.');
  const feed=takeFeed(logic);
  check(feed.v===5,'Use a 5 V logic feed.');
  rail(feed.n,5);
  const pack=takeFeed(input);
  const v=motors.every(m=>m.definition==='motor_n20')?6:motors.every(m=>m.definition==='motor_tt_dual_shaft')?3:null;
  check(v && (pack.v===undefined || pack.v===v),'Check the virtual supply for the installed motors.');
  rail(pack.n,v);
  rail(input,v);
  if (closed) external.add(output);
  for (const p of drivers) {
    check(net(p,'10')===output && rails[net(p,'9')]===0,'Check switched VM and common ground at '+p.id+'.');
    const bulk=[...filters].find(c=>net(c,'+')===output && net(c,'−')===net(p,'9') &&
      c.parameters?.capacitanceF===.0001 && c.parameters.ratingV>=v);
    check(bulk,'Check the polarity and rating of the 100 µF capacitor at '+p.id+'.');
    filters.delete(bulk);
  }
  check(!filters.size,'Unexpected drive rail capacitor.');
  for (const p of motors) {
    const pair=[net(p,'A+'),net(p,'A−')];
    const c=[...caps].find(c=>c.parameters?.capacitanceF===1e-7 &&
      pair.includes(net(c,'1')) && pair.includes(net(c,'2')) && net(c,'1')!==net(c,'2'));
    check(c,'Check the 100 nF suppression capacitor at '+p.id+'.');
    caps.delete(c);
  }
  return {closed,output,v,assumed:pack.v===undefined};
}
