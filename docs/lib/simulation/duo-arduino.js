'use strict';

// The sketch and Python sessions use the same suspended bench clock and
// resolved sensor registers. Wire transfers here are logical, as on DUO's
// Python bench. A simulation-only stop releases all six outputs at once.
function DeckDuoArduino(spec,image,board,now,schedule,done) {
  const {wire,port,bridge}=spec.duo;
  const robot=spec.leg?.side==='robot';
  const bank=bridge?DeckPwmBank():null;
  const pointer=new Map();
  let started=false,address,tx=[],rx=[],serial='',exit=false;
  const api={
    duo(name,value) {
      switch (name) {
        case 'duoScale':return spec.scale;
        case 'duoCycles':return spec.cycles;
        case 'duoRecorded':return +!!spec.leg?.playback;
        case 'duoContinuous':return +!!spec.continuous;
        case 'duoWalk':return robot && spec.continuous?(spec.leg.support==='spring'?1:2):0;
        case 'duoCell':return +(!!spec.fixture?.cell && spec.leg?.cell!==false);
        case 'duoHighStep':return +(robot && spec.continuous && spec.leg.highStep!==false);
        case 'duoGuard':return +!!spec.guard;
        case 'duoTrim':board.trim(value);return 0;
        case 'duoFail':board.failed(String(value));break;
        case 'duoFinish':break;
        default:throw Error('Unknown virtual bench operation.');
      }
      exit=true;
      return {duration:0};
    },
    serialBegin(){},serialAvailable:()=>0,serialRead:()=>-1,serialPeek:()=>-1,
    serialByte(b) {
      if (b===10) {board.log(serial);serial='';}
      else if (b!==13 && serial.length<2048) serial+=String.fromCharCode(b);
    },
    wireBegin(sda=wire[0],scl=wire[1],hz=100000) {
      board.begin(port,sda,scl,hz,10000);
      started=true;
      return 1;
    },
    wireClock(hz) {
      if (!started || hz!==100000) throw Error('Use Wire.begin() and a 100 kHz bus on DUO.');
      return 1;
    },
    wireAddress(a){address=a;tx=[];},
    wireWrite(v){if (tx.length>=32) throw Error('Wire buffer full.');tx.push(v);},
    wireEnd() {
      if (!started || !tx.length) throw Error('Start Wire and select a register.');
      pointer.set(address,tx[0]);
      if (address===0x40 && bank) return board.expander(bank,tx)?0:2;
      if (tx.length===1) return 0;
      if (tx.length!==2) throw Error('Write one DUO sensor register at a time.');
      return board.write(address,tx[0],tx[1])?0:2;
    },
    wireRequest(a,n) {
      if (!started || !pointer.has(a)) throw Error('Select a register before reading.');
      const data=board.read(a,pointer.get(a),n);
      rx=data?data.match(/../g).map(v=>parseInt(v,16)):[];
      return rx.length;
    },
    wireRead:()=>rx.shift()??-1,wireAvailable:()=>rx.length,
    servoAttach(pin) {
      if (bridge) throw Error('Use the PCA9685 on this DUO adapter.');
      board.attach(pin,50,0);
    },
    servoWrite:(pin,width)=>board.pulse(pin,width*1000),
    servoDetach:pin=>board.release(pin)
  };
  const resume=DeckSketch(image,api,image.debugSession);
  function step() {
    const us=resume(now()*1000);
    if (image.debugSession?.paused) return schedule(0,step);
    if (exit) {board.releaseAll();done();return;}
    if (us%1000) throw Error('Use whole millisecond delays on the DUO bench.');
    schedule(board.delay(us/1000),step);
  }
  step();
}
