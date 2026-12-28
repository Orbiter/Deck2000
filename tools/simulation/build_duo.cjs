'use strict';
// Package the controller and adapter, keeping the original program independent
// of the virtual board. These are the default inputs for the worker.
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const assert=require('node:assert/strict');
const dir=path.resolve(__dirname,'../../docs/lib/simulation');
const adapter=fs.readFileSync(path.join(__dirname,'duo_adapter.py'),'utf8');
const machine='// Generated with node tools/simulation/build_duo.cjs\nconst DeckMachineAdapter = '+JSON.stringify(adapter)+';\n';
function build() {
  const arduino=fs.readFileSync(path.join(__dirname,'duo.ino'),'utf8');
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
  // Expose the simulator's walking profile in the editable robot program.
  // Keep the original linkage geometry, feedback and pulse limits in one place.
  const profile=fs.readFileSync(path.join(__dirname,'duo_walk.py'),'utf8').trimEnd();
  const begin=source.indexOf('def targets('),end=source.indexOf('def command(',begin);
  assert.ok(begin>0 && end>begin && profile.includes('WALK_MODE = 0'));
  const bench=source.slice(begin,end);
  const start=bench.indexOf('    goal = '),solve=bench.indexOf('    angles = []');
  const parameters=bench.slice(start,solve).trimEnd().split('\n');
  const roll=parameters.find(line=>line.startsWith('    roll = '));
  assert.ok(start>0 && solve>start && roll && parameters.length===4 && guardSource.includes(bench));
  const linkage=bench.slice(solve)
    .replace('-degrees(roll)))','-degrees(roll) - support_roll(stance, side, u, scale)))')
    .replace('    return roll, limit(.32*',[
      '    if HIGH_STEP and WALK_MODE == 2:',
      '        return roll, limit(.15*(goal-roll)-.021*rate, 2)',
      '    return roll, limit(.32*'].join('\n'));
  assert.ok(linkage.includes('support_roll(') && linkage.includes('HIGH_STEP'));
  const robot=[profile,'','',bench.slice(0,start).trimEnd(),
    '    if WALK_MODE:',
    '        goal, stride, lift = walk(stance, u, v, scale)',
    '    else:',
    ...parameters.filter(line=>line!==roll).map(line=>'    '+line),
    roll,linkage].join('\n');
  const walk={bench,robot};
  // The downloaded Pico program stays bounded. Match the complete original
  // timing block (including any obstacle checks) before adapting a virtual run.
  // Keep the ramp-up once, then wrap phase without restarting the VM or IMU.
  const liveLoops=[source,guardSource].map(program=>{
    const start=program.indexOf('        duration = PERIOD*cycles\n');
    const end=program.indexOf('            goal, _ = targets(phase, amplitude)',start);
    assert.ok(start>0 && end>start);
    const timed=program.slice(start,end);
    const live=timed.replace('duration = PERIOD*cycles','elapsed = 0')
      .replace('elapsed = ticks_diff(now, start)','elapsed += ticks_diff(now, last)')
      .replace('if elapsed >= duration:\n                break','if elapsed >= PERIOD + 800:\n                elapsed -= PERIOD')
      .replace('min(1, elapsed/800, (duration-elapsed)/800)','min(1, elapsed/800)');
    assert.ok(!live.includes('duration') && live.includes('elapsed += ticks_diff(now, last)'));
    const walking=live.replaceAll('PERIOD','cycle_ms')
      .replace('elapsed = 0','cycle_ms = walk_period()\n        elapsed = 0');
    return {timed,live,walking};
  });
  const hash=crypto.createHash('sha256').update(JSON.stringify(walk)).update(JSON.stringify(liveLoops)).update(source).update(guardSource).update(adapter).update(JSON.stringify(reference));
  for (const file of ['vendor/micropython.js','python-session.js','duo.js','duo-plan.js','robot-configs.js','environment.js','sensors.js','mpu6050.js','duo-leg.js','servos.js','rigid.js','collisions.js','mechanism.js','physical.js','leg.js','robot.js'])
    hash.update(fs.readFileSync(path.join(dir,file)));
  const inputs=hash.copy().digest('hex');
  for (const file of ['sketch','duo-arduino','instruments']) hash.update(fs.readFileSync(path.join(dir,file+'.js')));
  const program={id:'duo',controller:'electronics_raspberry_pi_pico2',runtime:'micropython',
    source,guardSource,walk,liveLoops,reference,inputs,arduino,arduinoInputs:hash.update(arduino).digest('hex')};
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
