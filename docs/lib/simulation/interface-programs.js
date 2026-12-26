'use strict';

function DeckOLEDProgram(r,header,init,loop) {
  const sonar=r.sensors.find(s=>s.kind==='sonar');
  header.push('// Virtual SSD1306 at 0x3C. Page mode only. Each bar column represents 1 cm.',
    'void displayBar(int columns) {',
    '  Wire.beginTransmission(0x3C);','  Wire.write(0);','  Wire.write(0xAF);',
    '  Wire.write(0xB3);','  Wire.write(0);','  Wire.write(0x10);','  Wire.endTransmission();',
    '  for (int x = 0; x < 128; x += 16) {','    Wire.beginTransmission(0x3C);',
    '    Wire.write(0x40);','    for (int i = 0; i < 16; i++) {',
    '      if (x + i < columns) Wire.write(255);','      else Wire.write(0);',
    '    }','    Wire.endTransmission();','  }','}');
  loop.push(sonar?'displayBar(width'+sonar.pin+' / 58);':'displayBar(32 + 64 * high);');
}


// Generated examples run through the same calls, waits and errors as edits.
function DeckInterfacePrograms(r,header,init,loop) {
  const {lcd,cyd,digits,pixels,tft,uart,rx,tx}=r.io||{};
  const py=r.python,software=r.mode==='nano' || r.softwarePWM;
  const light=r.sensors.find(s=>s.kind==='light');
  const begin=(...lines)=>init.push(...lines.map(s=>(py?'    ':'')+s));
  const run=(...lines)=>loop.push(...lines.map(s=>(py?'        ':'')+s));
  if (lcd || cyd) {
    const send=(address,payload)=>py?'bus.writeto('+address+', '+payload+')':
      'Wire.beginTransmission('+address+'); '+payload.map(s=>'Wire.write('+s+');').join(' ')+' Wire.endTransmission();';
    if (lcd) {
      const cursor=pos=>send('0x3E',py?'bytes([0x80, '+pos+'])':['0x80',pos]);
      const print=text=>send('0x3E',py?'b"@'+text+'"':['0x40','"'+text+'"']);
      begin(py?'sleep_ms(60)':'delay(60);');
      for (const op of ['0x28','0x0C','1','6']) begin(cursor(op),py?'sleep_ms(5)':'delay(5);');
      begin(cursor('0x84'),print('DECK2000'),cursor('0xC1'),print(light?'Light lx':'GROVE LCD 16x2'));
      if (light) {
        run(cursor('0xCA'));
        if (py) run('bus.writeto(0x3E, b"@" + ("%5d" % int(lux)).encode())');
        else run('long lux = readWord('+light.address+', -1) / 1.2;',
          'Wire.beginTransmission(0x3E);','Wire.write(0x40);','for (long n=10000; n>0; n/=10) Wire.write(48 + lux/n%10);','Wire.endTransmission();');
      }
    }
    if (cyd) run(send('0x42',py?'b"Hello" if high else b"Deck2000"':['high ? "Hello" : "Deck2000"']));
  }
  if (r.oled && py) {
    run('bus.writeto(0x3C, bytes([0, 0xAF, 0xB3, 0, 0x10]))',
      'for x in range(8):','    bus.writeto(0x3C, bytes([64] + [255 if x < (6 if high else 2) else 0] * 16))');
  }
  if (py) for (const {data,load,clock,count} of r.chains) {
    const suffix=String(data);
    begin('din'+suffix+' = Pin('+data+', Pin.OUT)','clk'+suffix+' = Pin('+clock+', Pin.OUT)',
      'cs'+suffix+' = Pin('+load+', Pin.OUT)','def send'+suffix+'(reg, value):',
      '    cs'+suffix+'.value(0)','    for panel in range('+count+'):','        for i in range(15, -1, -1):',
      '            din'+suffix+'.value((((reg << 8) | value) >> i) & 1)',
      '            clk'+suffix+'.value(1)','            clk'+suffix+'.value(0)','    cs'+suffix+'.value(1)',
      'send'+suffix+'(12, 1)');
    run('for row in range(1, 9):','    send'+suffix+'(row, 170 if high else 85)');
  }
  if (digits) {
    const {clk,dio}=digits;
    if (py) {
      header.push('from tm1637 import TM1637');
      begin('digits = TM1637(clk=Pin('+clk.pin+'), dio=Pin('+dio.pin+'), brightness=0)');
      run('digits.numbers(1, 20, high)');
    } else {
      header.push('#include <TM1637Display.h>','TM1637Display digits('+clk.pin+', '+dio.pin+');');
      begin('digits.setBrightness(0);');
      run('digits.showNumberDecEx(120, high ? 0x40 : 0, true);');
    }
  }
  if (pixels) {
    const count=pixels.cols*pixels.rows,pin=pixels.data.pin;
    if (py) {
      header.push('from neopixel import NeoPixel');
      begin('pixels = NeoPixel(Pin('+pin+'), '+count+')');
      if (r.pixelSweep) {
        begin('# Virtual supply experiment only','level = 0');
        run('pixels.fill((level, level, level))','pixels.write()','level = (level + 4) % 20');
      } else {
        begin('index = 0');
        run('pixels.fill((0, 0, 0))','pixels[index] = (16, 0, 0)','pixels.write()','index = (index + 1) % '+count);
      }
    } else {
      header.push('#include <Adafruit_NeoPixel.h>','Adafruit_NeoPixel pixels('+count+', '+pin+', NEO_GRB + NEO_KHZ800);');
      begin('pixels.begin();');
      run('static int index = 0;','pixels.clear();','pixels.setPixelColor(index, 16, 0, 0);','pixels.show();',
        'index = (index + 1) % pixels.numPixels();');
    }
  }
  if (tft) {
    const {clk,data,reset,dc}=tft;
    if (py) {
      header.push('from machine import SPI');
      begin('spi = SPI('+(r.mode==='pi'?0:(clk.pin>>3)&1)+', baudrate=4000000, polarity=1, phase=1, sck=Pin('+clk.pin+'), mosi=Pin('+data.pin+'))',
        'reset = Pin('+reset.pin+', Pin.OUT)','dc = Pin('+dc.pin+', Pin.OUT)',
        'def command(op, payload):','    dc.value(0)','    spi.write(bytes([op]))','    dc.value(1)',
        '    if payload:','        spi.write(bytes(payload))',
        'reset.value(0)','sleep_ms(20)','reset.value(1)','sleep_ms(150)','command(0x11, [])','sleep_ms(150)',
        'command(0x3A, [0x55])','command(0x29, [])','command(0x2A, [0, 0, 0, 239])',
        'command(0x2B, [0, 0, 0, 239])','command(0x2C, [])',
        'row = bytes([248, 0] * 80 + [7, 224] * 80 + [0, 31] * 80)',
        'for y in range(0, 240, 8):','    spi.write(row * 8)');
    } else {
      header.push('#include <Adafruit_GFX.h>','#include <Adafruit_ST7789.h>',
        'Adafruit_ST7789 screen(-1, '+[dc.pin,data.pin,clk.pin,reset.pin].join(', ')+');');
      begin('screen.init(240, 240, SPI_MODE3);','screen.fillRect(0, 0, 80, 240, ST77XX_RED);',
        'screen.fillRect(80, 0, 80, 240, ST77XX_GREEN);','screen.fillRect(160, 0, 80, 240, ST77XX_BLUE);');
    }
  }
  if (uart) {
    const serial=software?'port':'Serial1';
    if (py) {
      header.push('from machine import UART');
      begin('port = UART('+uart.port+', 9600, tx=Pin('+uart.tx.pin+'), rx=Pin('+uart.rx.pin+'))');
    } else if (software) {
      header.push('#include <SoftwareSerial.h>','SoftwareSerial port('+uart.rx.pin+', '+uart.tx.pin+');');
      begin('port.begin(9600);');
    } else begin('Serial1.begin(9600, SERIAL_8N1, '+uart.rx.pin+', '+uart.tx.pin+');');
    if (uart.kind==='gnss') {
      if (py) run('if port.any():','    print(port.read())');
      else run('while ('+serial+'.available()) Serial.write('+serial+'.read());');
    } else {
      if (!py) header.push('void sendFrame(int cmd, int hi, int lo) {',
        '  uint16_t check = -(255 + 6 + cmd + hi + lo);',
        ...['0x7E','255','6','cmd','0','hi','lo','check >> 8','check & 255','0xEF'].map(x=>'  '+serial+'.write('+x+');'),'}');
      if (py) begin('def sendFrame(cmd, hi, lo):','    check = -(255 + 6 + cmd + hi + lo)',
        '    port.write(bytes([0x7E, 255, 6, cmd, 0, hi, lo, (check >> 8) & 255, check & 255, 0xEF]))');
      begin(py?'sleep_ms(3000)':'delay(3000);','sendFrame(6, 0, 5)'+(py?'':';'),
        py?'sleep_ms(300)':'delay(300);','sendFrame(15, 1, 1)'+(py?'':';'));
    }
  }
  if (tx) {
    const pin=tx.data.pin;
    if (py) {
      header.push('from time import sleep_us');
      begin('radio = Pin('+pin+', Pin.OUT)','bursts = 0');
      run('if bursts < 3:','    sleep_ms(1000)','    for i in range(28):',
        '        bit = i & 1 if i < 12 else (0xD2A5 >> (27-i)) & 1',
        '        radio.value(1)','        sleep_us(2000 if bit else 1000)','        radio.value(0)',
        '        sleep_us(1000 if bit else 2000)','    bursts += 1');
    } else {
      begin('pinMode('+pin+', OUTPUT);');
      run('static int bursts = 0;','if (bursts < 3) {','  delay(1000);','  for (int i=0; i<28; i++) {',
        '    int bit = i < 12 ? i & 1 : (0xD2A5 >> (27-i)) & 1;',
        '    digitalWrite('+pin+', HIGH);','    delayMicroseconds(bit ? 2000 : 1000);',
        '    digitalWrite('+pin+', LOW);','    delayMicroseconds(bit ? 1000 : 2000);','  }','  bursts++;','}');
    }
  }
  if (rx) {
    const pin=rx.data.pin;
    if (py) {
      header.push('from machine import time_pulse_us');
      begin('receiver = Pin('+pin+', Pin.IN)','bits = 0','count = 0');
      run('width = time_pulse_us(receiver, 1, 10000)','if width < 500 or width > 2600:',
        '    bits = count = 0','else:','    bits = (2 * bits + (width >= 1500)) & 65535',
        '    count += 1','    if count == 28:','        print("Received", hex(bits))');
    } else {
      header.push('uint16_t bits = 0;','int count = 0;');
      begin('pinMode('+pin+', INPUT);');
      run('long width = pulseIn('+pin+', HIGH, 10000);','if (width < 500 || width > 2600) { bits=0; count=0; }',
        'else {','  bits = (bits << 1) | (width >= 1500);','  count++;',
        '  if (count == 28) { Serial.print("Received 0x"); Serial.println(bits, HEX); }','}');
    }
  }
}
