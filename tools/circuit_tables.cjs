'use strict';
// A separate presentation of the same branches as the SVG. Decorations belong
// here, never in the contact IDs. Keep connector polarity and pin numbering.
const labels={
  'resistor-divider':{high:'R1 · lead 1',mid:'R1 · lead 2 and R2 · lead 1',low:'R2 · lead 2'},
  potentiometer:{1:'1 · CCW',2:'2 · Wiper',3:'3 · CW'},
  driver:{TTL:'6 · 50-pin TTL',LED:'5 · Backlight',Keys:'1 · Buttons',USB:'3 · Micro-USB',HDMI:'2 · HDMI IN'},
  lcd:{LCD:'Wide LCD ribbon',LED:'Matching LED plug',tail:'Narrow touch tail'},
  keys:{Keys:'Keypad harness'},touchboard:{Tail:'4-wire input',USB:'USB lead'},
  meter:{'+':'V · red','−':'COM'},'adc-divider':{high:'3.3 V',low:'GND',addr:'GND',mid:'Midpoint'},
  divider:{ECHO:'330 Ω · high end',GND:'470 Ω · low end',tap:'Junction'},
  breadboard:{'−':'Left blue − · L-1'},kcd1:{tab0:'Either tab',tab1:'Other tab'},
  matrix:{'+5V':'+5 V · power pair','−':'GND · power pair',DIN:'DIN · data in',GND:'GND · input'},
  usb_a_2_wire:{'+':'Red · VBUS','−':'Black · GND',usb:'USB-A plug'},
  usb_c_pd_trigger:{'+':'+ · left','−':'− · right',VIN:'VIN · red',GND:'GND · black',SDA:'SDA · blue',SCL:'SCL · yellow'},
  servo:{PWM:'Orange · signal','+':'Red · power',GND:'Brown · GND'},
  encoder:{VCC:'4 · blue VCC',GND:'1 · green GND',A:'3 · yellow A',B:'2 · white B',M1:'6 · red M1',M2:'5 · black M2'},
  grove_piezo_vibration:{OUT:'OUT · yellow',VCC:'VCC · red',GND:'GND · black'},
  grove_lcd_16x2_white_blue:{SDA:'SDA · white',SCL:'SCL · yellow',VCC:'VCC · red',GND:'GND · black'},
  ov5647_wide:{CSI:'CSI · 15 pins'},touch:{DSI:'DSI · 15 pins','5V':'J1 · red',GND:'J1 · black'},
  fan:{PWM:'Pin 4 · PWM','+':'Pin 2 · power','−':'Pin 1 · return'},
  stsBridge:{ST:'Keyed ST cable'},stsServo:{ST:'Matching ST port · 5264-3P'},
  pca9685:{'s+':'V+ · terminal','s−':'GND · terminal'},
  esp32_2432s028r:{GND:'CN1 · GND',GPIO27:'CN1 · GPIO27',GPIO22:'CN1 · GPIO22'},
  lvc1g17:{2:'2 · A',3:'3 · GND',4:'4 · Y',5:'5 · VCC'},
  tc4420:{1:'1 · VDD',2:'2 · IN',4:'4 · GND',7:'7 · OUT'},
  d24v50f5:{'GND in':'GND · input','GND out':'GND · output'},
  tb6612fng:{PGND:'GND · beside VCC',GND:'GND · beside PWMB'}
};
labels.jointServo=labels.servo;
const dip=['','1OE','1A','1Y','2OE','2A','2Y','GND','3Y','3A','3OE','4Y','4A','4OE','VCC'];
module.exports=function tables({h,sheets,parts,extras,definitions}) {
  const hostPorts={usb:h.usb,host:h.usbOTG?'USB data via OTG':'USB host',hdmi:h.hdmi,
    camera:h.camera+' · '+h.cameraPins+' pins',display:h.display+' · '+(h.name==='Pi 5'?22:15)+' pins'};
  const blocks=[];
  const meta=([instance,pin])=>definitions[parts.get(instance).definition].contacts[pin];
  function label(board,k,ref){
    if(board.art==='controller') return hostPorts[k]||k;
    if(k==='usb'){
      if(board.key==='usb_a_2_wire') return labels.usb_a_2_wire.usb;
      if(['tp4056_usb_c','usb_c_pd_trigger','usb_c_pd_trigger_dip'].includes(board.key)) return 'USB-C';
      if(['battery','boost','usb_source_5v'].includes(board.key)) return 'USB output';
      return 'USB';
    }
    if(board.key==='lvc125'||board.key==='buffer') return k+' · '+dip[k];
    if(board.key==='mp3_tf_16p') return meta(ref).label+' · '+k;
    if(board.key==='esp-power'||board.key==='esp-straps') return ref[1]==='+'?'3.3 V':'GND';
    if(board.key==='pca9685' && /\d$/.test(k)) return k.slice(-1)+' · '+k.slice(0,-1);
    if(board.key==='mt3608') return meta(ref).label;
    if(board.key.startsWith('header_')) return 'Pin '+k;
    return labels[board.key]?.[k]||k;
  }
  for(const g of sheets){
    const reverse=['sound_lm393','grove_piezo_vibration','grove_lcd_16x2_white_blue','hc_sr501'].includes(g.right.key)
      || (g.right.key==='hw069_tm1637' && h.nano) || (g.right.key==='encoder' && g.left.art==='controller')
      || g.right.key==='protected-3s';
    const rows=g.wires.map(w=>{
      const a=w.links[0].a, b=w.links.at(-1).b;
      let x=label(g.left,w.a,a), y=label(g.right,w.b,b);
      if(w.component==='Fuse') {
        if(reverse) y+=' via fuse'; else x+=' via fuse';
      }else if(w.component) x+=' → '+w.component;
      const role=({g:'ground',v:'power',c:'clock'})[w.color]||'signal';
      return reverse?[y,x,role]:[x,y,role];
    });
    let left=g.left.name,right=g.right.name;
    if(g.left.type==='power' && g.right.key==='tb6612fng') left+=' supply';
    if(g.left.type==='meter') left+=' · check only';
    if(g.left.type==='usb' && g.right.key==='tp4056_usb_c') left+=' · charge only';
    if(g.left.key==='boost') left+=' · discharge only';
    if(g.right.key==='boost') right+=' · discharge only';
    if(g.left.type==='meter' && g.label.startsWith('Check ')) left+=' · '+g.label;
    if(g.left.art==='controller' && g.label.endsWith('V output')) right+=' · '+g.label;
    if(g.left.type==='power' && g.right.key==='hc_sr501') rows[0][1]='External 5 V';
    blocks.push(reverse?{left:right,right:left,rows}:{left,right,rows});
  }
  // Components nested in an illustration still need real, identifiable leads.
  function terminal([ref,pin]){
    const p=parts.get(ref), c=meta([ref,pin]);
    if(ref==='breadboard'&&pin==='L-2') return 'MB-102 · Left blue − · L-2';
    const name=ref==='breadboard'?'MB-102':p.label;
    const index=ref.split('-')[1]||'1';
    const rating=p.parameters?.ratingV?' · '+p.parameters.ratingV+' V':'';
    const tolerance=p.parameters?.tolerancePercent?' · '+p.parameters.tolerancePercent+'%':'';
    const tag=p.definition==='resistor'?tolerance+' · R'+index:p.definition.endsWith('capacitor')?rating+' · C'+index:'';
    const suffix=['resistor','capacitor'].includes(p.definition)?'lead '+pin:
      c.label===pin?pin:c.label+' · '+pin;
    return name+tag+' · '+suffix;
  }
  if(extras.length) blocks.push({left:'Additional connections',right:'Contact',rows:extras.map(l=>
    [terminal(l.a),terminal(l.b),'signal'])});
  return blocks;
};
