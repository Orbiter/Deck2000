'use strict';
// Independent expectations for the illustrated contacts. Do not generate these
// from the profiles or SVG source. See WIRING_REVIEW.md for the hardware limits.
const assert = require('node:assert/strict');

function checkController(id,h,board) {
  // Signal labels and rail selection must agree with the board pinout.
  const pi = /^electronics_raspberry_pi_(2b|3b|4b|5|zero2w)$/.test(id);
  const zero = id==='electronics_raspberry_pi_zero2w';
  const pico = id==='electronics_raspberry_pi_pico2';
  const d1 = ['D2 · GPIO4','D1 · GPIO5','D5 · GPIO14','D6 · GPIO12','D7 · GPIO13','D2 · GPIO4','D5 · GPIO14','D6 · GPIO12'];
  const pins = pi ? ['GPIO2','GPIO3','GPIO18','GPIO23','GPIO24','GPIO25','GPIO14','GPIO15','3V3','GND','5 V'] :
    pico ? ['GP4','GP5','GP6','GP7','GP8','GP9','GP0','GP1','3V3 OUT','GND','VBUS','VSYS'] : {
      arduino_nano_v3:['A4','A5','D9','D10','D3','D5','D7','D8','3V3','GND','5V','5V'],
      d1_mini_esp8266_usb_c:[...d1,'3V3','GND',null,'5V'],
      d1_mini_lite_esp8285:[...d1,'3V3','GND',null,'5V'],
      nodemcu_lolin_v3:[...d1,'3V · 3.3 V','G · GND','VU · USB 5 V','VIN · 5 V in'],
      esp12e_esp8266:['GPIO4','GPIO5','GPIO14','GPIO12','GPIO13','GPIO4','GPIO14','GPIO12','VCC','GND',null,'VCC'],
      esp32_s3_devkitc_1:['GPIO8','GPIO9','GPIO4','GPIO5','GPIO6','GPIO7','GPIO17','GPIO18','3V3','G · GND',null,'5V'],
      heltec_wifi_lora_32_v4:['GPIO47','GPIO48','GPIO4','GPIO5','GPIO6','GPIO33','GPIO5','GPIO4','3V3','GND','5V','5V']
    }[id.replace(/^electronics_/,'')];
  assert.ok(pins,id+' needs a pin review');
  const numbers = pi ? [3,5,12,16,18,22,8,10,1,6,2] : [6,7,9,10,11,12,1,2,36,8,40,39];
  for (const [i,key] of 'sda scl a b c d tx rx v g five dcInput'.split(' ').entries()) {
    const n=numbers[i], name=pins[i];
    assert.equal(h[key],name && (pi || pico) ? name+' · pin '+n : name ?? undefined,id+' '+key);
    if (!name) continue;
    const pin=board.pins[h[key]];
    assert.ok(pin,id+' missing '+name);
    if (!pi && !pico) continue;
    // Pi: odd/even columns from the top. Pico: counterclockwise from USB.
    const x=pi ? (n%2?246:260)-(zero?57:0) : (n<=20?49:231);
    const y=pi ? 47+(zero?17.6:13.6)*Math.floor((n-1)/2) : 42+19*Math.min(n-1,40-n);
    assert.equal(pin.label,name+' · #'+n,id+' '+key);
    assert.ok(pin.x===x && Math.abs(pin.y-y)<0.01,id+' physical pin '+n);
  }
}

