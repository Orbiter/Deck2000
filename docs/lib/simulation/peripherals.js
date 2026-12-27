'use strict';

// External SSD1306. Limit the bus to the page addressing operations shown
// in the starter. The virtual display needs no physical charge-pump setup.
function DeckOLED() {
  let page=0,column=0,on=false;
  const ram=new Uint8Array(1024);
  function write([control,...bytes]) {
    if (control===64) {
      for (const byte of bytes) {
        ram[page*128+column]=byte;
        column=(column+1)%128;
      }
    } else if (control===0) {
      for (const b of bytes) {
        if (b===174 || b===175) on=b===175;
        else if (b>=176 && b<=183) page=b-176;
        else if (b<=15) column=(column&112)|b;
        else if (b>=16 && b<=23) column=(column&15)|((b-16)<<4);
        else throw Error('Unsupported SSD1306 page command 0x'+b.toString(16)+'.');
      }
    } else throw Error('Use SSD1306 commands (0x00) or page data (0x40).');
  }
  return {write,read(){throw Error('Use writes on the simulated SSD1306.');},snapshot:()=>({on,ram:ram.slice()})};
}


function DeckTextDisplay(kind) {
  const lcd=kind==='lcd',ram=new Uint8Array(128).fill(32);
  let on=!lcd,cursor=0,step=1,text='',writes=0;
  function command(b) {
    if (b&128) cursor=b&127;
    else if (b===1 || b===2) {cursor=0;if (b===1) ram.fill(32);}
    else if ((b&252)===4) step=b&2?1:-1;
    else if ((b&248)===8) on=!!(b&4);
    else if (b!==40 && b!==56) throw Error('Unsupported Grove LCD command 0x'+b.toString(16)+'.');
  }
  function write(bytes) {
    writes++;
    if (!lcd) {
      // The CYD example assumes a companion sketch that draws one received message.
      text=String.fromCharCode(...bytes).replace(/[^\x20-\x7e]/g,'?');
      return;
    }
    const [control,...payload]=bytes;
    if (![0,64,128].includes(control) || !payload.length || control===128 && payload.length!==1)
      throw Error('Use Grove LCD control byte 0x80 for a command or 0x40 for character data.');
    for (const b of payload) {
      if (control!==64) command(b);
      else {
        ram[cursor]=b>=32 && b<127?b:63;
        cursor=(cursor+step)&127;
      }
    }
  }
  const lines=()=>[0,64].map(start=>String.fromCharCode(...ram.slice(start,start+16)));
  return {write,read(){throw Error('Use writes on this text display.');},
    snapshot:()=>({on,writes,lines:lcd?lines():[text]})};
}

