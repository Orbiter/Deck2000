// Search, Open Graph and JSON-LD share one description. Keep the public
// identity intact and choose whole sentences instead of clipping catalog text.
'use strict';

// Keep the full selection advice on the page. Some introductions need
// a shorter version that identifies the collection outside its heading.
const collectionSummaries = {
  'Aluminium Profile Brackets':'Compare corner, splice and motor brackets for 10 × 10 mm aluminium profiles. Check the footprint and mounting holes in 3D.',
  'Distance Sensors':'Compare HC-SR04 ultrasonic and VL53L0X time-of-flight sensors. Check the opening, mounting pattern and wiring for each module.',
  'LCD Displays':'Compare the Grove character LCD with SPI, HDMI and DSI displays. Check connector types and wiring diagrams for your controller.',
  'Motor Drivers':'Compare DRV8833, L9110S and TB6612FNG dual motor drivers. Check the board size, control pins and motor supply before choosing a mount.',
  'OLED Displays':'Compare the SSD1306 I²C display and its printable cradle with the integrated OLED on the Heltec WiFi LoRa 32 V4.',
  'Servo Motors':'Compare the SG90 micro servo, RDS3218 robot servo and Feetech bus servo. Check case sizes, control interfaces and wiring diagrams.',
  'Raspberry Pi Cyberdecks':'Compare the Deck 9 open frame and compact case for a Raspberry Pi 4 and 9-inch HDMI touchscreen. Inspect the electronics tray in 3D.',
  'Walking Robots':'Compare the two-legged DUO and four-legged STRIDE robots. Find build guides for the balance controller and the Arduino walking sketch.',
  'N20 Gear Motor Mounts':'Compare printable N20 gear motor mounts for flat panels, raised axles and paired drives. Inspect screw access in 3D and download STL and OBJ files.',
  'Raspberry Pi Mounts':'Compare the Deck 9 touchscreen tray with a Raspberry Pi PCB inlay for the 80 × 150 mm frame. Check mounting positions before printing.',
  'Servo Motor Mounts':'Compare SG90 plates, RDS3218 adapters and Feetech cradles. Check servo dimensions and output axis placement before downloading STL and OBJ files.',
  'ESP8266 Wiring Diagrams':'Find ESP8266 wiring diagrams for the D1 Mini USB-C, NodeMCU LoLin V3 and ESP-12E. Match printed pin labels to GPIO numbers.',
  'Raspberry Pi 4 Wiring Diagrams':'Match BCM numbers to physical pins on the Raspberry Pi 4 Model B. Compare wiring diagrams for I²C displays and HDMI or DSI touchscreens.',
  'Raspberry Pi 5 Wiring Diagrams':'Find Raspberry Pi 5 wiring diagrams and pin tables. Check ribbon cables and connectors for cameras and touchscreens.'
};

function collectionDescription(label,intro) {
  return collectionSummaries[label] || intro;
}

const modelFeatures = {
  chick:'See how the cam and springs drive the hop and how the head shifts the robot’s balance.',
  'robot-duo':'Explore the six servos, parallel-link legs and removable electronics deck.',
  'robot-stride':'See how eight SG90 servos move four identical legs.',
  'rat01-mini':'Explore the four-wheel skid-steer drive and the two frames that house it.',
  'rat01-sprint':'See how the lift bridge and OLED share a reversible edge connector.',
  cyberpi4:'Check the layout of two 120 mm fans and the interchangeable C frames.',
  cyberrack:'Check the side bays, slim fan and vertical panel for mounting electronics.',
  deck9:'Check the fit of the touchscreen, controller and dual 18650 holder.',
  'deck9-case':'See how the shelf walls and inlays fit around the electronics.',
  'feetech-st3215':'See how the servo drops into a fixed cradle between two rails.',
  rat01:'Compare the drive layout, front glide and optional LiDAR positions.',
  'rat01-pack':'See how the wheels stow under the lid and the front glide reverses for transport.',
  rds3218:'Check the alignment of the angle sensor and its diametrically magnetized disc.',
  'robot-gripper':'See how the servo moves a single finger against a fixed jaw.',
  'robot-pan-tilt':'Inspect the camera cradle and the two servos that control pan and tilt.',
  'robot-twin-gripper':'See how two independently driven fingers grip an object.',
  cube:'See how twelve struts leave 100 mm of clearance along each axis.'
};

