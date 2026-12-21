// Run the actual offline preview without a browser. The drive calculation
// below is a design estimate for Pololu #997, not a measured motor curve.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(__dirname+'/../docs/models/chick/motion.js','utf8');
const {pipDrive:d,pipStep,pipBalance,pipLift} = vm.runInNewContext(
  source+'\n({pipDrive,pipStep,pipBalance,pipLift})');
const rad = Math.PI/180;
assert.equal(pipLift(d.start),0);
assert.equal(pipLift(360),d.stroke);
for (const nod of [-12,0,12]) {
  const b = pipBalance(nod,0);
  assert.equal(Math.sign(b.travel),Math.sign(nod));
  assert.ok(Math.abs(b.lean) <= d.land*rad);
  if (nod) assert.ok(Math.abs(b.travel) >= 20 && Math.abs(b.travel) <= 30);
  const launches = [];
  let previous = pipStep(0,b);
  for (let ms=1;ms<=2000;ms++) {
    const pose = pipStep(ms/1000,b);
    assert.ok(pose.lift >= 0 && pose.lift <= d.stroke+1e-8);
    assert.ok(pose.progress >= previous.progress && pose.progress <= d.hops);
    assert.ok(pose.flight >= 0);
    if (pose.flight && !previous.flight) launches.push(ms);
    previous = pose;
  }
  assert.equal(launches.length,3);
  assert.equal(launches[2]-launches[0],1000);
  assert.equal(previous.flight,0);
  assert.equal(previous.lift,0);
  assert.equal(previous.progress,3);
  console.log('Nod',nod,'deg, take-off', (b.lean/rad).toFixed(1),'deg, range',b.travel.toFixed(1),'mm');
}

// One-degree increments of lift against the paired springs. Add sliding
// friction on the flat follower and integrate the loaded revolution time.
// Speed uses a linear torque approximation at an assumed 4.75 V motor terminal voltage.
for (const friction of [.04,.10]) {
  let seconds = 0, peak = 0, charge = 0;
  for (let phase=0;phase<360;phase++) {
    const lift = pipLift(phase);
    const slope = (pipLift(phase+1)-lift)/rad;
    const load = 2*(d.preload+d.rate*lift);
    const torque = load*(slope+friction*(6+lift)); // N mm
    const fraction = torque/(2.4*98.0665);
    const rpm = 210*(4.75/6-fraction);
    assert.ok(rpm > 0);
    const dt = 60/(360*rpm);
    seconds += dt;
    charge += dt*(.1+1.5*fraction);
    peak = Math.max(peak,torque);
  }
  console.log('Friction',friction,'rpm',(60/seconds).toFixed(1),'peak N mm',peak.toFixed(1),
              'estimated mean A',(charge/seconds).toFixed(2));
}
