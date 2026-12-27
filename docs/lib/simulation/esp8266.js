'use strict';

// Validate the selected circuit state, including intermediate breadboard
// contacts. This is the run harness from the guides, not a flash operation.
function DeckESP12Harness({find,pin,net,nets,check,rails,external,caps,kind}) {
  const v=pin('8'),g=pin('15');
  check(external.has(v) && rails[v]===3.3 && rails[g]===0,
    'ESP-12E requires a resolved 3.3 V VCC supply and return.');
  const devices=n=>nets[n].filter(k=>kind(k.split('/')[0])!=='clips');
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