function partNote({id,description},assembly) {
  if (assembly) return 'See how it fits into the '+assembly.short+'.';
  if (id.startsWith('blade_plain_')) return 'Mount electronics on a vertical panel that slides into the rack.';
  if (id.startsWith('connector_corner_')) return 'Join struts and frame sections at a corner.';
  if (id.startsWith('frame-s_fan_')) return 'Check the fan mounting pitch and rear panel grooves before printing.';
  if (id.startsWith('plate_face-a_rim-a_')) return 'A raised rim frames the full face of the panel.';
  if (id.startsWith('plate_face-a_rim-b_')) return 'The inset rim leaves space for handles and other fittings.';
  if (id.startsWith('strut_')) return 'Check the hole pattern and panel grooves before printing.';
  if (id.startsWith('plate_inlay_')) return 'Check the fit in the frame and preview the plate in 3D before printing.';
  if (id==='mount_sg90_030_040_03') return 'Check the cable relief and the 27.5 mm spacing between servo bolts.';
  // A fitting instruction often follows a nominal size or part label.
  const instruction = description.split(/(?<=\.)\s+/).find(s=>
    /^(Use|Fit|Mount|Secure|Bolt|Clamp|Seat|Print|Close|Leave|Check|Center|Bond|Fasten) /.test(s) &&
    s.length<=88 && s.endsWith('.') && !/[;_]/.test(s));
  return instruction || 'Check the dimensions and preview the part in 3D before printing.';
}

function overviewDescription(key,{name,short,wiring},item,assembly) {
  switch (key) {
    case 'models': {
      const feature = modelFeatures[item.id] || (item.id.startsWith('matrix-') ?
        'Check the panel footprint and rear cable exits before printing.' :
        'Inspect the assembly in 3D before printing the parts.');
      return 'View the parts list for the '+name+'. '+feature;
    }
    case 'parts': {
      const [project,part] = short.split(' · ',2);
      if (part && assembly?.short.startsWith(project+' '))
        return 'Download STL and OBJ files for the '+item.spec+' '+part+' used in the '+assembly.short+'. Inspect the part in 3D before printing.';
      return 'Download STL and OBJ files for the '+item.spec+' '+short+'. '+partNote(item,assembly);
    }
    case 'electronics': {
      if (item.fitSample) return 'Check the hole grid and mounting dimensions of the '+name+'. Download the colored OBJ or print the STL to check the fit.';
      if (wiring.isolation) return 'Inspect the '+name+' dimensions and measured sample mass, download its 3D model and check which terminals must stay isolated.';
      const diagrams = wiring.count+' wiring diagram'+(wiring.count===1?'':'s');
      if (item.wiring.host)
        return 'Explore '+diagrams+' for the '+name+'. Choose a device to see pin connections, power requirements and a first test.';
      if (item.id==='electronics_3s_18650_holder')
        return 'Check the dimensions of the '+name+'. Compare '+diagrams+' that use a protected battery pack and regulator.';
      const sample = wiring.options[wiring.initial].label.split(' · ')[0];
      return 'Compare '+diagrams+' for the '+name+', including one for the '+sample+'. Check dimensions in 3D.';
    }
    case 'construction': {
      const lead = 'Check dimensions and download the OBJ model for the '+name+'.';
      if (item.id.startsWith('aluminium-struts_10x10_profile_clear_'))
        return lead+'The profile has four T-slots and threaded ends.';
      const note = item.description.split(/(?<=\.)\s+/).find(s=>
        /^(Use|Check|Fit|Join|Seat|Fasten|Attach|Slide|Leave|The|A) /.test(s) &&
        s.endsWith('.') && !/[;_]/.test(s) && lead.length+s.length<165);
      if (note) return lead+' '+note;
      const size = item.spec?.match(/^(Approximate|Drawing|Nominal) · (.+)$/);
      if (!size) return lead;
      const source = size[1].toLowerCase();
      return 'Check the '+source+' dimensions ('+size[2]+') of the '+name+' and download the OBJ reference model.';
    }
    default: throw Error('Missing overview description for '+key);
  }
}

function viewerDescription(key,{name,short},item,formats) {
  if (key==='models')
    return 'Explore the '+name+' in 3D. Switch to the exploded view, inspect the parts list and download the '+formats+' assembly.';
  const subject = key==='parts' ? item.spec+' '+short : name;
  return 'Rotate the '+subject+' in 3D, check its dimensions and inspect the wireframe. Download the '+formats+(key==='parts' || item.fitSample?' files.':' file.');
}

