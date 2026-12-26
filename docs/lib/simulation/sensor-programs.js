'use strict';

// Generate editable controller code from resolved pins and bus addresses.
// The simulation deliberately models a small register subset. Neither
// starter performs a physical VL53L0X initialization or factory calibration.
function DeckSensorPrograms(r,preamble,init,loop) {
  const sensors=r.sensors.filter(s=>s.kind!=='pir');
  if (!sensors.length) return;
  const pico=r.mode==='pico',has=kind=>sensors.some(d=>d.kind===kind);
  const a=kind=>'0x'+sensors.find(d=>d.kind===kind).address.toString(16);
  const pause=has('light')?180:has('compass')?110:has('range')?40:0;
  if (pico) {
    if (has('sonar')) preamble.push('from time import sleep_us','from machine import time_pulse_us');
    if (has('pressure')) preamble.push('from struct import unpack');
    for (const {kind,pin,trig,address} of sensors) {
      if (kind==='sonar') {
        init.push('    trig'+trig+' = Pin('+trig+', Pin.OUT)','    echo'+pin+' = Pin('+pin+', Pin.IN)');
        loop.push('        trig'+trig+'.value(1)','        sleep_us(10)','        trig'+trig+'.value(0)',
          '        width = time_pulse_us(echo'+pin+', 1, 30000)',
          '        if width > 0:', '            print("GP'+pin+' cm", width / 58)',
          '        else:', '            print("GP'+pin+' no echo")');
      } else if (pin!=null) {
        init.push('    sensor'+pin+' = Pin('+pin+', Pin.IN)');
        loop.push('        print("GP'+pin+' '+kind+' active", sensor'+pin+'.value() == '+(kind==='vibration'?1:0)+')');
      } else if (kind==='range') {
        init.push('    # Simulation register subset only','    bus.writeto_mem(0x29, 0, bytes([2]))');
        loop.push('        data = bus.readfrom_mem(0x29, 0x1e, 2)','        mm = data[0] * 256 + data[1]',
          '        if mm == 65535:', '            print("No return")','        else:', '            print("Distance mm", mm)');
        if (r.obstacleServo!=null) loop.push('        motor'+r.obstacleServo+'.duty_ns(1750000 if mm < 300 else 1500000)');
      } else if (kind==='angle') {
        loop.push('        data = bus.readfrom_mem(0x36, 0x0b, 3)','        if data[0] & 32:',
          '            print("Angle deg", (data[1] * 256 + data[2]) * 360 / 4096)',
          '        else:', '            print("Magnet missing")');
      } else if (kind==='light') {
        init.push('    bus.writeto('+address+', bytes([1]))','    bus.writeto('+address+', bytes([16]))');
        loop.push('        data = bus.readfrom('+address+', 2)','        lux = (data[0] * 256 + data[1]) / 1.2','        print("Light lx", lux)');
      } else if (kind==='compass') {
        init.push('    bus.writeto_mem(13, 11, bytes([1]))','    bus.writeto_mem(13, 9, bytes([1]))');
        loop.push('        data = bus.readfrom_mem(13, 0, 7)','        if data[6] & 2:',
          '            print("Overflow")','        else:','            for i in (0, 2, 4):',
          '                raw = data[i] + 256 * data[i+1]',
          '                print("Field uT", (raw - 65536 if raw > 32767 else raw) / 120)');
      } else if (kind==='pressure') {
        init.push('    cal = unpack(">hhhHHHhhhhh", bus.readfrom_mem(0x77, 0xaa, 22))',
          '    ac1, ac2, ac3, ac4, ac5, ac6, b1, b2, mb, mc, md = cal');
        loop.push('        bus.writeto_mem(0x77, 0xf4, bytes([46]))','        sleep_ms(5)',
          '        ut = unpack(">H", bus.readfrom_mem(0x77, 0xf6, 2))[0]',
          '        x = ((ut - ac6) * ac5) >> 15','        b5 = x + (mc << 11) // (x + md)',
          '        bus.writeto_mem(0x77, 0xf4, bytes([52]))','        sleep_ms(5)',
          '        up = unpack(">H", bus.readfrom_mem(0x77, 0xf6, 2))[0]',
          '        b6 = b5 - 4000', '        sq = b6 * b6 >> 12',
          '        b3 = (4*ac1 + (b2*sq >> 11) + (ac2*b6 >> 11) + 2) >> 2',
          '        b4 = ac4 * (32768 + (((ac3*b6 >> 13) + (b1*sq >> 16) + 2) >> 2)) >> 15',
          '        p = (up-b3) * 100000 // b4','        p += ((3038*(p >> 8)**2 >> 16) + (-7357*p >> 16) + 3791) >> 4',
          '        print("Temperature C", ((b5+8) >> 4)/10, "Pressure hPa", p/100)');
      }
    }
    if (pause) init.push('    sleep_ms('+pause+')');
    return;
  }
  if (sensors.some(d=>d.address!=null)) {
    preamble.push(
      'void sendByte(int addr, int reg, int value) {',
      '  Wire.beginTransmission(addr);', '  if (reg >= 0) Wire.write(reg);',
      '  Wire.write(value);','  Wire.endTransmission();','}',
      'void request(int addr, int reg, int count) {',
      '  if (reg >= 0) {','    Wire.beginTransmission(addr);','    Wire.write(reg);',
      '    Wire.endTransmission(false);','  }', '  Wire.requestFrom(addr, count);','}',
      'long readWord(int addr, int reg) {','  request(addr, reg, 2);','  long highByte = Wire.read();',
      '  return highByte * 256 + Wire.read();','}');
  }
  const shutdown=sensors.filter(s=>s.xshut!=null);
  for (const {xshut} of shutdown) init.push('pinMode('+xshut+', OUTPUT);','digitalWrite('+xshut+', LOW);');
  for (const {xshut,address} of shutdown) {
    init.push('pinMode('+xshut+', INPUT);','delay(5);','sendByte(0x29, 0x8A, 0x'+address.toString(16)+');');
  }
  for (const {kind,pin,trig,address,xshut} of sensors) {
    if (kind==='sonar') {
      init.push('pinMode('+trig+', OUTPUT);','digitalWrite('+trig+', LOW);','pinMode('+pin+', INPUT);');
      loop.push('digitalWrite('+trig+', HIGH);','delayMicroseconds(10);','digitalWrite('+trig+', LOW);',
        'unsigned long width'+pin+' = pulseIn('+pin+', HIGH, 30000);',
        'if (width'+pin+') {','  Serial.print("'+r.labels[pin]+' cm ");','  Serial.println(width'+pin+' / 58.0);',
        '} else Serial.println("'+r.labels[pin]+' no echo");');
    } else if (pin!=null) {
      init.push('pinMode('+pin+', INPUT);');
      loop.push('Serial.print("'+r.labels[pin]+' '+kind+' active ");',
        'Serial.println(digitalRead('+pin+') == '+(kind==='vibration'?'HIGH':'LOW')+');');
    } else if (kind==='light') {
      init.push('sendByte('+address+', -1, 1);','sendByte('+address+', -1, 16);');
      loop.push('Serial.print("Light lx ");','Serial.println(readWord('+address+', -1) / 1.2);');
    } else if (kind==='range') {
      const addr='0x'+address.toString(16);
      const mm=xshut==null?'mm':'mm'+xshut;
      init.push('// Simulation register subset only','sendByte('+addr+', 0, 2);');
      if (xshut!=null) loop.push('Serial.print("'+addr+' ");');
      loop.push('long '+mm+' = readWord('+addr+', 0x1e);','if ('+mm+' == 65535) Serial.println("No return");',
        'else {','  Serial.print("Distance mm ");','  Serial.println('+mm+');','}');
    } else if (kind==='angle') {
      loop.push('request('+a(kind)+', 0x0b, 1);','if (Wire.read() & 32) {',
        '  Serial.print("Angle deg ");','  Serial.println(readWord(0x36, 0x0c) * 360.0 / 4096);',
        '} else Serial.println("Magnet missing");');
    } else if (kind==='compass') {
      init.push('sendByte(13, 11, 1);','sendByte(13, 9, 1);');
      loop.push('request(13, 0, 7);','for (int i=0; i<3; i++) {','  int lowByte = Wire.read();',
        '  int16_t raw = lowByte | (Wire.read() << 8);','  Serial.print("Field uT ");',
        '  Serial.println(raw / 120.0);','}','if (Wire.read() & 2) Serial.println("Overflow");');
    } else if (kind==='pressure') {
      const keys=['ac1','ac2','ac3','ac4','ac5','ac6','b1','b2',null,'mc','md'];
      keys.forEach((key,i)=>{
        if (!key) return;
        const type=i>=3 && i<=5?'long':'int16_t';
        preamble.push(type+' '+key+';');
        init.push(key+' = readWord(0x77, '+(170+2*i)+');');
      });
      loop.push('sendByte(0x77, 0xf4, 46);','delay(5);','long ut = readWord(0x77, 0xf6);',
        'long x = (ut - ac6) * ac5 >> 15;','long b5 = x + (mc * 2048L) / (x + md);',
        'sendByte(0x77, 0xf4, 52);','delay(5);','long up = readWord(0x77, 0xf6);',
        'long b6 = b5 - 4000;', 'long sq = b6 * b6 >> 12;',
        'long b3 = (4L*ac1 + (b2*sq >> 11) + (ac2*b6 >> 11) + 2) >> 2;',
        'long b4 = ac4 * (32768L + (((ac3*b6 >> 13) + (b1*sq >> 16) + 2) >> 2)) >> 15;',
        'long p = (up-b3) * 100000.0 / b4;',
        'p += ((3038*(p >> 8)*(p >> 8) >> 16) + (-7357*p >> 16) + 3791) >> 4;',
        'Serial.print("Temperature C ");','Serial.print(((b5+8) >> 4)/10.0);',
        'Serial.print(" Pressure hPa ");','Serial.println(p/100.0);');
    }
  }
  if (pause) init.push('delay('+pause+');');
}
