// Metadata only. Public names, headings and paths come from page_names.cjs.
'use strict';

// Prefer complete phrases. Drop the site name if necessary and allow a
// longer title before cutting a model number, dimension or qualifier.
const targetLength = 65;
function title(subject,...purposes) {
  const brand = subject.includes('Deck2000') ? '' : ' | Deck2000';
  const choices = purposes.map(purpose=>subject+' – '+purpose);
  const preferred = choices.find(text=>text.length+brand.length<=targetLength);
  if (preferred) return preferred+brand;
  return choices.find(text=>text.length<=targetLength) || choices.at(-1);
}

// Lead with the name a maker uses, retaining the specific product code.
function objectSubject(id,{name,short,number,chip,maker}) {
  switch (id) {
    case 'display_grove_lcd_16x2_white_blue': return 'Grove 16×2 I²C LCD ('+number+')';
    case 'display_hdmi_9inch_pcb800168_compact': return 'PCB800168 9″ HDMI Monitor (Compact)';
    case 'display_ssd1306_096': return chip+' 0.96″ I²C OLED ('+number+')';
    case 'display_st7789_130': return 'ST7789 1.3″ IPS ('+number+')';
    case 'electronics_arduino_nano_v3': return short+' '+chip+' ('+number+')';
    case 'electronics_grove_piezo_vibration':
    case 'electronics_tb6612fng': return short+' ('+number+')';
    case 'electronics_hc_sr04': return 'HC-SR04 Ultrasonic Sensor ('+number+')';
    case 'electronics_ina219':
    case 'electronics_pca9685': return short+' ('+maker+' '+number+')';
    case 'electronics_tp4056_usb_c': return 'TP4056 USB-C Charger with Protection';
    case 'motor_n20_encoder': return maker+' '+number+' '+short;
    default: return name.replaceAll(' × ','×');
  }
}

function objectTitle(id,entry,kind) {
  const subject = objectSubject(id,entry);
  switch (kind) {
    case 'models': return title(subject,'Assembly & Parts List','Parts List');
    case 'parts': return title(subject,'STL & OBJ Downloads','STL & OBJ');
    case 'construction': return title(subject,'Dimensions & 3D Model','Dimensions');
    case 'electronics': return !entry.wiring ? title(subject,'STL & OBJ Fit Models','Dimensions & 3D Model') :
      entry.wiring.isolation ? title(subject,'Mass, Dimensions & 3D Model') :
      title(subject,'Wiring Diagrams & 3D Model','Wiring & 3D Model');
    case 'viewer': return entry.editor
      ? title(subject,'3D Model & Exploded View','3D Model')
      : title(subject,'Interactive 3D Model','3D Model');
    case 'editor': return title(subject,'Assembly Editor','3D Editor');
    case 'guide': return title(subject,'Build Guide');
    default: throw Error('Missing page title for '+kind);
  }
}

function collectionTitle(section,label) {
  switch (section) {
    case 'models': return title(label,'3D Models & Parts Lists');
    case 'parts': return title(label,'3D Printable STL & OBJ Files');
    case 'construction': return title(label,'Dimensions & 3D Models');
    case 'electronics': return title(label,label==='Prototyping PCBs'?'Sizes & 3D Models':'Wiring Diagrams & 3D Models');
    case 'wiring': return title(label,'Pin Connections');
    default: throw Error('Missing collection title for '+section);
  }
}

// A two-device title has less room. Keep full controller variants, bus
// names and power choices. The heading still gives the full pairing.
const wiringDevices = {
  display_ssd1306_096:'SSD1306 OLED',
  electronics_as5600:'AS5600 Angle Sensor',
  electronics_bmp180_gy68:'BMP180 Barometer',
  electronics_grove_piezo_vibration:'Grove Piezo Sensor',
  electronics_gy271_qmc5883l:'GY-271 QMC5883L',
  electronics_hc_sr04:'HC-SR04',
  electronics_hc_sr501:'HC-SR501 PIR',
  electronics_kcd1:'KCD1-101 Switch',
  electronics_lm2596:'LM2596S Buck Converter',
  electronics_mt3608:'MT3608 Boost Converter',
  electronics_relay_5v_1ch:'5 V Relay Module',
  electronics_tp4056_usb_c:'TP4056 USB-C Charger',
  electronics_usb_c_pd_trigger_dip:'USB-C PD DIP Trigger',
  electronics_vl53l0x:'VL53L0X Sensor'
};

function wiringTitle({controller,component,device,bus,plan,input}) {
  const label = input ? component : wiringDevices[device.id] || component
    .replace(' RGB LED Matrix',' Matrix')
    .replace(' Straight Pin Header · ',' Header ');
  const subject = controller+' to '+label;
  const wiring = bus ? bus+' Wiring' : 'Wiring';
  if (plan.example) return title(subject,wiring+' Diagram & Code',wiring+' & Code');
  // Keep “Wiring Diagram” ahead of the optional site name.
  const diagram = title(subject,wiring+' Diagram');
  return diagram.length<=targetLength ? diagram : title(subject,wiring);
}

module.exports = {objectTitle,collectionTitle,wiringTitle};
