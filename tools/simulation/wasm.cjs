'use strict';
// Contributor build only. The site uses the prebuilt, embedded module bytes.
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');

const flags = ['--target=wasm32','-x','c++','-std=c++17','-Os','-nostdlib','-ffreestanding',
  '-fno-exceptions','-fno-rtti','-fno-builtin'];
const link = ['--no-entry','--allow-undefined','--strip-all','--export=startSketch','--export=loopOnce'];
function build(tmp,source,adapter) {
  function run(tool,args) { return execFileSync(tool,args,{cwd:tmp,encoding:'utf8'}); }
  let linker = process.env.WASM_LD || 'wasm-ld';
  if (!process.env.WASM_LD) {
    try { run(linker,['--version']); }
    catch {
      const root=run('rustc',['--print','sysroot']).trim();
      const host=run('rustc',['-vV']).match(/host: (\S+)/)[1];
      linker=path.join(root,'lib/rustlib',host,'bin/gcc-ld/wasm-ld');
    }
  }
  fs.writeFileSync(path.join(tmp,'sketch.ino'),source);
  // Headers resolve to the freestanding definitions in controller.hpp.
  for (const name of ['Servo.h','Wire.h']) fs.writeFileSync(path.join(tmp,name),'');
  run('clang++',[...flags,'-I.','-c',adapter,'-o','program.o']);
  run(linker,[...link,'program.o','-o','program.wasm']);
  const bytes=fs.readFileSync(path.join(tmp,'program.wasm'));
  if (!WebAssembly.validate(bytes)) throw Error('Invalid compiled controller module');
  return {wasm:[...bytes]};
}
module.exports={build,flags:[...flags,...link]};
