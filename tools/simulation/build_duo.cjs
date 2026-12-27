'use strict';
// Package the two files as text, keeping the original program independent
// of the virtual board. These are the default inputs for the worker.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const assert=require('node:assert/strict');
const dir=path.resolve(__dirname,'../../docs/lib/simulation');
const adapter=fs.readFileSync(path.join(__dirname,'duo_adapter.py'),'utf8');
const machine='// Generated with node tools/simulation/build_duo.cjs\nconst DeckMachineAdapter = '+JSON.stringify(adapter)+';\n';
function build() {
  const source=fs.readFileSync(path.join(dir,'../../models/robot-duo/duo.py'),'utf8');
  const reference=JSON.parse(fs.readFileSync(path.join(__dirname,'duo-reference.json'),'utf8'));
  // Generate an opt-in bench experiment without changing the original
  // robot program or its independently recorded reference gait.
  const guardSource=source.replace('    outputs = []',[
    '    # Virtual VL53L0X register subset. Simulation only.',
    '    bus.writeto_mem(0x29, 0, bytes([2]))',
    '    outputs = []'].join('\n')).replace('            phase = elapsed/PERIOD',[
    '            data = bus.readfrom_mem(0x29, 0x1e, 2)',
    '            distance = data[0] * 256 + data[1]',
    '            if distance == 65535:',
    '                print("No return. Centering.")',
    '                break',
    '            if distance < 300:',
    '                print("Obstacle mm", distance)',
    '                break',
    '            phase = elapsed/PERIOD'].join('\n'));
  assert.ok(guardSource.includes('Obstacle mm') && guardSource.includes('bus.writeto_mem(0x29'));
  const hash=crypto.createHash('sha256').update(source).update(guardSource).update(adapter).update(JSON.stringify(reference));
  for (const file of ['vendor/micropython.js','python-session.js','duo.js','environment.js','sensors.js','mpu6050.js','duo-leg.js','servos.js','rigid.js','collisions.js','mechanism.js','physical.js','leg.js','robot.js'])
    hash.update(fs.readFileSync(path.join(dir,file)));
  const program={id:'duo',controller:'electronics_raspberry_pi_pico2',runtime:'micropython',
    source,guardSource,reference,inputs:hash.digest('hex')};
  return '// Generated with node tools/simulation/build_duo.cjs\nconst DeckDuoProgram = '+JSON.stringify(program,null,2)+';\n';
}
function check() {
  assert.ok(fs.readFileSync(path.join(dir,'machine-adapter.js'),'utf8')===machine,'Run node tools/simulation/build_duo.cjs');
  assert.ok(fs.readFileSync(path.join(dir,'duo-program.js'),'utf8')===build(),'Run node tools/simulation/build_duo.cjs');
}
if (require.main===module) {
  if (process.argv.includes('--check')) check();
  else {
    fs.writeFileSync(path.join(dir,'machine-adapter.js'),machine);
    fs.writeFileSync(path.join(dir,'duo-program.js'),build());
  }
}
module.exports={check};