module.exports = function checkElectrical(id,host,plan,pages,key) {
  const h=host.wiring;
  if(plan.driver==='electronics_pca9685') {
    assert.ok(['motor_sg90','motor_rds3218'].includes(id),key);
    assert.equal(pages.at(-1).left.name,id==='motor_sg90'?'SG90 2':'RDS3218',key);
    assert.match(plan.caution,/3.3 V pulses/,key);
    assert.match(plan.steps.join(' '),/50 Hz.*1.5 ms/,key);
    id=plan.driver;
  }
  if (id.startsWith('electronics_18650_battery_shield_') && host.id==='electronics_raspberry_pi_4b')
    assert.ok(plan.reason,key+' needs a verified USB-C source');
  if (id==='electronics_18650_cell') {
    assert.match(plan.reason,/loose 18650/i,key);
    assert.equal(pages.length,0,key);
  }
  if (plan.reason) return;

  // Match exact endpoints and component counts, including both returns.
  function circuit(i,...pairs) {
    const page=pages.at(i);
    const label=key+' sheet '+i;
    assert.ok(page,label);
    assert.equal(page.paths.length,pairs.length,label);
    for (const [a,b,part] of pairs) {
      assert.ok(page.paths.some(w=>w.from===page.left.pins[a] && w.to===page.right.pins[b] &&
        w.component===part),label+' '+a+' → '+b);
    }
  }
  function row(block,a,b) {
    assert.ok(plan.blocks[block].rows.some(r=>r[0]===a && r[1]===b),key+' table '+a+' → '+b);
  }
  function power(i,pos,neg) { circuit(i,['+',pos],['−',neg]); }
  if (id==='resistor') {
    assert.equal(pages.length,h.nano?1:2,key);
    const pins=pages.at(-1).right.pins;
    assert.ok(pins.high.y<pins.mid.y && pins.mid.y<pins.low.y,key);
    assert.match(plan.steps.join(' '),/10 kΩ ±5%.*0.25 W/,key);
    if (h.nano) {
      circuit(0,['5V','high'],['A0','mid'],['GND','low']);
      assert.match(plan.example.code,/analogRead\(A0\)/);
    } else {
      assert.equal(plan.monitor,'electronics_ads1115');
      circuit(0,[h.v,'VDD'],[h.g,'GND'],[h.scl,'SCL'],[h.sda,'SDA'],[h.g,'ADDR']);
      circuit(1,['VDD','high'],['A0','mid'],['GND','low']);
      assert.equal(pages[0].right,pages[1].left);
      assert.match(plan.example.code,/0x48/);
    }
    row(h.nano?0:1,'A0','R1 · lead 2 and R2 · lead 1');
  }
  if (id==='electronics_potentiometer') {
    assert.equal(pages.length,h.nano?1:2,key);
    const pins=pages.at(-1).right.pins;
    assert.ok(pins[1].x<pins[2].x && pins[2].x<pins[3].x,key);
    assert.match(pins[2].label,/Wiper/);
    if (h.nano) {
      circuit(0,['GND','1'],['A0','2'],['5V','3']);
      assert.match(plan.example.code,/analogRead\(A0\)/);
    } else {
      assert.equal(plan.monitor,'electronics_ads1115');
      circuit(0,[h.v,'VDD'],[h.g,'GND'],[h.scl,'SCL'],[h.sda,'SDA'],[h.g,'ADDR']);
      circuit(1,['GND','1'],['A0','2'],['VDD','3']);
      assert.equal(pages[0].right,pages[1].left);
      assert.match(plan.example.code,/0x48/);
    }
  }
  if (plan.channels) {
    assert.ok(h.nano,key);
    const index=pages.findIndex(p=>p.right.name==='BSS138 converter');
    assert.ok(index>=0,key);
    circuit(index,[h.five,'HV'],[h.v,'LV'],[h.g,'GND']);
    circuit(index+1,[plan.channels[0],'HV1'],[plan.channels[1],'HV2']);
    const targets={electronics_mp3_tf_16p:['2','3'],electronics_hw104_pam8403:['2','3'],
      electronics_l76k_gnss:['RX','TX'],electronics_esp32_2432s028r:['GPIO27','GPIO22']}[id] || ['SDA','SCL'];
    circuit(index+2,['LV1',targets[0]],['LV2',targets[1]]);
  }
  // On 3.3 V buses a classic Nano needs translation on both signal lines.
  const busSupply = {
    display_ssd1306_096:'VCC', electronics_vl53l0x:'VIN', electronics_pca9685:'VCC',
    electronics_ams1117:'VCC', electronics_ina219:'VCC', electronics_as5600:'VCC', electronics_ads1115:'VDD',
    electronics_bh1750_gy302:'VCC', electronics_bmp180_gy68:'3.3', electronics_gy271_qmc5883l:'VCC',
    electronics_usb_c_pd_trigger:'VIN', electronics_mpu6050_gy521_compact:'VCC'
  }[id];
  if (busSupply) {
    const imu=id==='electronics_mpu6050_gy521_compact', rail=imu?h.five:h.v;
    const port=id==='electronics_usb_c_pd_trigger'?2:0;
    if (port) { circuit(0,['usb','usb']); power(1,'+','−'); }
    const pairs=[[h.g,'GND']];
    if (rail) pairs.push([rail,busSupply]);
    else power(1,'VCC','GND');
    if (id==='electronics_as5600') pairs.push([h.g,'DIR']);
    if (h.nano) assert.deepEqual(Array.from(plan.channels),[h.sda,h.scl],key);
    else pairs.push([h.sda,'SDA'],[h.scl,'SCL']);
    circuit(port,...pairs);
  }
  if (id==='electronics_vl53l0x') assert.match(plan.caution,/Never drive XSHUT high/,key);
  if (id==='electronics_esp32_2432s028r') {
    circuit(0,[h.g,'GND'],...h.nano?[]:[[h.sda,'GPIO27'],[h.scl,'GPIO22']]);
    circuit(-1,['usb','usb']);
  }
  if (id==='display_grove_lcd_16x2_white_blue')
    circuit(0,[h.nano?h.five:h.v,'VCC'],[h.g,'GND'],[h.sda,'SDA'],[h.scl,'SCL']);
  if (id.startsWith('display_raspberry_pi_touch_'))
    circuit(0,[h.five,'5V'],[h.g,'GND'],['display','DSI']);
  if (id==='electronics_ov5647_wide') circuit(0,['camera','CSI']);
  if (id.startsWith('display_hdmi_9inch_')) {
    circuit(0,['hdmi','HDMI']); circuit(1,['TTL','LCD'],['LED','LED']);
    circuit(2,['Keys','Keys']); circuit(3,['Tail','tail']);
    circuit(4,['host','USB']); circuit(5,['usb','USB']);
  }
  if (id.startsWith('electronics_header_')) {
    circuit(0,[h.g,'1']); assert.match(plan.caution,/Unpowered/,key);
  }
  if (id==='electronics_mb102_breadboard'||id==='electronics_breadboard_830') {
    circuit(0,[h.a,'A1'],[h.g,'−']); row(0,h.a,'A1'); assert.match(pages[0].note,/1 kΩ/,key);
  }
  if (id==='electronics_kcd1') circuit(0,[h.a,'tab0'],[h.g,'tab1']);
  if (id==='electronics_usb_a_2_wire') {
    power(0,'+','−'); circuit(1,['usb','usb']);
    assert.equal(pages[0].left.name,'5 V DC',key);
  }
  if (id.startsWith('electronics_18650_battery_shield_')) {
    circuit(0,['usb','usb']); assert.equal(pages.length,1,key);
    assert.match(plan.caution,/loose/i,key);
  }
  if (id==='electronics_l9110s' || id==='display_st7789_130') {
    const motor=id==='electronics_l9110s';
    const signals=motor?['A-1A','A-1B','B-1A','B-1B']:['SCL','SDA','RES','DC'];
    const pins=!motor && h.pi?['GPIO11 · pin 23','GPIO10 · pin 19',h.c,h.d]:[h.a,h.b,h.c,h.d];
    assert.equal(pages[0].left.name,motor?h.name:'3.3 V DC',key);
    if (!motor) power(0,'VCC','GND');
    if (motor || h.nano) {
      assert.equal(pages[1].left.name,motor?'5 V DC':'3.3 V DC',key);
      assert.equal(pages[1].right.name,motor?'74AHCT125':'SN74LVC125A',key);
      circuit(1,['+',14],['−',7],['−',1],['−',4],['−',10],['−',13]);
      circuit(motor?0:2,...pins.map((p,i)=>[p,[2,5,9,12][i]]),[h.g,7]);
      circuit(motor?2:3,...signals.map((p,i)=>[[3,6,8,11][i],p]));
    } else circuit(1,...signals.map((p,i)=>[pins[i],p]),[h.g,'GND']);
    if (motor) {
      power(3,'VCC','GND');
      circuit(4,['A1','A+'],['A2','A−'],['B1','B+'],['B2','B−']);
    }
  }
  if(plan.driver==='electronics_tb6612fng' || id==='electronics_tb6612fng' || id==='motor_jgy370') {
    const dual=id==='electronics_tb6612fng', enc=id==='motor_n20_encoder', high=h.nano?h.five:h.v;
    const six=['motor_n20','motor_n20_m4_55','motor_n20_encoder'].includes(id);
    assert.equal(six,!!plan.driver,key);
    circuit(0,[high,'VCC'],[high,'STBY'],[h.g,'GND'],[high,'PWMA'],...dual?[[high,'PWMB']]:[]);
    circuit(1,[h.a,'AIN1'],[h.b,'AIN2'],...dual?[[h.c,'BIN1'],[h.d,'BIN2']]:[]);
    power(2,'VM','PGND');
    assert.equal(pages[2].left.name,six?'6 V DC':'12 V DC',key);
    assert.equal(plan.blocks[2].left,pages[2].left.name+' supply',key);
    circuit(3,['AO1',enc?'M1':'A+'],['AO2',enc?'M2':'A−'],...dual?[['BO1','B+'],['BO2','B−']]:[]);
    if(enc) {
      circuit(4,[h.v,'VCC'],[h.g,'GND'],[h.c,'A'],[h.d,'B']);
      row(3,'AO1','6 · red M1'); row(3,'AO2','5 · black M2');
      row(4,'3 · yellow A',h.c); row(4,'2 · white B',h.d);
    }
    return;
  }
  if (id==='electronics_drv8833' || /^motor_(n20(_encoder|_m4_55)?|tt_dual_shaft)$/.test(id)) {
    const dual=id==='electronics_drv8833', enc=id==='motor_n20_encoder';
    circuit(0,[h.g,'GND'],[h.a,'IN1'],[h.b,'IN2'],...dual?[[h.c,'IN3'],[h.d,'IN4']]:[]);
    power(1,'VCC','GND');
    assert.equal(pages[1].left.name,dual?'Motor DC':id==='motor_tt_dual_shaft'?'3 V DC':'6 V DC',key);
    circuit(2,['OUT1',enc?'M1':'A+'],['OUT2',enc?'M2':'A−'],...dual?[['OUT3','B+'],['OUT4','B−']]:[]);
    if (enc) {
      checkController(host.id,h,pages[0].left);
      circuit(3,[h.v,'VCC'],[h.g,'GND'],[h.c,'A'],[h.d,'B']);
      // Pololu #5133, connector drawing p.2, shaft to the right.
      const contacts=[['GND','green',h.g],['B','white',h.d],['A','yellow',h.c],
        ['VCC','blue',h.v],['M2','black','OUT2'],['M1','red','OUT1']];
      for (const [j,[terminal,color,other]] of contacts.entries()) {
        const label=(j+1)+' · '+color;
        for (const view of [pages[2],pages[3]]) {
          const pin=view.right.pins[terminal];
          assert.equal(pin.label,label,key+' '+terminal);
          assert.equal(pin.y,320-40*j,key+' '+terminal);
        }
        if (j<4) row(3,label+' '+terminal,other);
        else row(2,other,label+' '+terminal);
      }
    }
  }
  if (id==='electronics_hc_sr04') {
    circuit(0,...h.five?[[h.five,'VCC']]:[],[h.g,'GND'],[h.a,'TRIG'],...h.nano?[[h.b,'ECHO']]:[]);
    if (!h.five) power(1,'VCC','GND');
    if (!h.nano) {
      circuit(-2,['ECHO','ECHO'],['GND','GND']);
      circuit(-1,[h.b,'tap']);
      const divider=pages.at(-2).left;
      assert.equal(divider.pins.ECHO.label,'330 Ω',key);
      assert.equal(divider.pins.GND.label,'470 Ω',key);
      row(pages.length-2,'330 Ω · high end','ECHO');
      row(pages.length-2,'470 Ω · low end','GND');
      row(pages.length-1,h.b,'Junction');
      assert.match(plan.steps.join(' '),/1% resistors/,key);
      const high=470*1.01, low=330*0.99;
      assert.ok(5.25*high/(high+low)<3.3,key);
    }
  }
  if (id==='electronics_hw069_tm1637') {
    if (h.nano) circuit(0,[h.a,'CLK'],[h.b,'DIO'],[h.five,'VCC'],[h.g,'GND']);
    else {
      power(0,'VCC','GND'); power(1,'HV','GND');
      for (const i of [0,1]) assert.equal(pages[i].left.name,'5 V DC',key);
      circuit(2,[h.v,'LV'],[h.g,'GND'],[h.a,'LV1'],[h.b,'LV2']);
      circuit(3,['HV1','CLK'],['HV2','DIO']);
    }
  }
  if (id==='electronics_ams1117') {
    assert.equal(plan.monitor,'electronics_ina219',key);
    assert.equal(pages.length,h.nano?7:4,key);
    const board=pages.at(-3).right, monitor=pages[0].right;
    assert.equal(monitor.name,'INA219',key);
    assert.equal(board.name,'AMS1117',key);
    assert.equal(pages.at(-2).left,monitor,key);
    assert.equal(pages.at(-2).right,board,key);
    assert.equal(pages.at(-1).right,monitor,key);
    assert.deepEqual(['VIN','OUT','GND'].map(k=>[board.pins[k].x,board.pins[k].y]),[[80,392],[140,392],[200,392]],key);
    power(-3,'VIN','GND');
    assert.equal(pages.at(-3).left.name,'5 V · 60 mA limit',key);
    circuit(-2,['VIN+','OUT'],['GND','GND']);
    power(-1,'VIN−','GND');
    assert.equal(pages.at(-1).left.name,'100 Ω · 0.5 W',key);
    assert.match(plan.caution,/3\.3 V module/,key);
    assert.match(plan.steps.join(' '),/33 mA/,key);
  }
  if (id==='electronics_ina219') {
    power(-2,'VIN+','GND'); power(-1,'VIN−','GND');
    assert.equal(pages.at(-2).left.name,'5 V test',key);
    assert.equal(pages.at(-1).left.name,'100 Ω · 0.5 W',key);
  }
  if (id==='motor_sg90' || id==='motor_rds3218') {
    circuit(0,[h.a,'PWM'],[h.g,'GND']); power(1,'+','GND');
    assert.equal(pages[1].left.name,id==='motor_sg90'?'4.8 V':'5 V · 3 A',key);
  }
  if (id==='electronics_pca9685') {
    const n=plan.pair?2:1;
    power(-1-n,'s+','s−');
    assert.equal(pages.at(-1-n).left.name,pages.at(-1).left.name.startsWith('SG90')?'4.8 V':'5 V · 3 A',key);
    for(let i=0;i<n;i++) {
      circuit(i-n,['PWM','PWM'+i],['+','V+'+i],['GND','GND'+i]);
      const {left,right}=pages.at(i-n);
      if(plan.pair) assert.equal(left.name,'SG90 '+(i+1),key);
      for(const [j,pad] of ['PWM','V+','GND'].entries()) {
        const pin=right.pins[pad+i];
        assert.equal(pin.x,27+15*i,key);
        assert.equal(pin.y,271+16*j,key);
      }
    }
  }
  if (id.startsWith('display_ws2812b_') || id.startsWith('fan_')) {
    const fan=id.startsWith('fan_');
    assert.equal(pages[0].left.name,fan?'Rated DC':'Fused 5 V',key);
    power(0,fan?'+':'+5V','−');
    circuit(1,[h.pi && !fan?'GPIO10 · pin 19':h.a,2],[h.g,7]);
    circuit(2,['+',14],['−',7],['−',1]);
    circuit(3,['+',4],['−',5],['−',9],['+',10],['−',12],['+',13]);
    if (fan) circuit(4,[3,'PWM']);
    else circuit(4,[3,'DIN','330 Ω'],[7,'GND']);
  }
  if (id==='electronics_relay_5v_1ch') {
    circuit(0,[h.a,2],[h.g,4]); power(1,1,4); power(2,'VCC','GND'); circuit(3,[7,'IN']);
    assert.equal(pages.length,4,key+' leave contacts open');
  }
  if (id==='electronics_tp4056_usb_c') {
    assert.equal(pages[0].left.name,'Protected 1S',key);
    power(0,'B+','B−'); circuit(1,['usb','usb']);
    circuit(2,['VIN+','OUT+'],['VIN−','OUT−']); circuit(3,['usb','usb']);
    assert.match(pages[1].note,/disconnect boost and load/i,key);
    assert.match(pages[2].note,/charger unplugged/i,key);
  }
  if (id==='electronics_mt3608' || id==='electronics_lm2596') {
    power(0,'IN+','IN−'); power(1,'OUT+','OUT−');
    assert.equal(pages[1].left.name,h.bare?'3.30 V DC':'5.00 V DC',key);
    circuit(2,[h.dcInput,'OUT+'],[h.g,'OUT−']);
  }
  if (['electronics_d24v50f5','electronics_3s_18650_holder','electronics_usb_c_pd_trigger_dip'].includes(id)) {
    const dip=id==='electronics_usb_c_pd_trigger_dip';
    if (plan.holder) {
      circuit(0,['+','P+','Fuse'],['−','P−']);
      circuit(1,['P+','VIN','Fuse'],['P−','GND in']);
    } else {
      if (dip) { circuit(0,['usb','usb']); power(1,'+','−'); }
      if (dip) circuit(2,['+','VIN','Fuse'],['−','GND in']);
      else power(0,'VIN','GND in');
    }
    const meter=plan.holder?2:dip?3:1;
    power(meter,'VOUT','GND out');
    assert.equal(pages[meter].left.name,'V DC',key);
    if (h.pi) {
      circuit(meter+1,['IN+','VOUT'],['IN−','GND out']); circuit(meter+2,['usb','usb']);
    } else circuit(meter+1,[h.dcInput,'VOUT'],[h.g,'GND out']);
  }
};
