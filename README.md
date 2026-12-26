# Deck2000

Deck2000 is a library of 3D-printable parts and a browser-based assembly
editor for cyberdecks and robots.

Build a frame, add a board or motor, and check whether the mounting holes
line up before you print anything. Each part is available as an STL or OBJ file.

Created by Michael Christen.

Copyright © 2026 Michael Christen. [MIT + NO CLAUDE License (MITNC-1.0)](LICENSE)

## Static website

Open `docs/index.html` directly to use the library offline. Publish the contents
of `docs/` on a static host. No application server, rewrites, package installation
or build on the host are required.

The site root and `index.html` immediately forward to `deck2000_models.html` using
a zero-second HTML refresh. The relative destination works offline with
JavaScript disabled. The canonical link, navigation and sitemap point
directly to `deck2000_models.html`. The generator keeps the entry page separate
so it can become a welcome page later.
The other grids are `deck2000_parts.html`, `construction.html` and `electronics.html`.
Click a tile preview or its expand control to open the interactive 3D model.
Click the title to read the overview. Each destination has a separate file.

| Destination | Example |
| --- | --- |
| Collection | `electronics/oled-displays.html` |
| Overview | `electronics/joy-it-sbc-oled01-ssd1306-i2c-oled-display.html` |
| 3D viewer | `electronics/joy-it-sbc-oled01-ssd1306-i2c-oled-display-3d.html` |
| Pinout | `pinouts/raspberry-pi-4-model-b.html` |
| Controller collection | `wiring/arduino-nano-v3-wiring-diagrams.html` |
| Wiring guide | `wiring/arduino-nano-v3-to-hc-sr04-ultrasonic-sensor.html` |
| Assembly editor | `models/cyberpi-editor.html` |

### My Designs

The **My Designs** menu opens two personal galleries. Both start empty.
Search by name or component, sort by name or last edit, and use the final
tile to create a design. Each copy gets a new file, even if you keep its name.

