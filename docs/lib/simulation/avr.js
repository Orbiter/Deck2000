'use strict';

// Small ATmega328P execution adapter for the bundled sketches. Implements
// the instructions, status bits and I/O used by that build. PC is in words,
// ELF entry in bytes. No user-supplied binaries or host I/O.
function DeckAvr(image, readPB1, transmit, drive) {
  const flash = image.flash, memory = new Uint8Array(0x900);
  memory.set(image.sram,0x100);
  let pc = image.entry/2, cycles = 0, sp = memory.length-1;
  let zero = false, carry = false, negative = false, transfer = 0, uartReady = 0;
  function fetch() {
    if (pc<0 || 2*pc+1>=flash.length) throw Error('AVR program counter outside flash');
    const i = pc++*2;
    return flash[i] | flash[i+1]<<8;
  }
  function push(value) {
    if (sp<0x100) throw Error('AVR stack overflow');
    memory[sp--] = value;
  }
  function pop() {
    if (sp===memory.length-1) throw Error('AVR stack underflow');
    return memory[++sp];
  }
  function read(address) {
    if (address===0x23) return readPB1() ? 2 : 0; // PINB
    if (address===0xc0) return memory[address] | (cycles>=uartReady ? 32 : 0); // UDRE0
    if (address>=memory.length) throw Error('Invalid AVR read');
    return memory[address];
  }
  function write(address,value) {
    if (address>=memory.length) throw Error('Invalid AVR write');
    memory[address] = value;
    if (address===0xc6) { // UDR0, single-byte transmitter with 8N1 frames
      if (!(memory[0xc1]&8) || cycles<uartReady) throw Error('AVR serial transmitter unavailable');
      const divisor = memory[0xc4] | memory[0xc5]<<8;
      uartReady = cycles + 10*(divisor+1)*(memory[0xc0]&2 ? 8 : 16);
      transmit(cycles,value);
    }
  }
  function advance(until) {
    // Execute whole instructions. Carry any fractional batch overrun into
    // the next call. PB1 is sampled on the starting cycle of IN.
    while (cycles<until) {
      const op = fetch(), d = op>>4 & 31, r = (op&15) | (op>>5&16);
      const bit = 1<<(op&7), k = (op&15) | (op>>4&240);
      const kind = op&0xfc00;
      let cost = 1;
      if ((op&0xff00)===0x9600) { // ADIW
        const pair = 24+2*(op>>4&3), n = (op&15) | (op>>2&48);
        const value = (memory[pair] | memory[pair+1]<<8)+n;
        memory[pair] = value;
        memory[pair+1] = value>>8;
        zero = (value&65535)===0;
        cost = 2;
      } else if ((op&0xff00)===0x9700) { // SBIW
        const pair = 24+2*(op>>4&3), n = (op&15) | (op>>2&48);
        const before = memory[pair] | memory[pair+1]<<8;
        // Skip complete taken iterations of the adapter's delay loop.
        // It touches no I/O. Leave the final untaken branch to the CPU.
        const skip = n===1 && before>1 && flash[pc*2]===0xf1 && flash[pc*2+1]===0xf7
          ? Math.min(before-1,Math.floor((until-cycles-1)/4)) : 0;
        const value = (before-n-skip)&65535;
        memory[pair] = value;
        memory[pair+1] = value>>8;
        zero = value===0;
        cost = 2+skip*4;
      } else if ((op&0xf807)===0xf001 || (op&0xfc07)===0xf402) {
        // BREQ / BRNE / BRPL, signed seven-bit word displacement.
        if (((op&7)===2 ? negative : zero)!==Boolean(op&0x400)) {
          pc += ((op>>3&127)^64)-64;
          cost = 2;
        }
      } else if ((op&0xf000)===0xc000) { // RJMP
        pc += ((op&4095)^2048)-2048;
        // The output-only setup sketches end in an idle loop, no interrupts.
        cost = op===0xcfff ? 2*Math.ceil((until-cycles)/2) : 2;
      } else if ((op&0xf000)===0xe000) memory[d|16] = k; // LDI
      else if ((op&0xf000)===0x3000 || (op&0xf000)===0x5000 || kind===0x0400) {
        // CPI, SUBI, CPC. Multi-byte comparisons propagate both Z and C.
        const chain = kind===0x0400;
        const value = chain ? memory[d]-memory[r]-Number(carry) : memory[d|16]-k;
        zero = (value&255)===0 && (!chain || zero);
        carry = value<0;
        if ((op&0xf000)===0x5000) memory[d|16] = value;
      } else if (kind===0x2c00) memory[d] = memory[r]; // MOV
      else if (kind===0x0c00) { // ADD
        const value = memory[d]+memory[r];
        memory[d] = value;
        carry = value>255;
        zero = !memory[d];
      } else if ((op&0xfe0f)===0x9403 || (op&0xfe0f)===0x940a) { // INC / DEC
        memory[d] += (op&15)===3 ? 1 : -1;
        negative = memory[d]>=128;
        zero = !memory[d];
      } else if ((op&0xfe0f)===0x9405 || (op&0xfe0f)===0x9407) { // ASR / ROR
        const value = memory[d];
        memory[d] = (value>>1) | ((op&15)===5 ? value&128 : carry?128:0);
        carry = !!(value&1);
        zero = !memory[d];
      }
      else if ((op&0xf000)===0x7000) zero = (memory[d|16] &= k)===0; // ANDI
      else if (kind===0x2000) zero = (memory[d] &= memory[r])===0;
      else if (kind===0x2400) zero = (memory[d] ^= memory[r])===0;
      else if (kind===0x2800) zero = (memory[d] |= memory[r])===0;
      else if ((op&0xfe0f)===0x9406) zero = (memory[d] >>= 1)===0; // LSR
      else if ((op&0xff00)===0x0100) { // MOVW
        const to = 2*(d&15), from = 2*(r&15);
        memory[to] = memory[from];
        memory[to+1] = memory[from+1];
      } else if ((op&0xfe08)===0xfa00) transfer = memory[d]&bit ? 1 : 0; // BST
      else if ((op&0xfe08)===0xf800) memory[d] = (memory[d]&~bit) | (transfer?bit:0); // BLD
      else if ((op&0xfe08)===0xfe00) { // SBRS
        if (memory[d]&bit) {
          const next = fetch();
          const wide = (next&0xfc0f)===0x9000 || (next&0xfe0c)===0x940c;
          if (wide) fetch();
          cost = wide ? 3 : 2;
        }
      } else if ((op&0xf800)===0xb000) memory[d] = read(32+((op&15)|(op>>5&48))); // IN
      else if ((op&0xfd00)===0x9800) { // CBI / SBI
        const io = 32+(op>>3&31);
        write(io,op&0x200 ? read(io)|bit : read(io)&~bit);
        // DDR and PORT both change the externally visible pin state.
        const pin = (io===0x24 || io===0x25) ? (bit===2?9:bit===4?10:null) :
          (io===0x2a || io===0x2b) && bit===8 ? 3 : null;
        if (pin && drive) drive(cycles,pin,memory[io&~1]&bit ? !!(memory[io|1]&bit) : null);
        cost = 2;
      } else if ((op&0xfe0f)===0x9000) { memory[d] = read(fetch()); cost = 2; } // LDS
      else if ((op&0xfe0f)===0x9200) { write(fetch(),memory[d]); cost = 2; } // STS
      else if ((op&0xfe0f)===0x9009) { // LD Y+
        const y = memory[28] | memory[29]<<8;
        memory[d] = read(y);
        memory[28] = y+1;
        memory[29] = (y+1)>>8;
        cost = 2;
      } else if ((op&0xfe0f)===0x920f) { push(memory[d]); cost = 2; }
      else if ((op&0xfe0f)===0x900f) { memory[d] = pop(); cost = 2; }
      else if (op===0x940e || op===0x940c) { // CALL / JMP
        const target = fetch();
        if (op===0x940e) { push(pc); push(pc>>8); cost = 4; }
        else cost = 3;
        pc = target;
      } else if (op===0x9508) { pc = pop()<<8 | pop(); cost = 4; } // RET
      else throw Error('Unsupported AVR opcode 0x'+op.toString(16)+' at word '+(pc-1));
      cycles += cost;
    }
  }
  return {advance};
}