// Display accelerators are transaction models. A write latches after the
// transfer time. No 800 kHz or MHz carrier edges are inserted into the DC solver.
function DeckVisualDevices({spec,clock,network,meter,devices}) {
  const {digits,pixels,tft}=spec.io||{};
  for (const p of [digits?.clk,digits?.dio,pixels?.data,tft?.clk,tft?.data]) if (p) devices.reserve(p.pin);
  const check=(ok,message)=>{if (!ok) throw Error(message);};
  const match=(d,n)=>d && d.pin===n;
  const integer=(n,min,max)=>Number.isInteger(n) && n>=min && n<=max;
  function idle(d,high,volts) {
    const n=spec.gpio[d.pin];
    network.driveNet(n,high?spec.logic:0,clock.now);
    if (n!==d.n) network.driveNet(d.n,high?volts:0,clock.now);
  }
  function latch(duration,done) {
    clock.after(duration,done);
    return {duration};
  }
  const tm=digits && {value:'    ',colon:false,brightness:0,on:false,frames:0};
  let attached=false,brightness=0,enabled=true;
  function segment(key,[a,b,c,d,e]) {
    if (key==='new') {
      check(match(digits?.clk,a) && match(digits?.dio,b),'Check TM1637 CLK and DIO pins.');
      attached=true;
      idle(digits.clk,true,5);idle(digits.dio,true,5);
      return;
    }
    check(attached,'Create the TM1637 display first.');
    if (key==='setBrightness') {
      check(integer(a,0,7),'Use TM1637 brightness 0–7.');
      brightness=a;enabled=b==null||!!b;
      return;
    }
    if (key==='showNumberDec') [b,c,d,e]=[0,b,c,d];
    const length=d??4,pos=e??0;
    check(integer(length,1,4) && integer(pos,0,4-length),'Check digit count and position.');
    let value='    ',colon=false;
    if (key!=='clear') {
      check(integer(a,-999,9999) && String(a).length<=length,'Number does not fit on the display.');
      const sign=a<0?'-':'';
      const n=sign+String(Math.abs(a)).padStart(length-sign.length,c?'0':' ');
      value=tm.value.slice(0,pos)+n+tm.value.slice(pos+length);
      colon=!!(b&64);
    }
    return latch(630,()=>{
      Object.assign(tm,{value,colon,brightness,on:enabled,frames:tm.frames+1});
      const segments=[6,2,5,5,4,5,6,3,7,6];
      const lit=Array.from(value).reduce((n,c)=>n+(c==='-'?1:segments[c]||0),colon?2:0);
      meter?.activity(digits.id,clock.now,enabled?lit/30*[1,2,4,10,11,12,13,14][brightness]/14:0);
    });
  }
  const count=pixels?pixels.rows*pixels.cols:0;
  const strip=pixels && {rgb:new Uint8Array(3*count),frames:0};
  const pending=pixels && new Uint8Array(3*count);
  let ready=false,scale=255;
  function pixel(key,[i,r,g,b]) {
    if (key==='new') {
      check(match(pixels?.data,r) && i===count && (g==null || g===0x52),'Check WS2812B count, DIN and GRB/800 kHz format.');
      return;
    }
    check(strip,'No WS2812B panel.');
    if (key==='begin') {ready=true;idle(pixels.data,false,5);return;}
    if (key==='Color') return (i&255)<<16|(r&255)<<8|(g&255);
    if (key==='numPixels') return count;
    if (key==='clear') {pending.fill(0);return;}
    if (key==='setBrightness') {
      check(integer(i,0,255),'Use pixel brightness 0–255.');scale=i;return;
    }
    if (key==='show') {
      check(ready,'Call begin before updating the pixels.');
      const frame=pending.map(v=>Math.round(v*scale/255));
      return latch(30*count+300,()=>{
        strip.rgb=frame;strip.frames++;
        meter?.activity(pixels.id,clock.now,frame.reduce((sum,c)=>sum+c,0)/(count*765));
      });
    }
    check(integer(i,0,count-1),'Pixel index outside the panel.');
    if (g==null) [r,g,b]=[r>>16&255,r>>8&255,r&255];
    check([r,g,b].every(v=>integer(v,0,255)),'Use RGB components 0–255.');
    pending.set([r,g,b],3*i);
  }
  const screen=tft && {on:false,frames:0,ram:new Uint16Array(240*240),transfers:[]};
  // This device models transfer completion, not individual SCK edges.
  // High-level drawing calls carry a byte count and no invented payload.
  function completed(operation,length,bytes=[]) {
    screen.frames++;
    screen.transfers.push({ms:clock.now,operation,length,bytes:Array.from(bytes.slice(0,16))});
    if (screen.transfers.length>32) screen.transfers.shift();
  }
  let rate=0,dc=false,reset=false,awake=false,rgb=false;
  let left=0,top=0,right=239,bottom=239,x=0,y=0,op=-1,high=null,args=[];
  function edge(pin,value) {
    if (!tft) return;
    if (pin===tft.reset.pin) {
      reset=value;
      if (!value) {
        screen.on=awake=rgb=false;screen.ram.fill(0);op=-1;high=null;
        left=top=0;right=bottom=239;
      }
    } else if (pin===tft.dc.pin) dc=value;
    else return;
    const contact=pin===tft.reset.pin?tft.reset:tft.dc;
    if (contact.n!==spec.gpio[pin]) network.driveNet(contact.n,value?3.3:0,clock.now);
  }
  function open(hz,sck,mosi) {
    check(match(tft?.clk,sck) && match(tft?.data,mosi),'Check ST7789 SCK and MOSI.');
    check(integer(hz,100000,16000000),'Use 0.1–16 MHz on the simulated SPI display.');
    rate=hz;
    idle(tft.clk,true,3.3);idle(tft.data,false,3.3);
  }
  function spi(bytes) {
    check(rate && reset,'Set up SPI and release RESET before writing.');
    check(bytes.length>0 && bytes.length<=4096,'Send 1–4096 bytes per SPI transfer.');
    const data=dc;
    return latch(Math.ceil(bytes.length*8e6/rate),()=>{
      for (const v of bytes) {
        if (!data) {
          check([17,40,41,42,43,44,58].includes(v),'Unsupported ST7789 command 0x'+v.toString(16)+'.');
          op=v;args=[];high=null;
          if (v===17) awake=true;
          if (v===40 || v===41) screen.on=v===41 && awake;
          if (v===44) {x=left;y=top;}
        } else if (op===58) {check(v===85,'Select RGB565 (0x55).');rgb=true;}
        else if (op===42 || op===43) {
          args.push(v);
          if (args.length===4) {
            const a=args[0]*256+args[1],b=args[2]*256+args[3];
            check(a<=b && b<240,'ST7789 address outside the 240 × 240 window.');
            if (op===42) {left=a;right=b;} else {top=a;bottom=b;}
            op=-1;
          }
        } else if (op===44 && rgb) {
          if (high===null) high=v;
          else {
            screen.ram[y*240+x]=high*256+v;high=null;
            if (++x>right) {x=left;if (++y>bottom) y=top;}
          }
        } else throw Error('Check ST7789 command/data selection and pixel format.');
      }
      completed(data?'Data':'Command',bytes.length,bytes);
    });
  }
  function display(key,[a,b,c,d,e]) {
    if (key==='new') {
      check(a===-1 && match(tft?.dc,b) && match(tft?.reset,e),'Use CS −1 and the connected ST7789 DC and RESET pins.');
      open(4000000,d,c);return;
    }
    if (key==='init') {
      check(rate && a===240 && b===240 && c===3,'Select 240 × 240 and SPI_MODE3.');
      idle(tft.reset,true,3.3);idle(tft.dc,true,3.3);
      reset=awake=rgb=screen.on=true;
      return;
    }
    check(screen?.on,'Initialize the ST7789 first.');
    if (key==='fillScreen') [a,b,c,d,e]=[0,0,240,240,a];
    if (key==='drawPixel') [c,d,e]=[1,1,c];
    check(integer(a,0,239) && integer(b,0,239) && integer(c,1,240-a) && integer(d,1,240-b),
      'ST7789 rectangle outside the 240 × 240 screen.');
    return latch(Math.ceil((11+2*c*d)*8e6/rate),()=>{
      for (let row=b;row<b+d;row++) screen.ram.fill(e,row*240+a,row*240+a+c);
      completed(key,11+2*c*d);
    });
  }
  function command(key,values) {
    const [device,method]=key.split('.');
    if (device==='TM1637Display') return segment(method,values);
    if (device==='Adafruit_NeoPixel') return pixel(method,values);
    if (device==='Adafruit_ST7789') return display(method,values);
    if (key==='SPI.begin') return open(...values);
    if (key==='SPI.write') return spi(values);
    throw Error('Unknown peripheral '+key);
  }
  if (tft) {
    devices.onPin(tft.reset.pin,edge);
    devices.onPin(tft.dc.pin,edge);
  }
  return {command,snapshot:()=>({digits:tm,pixels:strip,tft:screen})};
}


