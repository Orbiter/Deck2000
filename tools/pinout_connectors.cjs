'use strict';

// Auxiliary sockets belong to their existing board. The key is a landmark
// in the component drawing. Contact numbers are local to each connector.
const ground=['GND','ground','Common return'];
function socket(port,code,name,guide,pins) {
  return {port,code,name,guide,pins,rows:[['Contact','Signal','Function'],
    ...pins.map(([signal,,note],i)=>[code+'.'+(i+1),signal,note])]};
}

function camera(port,code,name,version) {
  const zero=version==='zero', five=version==='five';
  const lane=n=>['−','+'].map((sign,i)=>['CAM_D'+(i?'P':'N')+n,'input','Camera data lane '+n+' '+sign]);
  const unused=['Reserved','reserved','Leave free on Zero 2 W'];
  const pins=[
    ground,...lane(0),ground,...lane(1),ground,
    ['CAM_CN','clock','Camera clock −'],['CAM_CP','clock','Camera clock +'],ground,
    ...(five?[...lane(2),ground,...lane(3),ground]:zero?Array(6).fill(unused):[]),
    ['CAM_IO0','control','Module control, often power enable'],
    ['CAM_IO1','control','Module-specific control or clock'],
    ...(five||zero?[ground]:[]),
    ['SCL','i2c','Camera I²C clock'],['SDA','i2c','Camera I²C data'],
    ['3V3','power','3.3 V supply to the camera']
  ];
  return socket(port,code,name,
    'With power disconnected, locate pin 1 at the end nearest the GPIO header. '+
    (five?'This map shows the 22 contacts in CSI camera mode. Use the correct cable for the selected mode.':
      zero?'The Zero 2 W uses a 22-contact cable with two camera data lanes. Leave positions 11–16 unused.':
      'Use the 15-contact camera socket. The separate display socket has different wiring.'),pins);
}
function raspberryPiConnectors(version) {
  const five=version==='five';
  const connectors=five?[
    socket('debug','UART','Debug UART10','The socket between the micro HDMI ports uses 3.3 V logic. Directions are from the Pi. J8 pins 8 and 10 belong to a different UART.',[
      ['RX','uart','Data into the Pi from adapter TX'],ground,['TX','uart','Data out of the Pi to adapter RX']]),
    socket('fan','FAN','Fan connector','The four-pin JST-SH socket sits between J8 and USB 2.0. Colors refer to the Raspberry Pi fan cable. The fan shares the USB peripheral power budget.',[
      ['+5V','power','Red · power to fan'],['PWM','pwm','Blue · speed control from Pi'],
      ['GND','ground','Black · return'],['Tach','input','Yellow · speed feedback to Pi']]),
    ...[0,1].map(n=>camera('cam'+n,'CAM'+n,'CAM/DISP '+n+' · camera mode',version))
  ]:[camera('camera','CSI','CSI camera',version)];
  return {connectors,sources:[
    ['Raspberry Pi camera connector pinouts','https://www.raspberrypi.com/documentation/accessories/camera.html'],
    ...(five?[
      ['Raspberry Pi three-pin debug connector specification','https://datasheets.raspberrypi.com/debug/debug-connector-specification.pdf'],
      ['Raspberry Pi 5 fan connector pinout','https://www.raspberrypi.com/documentation/computers/raspberry-pi.html#raspberry-pi-5-fan-connector-pinout']
    ]:[]),
    ...(version==='zero'?[['Zero 2 W camera socket J12','https://datasheets.raspberrypi.com/rpizero2/raspberry-pi-zero-2-w-reduced-schematics.pdf']]:[])
  ]};
}

const ina219Sockets=['Left','Right'].map((side,i)=>socket('qt'+i,i?'QTR':'QTL',side+' STEMMA QT',
  'Adafruit #904 STEMMA QT revision, screw terminals at the top. Follow the keyed cable from the black wire. Both sockets share the bus. The two VIN pads are separate from this cable.',[
    ['GND','ground','Black · ground · solder pad 2'],
    ['V+','power','Red · logic supply · solder pad 1'],
    ['SDA','i2c','Blue · data · solder pad 4'],
    ['SCL','i2c','Yellow · clock · solder pad 3']
  ]));

module.exports={raspberryPiConnectors,ina219Sockets};
