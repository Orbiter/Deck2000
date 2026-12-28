# Deck2000 simulation roadmap

**First user release** — In My Designs → Circuits, copy the Nano and HC-SR501
wiring, run the guide sketch, trigger the sensor and see `Motion` in a serial
monitor. Remove the signal wire and repeat. The editor must show exactly where
the signal stops. Reconnect it through the breadboard and get the event back.

**First complete robot release** — Open a personal copy of DUO, run its actual
`duo.py`, change a physical parameter or the program and compare two recorded
runs. Foot contact changes the robot's motion. The GY-521 senses that motion.
The program reads the sensor through the wired bus and changes six servo
commands. A fall or a controller shutdown is a valid result. The important
test is whether we can predict and explain what the real robot does.

## Delivery horizon

Planning ranges for one full-time developer, with measurements collected in
parallel, access to a test robot and reuse of existing runtimes and a physics
engine. Weeks are cumulative from kickoff. Re-estimate after the first two
weeks and the first loaded leg test. Waiting for hardware or writing a new
compiler, processor emulator or physics engine would change the schedule.

| Milestone | Work | Target week | What we can demonstrate |
| --- | ---: | ---: | --- |
| 1. First signal | 2 weeks | 2 | A real Nano sketch responds to a wired input offline |
| 2. Breadboard release | 3–4 weeks | 5–6 | Save, run, break, repair and replay an input and a display circuit |
| 3. Controller and device tests | 3–5 weeks | 8–11 | STRIDE produces eight servo signals and a Nano reads the virtual IMU |
| 4. DUO on a virtual bench | 3–5 weeks | 11–16 | The original Python program calibrates, reacts to sensor data and stops on faults |
| 5. One loaded leg | 4–6 weeks | 15–22 | A measured mechanism responds to pulses, load and floor contact |
| 6. Whole robot | 5–8 weeks | 20–30 | DUO responds to a disturbance through its own feedback loop |
| 7. Validated release | 4–6 weeks | 24–36 | Compare design changes within a measured range of operating conditions |

These are engineering estimates. The first release uses prebuilt Nano examples.
The schedule includes an early test of compiling edited Arduino sketches.
Budget a further **4–8 developer-weeks** for a limited offline compiler if that
test succeeds, then revise the estimate from measurements. This work can
proceed independently of DUO, whose program is MicroPython.

## What we can reuse today