// Live inputs are also validated when loading a saved run.
function DeckPeripheralInput(value,inputs) {
  if (!value || typeof value!=='object' || Array.isArray(value)) return false;
  const keys=Object.keys(value);
  if (keys.length===1 && keys[0]==='word') return inputs.has('word') &&
    Number.isInteger(value.word) && value.word>=0 && value.word<=65535;
  return inputs.has('position') && keys.length===3 && typeof value.fix==='boolean' &&
    Number.isFinite(value.lat) && Math.abs(value.lat)<=89 && Number.isFinite(value.lon) && Math.abs(value.lon)<=179;
}

function DeckCommunication({spec,clock,network,dc,meter,devices}) {
  const {uart:port,tx,rx}=spec.io||{};
  const position={fix:true,lat:52.52,lon:13.405};
  const u=port && {sent:0,received:0,overruns:0,opened:false,bytes:[],message:'',
    ...(port.kind==='gnss'?{position}:{volume:null,playing:false,track:null,errors:0})};
  const queue=[],frame=[];
  const radio=()=>({word:null,count:0,high:false,width:0});
  const sent=tx && radio(),received=rx && radio(),pulses=[];
  const inputs=new Set();
  if (rx) inputs.add('word');
  if (port?.kind==='gnss') inputs.add('position');
  function drive(line,on,v) {
    const n=spec.gpio[line.pin];
    network.driveNet(n,on?spec.logic:0,clock.now);
    if (line.n!==n) network.driveNet(line.n,on?v:0,clock.now);
  }
  // 9600 8N1 with a bounded receive FIFO. Bytes become visible only after
  // the stop bit. The console remains a separate serial stream.
  const bit=1e6/9600;
  let next=0;
  function byte(line,n,delay,done) {
    for (let i=0;i<10;i++) {
      const high=i===9 || i>0 && !!(n&(1<<(i-1)));
      clock.after(delay+i*bit,()=>drive(line,high,3.3));
    }
    clock.after(delay+10*bit,()=>done(n));
  }
  function player(b) {
    if (!frame.length && b!==126) {u.errors++;return;}
    frame.push(b);
    if (frame.length<10) return;
    const packet=frame.splice(0);
    u.bytes=packet;
    const [,version,len,cmd,ack,hi,lo,a,c,end]=packet;
    if (version!==255 || len!==6 || ack!==0 || end!==239 ||
        ((version+len+cmd+ack+hi+lo+a*256+c)&65535)!==0) {
      u.errors++;u.message='Invalid frame or checksum';return;
    }
    if (cmd===6 && !hi && lo<=30) {u.volume=lo;u.message='Volume set';}
    else if (cmd===15 && hi>=1 && hi<=99 && lo) {
      u.track=String(hi).padStart(2,'0')+'/'+String(lo).padStart(3,'0')+'.mp3';
      u.playing=true;u.message='Play requested';
    } else if (cmd===14 || cmd===22) {u.playing=false;u.message=cmd===14?'Paused':'Stopped';}
    else if (cmd===13 && u.track) {u.playing=true;u.message='Resumed';}
    else {u.errors++;u.message='Unsupported player command';}
    meter?.activity(port.id,clock.now,Number(u.playing));
    if (port.ampId) meter?.activity(port.ampId,clock.now,Number(u.playing));
  }
  function coordinate(value,places) {
    const total=Math.round(Math.abs(value)*60*100000);
    return String(Math.floor(total/6e6)).padStart(places,'0')+((total%6e6)/1e5).toFixed(5).padStart(8,'0');
  }
  function sentence() {
    // Local planar displacement in mm with north towards negative Y.
    const {lat,lon,fix}=position;
    const north=lat-(dc?.body.y||0)/111320000;
    const east=lon+(dc?.body.x||0)/(111320000*Math.cos(lat*Math.PI/180));
    const time=new Date(Math.floor(clock.us/1e6)*1000).toISOString().slice(11,19).replaceAll(':','');
    const fields=fix?[coordinate(north,2),north<0?'S':'N',coordinate(east,3),east<0?'W':'E',1,'08','1.0','0.0','M','0.0','M']:
      ['','','','',0,'00','','','M','','M'];
    const payload=['GNGGA',time+'.00',...fields,'',''].join(',');
    let n=0;
    for (const c of payload) n^=c.charCodeAt(0);
    u.message='$'+payload+'*'+n.toString(16).toUpperCase().padStart(2,'0');
    Array.from(u.message+'\r\n').forEach((ch,i)=>byte(port.rx,ch.charCodeAt(0),i*bit*10,b=>{
      u.received++;
      if (!u.opened) return;
      if (queue.length<128) queue.push(b);
      else u.overruns++;
    }));
    clock.after(1e6,sentence);
  }
  if (port) {
    devices.reserve(port.tx.pin);devices.reserve(port.rx.pin);
    drive(port.tx,true,3.3);drive(port.rx,true,3.3);
    if (port.kind==='gnss') clock.after(10000,sentence);
  }
  let pins;
  function uart(method,args) {
    if (!port) throw Error('No simulated UART device connected.');
    if (method==='new') {pins=args;return;}
    if (method==='begin') {
      const [baud,config,inPin,outPin]=args;
      const [r,t]=pins||[inPin,outPin];
      if (baud!==9600 || config!==undefined && config!==8 || r!==port.rx.pin || t!==port.tx.pin)
        throw Error('Use 9600 baud, 8N1, RX '+port.rx.pin+' and TX '+port.tx.pin+'.');
      u.opened=true;
      return;
    }
    if (!u.opened) throw Error('Start the peripheral UART before use.');
    if (method==='available') return queue.length;
    if (method==='read') return queue.shift()??-1;
    if (method==='write') {
      if (port.kind!=='player') throw Error('Only NMEA output is modeled on the GNSS receiver.');
      const delay=Math.max(0,next-clock.us);
      if (delay>128*10*bit) throw Error('UART transmit queue full. Allow time for transmission.');
      byte(port.tx,args[0]&255,delay,b=>{u.sent++;player(b);});
      next=clock.us+delay+10*bit;
      return 1;
    }
    throw Error('Unsupported UART method.');
  }

  // Decode the guide's alternating preamble and sixteen MSB-first bits
  // from the transmitted GPIO edge times, independent of the sketch.
  let start,last=-Infinity,bits=0,length=0;
  function edge(pin,high) {
    if (!tx || pin!==tx.data.pin || sent.high===high) return;
    if (tx.data.n!==spec.gpio[pin]) network.driveNet(tx.data.n,high?5:0,clock.now);
    sent.high=high;
    meter?.activity(tx.id,clock.now,Number(high));
    if (high) {
      if (Math.abs(clock.us-last-3000)>200) {length=0;bits=0;}
      last=start=clock.us;
    } else {
      const width=sent.width=clock.us-start;
      if (Math.min(Math.abs(width-1000),Math.abs(width-2000))>200) {length=0;return;}
      const bit=Number(width>=1500);
      if (length<12 && bit!==(length&1)) {length=0;return;}
      bits=(bits<<1|bit)&65535;
      if (++length===28) {sent.count++;sent.word=bits;length=0;}
    }
  }
  function receive(high) {
    received.high=high;
    if (rx.raw!==spec.gpio[rx.data.pin]) network.driveNet(rx.raw,high?5:0,clock.now);
    drive(rx.data,high,spec.logic);
  }
  let busy=0,waitingUntil=0;
  function transmit(word) {
    if (busy>clock.us) return;
    pulses.length=0;
    // A pending pulseIn call already has a scheduled timeout. Start the
    // test peer after it expires so a live injection cannot lose bit 0.
    const offset=Math.max(12000,waitingUntil-clock.us+2000);
    busy=clock.us+offset+84000;
    for (let i=0;i<28;i++) {
      const delay=offset+i*3000,width=(i<12?i&1:(word>>(27-i))&1)?2000:1000;
      pulses.push({start:clock.us+delay,width});
      clock.after(delay,()=>receive(true));
      clock.after(delay+width,()=>{receive(false);received.width=width;});
    }
    clock.after(offset+84000,()=>{received.word=word;received.count++;});
  }
  if (rx) {receive(false);transmit(0xd2a5);}
  function pulse(level,timeout) {
    if (level!==1 || !Number.isInteger(timeout) || timeout<1 || timeout>1e6)
      throw Error('Use a HIGH receiver pulse with a timeout up to 1000000 µs.');
    const next=pulses.find(p=>p.start>clock.us);
    const end=next && next.start+next.width-clock.us;
    waitingUntil=clock.us+(next && end<=timeout?end:timeout);
    return next && end<=timeout?{duration:end,value:next.width}:{duration:timeout,value:spec.python?-2:0};
  }
  function change(v) {
    if (!DeckPeripheralInput(v,inputs)) throw Error('Invalid communication input.');
    if (v.word!=null) transmit(v.word);
    else Object.assign(position,v);
  }
  if (tx) devices.onPin(tx.data.pin,edge);
  if (rx) devices.reserve(rx.data.pin,'Receiver DATA is an input.',true);
  if (inputs.size) devices.onInput('io',change);
  return {uart,pulse,
    snapshot:()=>({uart:u,tx:sent,rx:received,busy:busy>clock.us})};
}