- **Models** (`user_models.html`) opens the existing 3D assembly editor.
  Start with a part, a construction item or an electronic component, or
  copy a published model or a saved assembly. In a published model's editor,
  **Save to My Designs** copies the current draft, including edits and the
  selected build variant. Open a personal preview to inspect the assembly
  and parts list. Use **Edit model** to change it.
  In a RAT-01, Travel, Sprint or Mini 3D view, choose **Motor driver**
  → **L9110S** to try the larger board. Mini uses one per axle. The
  [fit checks](docs/models/rat-01-modular-robot-rover-build-guide.html#l9110s)
  cover mechanical placement. The published circuits and programs still
  use the DRV8833. Keep the alternate build disconnected until the motor
  currents, logic levels and harness have been verified.
- **Circuits** (`user_circuits.html`) starts with an MB-102 breadboard,
  a published wiring or robot circuit, or a saved circuit. Search the
  library or select **Breadboard parts** to see components with insertion
  positions. Adding a part seats it in free sockets when it fits. Drag it or
  enter its first socket in **Parts**. **Show clips** reveals the two banks of
  vertical five-hole strips. Select two contacts on the drawing or by name in
  **Connections**. Selecting a mounted pin uses a free socket on its clip.
  Jumpers stay put when you move or lift a component. External equipment
  connects by leads or cables. Select a wire to change its color, remove it
  or route it through a spare clip. **Checks** lists nets and warnings.
  **Simulate** runs breadboard tests and programs on [13 controller profiles](CIRCUITS.md#catalog-coverage).
  Try **Blink an LED** and move the LED away from the resistor's strip, then
  undo the move. Placement assumes suitable headers and approximate outlines.
  The editor cannot establish mechanical fit or electrical safety.

Changes save automatically in the [local file workspace](#local-file-workspace)
under `/user_models/` and `/user_circuits/`. These files stay in the
current browser profile and storage origin. A bookmark opens a design only
where its file exists. If another tab changes the file, use **Save a copy**
to preserve your version. Back up these folders before clearing browser data.
The JSON download buttons export the model or circuit definition. To retain
the canvas layout and original template information, back up the workspace files.

The gallery and circuit editor templates live in `tools/workspace/`.
Regenerate both pages with `python3 tools/generate_pages.py`. Keep personal
files out of the public catalogs and sitemap. Run `node tools/check_designs.cjs`
for catalog, clone and connectivity checks. Add `--browser` with Chrome
and `playwright-core` installed to exercise offline editing and storage in
an isolated profile. See [Circuit editing](CIRCUITS.md#personal-circuit-editing)
for the document format.

### Try the breadboard simulator

Open [My Designs → Circuits](docs/user_circuits.html). In **Try a simulation…**
choose **Blink an LED**, then **Create copy**. Open **Simulate** and **Run**.
The Nano drives D9 high and low once a second. Watch the LED on the canvas
and click C5 to measure its voltage. Select the resistor in **Parts** and
change its value from 1,000 to 2,000 Ω. Run again and compare the estimated
current. Breaking the D9 lead in the test leaves the saved wiring intact.

Choose **Light an 8×8 matrix** or **Chain two matrices** to watch the
MAX7219 setup sequence in slow motion. Both versions use the controller's
data, clock and load signals. Check the broken clock option and run again.

To try your own circuit, start with **Add a circuit** and a blank breadboard.
Switch to **Simulate** and run. The virtual test lead starts on A1 with
the return on A6. Click E1, then F1. Only E1 shares the driven clip.
Change the lead to **Low** or **Release** to see a grounded or floating input.
Choose other holes in the two selectors to move the leads. Use **Connections**
to wire the board. In **Parts**, choose **Supporting parts** to add LEDs
and resistors. Set each resistance before running. A DC source with an
explicit voltage replaces the virtual leads.

**Stop** and **Save run** keep one recording per circuit in the browser.
Reopen the design and choose **Replay saved run** to repeat the inputs.
Changing the circuit or program invalidates replay until the matching
revision is restored. No simulation starts automatically.

### Try the power monitor

1. Open [My Designs → Circuits](docs/user_circuits.html), choose **Try a simulation…**
   → **Pico 2 · RGB power budget** and select **Create copy**. Press **Run**.
2. Watch **Power** for at least 2.1 seconds of simulation time. The program
   brightens 64 pixels in five steps. The estimated panel draw rises from
   64 to 301 mA and crosses the example's 200 mA budget. Choose **Controller USB**
   to see the Pico's separate feed. The graph combines power in watts.
3. **Stop** and choose the panel feed. In **Supply and load settings**, try a
   different current budget or enter measured idle and full-white currents
   **per pixel**. Tick **Measured reference currents** only for your own
   measurements. **Apply settings** saves these inputs with your circuit.
   Run again to compare the peak, energy and time over budget.
4. Save and replay a run, or edit the generated program in Code Studio.
   For a mechanical example open **DUO virtual bench**, select the servo
   supply and compare the current when walking and after release.

All executable examples use the [power monitor](CIRCUITS.md#electrical-power-consumption).
An incomplete feed shows a subtotal. Enter missing loads before estimating
runtime. Supplies stay ideal by default. **These estimates cannot establish
hardware safety.**

### Try supply feedback

1. In [My Designs → Circuits](docs/user_circuits.html), choose **Try a simulation…**
   → **Pan and tilt · supply sag** and **Create copy**. This experiment uses
   a fictional 2 Ω series resistance on the shared 4.8 V servo supply.
2. Open **Power**, select **power** and press **Run**. The Nano commands
   both joints every half second. Compare the voltage dips during reversals
   with the shaft traces. Select **Controller USB** to see the independent
   5 V feed. Stop the run before editing.
3. Under **Supply and load settings**, clear **Enable supply feedback**
   and **Apply settings**. Step through the first 60 ms. Repeat with feedback
   enabled. The commands match, but the shafts move more slowly under load.
4. With feedback enabled, set **Stop below (V)** to **4** and apply. The
   first movement ends the test at 23 ms. **Replay** repeats the stop.
   The 4 V value is a test condition chosen for this example.

You can enable [supply feedback](CIRCUITS.md#electrical-feedback) on any
fully specified feed. A current budget warns. A separate stop threshold
or exhausted capacity ends the whole simulation when feedback is enabled.
Calibration can compare voltage traces and fit series resistance.

### Try the DUO virtual bench

1. Open [My Designs → Circuits](docs/user_circuits.html), select **DUO
   virtual bench** under **Try a simulation…** and choose **Create copy**.
2. Select **Neutral** for gait scale and press **Run**. The unchanged
   [duo.py](docs/models/robot-duo/duo.py) checks the IMU and takes 100
   samples before enabling six PWM channels. Keep the inputs level and
   still. Each channel should show 1,500 µs until the program releases it.
3. Try one cycle at **25%**. When the status shows **Feedback**, move
   **Roll** to 10°. Watch the last IMU sample and the GP8 and GP11 ankle
   pulses. Select any servo to trace its input through the board. Try
   **Pause**, **Step 10 ms** and **Level & still**.
4. Under **Inject a DUO fault**, try **Open IMU SDA** and run again.
   Startup fails before PWM turns on. Try **Missed deadline · 61 ms**
   to see the program release all six active outputs. **Save run** and
   **Replay saved run** preserve test settings and timed sensor changes.

The [virtual bench](CIRCUITS.md#duo-virtual-bench) runs MicroPython offline.
The instrument shows the supplied sensor input. Never rely on a successful
run to establish hardware safety.

### Try complete robot simulation

1. In [My Designs → Circuits](docs/user_circuits.html), choose **Try a
   simulation… → DUO virtual bench** and **Create copy**. In **Simulate**,
   enable **Complete robot simulation** and press **Run**.
2. Leave **Springs** and **Live IMU feedback** selected. The robot starts
   on a stand and is released at 1.25 s. Watch the two foot forces and body
   roll when a 0.18 N push acts at 2.30 s. Compare the body angle with the
   mounted sensor reading. Select **L Roll** or **R Roll** in the trace.
3. Use **Wiring** to see the six live inputs, then **Show robot** to return.
   **Push left** and **Push right** add a short disturbance. Use **Pause**
   and **Step 10 ms** to inspect the response.
4. After the run, use **Download robot trace** to keep a time-aligned JSON
   log. **Save run** keeps one replay in this circuit. For comparison, keep
   the same push, select **Recorded · 1 cycle at 25%** and run again.
   Try a 50 g deck load or reduce **Friction** to 0.08.
5. To see a simulated fall, choose **Live IMU feedback**, **Free-standing**
   and a **2 N** timed push with the other defaults. Observe shutdown and
   the subsequent passive motion. To test a bus failure, select **Open SDA
   at the timed push** under **Inject a DUO fault**.

The [whole-robot model](CIRCUITS.md#complete-duo-robot-simulation) is
exploratory. The masses, floor, supports and servo response still need
hardware calibration. The examples describe virtual experiments only.

### Try the mobile robots

Open [My Designs → Circuits](docs/user_circuits.html), select a robot in
**Try a simulation…**, choose **Create copy** and open **Simulate**.
All six [robot circuits](CIRCUITS.md#mobile-robot-simulation) can now run.
Use **Save run** to repeat an experiment. Stop before changing **Robot
settings**. Changes belong to the personal circuit.

| Example | What to try |
| --- | --- |
| **PIP · Hopping chick** | Press **Run** and watch cam lift, spring energy, flight height and forward travel. Check how much compression remains when the motor stops. Move the target to 100 mm before another run to test the range stop. In Code Studio change `NOD = 12` to `NOD = -12` and compare travel with the original scene. |
| **STRIDE · 8 servos** | Press **Run**, let all four toes settle and send **4**. Watch the load shift between feet. Repeat with **Foot friction** set to zero and compare slip and forward travel. Disable **Enable walking contact** for a supported test. |
| **ESP32-S3 · RAT-01**, **Mini** and **Sprint** | Choose **drive-on** and follow the [steering experiment](#try-an-esp32-s3-simulation). Set the target to 185 mm away and 10 mm high with a wall at 1,350 mm. The beam sees the wall while the chassis hits the low target. Watch **Blocked** and wheel slip. |
| **DUO virtual bench** | Use [the complete DUO simulation](CIRCUITS.md#complete-duo-robot-simulation) to compare supported and free-standing motion with sensor feedback. |

The examples for PIP and the rovers use editable simulation programs.
DUO and STRIDE use their supplied programs. Travel, loads, flight and
stopping behavior are estimates. These virtual experiments cannot validate
a physical build or establish safe operating limits.

### Calibrate and optimize a simulation

Open a copy in [My Designs → Circuits](docs/user_circuits.html). In
**Simulate**, open **Calibration & optimization** below the run controls.
The available settings and outputs depend on the circuit and mechanical mode.

**Compare designs without measurements**

1. Choose the **ESP32-S3** version of **RAT-01 Sprint** with its built-in
   program. Select **drive-on**, press **Run** and **Stop** after about
   half a second. Keep the path clear for this first comparison.
2. Select **Minimize** and **Total energy (mWh)**. Require **At least**
   25 mm of **Forward displacement**. Select **Program · Forward PWM
   (8-bit)** and enter 0, 240 and 4 for **Low**, **High** and **Steps**.
3. Press **Compare designs**. The simulator tests 0, 80, 160 and 240 plus
   the current command. Zero fails the distance requirement. Inspect the
   candidates and use **Apply estimate & replay** to try the selected
   command. **Undo** restores the previous settings.
4. For a second experiment, select **One parameter with uncertainty**.
   Vary **Tire friction** over the range observed on your surfaces. Each
   command has to meet the distance requirement across the sampled range.
   The report ranks the remaining commands by their highest energy use.
   Supply an absolute prediction error in mWh if you have established one
   independently. Overlapping ranges make the result inconclusive.

For example, at 500 ms with the default Sprint setup, PWM 80 used about
0.1515 mWh and covered 38.6 mm. The original PWM 165 used about 0.2128 mWh
and covered 78.3 mm. Both reached 25 mm. The result changes if the task
also requires more distance in the same time. These are simulated values.

**Fit a physical measurement**

1. In **Pan and tilt · two SG90s**, run the same program and timed inputs
   as your physical test. Stop after the last observation. Choose **Fit
   to measurements → Add a physical trial**.
2. Select **pan · shaft angle (°)**. Record the supply you observed, its
   measured voltage, load, instrument and trial ID. Set an absolute
   tolerance in degrees from repeat measurements before fitting. Paste
   one pair per line with elapsed whole milliseconds from program start,
   a comma and the observed angle. An optional first line is `ms,value`.
3. Save a trial for **Fitting**. Reserve a separately recorded trial for
   **Independent check**. Use its own run and conditions. Check trials
   take no part in selecting the estimate.
4. Choose **pan · Neutral (µs)** and a plausible range for the servo.
   Press **Fit measurements**. Review the chart, individual errors and
   independent checks. Several passing settings mean you may need another
   measurement to distinguish them. Repeat under a different load before
   relying on a prediction.

Trials and the latest report stay in this browser with the personal
circuit. Only **Apply estimate** changes simulator settings. It leaves
parts, assigned source files and hardware untouched. See the
[method and limits](CIRCUITS.md#physical-calibration-and-optimization)
for the scoring rules and a synthetic regression example.

### Try mechanical simulation

1. In a **DUO virtual bench** copy, open **Simulate** and enable
   **Mechanical simulation · one leg**. Choose the left or right leg and set gait
   scale to **50%**. The hip is fixed. Keep the IMU level and press **Run**.
2. After calibration, watch **Target** and **Angle** for the three joints.
   Choose **Roll** in the trace and compare foot lift and floor force.
   **Wiring** returns to the live circuit. **Show leg** restores the view.
   In 3D you can drag, zoom and **Explode** the mechanism while it runs.
3. Use **Save run** before changing a setting. Compare 25 g with 100 g of
   ankle load, then switch off **Floor** and repeat. Watch what happens
   during the 600 ms after the controller releases the servos.
   **Replay saved run** restores the saved test conditions.
4. Open **Load, servos & moving parts** to enter a weighed group mass,
   set gravity and friction, or adjust servo response. These values apply to
   this test. They leave the source assembly and hardware catalog unchanged.

The [leg model](CIRCUITS.md#duo-mechanical-simulation) starts with
estimates. It cannot yet predict real travel, loads or balance. In this
fixed-hip test the IMU uses manual inputs. The [measurement checklist](concepts/circuits/simulation-roadmap.md#measurements-to-collect-starting-now)
describes the data needed to check the estimates.

### Run a circuit with a mechanical model

1. In [My Designs → Circuits](docs/user_circuits.html), open **Try a simulation…**
   and select **Sweep an SG90**, **Pico 2 · Sweep an SG90**, **Pan and tilt ·
   two SG90s** or **Twin gripper · two SG90s**. Choose **Create copy**.
   The last two include a mechanical model and its joint definitions.
2. Select **Run** or **Step 10 ms**. Select a servo to compare its pulse,
   target angle, simulated shaft angle and torque. The first step can show
   a pulse before the motor starts. Drag the model to rotate it. **Explode** and
   **Assemble** change only the preview.
3. Open **Controller program** and choose **Copy generated program** to
   save an editable file in the browser workspace. In `docs/ide.html`,
   select the same circuit and open its program. For the Nano example,
   replace `1250 + 500 * high` with `1250 + 250 * high` and run the draft.
   The upper pulse changes from 1750 to 1500 µs. Save to use the edit
   in My Circuits.
4. For your own design, add a supported controller and devices, then
   connect their signals and supplies. **Simulate** uses the actual
   breadboard connections. The generated program follows rewiring.
   A saved program keeps the pins and addresses you wrote.
5. In **Components & mechanical model**, choose a catalog or personal
   assembly and press **Load model**. Check any ambiguous assignments.
   The circuit stores the model snapshot, assignments and joint edits.

### Simulate a personal robot

1. Open [My Designs → Models](docs/user_models.html). Save an assembly and
   select **Simulate** on its card. For a first test, copy **Pan and tilt**
   or **DUO**. Choose the suggested wiring where available, select **My
   circuits** to copy existing wiring and a compatible assigned program,
   or start with an empty breadboard. This creates a separate project in
   [My Designs → Circuits](docs/user_circuits.html).
2. In **Simulate**, expand **Robot**. Review the measured, estimated and
   missing masses, neutral center of mass and inertia. Check **Assigned
   devices**. Match circuit motors and sensors to individual bodies. Selecting
   an occupied body swaps the assignments. Unassigned motors cannot drive a
   joint. Resolve wiring warnings before testing.
3. In **Joint editor** select a body on the drawing or by name. Use **Fixed**
   to attach a payload to a moving parent. For **Rotational** or **Linear**,
   choose the parent, actuator, axis and signed travel per 90° of shaft rotation.
   For a hinge, click in two views to set all three pivot coordinates.
   Enter both optional stops around zero, then scrub **Preview displacement**.
   Add a body weight in grams with its provenance. **Apply joint and mass**
   saves the edit to the circuit. **Reset draft** discards the preview.
4. Choose a supported program and press **Run**. For a new motorized chassis
   set the left and right drives and wheel geometry in the drivetrain controls.
   Arbitrary assemblies support joint trees and differential drives. Floor
   contact for walking and hopping uses the supported robot geometries.
   DUO rebuilds its masses and sensor mounts from the model while retaining
   the original four-bar leg geometry. Attach extra loads with fixed parents.
5. Use **Edit in My Models** to change placements or add parts. With **Follow
   saved model edits** enabled, return to the circuit to refresh the snapshot.
   Otherwise use **Update model**. Compatible joints, bindings and individual
   mass overrides survive a refresh. Review pivots after rotating a motor.
   A deleted source leaves the saved snapshot usable. Disable following to
   keep a particular revision for comparison.

Simulation results are estimates. Check the missing masses and verify
hardware and clearance independently before building.

### Compare servo loads

1. Run **Sweep an SG90** and watch the dashed target and solid shaft traces.
   Stop the simulation. Under **Servo settings & load**, enter a tip mass
   of 50 g on a 30 mm arm and choose **Apply to servo**. Run again and
   compare the rise time, overshoot, holding torque and tracking error.
2. Try **Torque loss** or **Extra play** to explore wear. The settings apply
   to one servo. **Use defaults** clears its adjustments. Changes are saved
   with the personal circuit and are visible when you open it in the IDE.
3. In **Pan and tilt**, change the camera mass. Both axes carry the camera.
   In **Twin gripper**, adjust one drive and compare the mirrored jaws.
   Check the mass subtotal for omitted loads. The tip mass is an additional
   test load, so leave it at zero if the model already includes the payload.

The [servo model](CIRCUITS.md#servo-dynamics) uses estimates at a fixed
4.8 V. It does not predict jaw contact, gear life, heat or electrical
safety. DUO, STRIDE and PIP use robot-specific floor models.

### Try displays and communication devices

Open [My Designs → Circuits](docs/user_circuits.html), choose **Try a simulation…**
and select **Pico 2 · Light meter with LCD**. Choose **Create copy** and **Run**.

1. Move **Illuminance** from 500 to 4500 lx. The program reads a BH1750 and
   updates the second line of the Grove LCD. Inspect it on the board or in
   the simulator panel. Open **I²C transactions** to compare reads at `0x23`
   with writes at `0x3E`.
2. Stop and save the run. Replay it to reproduce the change. To edit the
   program choose **Controller program → Copy generated program**, open the
   assigned file in Code Studio and replace `DECK2000` with your own text.
3. Try another example on any of the 13 controllers in the menu.
   The same instruments work in Code Studio.

| Example | What to try |
| --- | --- |
| RGB panel 8×8 | Change `16, 0, 0` to `0, 60, 2` and follow the moving pixel. The preview brightens dim colors. |
| ST7789 color bars | Change a color and compare the RGB565 image with the program. |
| Four-digit clock | Watch the colon blink between the two pairs of digits. |
| L76K satellite fix | Change the coordinates or clear **Position fix**. Press **Apply position** and wait for the next GGA sentence in the serial monitor. |
| 433 MHz transmitter and receiver | Run each separately. Edit `0xD2A5` in the transmitter. Enter the decoded word on the receiver and press **Send test burst**. Compare the receiver program's output with the injected word. |
| Stereo player commands | After 3.3 virtual seconds check the volume, requested track and command bytes. The monitor is silent. |

The [device models and supported APIs](CIRCUITS.md#displays-and-communication-devices)
cover 120 wiring examples and eight light meters. The radio uses a virtual
test peer. It sends nothing over the air. Simulation cannot verify the
safety of a physical circuit.

### Try the component tests

Open [My Designs → Circuits](docs/user_circuits.html). Filter **All simulation examples**
by board or test, select **Try a simulation…** and create a personal copy. Choose **Run** or **Step** in the simulator.

- **Raspberry Pi 4B · ADS1115 16-bit ADC** reads the two-resistor divider.
  Compare **Device readings** with the serial output. The first conversion
  takes about 8 virtual milliseconds and should read 1.65 V.
- **Raspberry Pi 4B · SG90 Micro Servo Motor · PCA9685** drives two
  servos in opposite directions. Select a shaft to inspect its pulse width.
- Under **Raspberry Pi 4B · Connection tests**, choose the 5″ Touch Display 2.
  Click the color bars or use the arrow keys to move the touch marker.
  Stop and replay to check the same input at the same virtual time.
- Under **Nano V3 · Connection tests**, choose the LM2596. Compare the
  output meter state with the controller supply path in the run state.
  These tests use nominal values and cannot verify real equipment.

See [catalog coverage](CIRCUITS.md#catalog-coverage) for the model limits.
Run `node tools/check_coverage.cjs --full` after changing device support
to exercise every catalog state in the offline worker.

### Try serial control on a D1 Mini

1. Open [My Designs → Circuits](docs/user_circuits.html), choose **Try a simulation…**
   → **D1 Mini · serial servo control**, select **Create copy** and press **Run**.
2. In **Serial monitor**, send `L`, `C` and `R` one at a time. Compare the
   commanded widths of 1250, 1500 and 1750 µs with the simulated shaft angle.
   Stop, save and replay the run to repeat the commands at the same times.
3. Choose **Controller program → Copy generated program**. In Code Studio,
   open the assigned `.ino`, change `write(135)` to `write(120)` and run the
   draft. Send `R` again. The reported width should be about 1667 µs.
4. For a sensor test, choose **NodeMCU LoLin V3 · BMP180 weather**.
   Change temperature or air pressure and compare the serial readings
   with the selected conditions and the I²C transactions. In Code Studio,
   choose the same example under **New · NodeMCU LoLin V3** and select
   **Create with guide sketch** to try its original Arduino program.

[Four ESP8266 and ESP8285 profiles](CIRCUITS.md#esp8266-and-esp8285-controllers)
each run 63 programmable wiring examples. The bare ESP-12E profile checks its
external supply, startup resistors, bypass capacitors and serial adapter.
The controller's own current stays unknown until you supply a value under
**Supply and load settings**. The simulator runs a subset of Arduino calls
offline and never contacts physical hardware.

### Try an ESP32-S3 simulation

In [My Designs → Circuits](docs/user_circuits.html), open **Try a simulation…**
and select **ESP32-S3 · RAT-01 with twin LiDAR**. Choose **Create copy**.

1. Press **Run** in **drive-off**. The serial monitor shows the ultrasonic
   range and the front and rear laser readings. The external OLED draws a
   bar for the echo distance. The motor rail stays disconnected.
2. Stop, choose **drive-on** in the circuit state selector and run again.
   Steer with **Left** and **Right**. Move the target into the beam to
   test braking. Compare the Mini's four wheels with the Sprint's two.
3. Choose **Controller program → Copy generated program**. In Code Studio
   select this circuit's **drive-on** state and open its assigned `.ino`.
   Change the echo threshold from `1450` to `7000` µs. With the original
   target position the rover should now brake before moving. Both switch
   states share the same program file.

For a smaller test, choose **ESP32-S3-DevKitC-1 · OLED bar** or
**Heltec V4.2 · OLED bar**. Inspect the GPIO numbers in **Simulation
support** and compare the two `Wire.begin` calls. Each board has 63 programmable wiring
examples. The [ESP32-S3 adapter](CIRCUITS.md#esp32-s3-controllers) runs
an Arduino API subset offline. Generated sketches are simulation exercises.
They omit physical startup, protection and calibration requirements.

### Try the DC motor and drivetrain simulations

Open [My Designs → Circuits](docs/user_circuits.html), choose an example
under **Try a simulation…**, select **Create copy** and press **Run**.

- **Nano V3 · Sprint two-wheel stop** drives toward the yellow target.
  Try **Left**, **Straight**, **Right** and **Brake**. These buttons send
  characters to the sketch. Its ultrasonic check takes priority. Move the
  target into the beam or out of sight and compare the last echo with
  the braking command and the remaining travel.
- **Pico 2 · Mini four-wheel stop** and **Pico 2 · RAT-01 two-wheel stop**
  use the same test with MicroPython. Compare wheel speeds and stopping
  distances. Try reducing **Live tire friction**, lifting the wheels or
  jamming one shaft. Watch the 3D wheels, the path in **Environment** and
  the slip reading. **Explode** is reversible.
- **N20 encoder** runs a forward, coast, reverse and brake sequence.
  Compare the count in the serial monitor with the simulated encoder
  edges. In **N20 lead screw**, compare shaft turns with linear travel.
  Choose a motor pair to try steering with unequal duty cycles.

Select a motor to inspect speed, torque and estimated winding current.
Stop before editing **Motor & wheel settings**. To build a drivetrain from
individual motors, assign at least one wheel on each side and apply each
assignment. The circuit stores the settings. **Save run** also records
live inputs for replay. Use **Controller program** or Code Studio to edit
the sketch or Python source.

The Nano and Pico experiments use simplified circuits with RAT-01 geometry.
The [ESP32-S3 examples](#try-an-esp32-s3-simulation) use the original
assembly circuits. The [drivetrain model](CIRCUITS.md#dc-motors-and-drivetrains)
uses estimates and defaults to ideal motor supplies. Its results cannot establish safe
currents, stopping distances or hardware settings.

### Try the sensor simulations

In [My Designs → Circuits](docs/user_circuits.html), choose an example in
**Try a simulation…**, select **Create copy** and open **Simulate**.
Press **Run** and use **Environment** to change what the program senses.

- **Pico 2 · Distance-controlled servo** starts with a target at 500 mm.
  Drag the yellow target toward the sensor or move **Target distance** to
  160 mm. The program commands the SG90 to turn when the VL53L0X reads
  less than 300 mm. Move the target off the beam to return to center.
- **Nano V3 · Sweep an ultrasonic sensor** turns the HC-SR04 with an SG90.
  Compare **Aim** with the last echo. The shaft continues to turn between
  measurements. Set **Back wall** to zero and move the target aside to
  see the sketch time out.
- **DUO · Obstacle stop** runs a separate MicroPython example. After
  calibration, move the target close to the robot. Look for the measured
  distance and six released PWM outputs in the log. Removing the target
  also ends this program. The original **DUO virtual bench** keeps its gait.
- **Pico 2 · Warm target motion** uses the PIR input. Enable **Warm target**
  and adjust **Sideways sweep** to move it in and out of view.

The menu also has individual examples across the 13 boards for light, air
temperature and pressure, magnetic field, shaft angle, rain, sound and
vibration. Open **Controller program** to inspect the code. Edit the
starting conditions while idle. **Save run** preserves timed changes for
replay. After stopping, **Use as starting scene** makes the final settings
the starting point for the next run.

These [sensor models](CIRCUITS.md#sensors-and-environment) are simplified
experiments. No example establishes a safe stopping distance.

### Build a physical world

1. In [My Designs → Circuits](docs/user_circuits.html), create an **ESP32-S3
   · RAT-01 Sprint** simulation and select **drive-on**. Open **Simulate →
   Environment → Physical world**. Choose **Ramp crossing**, then **Run**.
   Watch the chassis rise, the sensor beam tilt and the robot approach the
   block. The starter can brake before physical contact.
2. **Stop** and **Reset** the run, then try **Split grip**. One side starts
   on a blue low-grip patch. Compare heading and slip under the same program.
   **Obstacle course** places angled blocks. **Small steps** is intended
   for STRIDE. Use **Clear floor** to build a course from scratch.
3. Add a block, ramp or grip zone. Drag its number on the map or select it
   by name and set its center, dimensions, rotation and grip. X points right
   and positive forward is −Y. A ramp has two slopes with a ridge midway
   along its depth. Grip scales the tire or foot friction setting. Gravity
   is in m/s². DUO uses gravity from its mechanical settings.
4. To try the effect of a sensor alone, choose **Pico 2 · Distance-controlled
   servo**. Add a block 300 mm forward, 200 mm deep and 180 mm high. The
   front face is 200 mm away. Run and watch the servo. Lower the block to
   5 mm and run again to let the beam pass over it.
5. The circuit saves the layout. **Copy from My Circuits…** copies a saved
   world and its environment values independently of the source robot.
   Geometry stays fixed during a run. Move the yellow target live and use
   **Save run** to repeat the timed inputs. Selecting a layout replaces the
   objects and clears the target and wall. **Undo** restores the last edit.

The [physical world](CIRCUITS.md#physical-world) uses simplified contact
shapes. Rovers, complete DUO, STRIDE and PIP interact with different parts
of the scene. Fixed arms can aim sensors at objects. They do not collide
with or pick them up.

### Try the controller and device simulations

In [My Designs → Circuits](docs/user_circuits.html), select an example in
**Try a simulation…**, choose **Create copy** and press **Run**.

- **STRIDE · 8 servos** runs the robot's [Nano sketch](docs/models/robot-stride/Stride/Stride.ino).
  Send **1** for a small cycle, **4** for four cycles or **x** to center.
  Select a servo to see its input, pulse interval and range. The default
  trace compares Nano D9 with the rear-right knee. Check **Disconnect a
  servo input** and run again. The selected input stays open while the
  others continue receiving pulses. New copies include eight moving
  joints and four ground contacts. For an older copy, load the STRIDE
  model from **Components & mechanical model** if needed, then enable
  **Enable walking contact** under **Robot settings**.
- **GY-521 gyroscope** runs the [Nano wiring example](docs/wiring/arduino-nano-v3-to-mpu6050-gyroscope-i2c.html).
  Move the X, Y and Z sliders and compare the I²C read with the signed
  rates in the serial monitor. **Still** returns all inputs to zero.
  Try an open SDA or SCL line or set AD0 high in the fault selector.
  Run again and look for the negative acknowledgement and the sketch's
  `Check GY-521 at 0x68` message.

**Simulation support** lists the selected program, runtime, device models
and wiring status. Both examples run precompiled WebAssembly offline with
modeled Arduino calls. Timing has not been validated against hardware.
Faults affect only the test. Stop and save a run to replay the same inputs.

### Try the motion simulation

1. Open [My Designs → Circuits](docs/user_circuits.html), choose **Try motion
   sensor** and **Create copy**. This saves an editable circuit in this browser.
2. In **Simulate**, choose **Run** and wait for `Ready`. Choose **Trigger
   motion**. OUT and D9 go high together and the sketch prints `Motion`.
   Extending the pulse keeps the signal high without another rising edge.
3. Use **Pause** and **Step 10 ms** to inspect the traces. **Stop** ends the
   run and **Replay** repeats its inputs. **Reset** clears the run.
4. Check **Simulate a broken OUT lead**, run and trigger again. OUT goes high
   while D9 floats. The sketch is suspended. Clear the checkbox to restore
   the original path. This fault never changes the saved circuit.
5. To test a real edit, select the OUT wire in **Connections**, choose
   **Route via breadboard**, then rerun the sketch. Jumpers on the same
   five-hole clip preserve the signal. Wiring changes save automatically.

### Edit and run a controller program

1. Open `docs/ide.html` directly. Choose **New · Blink an LED** under
   **Circuit** and click **Create copy**. This creates a personal Nano V3
   circuit, assigns a private `Blink.ino` and opens the sketch beside its bench.
2. Click **Run simulation**. The D9 LED changes state once per second.
   Replace **both** `delay(1000)` calls with `delay(200)`. **Verify** checks the
   active tab and points to errors. **Compile** prepares the simulation.
   **Run simulation** builds as needed and starts again from time zero.
   Now the LED changes state every 200 ms, five times as often.
3. Add `Serial.begin(115200);` to `setup()` and `Serial.println(millis());`
   after the HIGH write. Inspect the serial
   monitor, the LED current and the signal traces. Use **Pause**, **Step**
   and **Stop** in the bench. Editing or switching tabs clears the run.
4. Runs in Code Studio use the open tab, including unsaved edits. Use
   **Save** for an already assigned file or **Save and assign** to associate
   a different file with the selected circuit. In **My Designs → Circuits**
   open the same design and choose **Simulate → Controller program**.
   **Run** reads the saved file. **Refresh files** reloads assignments.
   Choose **Bundled program** to return to the original example.
5. For an existing supported circuit, select it under **My circuits** in
   Code Studio. **Open program** opens its assigned source. **Copy program**
   makes an editable copy if it still uses the bundled example.
   For DUO, choose **New · DUO virtual bench** and edit `duo.py`.
   Use **Live IMU feedback** for the complete robot.

The [offline compiler and runtime](CIRCUITS.md#editable-controller-programs)
support the bundled examples and composed circuits using the Nano V3,
Pico 2, ESP32-S3, ESP8266, ESP8285 and five Raspberry Pi computers.
The Pi profiles use a virtual MicroPython board with BCM pin numbers.
Arduino edits use a single-file C++
subset and produce simulation bytecode. Full Arduino C++, arbitrary libraries,
board uploads and firmware export are outside this workflow. Pico 2 uses the
bundled MicroPython interpreter with a restricted set of peripherals.
Simulation results cannot establish hardware safety.

### Local file workspace

Open `docs/explorer.html` or `docs/ide.html` directly. Both are unlinked,
noindex tools. They share the `deck2000.vfs` IndexedDB database when opened
in the same browser profile and storage origin. Browsers can restrict or
isolate local file storage. A hosted copy and a local copy have separate
storage. Clearing site data or ending a private browsing session can erase
your files. Download a ZIP of the root folder to keep a backup.

Explorer creates, previews, edits, moves and downloads files. Upload files
stores a ZIP as a file. Extract ZIP expands it into a new folder. Code Studio
opens multiple tabs and saves with Ctrl+S or Command+S. It restores drafts
separately from saved content. Use Save a copy if another editor has changed
the original. Both editors use UTF-8 text or hexadecimal bytes. Arduino
sketches use C++ highlighting. Code Studio also supports the
[controller workflow](#edit-and-run-a-controller-program) above.

For a new consumer, load `lib/workspace/vfs.js` as a classic script with
`data-vfs-workspace` and await `window.vfsReady`. Keep file paths absolute.
Non-path keys hold UI state and stay out of listings and exports. For example,
the following creates a file once and protects a later edit from stale writes.

```js
const storage = await window.vfsReady;
await storage.mkdir("/Blink/");
const path = "/Blink/Blink.ino";
await storage.fileSystem.write(path, "void setup() {}\n", { exclusive: true });
const original = await storage.fileSystem.readFile(path);
await storage.fileSystem.write(path, "void setup() {}\nvoid loop() {}\n", { expectedFile: original });
```

Edit the content templates in `tools/workspace/explorer.html` and
`tools/workspace/ide.html`, then regenerate with `python3 tools/generate_pages.py`.
The generator supplies the shared Deck2000 header, theme controls and
`lib/library.css`. Both tools use `lib/workspace/workspace.css` for their split
panes and `lib/workspace/vfs-editor.css` for editor and preview colors.
Keep both tools out of navigation, the catalog and the sitemap.
Run `node tools/check_workspace.cjs --logic`
for the standalone helper checks and `node tools/check_workspace.cjs` with
Chrome and `playwright-core` for the offline browser workflow. See
`docs/lib/workspace/NOTICE.txt` for sources and licenses.

### Pinouts

Open [Pinouts](docs/pinouts.html) from Electronics or select **Pinout** on
a supported card. Select a contact on the drawing, search or highlight a bus.

| Board | Try it |
| --- | --- |
| [Raspberry Pi 2 Model B](docs/pinouts/raspberry-pi-2-model-b.html#pin-8) | Locate UART transmit on GPIO14. |
| [Raspberry Pi 3 Model B](docs/pinouts/raspberry-pi-3-model-b.html#pcm) | Highlight PCM clock, frame sync and data. |
| [Raspberry Pi 4 Model B](docs/pinouts/raspberry-pi-4-model-b.html#pin-12) | Compare physical pin 12 with BCM GPIO18. |
| [Raspberry Pi 5](docs/pinouts/raspberry-pi-5.html#pwm) | Compare the six RP1 PWM routes and their four channels. |
| [Raspberry Pi Zero 2 W](docs/pinouts/raspberry-pi-zero-2-w.html#pin-1) | Find the square pad at the microSD end of the board. |
| [Raspberry Pi Pico 2](docs/pinouts/raspberry-pi-pico-2-rp2350.html#debug) | Find the SWD pads and identify the underside test points by ID. |
| [Arduino Nano V3](docs/pinouts/arduino-a000005-nano-v3-atmega328p.html#pin-icsp-1) | Locate ICSP pin 1 and compare its signal with D12. |
| [ESP32-S3-DevKitC-1 v1.1](docs/pinouts/espressif-esp32-s3-devkitc-1.html#pin-j3-10) | Find the RGB LED on J3.10 or highlight ADC inputs. |
| [Heltec WiFi LoRa 32 V4.2](docs/pinouts/heltec-wifi-lora-32-v4-esp32-s3-oled.html#i2c) | Compare the external I²C pair with the OLED signals. |
| [NodeMCU LoLin V3](docs/pinouts/nodemcu-lolin-v3-esp8266.html#pin-l3) | Check VU and VIN on the wide LoLin board. |
| [D1 Mini ESP8266 USB-C](docs/pinouts/d1-mini-c-esp8266-usb-c.html#pin-r3) | Match D1 to GPIO5. |
| [D1 Mini Lite ESP8285](docs/pinouts/d1mini-lite-esp8285.html#pin-r6) | Check the boot level and LED function on D4. |
| [Ai-Thinker ESP-12E](docs/pinouts/ai-thinker-esp-12e-esp8266-wifi-module.html#reserved) | Highlight the six flash pads on the short edge. |
| [Adafruit 815 PCA9685](docs/pinouts/adafruit-815-pca9685-16-channel-servo-driver.html#channel-7) | Choose a channel to highlight PWM, V+ and ground together. |
| [Joy-IT SEN-US01 HC-SR04](docs/pinouts/joy-it-sen-us01-hc-sr04-ultrasonic-distance-sensor.html#pin-3) | Check TRIG and ECHO direction and compare supported interface modes. |

Use arrow keys between header contacts and Enter or Space to select.
On a phone, switch between the board and header. Share a selection with
`#pin-12` or `#i2c`. The reference tables and downloadable SVGs work
offline without JavaScript.

For boards with multiple headers or terminals, select a connector to
highlight its contacts, for example the
[Grove piezo film socket](docs/pinouts/seeed-studio-101020031-grove-piezo-vibration-sensor.html#bank-2).
The five Raspberry Pi computers also have camera pinouts. The
[Pi 5 fan connector](docs/pinouts/raspberry-pi-5.html#socket-fan),
[debug UART](docs/pinouts/raspberry-pi-5.html#socket-debug) and
[INA219 STEMMA QT sockets](docs/pinouts/adafruit-904-ina219-current-sensor.html#socket-qt0)
have separate diagrams. Select a contact in a diagram to jump to its
table entry. Pin numbers start over on each socket.

The [pinout library](docs/pinouts.html) covers all 44 entries in groups A–C.
For example, compare the
[MAX7219 chain output](docs/pinouts/max7219-8x8-led-matrix.html#pin-8),
[ADS1115 address choices](docs/pinouts/ads1115-16-bit-i2c-adc.html#alternates)
and [INA219 shunt terminals](docs/pinouts/adafruit-904-ina219-current-sensor.html#sense).
Check the orientation and numbering guide on each page. For example, the
[Pololu 5133 side connector](docs/pinouts/pololu-5133-n20-gear-motor-with-encoder.html#encoder)
counts from the bottom up, and the
[MP3-TF-16P](docs/pinouts/mp3-tf-16p-uart-audio-player.html#speaker)
counts down the left side and up the right. Match the labels on the PCB.

| Group | Coverage |
| --- | --- |
| A · Controllers and computers | All 13 published above. |
| B · Physical pin data | All 23 published. MAX7219, SSD1306, ST7789, ADS1115, AMS1117, AS5600, BH1750, BMP180, D24V50F5, DRV8833, GY-271, HC-SR04, INA219, L76K, L9110S, LM2596S, GY-521, MT3608, PCA9685, YL-83, TB6612FNG, TP4056 and VL53L0X. |
| C · Illustrated contacts | All 8 published. Grove 16×2 LCD, XY-MK-5V receiver, FS1000A transmitter, Grove piezo sensor, HW-069 TM1637, HW-104 PAM8403, MP3-TF-16P and Pololu 5133 encoder motor. |

### Wiring

Open **Wiring** (`wiring.html`) to search the illustrated guides by board
or device. Combine controller, category and connection filters. The URL
keeps the selection for sharing and reloads. Each card shows the first
drawing, the step count and a Code label when an example is included.

Start with the controller in the first drawing. Dark boxes in a signal path
identify a required intermediate chip and the pins on each side. Check the
pin views and the supply notes below the wires before making connections.
Use **Change controller or circuit** to compare variants, including
[one matrix](docs/wiring/raspberry-pi-2-to-max7219-8x8-led-matrix.html)
and [two chained matrices](docs/wiring/raspberry-pi-2-to-max7219-8x8-led-matrix-two-chained-modules.html).

Before building, read the [electrical review and bench checks](WIRING_REVIEW.md).
The drawings are examples for the identified hardware. Confirm the exact board,
pinout, power limits and protection before connecting it.

On an Electronics tile, hover over the wiring badge or focus it with the
keyboard to preview a diagram. Click the badge to browse compatible
pairings on the overview. In the 3D viewer, **View wiring** opens the
featured guide directly. **All wiring diagrams** opens the same gallery
as the badge. Both ends of a connection link to the same guide.

Link directly to a drawing with a fragment such as
`wiring/raspberry-pi-2-to-max7219-8x8-led-matrix.html#diagram-2`. Drawings, pin tables
and setup steps each have their own numbering, starting at 1. Use
`#pin-table-1`, `#setup-step-1`, `#example-code` or `#troubleshooting` when
the corresponding content is present.

Choosing a controller in Wiring or opening a pairing from a gallery or
controller selector updates future previews in this browser when local
storage is available. If the chosen controller is incompatible, the
preview uses a supported pairing and leaves the preference intact.
Component pages explain unsupported pairings. Assembly instructions
are available separately in `build-guides.html`.

The overview, previews, measurements, downloads and wiring steps work without
JavaScript. Enable JavaScript for the interactive viewer, wire highlighting,
search filters, zoom and editing. The editor pages use `noindex` and stay out of the sitemap.
Fragments are reserved for in-page links, filters and optional viewer settings.

Expand **Explore circuit connections** on a wiring guide or robot build guide
to inspect connected contacts, expected signals, operating states and limitations.
Download the circuit and its component definitions for local use. See
[Circuits in Deck2000](CIRCUITS.md) for the format, data sources and tests.
The [original DUO experiment](concepts/circuits/duo.html) demonstrates how a
jumper change affects both sensors. The inspector does not simulate firmware
or certify electrical safety.

### Prototyping PCB

Find the [prototyping PCBs](docs/parts/prototyping-pcbs.html) in Parts.
Use the colored OBJ for placement and the STL for a plastic fit check.

| Search | Board | Hole grid | Oval pads per end | Mounting centers | Weight |
| --- | --- | --- | --- | --- | --- |
| PCB 2x8 | [20 × 80 mm](docs/parts/prototyping-pcb-20x80x1-6-mm.html) | 6 × 28 | 4 | 16 × 76 mm | Estimated plastic print |
| PCB 3x7 | [30 × 70 mm](docs/parts/prototyping-pcb-30x70x1-6-mm.html) | 10 × 24 | 8 | 26 × 66 mm | 6 g measured for one bare PCB |
| PCB 4x6 | [40 × 60 mm](docs/parts/prototyping-pcb-40x60x1-6-mm.html) | 14 × 20 (provisional) | 12 (provisional) | 36 × 56 mm | 7 g measured for one bare PCB |
| PCB 5x7 | [50 × 70 mm](docs/parts/prototyping-pcb-50x70x1-6-mm.html) | 18 × 24 | 16 | 46 × 66 mm | 10.25 g measured for one bare PCB |

The 20 × 80, 30 × 70 and 50 × 70 mm layouts follow their photos. The photo
supplied for the 40 × 60 mm board also shows 18 columns, spanning 43.18 mm
at 2.54 mm pitch.
The model keeps the specified board size and uses a provisional
[14 × 20 grid](https://www.otronic.nl/en/experiment-prototyping-circuit-board-4x6cm-green)
and [12 pads per end](https://www.addicore.com/products/4-x-6cm-perfboard-double-sided-and-through-hole-plated)
from comparable boards.

All models assume 2.54 mm pitch, 1.6 mm thickness, 1 mm grid holes and four
2 mm mounting holes inset 2 mm from the edges. Verify the layout and dimensions
on your board before designing a mount. The prints have no electrical connections.

To rebuild all OBJ and STL pairs, run `python3 tools/perfboard.py` with NumPy and
manifold3d installed, then `python3 tools/update_parts.py`. Refresh the
simulation geometry and site as described below.

### Component weights

Look for grams and **measured** or **estimated** on library cards, overviews
and 3D views. [Parts](docs/deck2000_parts.html) also offers a
[CSV of print volumes, weights and their sources](docs/parts/masses.csv).
Open an estimated part's overview for the calculation. A label ending in
**together** covers the named set once. A missing hardware weight is unknown.
The [component mass concept](concepts/circuits/component-masses.md) explains
the density calculation and how simulations use the weights.

Add a weighing to [docs/masses.json](docs/masses.json) using a stable part or
component ID. Use `note` for weighing conditions and `combinations` for
weighed sets. Keep samples without a confirmed catalog match in `unmatched`
until the exact variant is identified. Keep computed estimates
out of this input file. Rebuilding recalculates the density, preserves all
measurements and replaces previous estimates. After changing measurements or
print or helper geometry, regenerate the mechanical fixtures and their replay revision
before rebuilding the site.

```sh
node tools/simulation/build_shapes.cjs
node tools/simulation/build_leg.cjs
node tools/simulation/build_duo.cjs
python3 tools/generate_pages.py
python3 tools/generate_pages.py --check
node tools/check_page_navigation.cjs
```

The page checks include [mass validation](tools/check_masses.cjs). Recreate
the nominal [18650 cell](docs/electronics/18650-battery-cell.html) mesh with
`python3 tools/cell_18650.py` only when changing the geometry.

### Updating the published pages

For the M3 hex standoffs, the 8 mm and 20 mm lengths refer to the body
between mounting faces. Both meshes use the same illustrative end geometry.
To rebuild them, run `python3 tools/aluminium_struts.py` followed by
`python3 tools/threaded_hardware.py` with NumPy and manifold3d 4 installed.
The 20 mm version is a generic component without a supplier pack number.

Construction and Electronics share the reference geometry, licenses and
metadata in `docs/components/`. Model files refer to these components by
their `helper` IDs. After editing a component, run `python3 tools/update_models.py`
to validate the assemblies and rebuild the offline catalogs and mesh bundles.

After refreshing the affected offline catalogs, run these commands at the
repository root with Python 3 and Node.js 20 or newer.

```sh
python3 tools/generate_pages.py
python3 tools/generate_pages.py --check
```

For new or changed geometry, use `python3 tools/generate_pages.py --refresh-previews`
in place of the first command. Rendering requires Chrome and Node's
`playwright-core`. To refresh only the individual part and component images,
use `node tools/render_previews.cjs --objects` before generating pages.
For assemblies, `node tools/render_previews.cjs` writes 1200 × 1200 WebP
images to `docs/previews/` and saves the first views in `docs/models/previews.js`.
Page generation copies the camera settings and validation keys into the
page map. Browsers request individual WebPs near the viewport. The full
preview bundle and wiring plans stay out of the grid startup scripts.
The sitemap lists page images and every downloadable diagram in each wiring
guide. The generator checks those links against the published HTML.

### Measuring loading performance

`python3 tools/generate_pages.py --check` reports the grid's external script
count and size, including a gzip estimate. It checks that the first image
has high priority and that later images have dimensions and load lazily.
These sizes exclude HTML, styles, images and on-demand mesh bundles.

`node tools/check_model_grid.cjs` opens the offline site at 390 × 844 with
touch enabled. It reports local paint times in milliseconds, accumulated
layout shifts and long tasks where supported. It checks that scrolling the
default grids leaves geometry and editor scripts unloaded. For live-site
comparisons, record a cold load with mobile CPU and network throttling,
then repeat with a warm cache. Check the first preview, scrolling, filtering
and the first 3D interaction separately.

### Editing the generated site

- Define supported variants, controller choices and procedures in
  `docs/lib/wiring.js`. Maintain physical identities and drawing mappings
  in `tools/circuit_components.cjs`. Define connections in
  `tools/circuit_recipes.cjs` and `tools/circuits.cjs`, and combined robot
  circuits in `tools/robot_circuits.cjs`. The [circuit workflow](CIRCUITS.md)
  generates tables, controller-first drawings, offline bundles and model
  sidecars. Keep the artwork in `docs/lib/wiring-art.js` and the drawing
  projections in `docs/lib/wiring-diagrams.js`. Extend the independent checks
  in `tools/check_electrical.cjs`, `tools/check_wiring.cjs` and
  `tools/check_circuits.cjs`. Run `node tools/check_wiring.cjs --report`
  for the compatibility list and review [bench limits](WIRING_REVIEW.md).

- Edit pin definitions in `tools/pinouts.cjs`, `tools/pinout_controllers.cjs`,
  `tools/pinout_breakouts.cjs`, `tools/pinout_illustrated.cjs`, `tools/pinout_connectors.cjs`
  and `tools/pinout_modules.cjs`, drawings in
  `tools/pinout_art.cjs` and markup in `tools/pinout_pages.cjs`.
  Regenerate with `python3 tools/generate_pages.py` and verify with
  `python3 tools/generate_pages.py --check` and `node tools/check_pinouts.cjs`.
  Keep interactive behavior in `docs/lib/pinout-viewer.js`.

- Edit the shared HTML in `tools/library.html`. The generator writes the home
  page and section grids, entry pages, wiring drawings and guides, the route
  map, sitemap and robots file. Commit the generated files under `docs/`.
- Edit search descriptions in `tools/page_descriptions.cjs` and Schema.org
  JSON-LD in `tools/page_schema.cjs`. Overviews and viewers share the same
  object IDs. For third-party hardware, the physical product and its
  downloadable 3D model have separate IDs. Use only verified makers from
  `tools/electronics_names.cjs` for brands.
- Update the public author details and profile links in `identity` and the
  legal notice in `impressum()` in `tools/generate_pages.cjs`. These supply
  `docs/impressum.html` and the author metadata. The header and Impressum
  share the repository URL in `docs/lib/site-header.js` and the local mark
  in `docs/img/github.svg`.
- `socialFields()` in `tools/generate_pages.cjs` supplies Open Graph and X
  cards for both static pages and library navigation. The site root shares
  the Models card. Wiring cards use the device preview while the guide and
  its JSON-LD retain the original SVG drawings.
- Follow the [public naming rules](AGENTS.md#public-names-and-urls) in
  `tools/page_names.cjs` and `tools/electronics_names.cjs`. Edit the selection
  advice and membership rules for collections in `tools/categories.cjs`.
  Public paths use lowercase words, hyphens and nominal sizes. Keep geometry IDs independent.
  Preview filenames follow the page names. Refresh previews after renaming
  objects, remove obsolete preview files and review the sitemap diff before
  publishing.
- Edit the illustrated guide templates in `tools/guides/`. Their asset links
  are relative to the corresponding `docs/models/<id>/` folder. Generation
  rewrites the links for the published `models/<slug>-build-guide.html` file.
  The generator reads ordered lists and numbered grid cards under their
  headings as procedures. Keep the markup and the step checks in
  `tools/generate_pages.py` in sync when changing these layouts.
- Edit the shared header and menu in `docs/lib/site-header.js` and the
  styling in `docs/lib/library.css`. Running `python3 tools/generate_pages.py`
  also updates the single fallback menu in `docs/lib/menu.html` for visitors
  with JavaScript disabled. A menu design change leaves the page files intact.
- The canonical origin comes from `docs/CNAME`. The check compares generated
  files and crawls local HTML links, images, downloads and structured data.
  Run `node tools/check_page_navigation.cjs` and `node tools/check_model_grid.cjs`
  for Chrome checks using local files and simulated hosted URLs.