// Pure virtual-time runner shared by the worker and headless tests.
// A command at t follows any automatic release at t, before the next
// instruction. Rendering frequency and wall time never enter this clock.
// The function name and body participate in saved sketch revisions.
const DeckMotionRun=
  function create(routing,image,processor,meter) {
    const {inputNet,outputNet} = routing;
    const nets = new Map([[outputNet,false]]);
    const serial = [], edges = [], actions = [];
    let now = 0, release = Infinity, buffer = '', complete = true;
    function transmit(cycle,byte) {
      if (byte===10) {
        serial.push({ms:cycle*1000/image.clockHz,text:buffer});
        if (serial.length>100) serial.shift();
        buffer = '';
      } else if (byte!==13 && buffer.length<2048) buffer += String.fromCharCode(byte);
    }
    // A floating input has no deterministic logic value. Do not silently
    // substitute zero. Keep the sensor running so both probes can be seen.
    const cpu = nets.has(inputNet) ? processor(image,()=>nets.get(inputNet),transmit) : null;
    function drive(level) {
      if (nets.get(outputNet)===level) return;
      nets.set(outputNet,level);
      if (meter) meter.activity(routing.power.loads.find(l=>l.kind==='pir').id,now,Number(level));
      edges.push({ms:now,level});
      if (edges.length>256) edges.shift();
    }
    function trigger() {
      if (actions.length<4096) actions.push(now);
      else complete = false;
      drive(true);
      release = now+1000;
    }
    function advance(ms) {
      if (!(image?.debugSession?Number.isFinite(ms):Number.isInteger(ms)) || ms<0 || ms>100) throw Error('Invalid simulation time step');
      const target = now+ms;
      while (now<target) {
        now = Math.min(target,release);
        try {cpu?.advance(now*image.clockHz/1000);}
        catch (error) {
          if (image?.debugSession) now=cpu.us/1000;
          throw error;
        }
        if (image?.debugSession?.paused) {now=cpu.us/1000;return;}
        if (now===release) { drive(false); release = Infinity; }
      }
    }
    function snapshot() {
      return {now,out:nets.get(outputNet),input:nets.get(inputNet) ?? null,
        edges:edges.slice(),serial:buffer && image?.custom?serial.concat({ms:now,text:buffer}):serial.slice(),complete};
    }
    return {advance,trigger,snapshot,actions,get now(){return now;}};
  };