// Describe the result of the guide's first test. Keep electrical instructions
// and safety conditions together on the guide itself.
const tests = {
  display_grove_lcd_16x2_white_blue:'display text on both lines',
  display_max7219_8x8:'light both diagonals of the matrix',
  display_st7789_130:'display red, green and blue test bars',
  electronics_433mhz_receiver:'detect a radio test pattern',
  electronics_433mhz_transmitter:'send a radio test pattern',
  electronics_ads1115:'measure the voltage on channel A0',
  resistor:'read the midpoint voltage of two 10 kΩ resistors on A0',
  electronics_potentiometer:'read a 10 kΩ linear potentiometer as you turn the dial',
  electronics_as5600:'read the angle of a rotating magnet',
  electronics_bh1750_gy302:'measure changes in ambient light',
  electronics_bmp180_gy68:'read temperature and air pressure',
  electronics_grove_piezo_vibration:'detect a tap on the sensor support',
  electronics_gy271_qmc5883l:'read the magnetic field on three axes',
  electronics_hc_sr501:'detect motion across the PIR lens',
  electronics_hw069_tm1637:'show a four-digit test pattern',
  electronics_hw104_pam8403:'test playback through the audio amplifier',
  electronics_l76k_gnss:'read NMEA messages from the receiver',
  electronics_mp3_tf_16p:'test audio playback from a memory card',
  electronics_mpu6050_gy521_compact:'check rotation on each axis',
  electronics_rain_sensor_yl83:'test the wet and dry states of the sensor',
  electronics_relay_5v_1ch:'test relay switching',
  electronics_sound_lm393:'detect a clap'
};

const wiringNotes = {
  'I²C':'Find the SDA and SCL connections and check the device address.',
  PWM:'Check the signal pin, separate power supply and first servo test.',
  'Motor driver':'Trace the driver inputs, motor outputs and power connections.',
  Power:'Check polarity and voltage before connecting the board.',
  HDMI:'Check the video cable, USB touch connection and monitor power.',
  DSI:'Check the ribbon cable, power connections and display test.',
  'CSI-2':'Check the ribbon cable orientation and run a camera preview.',
  Passive:'Identify the ground pin and follow the unpowered continuity test.',
  'Digital GPIO':'Check the GPIO pin assignment and follow the first test.'
};

function wiringDescription({controller,component,device,type,bus,plan}) {
  const connection = bus || (['PWM','USB'].includes(type) ? type : '');
  const lead = 'See the '+(connection ? connection+' ' : '')+'wiring diagram for the '+controller+' and '+component+'. ';
  if (plan.chain) return lead+'Wire DOUT to the second DIN and send a 32-bit test pattern using the example code.';
  if (plan.pair) return lead+'Connect SDA and SCL and test two unloaded servos independently on channels 0 and 1.';
  if (plan.driver==='electronics_pca9685') return lead+'Connect SDA and SCL, check address 0x40 and center an unloaded servo on channel 0.';
  if (plan.example) {
    const language = plan.example.title.match(/Arduino|MicroPython|Python/)?.[0];
    const task = tests[device.id] || (type==='WS2812B' ? 'light the first pixel' : 'test the connection');
    const example = language && !controller.includes(language) ? language+' example code' : 'the example code';
    return lead+'Use '+example+' to '+task+'.';
  }
  switch (device.id) {
    case 'electronics_ams1117': return lead+'Use the INA219 to check the 3.3 V regulator under a 100 Ω load.';
    case 'electronics_hc_sr04': return lead+'Find the TRIG and ECHO pins and test a distance reading.';
    case 'electronics_mb102_breadboard': return lead+'Check rail continuity and build an LED test circuit.';
    case 'electronics_breadboard_830': return lead+'Explore 63 terminal columns, check the split rails and wire a GPIO-controlled LED.';
    case 'motor_feetech_st3215_c018': return lead+'Check the bus adapter, servo power and device ID.';
    case 'motor_n20_encoder': return lead+'Trace the motor driver and both quadrature encoder channels.';
  }
  if (device.group==='fan') return lead+'Trace the buffered PWM signal to pin 4 and check fan compatibility.';
  return lead+(wiringNotes[type] || 'Check the pin connections, power requirements and first test.');
}

module.exports = {collectionDescription,overviewDescription,viewerDescription,wiringDescription};
