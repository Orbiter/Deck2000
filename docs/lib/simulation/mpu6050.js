'use strict';

// MPU-6050 register subset for the Nano and DUO sketches. The caller supplies
// angular rate in degrees/s and specific force in g at virtual microseconds.
// See the InvenSense register map linked in CIRCUITS.md.
// A tolerance study can add a fixed, per-build input offset. Apply it
// before quantization so firmware sees the same bytes as the bus monitor.
function DeckMPU6050(source,bias) {
  const regs = new Uint8Array(128);
  let pointer=0, epoch=0, sampled=-1;
  const accelerationScale=()=>16384>>(regs[0x1c]>>3&3);
  const gyroScale=()=>[131,65.5,32.8,16.4][regs[0x1b]>>3&3];
  function reset(us) {
    regs.fill(0);
    regs[0x75]=0x68;
    regs[0x6b]=0x40;
    epoch=us;
    sampled=-1;
  }
  reset(0);
  function write(bytes,us) {
    if (!bytes.length) return;
    pointer=bytes[0];
    for (const byte of bytes.slice(1)) {
      if (![0x19,0x1a,0x1b,0x1c,0x6b].includes(pointer)) throw Error('Unsupported MPU6050 configuration register.');
      if (pointer===0x6b && (byte&128)) { reset(us); return; }
      regs[pointer++]=byte;
      epoch=us;
      sampled=-1;
    }
  }
  function sample(us) {
    if (regs[0x6b]&64) return;
    const dlpf=regs[0x1a]&7;
    const period=(dlpf===0 || dlpf===7?125:1000)*(1+regs[0x19]);
    const instant=epoch+Math.floor((us-epoch)/period)*period;
    if (instant===sampled) return;
    const {gyro,accel}=source(instant);
    sampled=instant;
    function axes(start,data,scale,offset) {
      for (let i=0;i<3;i++) {
        const word=Math.min(32767,Math.max(-32768,Math.round((data[i]+(offset?.[i]??0))*scale)));
        regs[start+i*2]=word>>8;
        regs[start+i*2+1]=word;
      }
    }
    axes(0x3b,accel,accelerationScale(),bias?.accel);
    axes(0x43,gyro,gyroScale(),bias?.gyro);
  }
  function read(length,us) {
    if (pointer>=0x3b && pointer<=0x48) sample(us);
    const bytes=Array.from(regs.slice(pointer,pointer+length));
    pointer+=length;
    return bytes;
  }
  // Decode the last latched register values. A plot must not cause another
  // conversion, move the register pointer or wake a sleeping instrument.
  function snapshot() {
    if (sampled<0) return null;
    const axis=(start,scale)=>[start,start+2,start+4].map(i=>((regs[i]<<24|regs[i+1]<<16)>>16)/scale);
    return {us:sampled,gyro:axis(0x43,gyroScale()),accel:axis(0x3b,accelerationScale())};
  }
  return {write,read,snapshot,get register(){return pointer;},get sampled(){return sampled;}};
}
