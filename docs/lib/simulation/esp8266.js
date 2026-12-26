'use strict';

// Physical pads in the existing catalog. Only expose the six general
// signals shared by these harnesses. The boot, console and flash nets
// have separate roles. Bare ESP-12E sketches use GPIO numbers only.
const DeckESP8266=(()=>{
  function profile(label,supply,pads,bare=false) {
    const pins=[16,5,4,14,12,13];
    return {label,supply,pins,wire:[4,5],bare,
      pads:Object.fromEntries(pads.map((pad,i)=>[pad,pins[i]]))};
  }
  const mini=['L3','R3','R4','L4','L5','L6'];
  return {
    electronics_d1_mini_esp8266_usb_c:profile('D1 Mini ESP8266 USB-C','L8',mini),
    electronics_d1_mini_lite_esp8285:profile('D1 Mini Lite ESP8285','L8',mini),
    electronics_nodemcu_lolin_v3:profile('NodeMCU LoLin V3','R6',['R1','R2','R3','R8','R9','R10']),
    electronics_esp12e_esp8266:profile('Ai-Thinker ESP-12E','8',['4','20','19','5','6','7'],true)
  };
})();

// Validate the selected circuit state, including intermediate breadboard
// contacts. This is the run harness from the guides, not a flash operation.
function DeckESP12Harness({find,pin,net,nets,check,rails,external,caps,role}) {
  const v=pin('8'),g=pin('15');
  check(external.has(v) && rails[v]===3.3 && rails[g]===0,
    'ESP-12E requires a resolved 3.3 V VCC supply and return.');
  const devices=n=>nets[n].filter(k=>role.get(k.split('/')[0])!=='clips');
  for (const [pad,name] of [['1','RST'],['3','EN'],['18','GPIO0'],['17','GPIO2'],['16','GPIO15']]) {
    const n=pin(pad),rail=pad==='16'?g:v;
    const bias=find('resistor').some(p=>p.parameters?.resistanceOhm===10000 &&
      [net(p,'1'),net(p,'2')].includes(n) && [net(p,'1'),net(p,'2')].includes(rail));
    check(!(n in rails) && devices(n).length===2 && bias,
      'ESP-12E · check the separate 10 kΩ '+name+' pull to '+(rail===v?'VCC':'GND')+'.');
  }
  for (const value of [1e-5,1e-7]) {
    const cap=[...caps].find(p=>Math.abs(p.parameters?.capacitanceF-value)<1e-13 &&
      [net(p,'1'),net(p,'2')].includes(v) && [net(p,'1'),net(p,'2')].includes(g));
    check(cap,'ESP-12E · check both bypass capacitors across VCC and GND.');
    caps.delete(cap);
  }
  const [uart]=find('console');
  check(find('console').length===1 && net(uart,'GND')===g &&
    [['21','TX'],['22','RX']].every(([pad,k])=>pin(pad)===net(uart,k) && devices(pin(pad)).length===2),
    'ESP-12E · check the crossed console TX/RX and common return.');
  return v;
}

// ESP8266 Arduino 3.x software PWM. A pin owns one active waveform.
// Reconfiguration invalidates pending edges. Pin checks and transitions
// are shared with the rest of the virtual board, including motor inputs.
function DeckSoftPWM(clock,configure,drive,modes,motors) {
  let range=255,hz=1000;
  const outputs=new Map();
  function write(pin,value) {
    if (!Number.isInteger(value) || value<0 || value>range)
      throw Error('Use an integer analogWrite duty of 0–'+range+'.');
    if (modes.get(pin)!==1 || motors.has(pin)) configure(pin,1);
    const previous=outputs.get(pin);
    const duty=value/range;
    if (previous?.duty===duty && previous.hz===hz) return;
    if (!value || value===range) {
      outputs.delete(pin);
      drive(pin,!!value);
      return;
    }
    const job={duty,hz};
    outputs.set(pin,job);
    const period=1e6/hz;
    function rise() {
      if (outputs.get(pin)!==job) return;
      drive(pin,true);
      clock.after(period*duty,()=>{if (outputs.get(pin)===job) drive(pin,false);});
      clock.after(period,rise);
    }
    rise();
  }
  function frequency(value) {
    if (!Number.isInteger(value) || value<100 || value>40000)
      throw Error('Use a software PWM frequency of 100–40000 Hz.');
    if (value===hz) return;
    hz=value;
    for (const [pin,job] of outputs) write(pin,Math.round(job.duty*range));
  }
  function setRange(n) {
    if (!Number.isInteger(n) || n<15 || n>65535) throw Error('Use a PWM range of 15–65535.');
    range=n;
  }
  function resolution(bits) {
    if (!Number.isInteger(bits) || bits<4 || bits>16) throw Error('Use 4–16 bits for software PWM.');
    setRange(2**bits-1);
  }
  return {write,cancel:pin=>outputs.delete(pin),analogWriteFreq:frequency,
    analogWriteRange:setRange,analogWriteResolution:resolution};
}