function DeckPicoInterfaces(pi=false) {
  return `class MultiI2C(VirtualMachine.I2C):
    def writeto(self, address, data):
        data = bytes(data)
        if not _deck.sendBytes(address, data.hex()):
            raise OSError("No I2C reply at " + hex(address))
        return len(data)
VirtualMachine.I2C = MultiI2C

class UART:
    def __init__(self, port, baudrate=9600, tx=None, rx=None):
        if tx is None and rx is None and port == 0:
            _deck.peripheral("UART.begin", baudrate, 8, -1, -1)
            return
        if port != ((tx.number >> 2) & 1):
            raise ValueError("Check Pico UART index")
        _deck.peripheral("UART.begin", baudrate, 8, rx.number, tx.number)
    def write(self, data):
        for v in data:
            _deck.peripheral("UART.write", v)
        return len(data)
    def any(self):
        return _deck.peripheral("UART.available")
    def read(self, n=128):
        n = min(n, self.any())
        if not n:
            return None
        return bytes([_deck.peripheral("UART.read") for i in range(n)])
VirtualMachine.UART = UART

class SPI:
    def __init__(self, port, baudrate, polarity, phase, sck, mosi, miso=None):
        if ${pi?'port != 0 or sck.number != 11 or mosi.number != 10':'port != ((sck.number >> 3) & 1) or sck.number % 4 != 2 or mosi.number != sck.number+1'} or polarity != 1 or phase != 1:
            raise ValueError("Check SPI pin assignments and mode 3")
        _deck.peripheral("SPI.begin", baudrate, sck.number, mosi.number)
    def write(self, data):
        sleep_us(_deck.spi(bytes(data).hex()))
VirtualMachine.SPI = SPI

class Pixels:
    class NeoPixel:
        def __init__(self, pin, count):
            self.n = count
            _deck.peripheral("Adafruit_NeoPixel.new", count, pin.number)
            _deck.peripheral("Adafruit_NeoPixel.begin")
        def __setitem__(self, index, rgb):
            _deck.peripheral("Adafruit_NeoPixel.setPixelColor", index, *rgb)
        def fill(self, rgb):
            for i in range(self.n):
                self[i] = rgb
        def write(self):
            sleep_us(_deck.peripheral("Adafruit_NeoPixel.show"))
sys.modules["neopixel"] = Pixels

class Segments:
    class TM1637:
        def __init__(self, clk, dio, brightness=0):
            _deck.peripheral("TM1637Display.new", clk.number, dio.number)
            self.brightness(brightness)
        def brightness(self, n):
            _deck.peripheral("TM1637Display.setBrightness", n)
        def numbers(self, a, b, colon=True):
            sleep_us(_deck.peripheral("TM1637Display.showNumberDecEx", 100*a+b, 64 if colon else 0, 1))
        def number(self, n):
            sleep_us(_deck.peripheral("TM1637Display.showNumberDec", n))
sys.modules["tm1637"] = Segments`;
}
