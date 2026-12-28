# DUO validation report

**Software checks passed. Physical validation is pending.** No independent
motion, force, IMU or supply logs for this assembled robot accompany the
repository. The best gait for a real DUO remains inconclusive.

## Reproduce the comparison

Open [Simulation workbench](../../docs/simulation.html) from a local copy.
Choose **DUO biped → Validate DUO → Run comparison**. Leave the starter
unchanged to reproduce the [simulated traces](duo-simulated.csv). The CSV
contains 492 rows per gait, rounded to six decimal places, with a simulation
label on each row. **Export report** retains full precision, firmware,
circuit, settings, timing, feedback observations and any local evidence.
No network or hardware connection is involved.

Run `node tools/check_twin.cjs` to replay the same workers and check
the published values. Run `node tools/check_duo_bench.cjs` for PWM,
fault, shutdown, pause and replay tests. After reviewing an intentional
change, regenerate the CSV with `node tools/check_twin.cjs --write`
and update this report and regression expectations together.

## Scope of the test

Both runs use the same bundled Pico 2 MicroPython controller and GY-521
feedback, six SG90 drives, reference DUO geometry, empty battery holder,
modeled USB and servo supplies, flat ground and elastic hip support.
Only the scale argument to the controller changes. The model uses a
200 µs mechanics step, gravity of 9.81 m/s², friction coefficient 0.45,
no payload, 20 ms servo delay and 0.6° backlash. The support includes
translational and rotational restoring forces and damping.
See the [robot solver](../../docs/lib/simulation/robot.js) for the force law.

Clear **Simulate 18650 cell in V3 holder** to reproduce this experiment.
The 15 rigid groups total **224.95 g** with the holder empty.
Catalog measurements cover 26 of the 74 placements, totaling 128.59 g.
The remaining 48 use estimates. Group rounding, wires and specimen variation
matter. A repeated catalog weight for six servos is one input applied six
times. It provides no estimate of manufacturing spread.

## Simulated results

| Observation | A, 25% gait | B, 50% gait |
| --- | ---: | ---: |
| Sampled peak absolute torso roll | 1.183° | 2.536° |
| Left roll shaft response | 450 ms | 280 ms |
| Left cumulative foot slip at 6,360 ms | 27.08 mm | 36.98 mm |
| Right cumulative foot slip at 6,360 ms | 27.98 mm | 38.72 mm |
| Predicted peak servo supply current | 524 mA | 614 mA |
| Predicted total energy through 6,363 ms | 2.303 mWh | 2.542 mWh |

B reaches the displacement threshold 170 ms earlier. A has less slip on
both sides and 1.353° less sampled peak roll. The two gaits need independent
physical checks before using that difference for a design decision. Peak
current is a model output and cannot establish a hardware rating.

Each run completed 100 calibration reads, 188 feedback updates and released
all six outputs by 6,363 ms. A second worker reproduced A. A control
worker omitted the 0.18 N, 120 ms lateral push at 2,300 ms. The monitored
IMU values and commands matched at 2,300 ms. At 2,315 ms the roll rate
was 4.97°/s with the push and 1.96°/s without it. Both roll commands
changed from 1,522 µs without the push to 1,521 µs with it. Opening
SDA at the disturbance in the fault test prevented that control update
and led to shutdown. The separate [desktop reference](../../tools/simulation/duo-reference.json)
uses simulated level input and only checks software.

## Collect the missing evidence

1. Identify the specimen, weigh the complete assembly and check its center
   of mass, wiring, support compliance, surface, servo calibration and IMU
   axes. Record supply conditions, firmware revision and timing reference.
   Characterize measurement repeatability and clock offsets separately.
   Preserve the original recordings. Reserve new trials for this check.
2. Before examining those trials, register each error limit, uncertainty
   allowance and the minimum meaningful improvement in peak roll. Record
   the reasons and calibration sources. Use the same setup for both gaits.
3. For each independent recording, fill the **Blank CSV** at 10 ms
   intervals from 1,450 through 6,360 ms relative to program start.
   Align instrument clocks independently of the predictions. Keep the
   original column names and units. Do not shift traces to minimize error.
   Measure all six signed shaft angles, independently tracked torso roll,
   last controller IMU roll and roll rate, two normal loads, two cumulative
   slip distances and servo supply current. IMU roll uses atan2(−ay, az)
   and roll rate uses the negated X gyro in degrees per second.
   Slip integrates tangential speed weighted by normal force over the
   loaded points of each sole from startup. It differs from net translation.
4. Import at least two fresh runs per gait. Check the maximum errors and
   any missing transitions. The response time starts at 1,550 ms and
   ends at the first 0.5° change of the left roll shaft through 2,300 ms.
   This measures gait onset, including the drive and mechanism. A foot
   counts as loaded above 0.05 N. Both simulated feet remained loaded,
   so lift-off and landing timing are **untested**.
5. The comparison uses the largest absolute residual per metric over all
   its channels, samples and runs for each gait, plus its registered
   uncertainty. Both gaits must meet the limits. The absolute difference
   in predicted peaks must exceed the two roll bounds added together
   **plus** the minimum useful change. These are empirical bounds for
   this experiment. Two repeats do not establish population confidence.

## Where the result stops

The contact threshold and time grid can miss short transitions. The
support constrains balance. Free walking, falls, wiring flexibility,
self-collision, peak electrical transients and hardware protection have
no physical validation here. Compare support forces, individual drive
variation, mass distribution, friction and IMU bias against measured
ranges in additional experiments before extending the result. A changed
robot or test configuration needs a new protocol and fresh recordings.