| Already in Deck2000 | Next missing piece |
| --- | --- |
| [Circuit v1 and resolver](../../CIRCUITS.md) with 118 definitions, 953 pairings and six robot circuits across 1,087 operating states | Behavior on connected contacts. A supported wiring has no implied simulator support. |
| [Breadboard editor](../../docs/lib/board.js) with 400 MB-102 holes, explicit connections and checks | Time, virtual instruments, probes and a way to trigger a device |
| [Personal designs and workspace](../../README.md#my-designs) with autosave and source editing | A saved association between circuit, program, model and test conditions |
| [Robot circuit generator](../../tools/robot_circuits.cjs) with program bindings for STRIDE and DUO | Two execution adapters using the same clock and electrical connections |
| [DUO assembly](../../docs/models/robot-duo/model.json), [gait preview](../../docs/models/robot-duo/motion.js) and [geometry tests](../../tools/check_duo.py) | Moving bodies, pivot constraints, measured drives, contact forces and sensor feedback |

## 1. First two weeks

**Progress** — The [Nano motion test](../../README.md#try-the-motion-simulation)
now runs in the circuit editor. The first implementation uses a small
[AVR adapter](../../docs/lib/simulation/avr.js) and a precompiled guide
sketch. The headless tests cover the signal path and deterministic replay.
Browser validation, a broader controller runtime and compiling edits remain open.

- [x] **Days 1–2. Turn two wiring faults into regression tests.** Load the shipped
  [Nano and HC-SR501](../../docs/wiring/arduino-nano-v3-to-hc-sr501-pir-motion-sensor.html)
  circuit through the existing editor code. Check that `hc_sr501/OUT` reaches
  `controller/12` (D9). Removing the wire already produces `missing-OUT`.
  Repeat with DUO's A6–J26 jumper. Both sensors should lose SDA to the Pico
  while remaining connected to each other. Preserve both originals.
- [ ] **Days 3–4. Define the run boundary.** Give a headless runner a copy
  of the circuit, selected state, board profile, program revision, timed
  inputs and a seed. Use [resolve](../../docs/lib/circuit.js) to route signals.
  Persist instance and contact IDs. Net numbers only last for one resolution.
  Expected buses detect mistakes and must never carry signals across a gap.
- [x] **Day 5. Prove time and replay.** Send a low–high–low input, log each
  transition at both ends and compare two runs. Give simultaneous events a
  defined order. Advance by simulated time independently of rendering. Use
  bounded worker execution so Pause, Step, Stop and Reset remain responsive.
- [ ] **Days 6–8. Execute the sketch.** Start with the classic Nano
  ATmega328P profile and a pinned native reference build. Evaluate AVR8js
  locally. Connect GPIO, timers and serial to the runner. Package the source
  and matching flash bytes for this test. No manual HEX handoff. Keep the
  compiler and emulator separate.
- [ ] **Days 9–10. Test the risky dependencies.** Try an edited sketch and a
  deliberate compile error in a browser opened through `file://` with the
  network off. Record first load, rebuild time, memory, browser support and
  blockers. If the toolchain cannot run yet, keep the example path and record
  the missing steps. Follow the [Arduino study](arduino-feasibility.md).

**Pass** when the unchanged sketch prints `Ready`, one rising edge produces
one `Motion`, a sustained high produces no repeats, and the disconnected
sensor cannot deliver its edge. Report a floating input as unknown. If the
emulator cannot do this offline, keep the signal tests and resolve the
emulator issue before building the rest of the interface.

## 2. Make breadboard tests useful in My Designs

**Progress** — The [breadboard simulator](../../CIRCUITS.md#breadboard-simulation)
now supports virtual leads on a blank board, resistor and LED loads, Nano
blink, motion input and both matrix configurations. Version 1 recordings
bind one circuit and program. Robot bindings and calibration remain open.

- [x] Add simulation controls to the [shared circuit workspace](../../tools/workspace/circuit-workspace.html).
  Show supported behaviors, missing models, explicit supply assumptions,
  pin probes, serial output and a timeline. Select a trace to highlight its
  contacts. Stop and re-resolve after wiring changes. Keep test state out of
  the saved wiring and never run code on open.
- [x] Add a versioned test project in the browser VFS at
  `/user_simulations/<id>/project.json`. Reference existing `/user_circuits/`
  IDs, source files, controller instance, behavior versions and test conditions.
  Save the actual input revisions with a
  run so later edits cannot silently change a replay. Reuse the
  [design store's](../../docs/lib/design-store.js) conflict handling.
- [ ] Extend the project with `/user_models/` IDs and calibration. Add an
  explicit **Create robot test** action. A normal circuit copy
  drops `model`, `program` and `modelInstance`. Copy the matching model,
  circuit and source together, remap IDs and verify every binding. Flag
  deleted, replaced or ambiguous parts for repair. Never pair by display
  name, screen position or shared ancestry alone.
- [ ] Define shared signal rules for driven high and low, released, floating,
  unknown and conflicting outputs. Track power and return paths, pulls,
  switching states and component direction. Distinguish a known fault,
  an explicitly assumed condition and an unsupported effect. Permit a
  broken-wire experiment without reporting a successful operating circuit.
- [x] Add the [MAX7219 matrix](../../docs/wiring/arduino-nano-v3-to-max7219-8x8-led-matrix.html).
  Decode the sketch's actual `shiftOut` GPIO edges. Show the X pattern on one
  module and on the two-module chain. Break the clock before reset and verify
  that fresh data cannot latch into the expected pattern.

**Pass** when both examples survive save, close, reopen and replay offline.
Build the sensor circuit again on a blank breadboard and attach the same
program. It must work without the template ID. Routing through a five-hole
clip keeps the trace. Moving a lead to an isolated clip breaks it. Moving a
symbol on the canvas changes nothing.

### Editable controller programs

**Progress** — [Code Studio](../../README.md#edit-and-run-a-controller-program)
can verify, compile and run personal Nano sketches using the simulation
subset. DUO accepts edited MicroPython on the same live bench. The
`--native` Blink comparison checks two delay settings against independent
AVR builds. Full Arduino core and library parity remains open.

- [ ] Reuse the workspace editor, with **Verify**, **Run** and line-level
  errors. Keep the standalone IDE and Explorer unlinked. Lock the target,
  core, compiler, flags and allowed libraries. Accept only the successful
  output for the current source and build settings. A failed edit or a late
  result must never run the last good binary.
- [ ] Compare native and browser builds using observed pin and serial traces.
  Test a fresh offline start in Chrome, Firefox and Safari. Review distribution
  terms for each bundled dependency and bound worker memory and runtime.
  Give programs virtual devices only, without direct workspace or network access.
- [ ] If the browser build is impractical, label the prebuilt examples clearly
  and evaluate an optional local builder separately. Continue supporting the
  offline site. Never present edited source as the program that ran unless it did.

## 3. Prove reusable controller and device behavior

**Progress** — The [two controller tests](../../README.md#try-the-controller-and-device-simulations)
run through the shared worker and saved-run controls. Their unchanged sketches
use a WebAssembly adapter for selected Arduino calls. The register model
accepts a time-based input source. Simulated pulses and readings have
automated coverage. Hardware timing and mechanical response remain unverified.

- [x] Run [STRIDE](../../docs/models/robot-stride/Stride/Stride.ino) unchanged.
  Send `1`, `4` and `x` over virtual serial. Measure all eight pulse trains,
  their timing, ramp and return to center. Trace D9 to `rear-right-knee/PWM`.
  Disconnect one channel and check the other seven independently.
- [x] Add the [Nano and GY-521](../../docs/wiring/arduino-nano-v3-to-mpu6050-gyroscope-i2c.html)
  example. Implement the used MPU6050 registers, configuration, sample timing
  and reads. Model the level converter between the two bus segments. Test
  acknowledgement, repeated start, wrong address and a disconnected line.
- [x] Define a behavior registry keyed by component definition and supported
  revision. Report support per circuit, state and program. Track connectivity,
  executable firmware, modeled devices and measured accuracy separately.
  Add a fault case with every new behavior.

**Pass** when a single runner handles all four examples and the same IMU model
can accept both recorded samples and future physics output.

## 4. Run DUO before building a world

**Progress** — The [DUO virtual bench](../../README.md#try-the-duo-virtual-bench)
runs the unchanged program in MicroPython. The [worker tests](../../tools/check_duo_bench.cjs)
compare all six commands with a [desktop trace](../../tools/simulation/duo-reference.json)
and test neutral, live feedback, fault handling and replay. Sensor motion
is supplied by the test, including during a fixed-hip experiment.

- [x] Run [duo.py](../../docs/models/robot-duo/duo.py) unchanged in a
  MicroPython runtime with virtual `Pin`, `PWM`, `I2C`, `ticks_ms`,
  `ticks_diff` and `sleep_ms`. First test whether execution can pause for
  simulated time and resume inside the worker. Describe this as API-level
  execution. RP2350 instruction timing remains unverified.
- [x] Use the [DUO circuit](../../docs/models/robot-duo/circuit.json).
  Route GP4/GP5 to the sensor bus and GP6–GP11 to the six individual SG90s.
  Keep the range sensor on the shared bus even though this program reads only
  the IMU. Preserve the USB test configuration, separate servo supply and
  disconnected battery holder. Record assumptions about rails and fuses.
- [x] Feed level, tilted, moving and invalid samples. Check identity at
  `0x68`, 100 calibration samples, feedback direction and shutdown. Test
  missing SDA, excessive tilt and a 61 ms control interval. Distinguish
  failure before enabling PWM from releasing all active channels later.

**Pass** when `run(1, 0)` commands neutral on all six channels, `run(1, .25)`
changes the pulses, and injected faults reproduce the program's error paths.
Keep a reference trace before replacing recorded inputs with world motion.

## Measurements to collect starting now

The [mechanics report](../../tools/check_mechanics.cjs) for DUO currently
lists 66 assembly instances plus eight pieces of generated hardware. Those
74 items use **22 distinct assets**. The four declared joints are screw
connections. The [body table](../../docs/parts/mechanics.json) is empty.
We can begin with partial measurements.

| Priority | What to record | Why it matters |
| --- | --- | --- |
| 1 | Each SG90 separately, horns, cranks, rods, forks, knees and feet. Identify left/right and include or exclude leads consistently. | Moving mass, asymmetry and load on each drive |
| 2 | Hips, complete electronics deck, fitted holder and actual contents, wiring and fasteners. Weigh the assembled robot separately. | Overall mass balance and a check for omissions or double counting |
| 3 | Center of mass relative to a marked datum, pivot locations, free play, foot material and test surface | Body placement, contact and tipping |
| 4 | Per-servo pulse versus angle in both directions, neutral, delay, speed under known loads, supply conditions and variation between trials | Drive response, backlash and calibration uncertainty |
| 5 | Time-aligned IMU, servo and video records from repeatable supported trials, with support geometry and starting pose | Comparing predictions against independent observations |

For each weighing record asset ID, instance if relevant, variant or print
settings, sample ID, mass in grams, scale resolution, included items, date
and source. A group weight can validate the sum or replace it for a simplified
body. Never add both. Electrical disconnection does not remove physical mass.

- [ ] Store raw observations separately. Promote complete entries to the
  existing [mechanics schema](../../tools/mechanics.schema.json) using
  `massKg`, `centerMm`, `inertiaKgM2`, `material` and `source`. Record the
  local frame and tensor convention. Preserve unknowns and distinguish
  measured properties from geometry-based estimates. Reuse the
  [inertia validator](../../tools/mechanics.py).

## 5. Build one loaded leg

**Progress** — [Mechanical simulation](../../README.md#try-mechanical-simulation)
now runs either leg on a fixed hip in the DUO circuit editor. The
[fixture and solver](../../CIRCUITS.md#duo-mechanical-simulation) use
estimated properties. Physical validation remains open. Keep that gate
before using the mechanism for whole-robot predictions.

- [x] Compare midpoint and semi-implicit Euler on a reduced-coordinate
  model of the actual parallel linkage. The [checks](../../tools/check_leg.cjs)
  cover an isolated hinge, static gravity moments, loop closure, contact,
  repeatability, offline meshes and half steps at 25 g and 100 g. Midpoint
  gave smaller errors on both trials. Compare general-purpose engines when
  introducing free supports and additional collision pairs.
- [x] Group rigidly attached pieces and compute their combined mass, center
  and inertia. Use [preparePart](../../docs/lib/assembly.js) for the local
  frame. Convert millimeters to meters once at the solver boundary. Define
  joint axes, trial limits and sole contact explicitly. Only the sole interacts
  with the floor.
- [x] Drive each joint from **received pulse widths**. Include adjustable
  direction, deadband, delay, limited speed and torque, backlash and release
  when PWM stops. Account for DUO's parallel carriers and absolute lower-link
  angle. The assembly preview never drives the simulation.
- [ ] Weigh the moving groups, calibrate individual drives and repeat two
  supported load tests with synchronized pulse, angle and travel records.
  Set tolerances from repeated measurements before fitting the model.
- [x] Record supply conditions, couple load to rail voltage and test
  how shared servo demand changes motion and subsequent controller commands
  in the [electrical feedback model](../../CIRCUITS.md#electrical-feedback).
- [ ] Check the coupling against synchronized hardware measurements at
  several loads. Flag predictions outside the measured range.

**Pass** when one leg under two known loads reproduces measured travel and
timing within agreed tolerances, stays connected and gives comparable results
when the solver step is halved. The numerical checks pass. The hardware
comparison is still required before treating the whole robot as predictive.

## 6. Close the loop in the physical world

**Progress** — The [complete DUO experiment](../../README.md#try-complete-robot-simulation)
now runs in My Designs → Circuits. It uses the published robot geometry
and estimated physical parameters. The [worker tests](../../tools/check_duo_bench.cjs)
verify that the default push at 2,300 ms changes the IMU bytes at 2,315 ms.
In the timed test the first changed PWM command occurs at 2,332 ms with
the cell or 2,315 ms without it. Opening SDA at the push prevents that command. The controller
also releases the drives during a simulated fall. The remaining work is
physical calibration and validation.

- [x] Add both legs, gravity, inertia, friction, floor collision and a
  configurable support. Model support forces explicitly. A free-standing
  test must be able to slip, tip or fall. Keep rendering separate from physics.
- [x] Mount the IMU at the assembly's modeled position and orientation.
  Transform angular velocity and specific force into its axes, including
  rotation about an offset. Check rest, known tilt, rotation, sampling and
  quantization. Use an estimated filter until measurements are available.
- [x] Advance firmware, electrical events, actuator response, physics and
  sensor sampling on one clock. Supply only samples available at the time
  of the bus read. Log requested and actual angles, pulse widths, contact
  forces, slip, body attitude, sensor bytes and controller decisions together.
- [x] Add a repeatable disturbance, a changed payload and a lower-friction
  surface. Run each with feedback enabled and with a recorded command sequence
  for comparison.
- [x] Add VL53L0X obstacle sensing when a program queries it. The
  [sensor examples](../../README.md#try-the-sensor-simulations) include
  an optional DUO stop routine and a movable target. The mounted beam
  follows torso movement in the full robot simulation.
- [ ] Measure sensor position, bias, noise and delay on the assembled robot.
  Verify spring forces, foot contact and slip against independent trials.

**Pass** when a disturbance changes the next relevant sensor reading and
subsequent servo commands, and breaking SDA interrupts that response.
Verify that pausing, slowing rendering or replaying the same inputs preserves
the event sequence and stays within numeric tolerances.

## 7. Decide when results are useful for design

The [calibration and optimization workflow](../../README.md#calibrate-and-optimize-a-simulation)
is available in My Circuits. The [method](../../CIRCUITS.md#physical-calibration-and-optimization)
and synthetic tests cover the software. The [DUO validation report](duo-validation.md)
compares two gait revisions and publishes the [simulated traces](duo-simulated.csv).
Physical validation remains open.

- [x] Store timed measurements, tolerances, operating conditions, controller
  revision and input sequence with each trial. Fit bounded parameters and
  report independent checks after freezing the estimate.
- [x] Compare designs under a second parameter's uncertainty, impose a
  performance constraint and flag differences within the prediction error.
  Archive the report locally and apply a selected change explicitly.

- [x] [Optimize engineering designs](../../CIRCUITS.md#automated-engineering-optimization)
  with bounded variables, shared manufacturing draws, performance constraints
  and a choice of tradeoffs. Verify a selected design before applying it.
- [x] [Register a DUO test](../../README.md#validate-the-duo-digital-twin),
  compare repeat observations with frozen limits and keep the result
  inconclusive when the difference falls within the error bounds.
- [ ] Before tuning, set error limits for joint angle, response delay, IMU
  roll and rate, foot contact timing and slip from measurement repeatability
  and the smallest design difference worth detecting. Reserve separate
  trials for validation. Compare them without retuning.
- [x] [Replay a population of builds](../../CIRCUITS.md#uncertainty-and-manufacturing-tolerances)
  with bounded parameter variation, shared batches and per-axis sensor
  offsets. Show the observed spread and flag inconclusive limit checks.
- [ ] Repeat with measured ranges of servo variation, mass distribution,
  friction and sensor bias. Show uncertainty alongside the result. If it
  exceeds the difference between designs, report the comparison as inconclusive.
- [x] Publish a reproducible DUO scenario, reference traces, supported
  conditions, known failures and a report comparing two design revisions.
  Keep unmeasured scenarios labeled exploratory.
- [ ] Recheck in a browser that existing documents still open, grids load
  no simulator code and static guides work with scripts disabled.

**Release criterion** — A builder can change one thing, replay the same
experiment and judge whether the predicted change is larger than the
validated error. A working animation alone cannot answer that question.

## Beyond the first release

All six [robot circuits](../../CIRCUITS.md#mobile-robot-simulation) now run.
STRIDE connects eight Nano-driven servos to a moving chassis with four toe
contacts. PIP connects a Pico 2 simulation program to the geared cam, springs,
flight, range and IMU feedback. All three RAT variants can stop against the
same obstacles their sensors see. DUO retains its dedicated feedback bench.
Collect loaded and unloaded masses, STRIDE toe slip and step distance,
PIP spring force versus lift, cam phase, peak height and landing time.
Compare repeated trials with a second payload before tuning the next model.
The
[drivetrain experiments](../../CIRCUITS.md#dc-motors-and-drivetrains)
include simplified Nano and Pico 2 circuits and the original RAT-01,
Mini and Sprint circuits. The [ESP32-S3 runtime](../../CIRCUITS.md#esp32-s3-controllers)
runs editable Arduino sketches on both catalog controllers. It covers
driver outputs, tire slip, steering, the two supply states and range feedback.
The N20 bench tests encoder edges. The [display and communication models](../../CIRCUITS.md#displays-and-communication-devices)
now cover eight controllers. A light meter closes the path from the scene
through a sensor and running program to an LCD. GNSS and external radio
inputs support replay. Compare captured UART and GPIO timing with the
simulated traces before adding propagation or multi-controller timing.
The [power monitor](../../CIRCUITS.md#electrical-power-consumption) now
integrates load events on the same clock. Try the [Pico 2 power budget](../../README.md#try-the-power-monitor)
and compare separate logic and motor supplies on a RAT rover. For calibration,
record synchronized supply voltage, input current, controller program,
mechanical load and motion over a repeatable cycle. Compare integrated
energy and peaks at the instrument's sampling interval. Fit the trial
currents and series resistance on one run and check a second one before
using voltage feedback for design predictions.

### Step 14 — Expand controller and firmware compatibility

The [ESP8266 and ESP8285 profiles](../../CIRCUITS.md#esp8266-and-esp8285-controllers)
bring the catalog to eight simulated boards and 324 executable templates.
The offline worker runs 136 Arduino guide sketches unchanged across seven
Arduino targets. Pico 2 continues to use MicroPython. Try the
[serial servo experiment](../../README.md#try-serial-control-on-a-d1-mini)
and replay the same inputs after restoring a saved run. Check the controller
current against measurements before enabling supply feedback. Bare ESP-12E
startup checks cover the guide's circuit topology only.

### Step 15 — Complete component simulation coverage

The [catalog audit](../../CIRCUITS.md#catalog-coverage) covers 119
definitions, 972 templates and all 1,100 states. Of these states, 841
execute controller programs and 259 test specific connections. All 13
boards have programming profiles. The Pi computer profiles use a
simulation-only MicroPython adapter. The editor shows measurements,
servo timing, fan response, relay state and synthetic media tests.

Run the [component examples](../../README.md#try-the-component-tests)
and use `node tools/check_coverage.cjs --full` to check every state.
As the library grows, add independent behavior and fault checks for each
new profile. Keep unmeasured currents visible as unknown and maintain the
distinction between a connection test and an executable device model.

Next compare measured wheel travel and
turn rate against the planar model. Collect rover firmware and compare
its I/O trace with the generated simulation exercises. Expand controller
and device coverage against real programs. Treat general analog simulation, detailed supply transients,
protection behavior and full RP2350 emulation as separately scoped work.
Simulation cannot certify electrical safety or authorize a hardware test.
Keep the [wiring review](../../WIRING_REVIEW.md) and build precautions in force.

## Baseline checks

Run from the repository root. These check the existing foundation and list
missing body data. Each milestone above also needs its own automated tests.

```sh
node tools/check_circuits.cjs
node tools/check_esp32.cjs
node tools/check_esp8266.cjs
node tools/check_coverage.cjs --full
node tools/check_interfaces.cjs
node tools/check_power.cjs
node tools/check_feedback.cjs
node tools/check_mobile.cjs
node tools/check_leg.cjs
node tools/check_duo_bench.cjs
node tools/check_designs.cjs
node tools/check_workspace.cjs --logic
node tools/check_mechanics.cjs docs/models/robot-duo/model.json
```
