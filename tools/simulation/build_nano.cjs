// Build the shipped simulation image from the exact published sketch.
// Use Arduino's AVR GCC 7.3.0-atmel3.6.1-arduino7 tools on PATH.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const os = require('node:os');
const {execFileSync} = require('node:child_process');
const {createHash} = require('node:crypto');
const assert = require('node:assert/strict');
const wasm = require('./wasm.cjs');

const root = path.resolve(__dirname,'../../docs/lib');
const output = path.join(root,'simulation/nano-program.js');
const wiring = vm.runInNewContext(fs.readFileSync(path.join(root,'wiring.js'),'utf8')+'\nDeckWiring');
const controller = 'electronics_arduino_nano_v3', sensor = 'electronics_hc_sr501';
const host = wiring.profile(controller);
const matrix = wiring.profile('display_max7219_8x8');
const sources = {
  motion:wiring.profile(sensor).connect(host).example.code,
  blink:fs.readFileSync(path.join(__dirname,'blink.ino'),'utf8'),
  matrix:matrix.connect(host).example.code,
  chain:matrix.connect(host,'chain').example.code,
  stride:fs.readFileSync(path.join(root,'../models/robot-stride/Stride/Stride.ino'),'utf8'),
  imu:wiring.profile('electronics_mpu6050_gy521_compact').connect(host).example.code
};
const flags = ['-mmcu=atmega328p','-DF_CPU=16000000UL','-std=gnu++11','-Os','-nostdlib','-Wl,-e,main'];
function metadata(id,source=sources[id]) {
  const api = id==='stride' || id==='imu';
  const adapter = path.join(__dirname,api?'controller.hpp':id==='motion'?'nano.cpp':'output.cpp');
  const inputs = createHash('sha256').update(source).update(fs.readFileSync(adapter)).update(JSON.stringify(api?wasm.flags:flags)).digest('hex');
  return {adapter,info:{id,controller,...(id==='motion'?{sensor}:{}),source,inputs,
    ...(api?{runtime:'arduino-api'}:{clockHz:16000000})}};
}

function compile(id,source) {
  const {adapter,info} = metadata(id,source);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'deck-nano-'));
  const run = (tool,...args)=>execFileSync('avr-'+tool,args,{cwd:tmp,encoding:'utf8'});
  try {
    if (info.runtime==='arduino-api') return {...info,...wasm.build(tmp,info.source,adapter)};
    fs.writeFileSync(path.join(tmp,id==='motion'?'sensor.ino':'output.ino'),info.source+'\n');
    run('g++',...flags,'-I.',adapter,'-o','nano.elf');
    const sections = run('objdump','-fh','nano.elf');
    const entry = Number(sections.match(/start address (0x[0-9a-f]+)/)[1]);
    assert.match(sections,/\.data\s+\w+\s+00800100\s/);
    function section(name) {
      run('objcopy','-O','binary','-j','.'+name,'nano.elf',name);
      return [...fs.readFileSync(path.join(tmp,name))];
    }
    return {...info,entry,flash:section('text'),sram:section('data')};
  } finally { fs.rmSync(tmp,{recursive:true,force:true}); }
}

function build() {
  const image = Object.fromEntries(Object.keys(sources).map(id=>[id,compile(id)]));
  return '// Generated with node tools/simulation/build_nano.cjs\nconst DeckNanoPrograms = '+
    JSON.stringify(image,null,2).replace(/\[\s*\d[\d,\s]*\]/g,s=>s.replace(/\s/g,''))+';\nconst DeckNanoProgram = DeckNanoPrograms.motion;\n';
}

function checkInputs() {
  const programs = vm.runInNewContext(fs.readFileSync(output,'utf8')+'\nDeckNanoPrograms');
  for (const id of Object.keys(sources)) {
    for (const [k,v] of Object.entries(metadata(id).info))
      assert.equal(programs[id][k],v,'Rebuild '+id+' (changed '+k+')');
  }
  return programs.motion;
}
if (require.main===module) {
  const js = build();
  if (process.argv.includes('--check')) assert.equal(fs.readFileSync(output,'utf8'),js,'Stale simulation image');
  else fs.writeFileSync(output,js);
  console.log('Nano simulation images match the sketches, AVR and WebAssembly builds.');
}
module.exports = {checkInputs,compile};
