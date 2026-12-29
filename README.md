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

### Navigation in the model workspace

The main menu stays above the model, including while editing. On a
narrow screen, open **Menu** to change sections. The next row shows the
object name and available views. **3D Model** and **Edit Model** open the
same workspace with **Select** or **Move** active. Switch tools in the
toolbar without leaving the model. Press **?** with the canvas focused
for help with the current tool. Use **← Models** or **← My Models** to
return to the gallery. Within a tab the site can restore the filters and
the position of the selected card. Direct links work without a prior visit.

The row below the model name stays in place while you work. **Model**
is for construction and inspection. **Simulate** opens the default test
for this build. **Wiring** opens the breadboard for any model. With a
matching controller you can also go straight to **Program** to edit the code, **Lab**
to attach instruments or **Analysis** to compare signals. Use the arrow
keys to focus a neighboring view and **Enter** to open it.

With **Select** active, drag to orbit and click a component to see its
properties. Open **Assembly** to find a component by name or instance ID.
Shift-click to extend the selection. **Move** enables dragging and rotation
handles. You can also type coordinates in **Properties**. **Parts list**
shows the current quantities and STL downloads. **Details** contains model
information and reference links. RAT builds have **Build** and PIP has
**Motion** in that same position.

Try the [Twin Gripper](docs/models/twin-sg90-servo-robot-gripper-3d.html).
Select `claw-a`, choose **Grip** in the playback bar, then **Play** and
**Reset**. Change its Y position by 1 mm, play again and undo the change.
The fields and JSON export always use the assembled positions.
A construction change stops playback.

Opening a published 3D link leaves local drafts untouched. Choose **Move**
to resume a draft for that build. If the first change from **Select**
discovers a different saved draft, the workspace restores it and asks you
to review the positions before repeating the change.

**Fullscreen** gives the model more space. **Exit fullscreen** or **Esc**
restores both rows without reopening the model. If the component picker or
help is open, close it first. Personal designs finish saving before leaving
through the menu. If saving fails, stay in the editor and use **Save a copy**.

If another tab changes a catalog draft, choose **Save to My Designs** or
**Download model.json** to keep your version. **Reload draft** takes the
stored version and starts a fresh undo history. Use **Retry storage** after
freeing space. An unreadable draft is left in place.

### Drive a model with a controller

Choose **Simulate** on a model card, an overview or in the model workspace.
The **Setup** selector beside the perspectives shows which circuit or
experiment will open. **Simulate**, **Wiring**, **Program**, **Lab** and
**Analysis** use the same choice. The simulation waits for **Run** or **Step**.

- **Automatic** looks for a single compatible saved circuit for the exact
  model and build. If several match, choose one in **Setup**. The temporary
  example stays separate from your saved work.
- In **My Designs → Models**, first use of Automatic on a supported controller
  model creates a personal circuit and its own editable program when there
  is no linked circuit. Reopening the model reuses that project.
- For a catalog model, a new example stays temporary until you enter a
  **Circuit name** and choose **Save to My Circuits**. Your saved project
  opens in the same perspective with execution stopped. To try your local
  assembly edits, open **Edit model** first and choose a named example in
  **Setup**.
- Choose a named experiment such as DUO's **Free-standing walking** to
  try it independently. **Mechanical tests** opens Dynamics.
- Choose **Setup → Open or create circuit…** to search saved circuits
  and templates. **Open** entries belong to this model and build. Choose
  **Copy** to work on independent wiring and a compatible assigned program,
  or start with a template or **Blank breadboard**. Name the new project
  and select **Create and open** to edit it in **Wiring**. **Cancel** or
  Escape closes the list and keeps your current session.

The browser remembers your choice separately for each model and build.
A saved circuit keeps its own assembly snapshot, wiring and simulation
settings. Save program edits in **Program**. Reopening starts idle. It
doesn't resume movement or restore an unsaved program draft.

The playback bar below the model stays in place across **Simulate**,
**Wiring**, **Program**, **Lab** and **Analysis**. With a controller,
**Run** starts the program and becomes **Pause**. **Space** does the same
with the 3D canvas or breadboard focused. **Wiring** opens the breadboard.
Choose **Split** there to see the wiring and the robot together.

- **Step** advances the simulation once. Use the debugger in **Program**
  to step through individual statements or MicroPython sleeps.
- Pause and use the arrows or slider to review up to 200 captured frames.
  **Latest** returns to the current frame so you can **Resume** or **Step**.
- **Stop** ends execution. **Replay** repeats the recorded controller inputs
  when the run has a complete recording. **Reset** clears the run and its
  frames while keeping the wiring and program.

If the build has no matching
controller example, **Simulate** opens **Dynamics**. Set the support, gravity
and load, then choose **Run test**. **Wiring** and **Setup** are available
on these models too.

1. Open [Pan and Tilt](docs/models/sg90-pan-and-tilt-ov5647-camera-mount-3d.html).
   Select `pan` in **Assembly** and choose **Pan and tilt** in **Setup**.
   The Nano V3 controls the displayed build. This trial stays in memory
   until you choose **Save to My Circuits**.
2. Select `tilt` in the tree, the model or the part selector above it.
   The inspector selects `tilt/PWM` and shows the servo readings. Choose
   **Measure on probe A** to open **Lab**, then choose **Oscilloscope**.
3. Use **Program** to edit the sketch, then **Run** and **Pause**.
   Return to **Lab** and move the timeline to compare the servo angle,
   waveform and assembly at the same instant. **Latest** returns to the
   paused frame. The board, program and instruments use one simulation.
4. **Model** stops the controller and restores the assembly, camera and
   construction history. Save the trial first to keep its wiring and program.
   Choose **Wiring** to edit the saved project's board or **Simulate** to
   reopen the simulation. From My Circuits, **Edit model** opens the
   source build with that circuit selected in **Setup**.
5. The revision above the model identifies the snapshot in use. For a
   personal model, use **Settings** to follow saved edits or pin a revision.
   A deleted source leaves the snapshot usable. A replaced source requires
   confirmation before updating. For a catalog build, open its workspace
   and use **Use current model** to apply draft changes to the circuit.

Pan and Tilt, Twin Gripper, PIP, STRIDE, DUO, RAT-01, Mini and Sprint have
suggested circuits. Other models can start with a blank breadboard, a wiring
template or a copy of a saved circuit. Choose **Create and open** to save
that new circuit. Check **Device assignments** before running a custom build.
Changing a motor driver requires matching wiring. The
[model simulation registry](MODEL_WORKSPACE.md#step-73-model-simulation-configurations)
defines which trial each build suggests and which alternatives are compatible.

### Set up and measure a model simulation

Open **Simulate** and use the tabs beside the model. The tabs depend on
the connected circuit and the physical model it supports.

- **Settings** contains the controller and test inputs. On DUO, choose the
  gait and drive source here. **Power** and **Electrical** open the
  corresponding analysis panels when available.
- **Environment** shows the scene and sensor inputs. With the complete DUO
  robot stopped, switch **Walking surface** from **Low ridges** to **Flat
  floor** and run the same program again. Use **Undo** to restore the ridges.
- **Mechanics** lets you change the support, gravity and load on models
  such as Pan and Tilt. These settings belong to the circuit. They leave
  the model geometry unchanged.

Stop before changing the starting setup. Applying a change clears the run.
**Undo** and **Redo** restore settings. Live inputs affect the current run.
When reviewing a recorded frame, choose **Latest** to return to live inputs.
Use **Save to My Circuits** to keep a trial's setup, wiring and program.

**Lab** keeps the probes and instrument selection as you switch perspectives.
Choose a probe to reveal the board and pick another contact. **Analysis**
opens plots, power estimates and other supported tools. Click a numerical
reading in **Inspect** to plot that signal. Both views follow the playback
bar. If the model has a linked circuit, opening **Lab** or **Analysis** from
**Model** returns to that project. Saved circuits can also offer
**Measurements** in **Lab** and **Runs** in **Analysis**.

### Edit a model's breadboard

Open **Wiring** in the model workspace. With a simulation open, you are
editing its circuit. If you came from a saved circuit or just saved one,
**Wiring** reopens that project and autosaves circuit edits. Otherwise it
uses the same setup rules as **Simulate**. If no wiring matches your build,
the empty board stays in memory until you choose **Save to My Circuits**.

Use **+ Add electronics** to place parts. Choose **Wire** and pick two
contacts, or use **Wires** to choose named pins. With **Select** active,
drag a wire end to a different hole. **Inspect** shows connection problems.
Changing an electrical connection clears the current run. Check the wiring
and press **Run** again. Once a supported controller is connected,
**Program** lets you edit its code.

Switch between **Wiring**, **Simulate** and **Program** to keep the same
board, undo history and program draft. **Model** ends the circuit session.
Use **Setup** to choose a different saved circuit or a template.

### Edit and debug a model's program

Choose **Program** in [Pan and Tilt](docs/models/sg90-pan-and-tilt-ov5647-camera-mount-3d.html).
The editor shares the live model and clock with **Simulate**. Use **Serial**
and **Debug** beside the code. On small screens the output and model follow
the editor.

1. Change a servo command. **Verify** checks the source and **Compile simulation**
   prepares it for the virtual controller. **Run** uses the current draft. To start
   debugging after a normal run, stop the run first.
2. Select **Debug** beside **Compile simulation**. Arduino execution pauses at the first
   statement. The highlighted line shows where execution paused. Click an
   executable line number in the editor or enter its number in **Line** and
   choose **Add breakpoint**.
3. Use **Continue**, **Step into**, **Step over** or **Step out**.
   Select a caller in **Call stack** and enter variable names in **Watch names**.
   Use **Current line** to return to the paused statement.
4. Switch to **Serial**, **Wiring** or **Simulate** and back to **Program**.
   The same debug session keeps the breakpoints. Changing the code stops the
   worker and clears its breakpoints. **Debug** starts a fresh session.

For MicroPython, including DUO's Pico 2, **Next sleep** advances to the
next virtual sleep request. Source breakpoints and Python locals are
unavailable. Use **Serial** to inspect the program's output.

With an active circuit, **Program** uses its current source. From construction
it uses the same **Setup** selection as **Simulate**. Choose **Save to My
Circuits** to keep an example and its wiring. In a saved project use **Verify and save** for
an assigned file or **Save and assign** for a generated draft. **Close**
reveals the file selector. See [controller program editing](#edit-and-run-a-controller-program)
for file handling and recovery.

### Preview motion without a circuit

Open [Pan and tilt](docs/models/sg90-pan-and-tilt-ov5647-camera-mount-3d.html)
and select `camera` in **Assembly**. The camera rides on the cradle, so
the motion bar below the model selects **Sweep · cradle**. Try these controls
on a published model or your own design.

1. Press **Play**, choose a speed and **Pause** halfway through the sweep.
   Drag the time slider in either direction. **Step** advances 1/60 second
   and ◀ goes back one frame. **Replay** restarts the motion. **Space**
   toggles playback when the model canvas has focus.
2. Move the displacement slider or drag the yellow ↔ handle horizontally.
   With the handle focused, use the arrows for 1° or 1 mm, Shift and an
   arrow for tenths, or Home and End for the two extremes.
3. Use **Explode** to inspect the horn. **Assemble** returns to the same
   frame. Select a different sweep to try another joint. **Reset** returns
   the model to its assembled position.
4. Choose **Move** to edit the assembly. Return to **Select** without a
   change to resume the previous frame. Committing a change clears playback.
   Preview positions never enter undo history, saved designs or downloads.

The same controls run **Walk**, **Swing**, **Grip** and PIP's **Hop ×3**
and **Chirp**. Gallery cards retain their quick demonstration buttons. If a copy
loses a required link, the bar explains the problem and offers any remaining
sweeps. On a static assembly, open **Dynamics** to bring up **Run test**.

### Define joints and mass without a circuit

1. Open [Pan and tilt](docs/models/sg90-pan-and-tilt-ov5647-camera-mount-3d.html).
   Select `deck` in **Assembly** and expand **Properties → Joints and mass**.
   The deck rotates around the `pan` servo. Try lower and upper stops of
   −8° and 9°. Select **Apply joint and mass**, then **Save to My Designs**.
2. In your copy, select `camera`. Its fixed parent is `cradle`, so both
   move together. Enter a component mass in grams and choose **Measured**
   or **Estimated**. The preview updates the group mass, known assembly
   mass, neutral center of mass and inertia. Unknown masses are omitted.
   **Use default mass** restores the catalog value or available estimate
   when you apply. **Reset draft** discards the fields you just changed.
3. For a new mechanism, add a motor or servo and the components it moves.
   Select the moving component. Choose **Rotational** or **Linear**, a
   parent, actuator, assembly axis and signed travel per 90° of shaft rotation.
   Enter a hinge pivot in assembled millimeters. The saved pivot follows
   the actuator if it moves or turns. Check the assembly axis after a turn.
   Use **Fixed** to group a component with its parent or **World** for the base.
4. Apply each change before selecting another component. **Undo**, **Redo**,
   **Save a copy** and the model JSON download include these definitions.
   A linked circuit takes its own snapshot. To use an older circuit's joints
   in this model, select **Find linked circuits**, choose the saved circuit
   and press **Adopt joints**. This replaces the model's joints in one undoable
   change and keeps its masses. The circuit stays unchanged.

Applying a rotational or linear joint makes a sweep available immediately.
Joints on one shaft move together and respect their combined stops. With no
stops, the preview uses the demonstration range where available or the
travel for ±90° of shaft rotation. These illustrative ranges do not establish
safe travel, clearance or available torque. Mass properties refer to the
assembled pose. Use a [linked circuit](#simulate-a-personal-robot) to drive
the model from a program.

### Run mechanical tests without a circuit

Open [Pan and tilt](docs/models/sg90-pan-and-tilt-ov5647-camera-mount-3d.html).
In **Assembly**, select `camera`, then open **Mechanical tests**. The tree
and 3D view share the same selection throughout the test.

- **Lift** follows installed fasteners. Try `base` and drag upward. The two
  struts follow. Try `camera` and it lifts alone.
- **Load & twist** compares fastener loads between two parts. Pick A on
  `base` and B on `left`. Select a surface for an exact point or use the
  tree for the part origin. A missing path, such as `camera` to `left`,
  prevents the calculation. Without stiffness data, results are relative.
  The drawing exaggerates small movements.
- **Dynamics** uses the rigid links under **Joints and mass**. Select
  `camera` before opening Dynamics. The camera is a fixed payload on the
  cradle. A joint definition tells the solver what moves together. It
  cannot verify that the physical fasteners will support the load.

Try **Fixed → Drive · cradle** with **30°** peak travel, **500 ms** run
time and zero gravity. Review **Missing masses**. Add any known masses in
Properties or choose **Run with missing masses omitted** for a partial
result. Press **Run test**. Pause at **0.250 s** to see the peak angle.
Compare the pose with a 30° sweep. The report includes the ideal torque
needed at the shaft. Try a short torque about X, then **Run test** again.

**Release · cradle** lets the load determine tilt while the other shafts
stay locked. **Release all shafts** lets all joints respond. A **Drive**
test prescribes one out-and-back motion and leaves the other shafts passive.
Declared stops apply across each shared shaft. Passive travel without
declared stops is unrestricted.

For a second check, choose **Free flight → Hold all joints**, set gravity
to **9.81 m/s²**, and clear the force and torque to zero. At **0.100 s**
the center drops **49.05 mm**. The camera follows it. Read the displacement
below the model and the world velocity in the report. **Step** advances
one recorded sample. The time bar's **Reset** rewinds to the assembled pose.
**Reset test** also restores the default inputs.

#### Edit the model and compare runs

1. Use **Hide tests** to keep playback visible while you inspect the model.
   Change **Part color** with **Apply** or **Default**. Undoing a color
   change keeps the current frame. Transparency is a temporary view setting.
2. Choose **Move** to edit the assembly at rest. Choose **Select** without
   committing an edit, or press **Esc** during a drag, to return to the
   same frame. Playback resumes only if the model was already playing.
3. Move a part or apply a new mass under **Joints and mass**. The old
   result stops. Open **Mechanical tests**, check the target, joint and
   any missing weights, then press **Run test**. Changing the load also
   requires a new run. Undo and redo never start a test automatically.
4. In **Dynamics**, choose a run under **Recent runs** and press **Open run**.
   The original assembly, settings and timeline open read-only, even if a
   part has since been deleted. **Replay** plays the same samples from
   the start without recalculating. **Return to model** restores your edits
   and selection. The last three completed runs stay in memory until you
   close the workspace. Replaying a run creates no saved files or undo steps.

These are ideal rigid-body comparisons. They omit floor contact, collisions,
motor friction and material failure. Use the [circuit workbench](#test-rigid-body-motion)
for controller-driven tests.

### My Designs

The **My Designs** menu opens two personal galleries. Both start empty.
Press `/` to search by name or component. Sort by name or last edit, and use
the final tile to create a design. The simulation examples below the search
row in **My circuits** are independent of your saved designs. Each copy gets
a new file, even if you keep its name.

- **Models** (`user_models.html`) opens personal files in the model workspace.
  Start with a part, a construction item or an electronic component, or
  copy a published model or a saved assembly. In a published model's editor,
  **Save to My Designs** copies the current draft, including edits and the
  selected build variant. Open a personal preview to inspect the assembly
  and parts list. Use **Move** to change it.
  In a RAT-01, Travel, Sprint or Mini 3D view, choose **Build** → **Motor driver**
  → **L9110S** to try the larger board. Mini uses one per axle. The
  [fit checks](docs/models/rat-01-modular-robot-rover-build-guide.html#l9110s)
  cover mechanical placement. The published circuits and programs still
  use the DRV8833. Keep the alternate build disconnected until the motor
  currents, logic levels and harness have been verified.
- **Circuits** (`user_circuits.html`) starts with a blank board, a wiring
  example, a robot circuit or a saved design. The editor tries 30 columns
  first and expands to 63 when the extra sockets let it place more parts.
  Adding a part to a crowded board can expand it in the same undo step.
  Circuits that specify a physical board keep that board.
  Saved layouts reopen unchanged. To fit loose parts in an older design,
  select the board in **Parts** and choose **Fit loose parts**.
  To resize manually, double-click the board surface in **Select**.
  Set **Breadboard size** to **63 columns · 830 sockets** and choose **Apply**.
  Wires and pins keep their socket numbers. To shrink the board, first move
  any connections outside the smaller layout, including those in other states.
  To keep both boards, choose **+ Add electronics** and search for `830`.
  Each board has independent contacts. Connect them with jumpers as needed.
  Search the library or select **Breadboard parts** to see components with insertion
  positions. Adding a part seats it in free sockets when it fits. Drag it or
  enter its first socket in **Parts**. **Clips** reveals the two banks of
  vertical five-hole strips. Choose **Wire** and tap two contacts, or choose
  them by name in **Wires**. A mounted pin uses a free socket on its clip.
  **Current state only** allows reusing a hole occupied exclusively in other
  states. **All states** requires a hole available in every state.
  In **Select**, drag either end of a wire to a free hole or component terminal
  in **My Circuits**, the simulation workbench or Code Studio. Press **Esc** to cancel. A move
  resets the run and leaves the controller program unchanged. If you change
  GPIOs, update the pin number in your sketch too.
  Jumpers stay put when you move or lift a component. External equipment
  connects by leads or cables. Select a wire to change its color, remove it
  or route it through a spare clip. **Inspect** lists nets and warnings.
  Choose **Run** or **Step** above the breadboard. Choose **Lab** for
  instruments and **Controls** for test settings. The clock shows simulated time. If the status is
  **Blocked**, press **Inspect circuit** to trace the problem. The editor
  runs breadboard tests and programs on [13 controller profiles](CIRCUITS.md#catalog-coverage).
  Try **Blink an LED** and move the LED away from the resistor's strip, then
  undo the move. Placement assumes suitable headers and approximate outlines.
  The editor cannot establish mechanical fit or electrical safety.

The workspace and Code Studio share one breadboard toolbar. Click a button or press its
key with the board focused. Switching panels keeps the current tool.

Choose **+ Add electronics** in My Circuits, Simulation or Code Studio's
open bench. **Parts** lists the Electronics catalog and supporting parts.
Filter by **Breadboard parts** for insertable pins or **Configurable** for
components with [editable values](#configuring-components). Select an entry
under **On the canvas** to locate it and edit its label, values and placement.
**Apply** commits those changes together. A rejected placement leaves the
previous part intact.

To move a mounted part to another board, choose the board and enter the
first socket. **Turn 180°** rotates a mounted part. **Lift** unplugs it
when its header allows it. Off the board, **Rotate 90°** changes orientation.
Jumpers stay in their sockets. **Arrange** reorganizes the layout.

| Tool | Key | On the board |
| --- | --- | --- |
| **Select** (default) | **V** | Tap a part, wire or contact to inspect it. Drag a part or plug to move it. Double-tap a configurable part or select it and press **Enter** to edit values. |
| **Wire** | **W** | Choose two contacts. You can also pick either one by name in **Wires**. |
| **Probe** | **P** | Tap a contact or wire to trace the signal and inspect the simulated reading when available. |
| **Pan** | **H** | Drag anywhere, including over a part or plug, without changing the circuit. |

Press **Esc** to cancel a drag or pending connection. Select a wire on the
board or in **Wires**, then press **Delete** or **Backspace** to remove it.
This also works with the Mac **⌫** key and immediately after drawing a
wire. **Undo** restores the connection. Pressing **Delete** on a selected
part asks for confirmation. Arrow keys move a selected
part in Select and otherwise pan. Scroll, pinch or use **+** and **−** to
zoom. **Home** or **Fit** shows the whole circuit. **Clips** reveals shared
metal strips. With the board focused, **Space** runs or pauses the simulation.

To rewire by name, open **Wires**.
Select a wire, choose **A** or **B**, pick the destination component and
contact, then press **Move end**. A dashed ring marks the chosen end.
If several leads meet at a terminal, tap it in **Select** and choose
the lead before dragging. **Done** returns to the new connection controls.

For example, to move the Nano's servo signal from D9 to D8, move the plug
from **I5** to **I6** and change the pin number in the sketch. Choose an
exposed hole beside an inserted pin. **Route via breadboard** splits a
lead into two jumpers on a spare strip. If the default board has no spare
strip, the picker offers **Expand to 63 columns**. One **Undo** restores
the original lead and board size.
Whole cables, inserted pins, switch closures and confirmed rail spans
have no draggable ends.

In **Select**, tap a contact or open **Inspect** and choose the component
and contact by name. **Locate** centers the drawing on an illustrated contact.
**Physical net** lists every connected pin and socket, including free holes
on the same clip. The wire list shows which leads meet there and which
operating states use them. **Probe** follows the simulated signal. A temporary
open circuit can change this signal without changing the physical net.

If a run is blocked, press **Inspect circuit**. Choose an affected contact,
follow its net to the misplaced plug, select the lead and use **Move end**.
You can also open **Edit part** to correct component settings. Check the
updated diagnostics, then run again. **Other states** groups findings for
other operating states. Selecting a contact there switches to that state
when the project includes it.

Hover over a socket, pin or wire to trace its connections. On the Nano V3
and SG90 example, `breadboard/I5 (controller/12 · D9)` means the jumper
shares a clip with the Nano's D9 pin in H5. J5 on that clip has no plug.
Hovering highlights the whole connection while preserving signal colors.
With a simulated frame available, the hint also shows the reading. **Floating**
and **Unknown** are distinct from 0 V.

My Circuits, Simulation and Code Studio share one simulation bar. **Run**
changes to **Pause** and **Resume**. Use **Step** to advance once, **Stop**
to finish the run and **Replay** to repeat its inputs when available.
**Reset** clears the current run. Switching panels, hiding the Studio
bench, recoloring wires, renaming parts and moving them without changing
connections all preserve simulated time. Leaving the browser tab pauses
an active run.

For a potentiometer or a grounded GPIO switch, **Run** or **Step** enables
the controls below the clock. In **Select**, drag the center of the dial
or click the switch between its terminals. You can also use the slider
or switch button in the simulation bar. Choose a component by ID if there
are several. While paused you can change the input, then step through the
program. **Design** restores that input's starting value. These actions
belong to the run and replay with it. They leave the saved design and undo
history alone. Switches that control motor power still use circuit states.

A wiring, design value, circuit state or simulation settings change
stops the old run and clears its readings. Undo and redo follow the same
rule. After a repair the controls become available automatically. Press
**Run** to start again from time zero.

Choose **Program** in the view bar to [edit and run a draft](#edit-and-run-a-controller-program)
beside the breadboard. All three editors run the open text. Editing stops
its run. Closing the personal editor returns to the saved assignment or
example. The workspace checks for file changes on notifications and when
the window regains focus. A changed assignment invalidates a run of the
saved file. An open draft stays available for recovery.

Design changes save automatically in the [local file workspace](#local-file-workspace)
under `/user_models/` and `/user_circuits/`. These files stay in the
current browser profile and storage origin. A bookmark opens a design only
where its file exists. Back up these folders before clearing browser data.

### Recovering a design

If another tab changes or removes a design, the editor stops saving to that
file. Keep the tab open until you have recovered your edits. The recovery
panel in My Models, My Circuits, the workbench and Code Studio offers these
options.

- **Save a copy** opens your version under a new name. A circuit copy
  includes the wiring, layout and simulation settings. Program assignments,
  source files, recordings and measurements stay with the original project.
- **Download JSON** in the recovery panel saves the complete personal design
  file, including the layout and template reference. Use this if browser
  storage is full. The ordinary export buttons save just the model or circuit.
- **Reload saved** checks that the saved file can be opened and asks before
  discarding unsaved edits. If a file is missing or damaged, keep your version
  with a copy or download.
- **Retry save** is available for a storage failure. It checks the original
  file revision again. It cannot force a write over someone else's edits.

Code Studio displays a circuit edit only after saving it. If the save fails,
a recovery copy or download includes the pending change. Reloading a circuit
leaves open program tabs and source drafts alone. Unresolved design edits
live in memory and can be lost when closing or reloading the page.

### Undo and redo

Hover over **Undo** or **Redo** to see the action it will reverse or repeat.
With the model or breadboard focused, press **Ctrl+Z** to undo and
**Ctrl+Shift+Z** or **Ctrl+Y** to redo. On a Mac, use **Cmd** in place of
**Ctrl**. Text fields and program editors have their own undo history.

An edit such as duplicating an assembly with its joints or moving a wire
takes one step. Model edits restore the selection and pivot. Circuit edits
keep the current operating state and recheck all states. Changing a selection
or switching states preserves redo. Making another edit after undo clears it.

History stays in memory for the current editing session. Model drafts keep up
to 100 edits. All circuit entry points keep up to 80.
Reopening a saved design after a reload starts a fresh history.

The gallery and shared circuit workspace templates live in `tools/workspace/`.
Regenerate the pages with `python3 tools/generate_pages.py`. Keep personal
files out of the public catalogs and sitemap. Run `node tools/check_designs.cjs`
for catalog, clone and connectivity checks. Add `--browser` with Chrome
and `playwright-core` installed to exercise offline editing and storage in
an isolated profile. See [Circuit editing](CIRCUITS.md#personal-circuit-editing)
for the document format.

### Simulate a wiring guide

Open [Wiring](docs/wiring.html), choose a programmable pairing such as
[Nano V3 with HC-SR04](docs/wiring/arduino-nano-v3-to-hc-sr04-ultrasonic-sensor.html)
and select **Simulate & Program**. Shared guides have a **Circuit** selector.
Connection-only tests have no program to run.

- The temporary workbench opens the selected breadboard and an editable
  **Guide sketch** when the published Arduino example is supported. Otherwise
  **Simulation example** uses the simulated controller API and the circuit's
  pin assignments. Raspberry Pi computers use a virtual MicroPython board.
- Use **+ Add electronics** to extend the example directly. Choose **Wire**
  to connect the new parts. Update the sketch for any new pin assignments.
  You can run the modified circuit before saving a personal copy.
- **Run** builds the current text. Use **Controls** to change inputs,
  **Serial** to inspect output and **Signals** or **Lab** to take readings.
  Press **Ctrl+Enter** (**⌘+Enter** on Mac) in the editor to run or pause.
  Editing stops the run. **Verify** checks the draft without running it.
  **Reset** resets the simulation clock. **Restore example** restores the code.
- **Save to My Circuits** (**Ctrl+S** or **⌘+S**) creates a personal circuit with its settings and
  assigned source file in browser storage, then opens the saved workbench.
  Closing or reloading a temporary experiment discards the draft. The guide
  stays unchanged. Simulation cannot validate a physical build.

Run `node tools/check_workbench.cjs --full` to start each programmable
guide state with the selected example. Use `--browser` to exercise the
offline editor, serial output and save flow in Chrome.

### Watch a circuit and its mechanism together

Open a saved circuit or temporary wiring example and choose **Lab**.
In Code Studio, select a personal circuit, choose **Show bench**, then
**Instruments → Lab**. The instruments use the current run and program.

1. Choose **Oscilloscope**. Click probe **A**, then a contact on the board,
   or choose a contact from the list. Repeat for **B**. The board highlights
   the selected contacts in the probe colors. Use **Expand** for a larger plot.
2. With a linked model, choose **Split** to edit the wiring next to the
   moving assembly. **Breadboard** and **3D model** give either view more
   room. Select a bound motor in one view to identify it in the other.
   Drag the model to orbit and scroll over it to zoom. Use **Explode**
   to separate the parts, then **Assemble** to restore the current pose.
   **Reset view** restores the camera. On DUO, **Open deck** exposes the
   electronics. Inspection leaves the simulation clock unchanged.
   **Mechanics** and **World** appear when the circuit supports them.
3. **Run**, then **Pause**. Use the timeline arrows or slider to compare the
   scope, joint angles and board at a captured instant. **Latest** returns
   to the paused frame so you can **Step** or **Resume**. Reviewing frames
   leaves the circuit, source and recording unchanged.

For a ready-made example, start with **Pan and tilt** below. Try **DUO
biped** to inspect the robot before and after the stand releases.

### Try the simulation workbench

Select **Circuit examples** in either **My Designs** gallery to open the
[circuit workspace](docs/simulation.html). To resume a project, choose
**Open circuit** in [My Circuits](docs/user_circuits.html). From a personal
model, **Simulate** opens [the selected setup](#drive-a-model-with-a-controller)
for that build. Choose **Program** to edit the linked program.
Press **Run** or **Step** when ready.

| View | What you can do |
| --- | --- |
| **Design** | Work on the breadboard. Choose **Inspect**, **Parts**, **Wires** or **Controls** in the side panel. |
| **Program** | Open or resume a controller sketch. Choose **Close** in a saved project to see its source files and assignments. |
| **Lab** | Attach an oscilloscope, meter or logger to the current circuit. |
| **Robot** | See the mechanism or environment alongside the circuit when supported. |
| **Analysis** | Inspect signal plots, then use the lower tabs for tools such as **Power**, **Calibration** or **Runs**. |

The available views depend on your project. Switching views keeps the
same circuit, program, undo history and clock. A wiring change ends the
current run. Press **Run** again to test it.

1. Choose **Pan and tilt** to create a personal copy. Use **Split** to see
   the mechanical model and the wiring together. Drag to rotate the model
   or pan the board. Zoom with the wheel and use **Fit** to recenter the board.
   Open **Mechanics** to inspect rigid links or [test motion under an
   external load](#test-rigid-body-motion).
2. Select **pan** in the project tree, on the board or in the 3D view.
   Look for the bound servo, its mass and its PWM probe. Select an inspector
   reading to plot it in **Signals**. Use **Controls** for the test setup.
3. **Run**, then **Pause**. Move the timeline back and forth to review up to
   200 recent frames. **Latest** returns to the live instant. **Step** advances
   the paused run. **Stop** finishes it. Use **Replay** to repeat the inputs
   or **Runs → Save run** to keep a recording across visits.
4. Choose **Program** in the view bar, edit the code and select
   **Run** or **Debug**. Use **Verify and save** to update an assigned file,
   or **Save and assign** to keep an example as a private source file.
   **Close** returns to the file selector. Reopen the program to continue editing.
5. Try [**Rover push** or **Rolling obstacle**](#try-a-collision) to see
   motion change the load or sensor readings while the program runs.
   Try **Motion detector** for serial messages or **DUO biped** for the
   complete robot. Available instruments depend on the circuit. **Layout**
   remembers which panes to show in this browser.

Review the [experiment and simulation limits](CIRCUITS.md#simulation-experiments).
Use **Wires** for connections and **Parts** to add or edit
components. **Inspect → Edit part** opens the selected component's form.
Workbench [undo and redo](#undo-and-redo) cover
wiring, part edits and simulation settings for this visit.

### Validate the DUO digital twin

1. Choose **DUO biped → Validate DUO → Run comparison** in the
   [Simulation workbench](docs/simulation.html). The bundled Pico 2
   program runs at 25% and 50% gait scale. See the roll plot, foot slip,
   energy and response time. The checks repeat the first gait and remove
   the push in a separate control run. Your settings stay unchanged.
2. **Simulated traces** exports the predictions. **Export report** saves
   the experiment, results and any local evidence. The
   [reference report](concepts/circuits/duo-validation.md) describes the
   measurements still needed. The default verdict is inconclusive.
3. For an instrumented robot, use **Register the physical test** to freeze
   the setup, limits, uncertainty and smallest useful roll reduction before
   examining held-out runs. Use **Blank CSV** for synchronized recordings.
   Import at least two fresh runs per gait under **Compare independent
   trials**. Supply the actual instrument and conditions for each.
4. **Run comparison** again to check the saved evidence after reopening.
   Use a new circuit copy for another protocol. The
   [validation rules](CIRCUITS.md#duo-validation) limit the result to
   the conditions and signals actually checked.

### Try a tolerance study

1. Open the [Simulation workbench](docs/simulation.html) and choose **Voltage
   divider**. Click **Step**, then **Stop**. Open **Tolerances**. In the
   circuit editor the same tool is called **Manufacturing tolerances**.
2. Keep the two 1 kΩ resistors independent. The suggested 950–1050 Ω ranges
   assume ±5%. Choose **All corners**, use the A5 voltage at the end of
   the run and set the limits to 2.4 and 2.6 V. Click **Run study**.
3. The nominal output is 2.5 V. Two corners give 2.5 V and the two mismatched
   pairs give 2.375 and 2.625 V. Click a build to see its input values and
   trace. Try an illustrative **Output error ±** of 0.03 V. The two
   mismatched results are now inconclusive because their error intervals
   overlap the limits.
4. Assign both inputs to **Batch A** and run again. Both resistances now
   move by the same fraction, so the ratio stays fixed at 2.5 V. This is
   an ideal tracking assumption. Parts from a real batch can still differ.
5. For a robot, try **Rover push**, run it and stop. Add a body mass or
   motor speed, choose forward travel and use **Stratified sampling**.
   Repeat with the same seed. **Save study** keeps the setup and timeline
   in this browser. **Export CSV** includes every build and its readings.

In My Circuits, enter the marked **Tolerance (%)** on a resistor or
capacitor to supply a starting range. A measured part weight alone gives
no evidence about variation between parts. Use measurements across
specimens or published limits to replace assumed ranges. See
[how to interpret the results](CIRCUITS.md#uncertainty-and-manufacturing-tolerances).

### Optimize an engineering design

Open the [workbench](docs/simulation.html) and choose **Voltage divider**.
Press **Step**, then **Stop**. Choose **Analysis → Optimize**. This option
is available when the circuit has a supported design variable.

1. Keep the first resistor as the variable. Use **Low** 500 Ω, **High**
   1500 Ω and **Step** 100 Ω. Choose the end voltage at breadboard A5,
   **Match target** and 2 V. Leave the budget at 16.
2. Click **Optimize**. The search tests all 11 combinations, including
   the current design. Changing the first resistor from 1 kΩ to 1.5 kΩ
   gives 2 V at A5. The other resistor stays at 1 kΩ.
3. In **Tolerances**, choose **All corners** and keep both resistors
   independent at their illustrative ±5% bounds. Return to **Optimize**,
   click **Copy tolerance inputs** and optimize again. Each design now
   gets five replays. The 1.5 kΩ choice spans about 1.881–2.121 V.
   Add a constraint on the same voltage of 1.9–2.1 V and search again.
   None of the 11 designs meets those limits in every build.
4. Remove the constraint and try **Add second goal**. Minimize branch
   current alongside voltage error. Set the scale of each goal to the
   change worth one score point, in that channel’s units. Inspect the
   tradeoffs in the chart or select a design in the table.
5. **Save search** keeps the recipe and reference run in this browser.
   **Export CSV** includes the results. **Verify, apply & replay** reruns
   the selected design before changing your personal circuit and replaying
   the nominal case. **Undo** restores the previous settings and part values.

For a robot, try **Rover push** with a stopped run long enough for motion.
Choose forward PWM, minimize energy and require a minimum forward
displacement. For **DUO biped**, minimize peak roll while requiring
progress. Without a travel requirement, a stationary robot may score
well. Check the motion over a full gait and compare with independent
measurements before making hardware decisions.

See [search methods and limitations](CIRCUITS.md#automated-engineering-optimization).

### Try transient circuits

Open the [Simulation workbench](docs/simulation.html) and choose a starter.
Each creates an editable circuit in My Designs. Press **Step** for 10 ms
of virtual time. The **Electrical** panel plots voltage above current for
the first capacitor or winding. Read all branches in the table or open
**Signals** to plot an individual channel. The timeline lets you review
earlier frames without changing the state of the circuit.

- **RC charging** connects a 1 kΩ resistor and 100 µF capacitor to the
  virtual 5 V lead. After ten steps, expect about 3.16 V across the
  capacitor and 1.84 mA through the resistor. In **Controls**, select
  **Low** to discharge it. Watch current reverse. **Release** instead
  leaves the capacitor charged in this idealized circuit.
- **RLC ringing** models a 1 H winding with 30 Ω resistance. Step three
  times to see about 8 V across the capacitor, above the 5 V input.
  Reset, increase **Test lead** resistance to 170 Ω and apply the model.
  Compare the damped response with the original trace.
- **Nano RC filter** uses the simulated Arduino Nano. Its sketch drives
  D9 and prints the A0 reading after 100 ms. Expect about 646 counts.
  Try the following sketch with the same circuit to smooth a PWM signal.
  After 500 ms A0 should be close to half scale.

```cpp
void setup() {
  Serial.begin(115200);
  analogWrite(9, 128);
}

void loop() {
  delay(100);
  Serial.println(analogRead(A0));
}
```

For your own design, place a capacitor and resistor in **My Designs →
Circuits**. Set capacitance in farads and resistance in ohms under **Parts**.
The [transient solver](CIRCUITS.md#electrical-transients) starts automatically
for independent capacitors. To model a winding, enter series inductance
in mH on a resistor under **Electrical**. The example values are simulation
inputs. Real component ratings, current limits and protection need separate
verification.

### Try the virtual laboratory

1. Open the [Simulation workbench](docs/simulation.html) and choose
   **Voltage divider**. Click **Step**. In **Lab → Multimeter**, probe A
   reads **2.5 V** at `breadboard/A5`, halfway between the two 1 kΩ resistors.
   **Current · modeled branch** shows **2.5 mA** through the test lead.
2. Select **Resistance · A to B**. A5 to A6 reads **1000 Ω** on an isolated
   copy. Click probe **A**, then click A1 on the board or choose
   `breadboard/A1` from the contact list. A1 to A6 reads **2000 Ω**.
   **Continuity** identifies contacts on the same electrical net. Try E6
   and E9, the two ends of the jumper.
3. Return A to A5 and B to A6. Press **Stop**, choose **Signal generator**
   and click **Run burst**. The default ten pulses take 200 ms. **PWM and
   timing** shows **50 Hz**, **5000 µs** high and **25%** duty. Probe A
   follows the drive at A1 and B follows the divider at A5. The drive
   releases at the end. Use **Runs → Save run** to repeat the experiment.
4. Choose **Oscilloscope** and **Expand**. Compare the 5 V and 2.5 V peaks.
   Try **5 ms** per division, a **Rising** trigger and **Time cursors**.
   Switch to **Logic analyzer** and raise the threshold above 2.5 V to see
   the midpoint stop crossing it. **Restore** brings the board back.
5. To measure other circuits, assign probes with the contact list, the
   board or **Use inspector probe**. Try **Bus monitor** on DUO to see
   I²C transfers. Use **Data logger** to compare up to eight numerical
   channels through the selected time. **CSV** exports the current
   instrument's readings.

The [instrument limits](CIRCUITS.md#virtual-laboratory-instruments) explain
which measurements use transitions, sampled values or device transactions.
All readings describe the simulation. They cannot establish that a physical
circuit is safe.

### Compare physical measurements with the simulation

Open the [Simulation workbench](docs/simulation.html) and choose **Voltage
divider**. Click **Step**, then **Stop**. In **Measurements**, click
**Expand → Try a sample → Compare with simulation**. The synthetic example
uses the midpoint at A5. The three readings of 2.48, 2.52 and 2.47 V are
within 0.05 V of the simulated 2.5 V. Expand **Values and signed errors**
to inspect each time or download **Comparison CSV**. This example is for
preview only. **Clear form** removes it.

For your own experiment, use the same circuit, program, load and timed
inputs in both runs. Stop the simulation after the last observation.

1. **Collect readings**. Enter a table, paste it or open a UTF-8 CSV.
   The first row can contain column names. A servo log might start like
   the illustrative data below. The lab accepts commas, tabs and semicolons.
   Use decimal points. Leave missing measurements empty.

   ```csv
   seconds,pan_deg,tilt_deg
   10.000,0.2,0.1
   10.100,5.1,
   10.200,9.3,1.4
   ```

2. **Map columns**. For this example, choose **s** and set **Start in
   device time** to 10 if that was the instant the program started.
   The times now correspond to 0, 100 and 200 ms. Use the offset only for
   a known synchronization delay. The lab never shifts a trace to improve
   its fit.
3. On **Pan and tilt**, map `pan_deg` to **pan · shaft angle** in degrees.
   Use **+ Add channel** for tilt. Select the input units and set an
   absolute tolerance in each simulation channel's units. Choose tolerances
   based on instrument accuracy and repeatability before comparing.
4. **Identify the test**. Record the date, specimen, instrument, supply,
   measured voltage and conditions. Assign the whole run to **Fitting**
   or **Independent check**. Use separately acquired data for the check.
5. **Compare with simulation**. Inspect the overlay, signed bias, maximum
   absolute error and root mean square error. Confirm the origin of real
   readings before **Save physical run**. Each channel uses one of 16
   trial slots. The original log and experiment remain in this browser.
6. If the circuit has adjustable parameters, open **Calibration** and
   [fit the measurements](#calibrate-and-optimize-a-simulation). Applying
   an estimate is a separate action. Return to the saved physical run and
   choose **Compare again** to see how the current settings perform against
   the original model and measurements.

**Optional serial capture** uses the browser's
[Web Serial interface](https://developer.chrome.com/docs/capabilities/serial).
Choose a baud rate and explicitly select a device that already sends
newline-terminated, timestamped CSV. **Stop capture** closes the port.
Measurement capture sends no device commands. Opening a port can
[restart some boards](https://support.arduino.cc/hc/en-us/articles/4839084114460-If-your-board-runs-the-sketch-twice).
Use a setup where a restart is safe. If Web Serial is unavailable, the
file and manual workflows still work offline. See the
[measurement limits](CIRCUITS.md#physical-measurement-records).

### Try the breadboard simulator

Open [My Designs → Circuits](docs/user_circuits.html). In **Try a simulation…**
choose **Blink an LED**, then **Create copy**. Open **Controls** and **Run**.
The Nano drives D9 high and low once a second. Watch the LED on the canvas
and use **Probe** on C5 to measure its voltage. Select the resistor in **Parts** and
change its value from 1,000 to 2,000 Ω. Run again and compare the estimated
current. Breaking the D9 lead in the test leaves the saved wiring intact.

Choose **Light an 8×8 matrix** or **Chain two matrices** to watch the
MAX7219 setup sequence in slow motion. Both versions use the controller's
data, clock and load signals. Check the broken clock option and run again.

To try your own circuit, start with **Add a circuit** and a blank breadboard.
Switch to **Controls** and run. The virtual test lead starts on A1 with
the return on A6. Probe E1, then F1. Only E1 shares the driven clip.
Change the lead to **Low** or **Release** to see a grounded or floating input.
Choose other holes in the two selectors to move the leads. Use **Wires**
to wire the board. In **Parts**, choose **Supporting parts** to add LEDs,
resistors and capacitors. Set each resistance and capacitance before running. A DC source with an
explicit voltage replaces the virtual leads.

**Stop** and **Save run** keep one recording per circuit in the browser.
Reopen the design and choose **Replay saved run** to repeat the inputs.
The [experiment](CIRCUITS.md#simulation-experiments) keeps the setup from
the start of the run. The editor explains when a change to the circuit,
controller program or simulation settings prevents replay. Restore the
matching revision or save a new run. No simulation starts automatically.

### Plot a simulation reading

1. In [My Designs → Circuits](docs/user_circuits.html), make a copy of
   **Pan and tilt · two SG90s**. Choose **Analysis** and press **Run**.
2. In **Observation channels**, under **Servos**, choose **pan · shaft
   angle**. Watch the current angle, time interval, minimum and maximum.
   Stop and switch to **pan · load current** under **Power** to examine
   the same interval. Code Studio has the same panel for a simulated draft.
3. Choose **Download channel CSV** to save the selected series. The columns
   are virtual milliseconds and the value in the displayed unit. A blank
   value or a gap means no reading was available. Zero is a valid sample.

The plot keeps the latest 500 distinct frame times in memory, even while
collapsed. Resetting the simulation clears it. Short pulses can occur between
frames. Use the pulse-width channel for servo timing and
[sampled observations](CIRCUITS.md#numerical-observation-channels) for
comparisons at specific times.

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
2. Select **Neutral** for gait scale and press **Run**. The virtual Pico
   takes 100 IMU samples before enabling six PWM channels. Keep the inputs
   level and still. Each channel should show 1,500 µs. **Run length** starts
   at **Continuous**. Use **Pause** and **Resume** to keep the current
   state, or **Stop** to end the run.
3. Set **Run length** to **1 cycle** and try **25%**. When the status shows **Feedback**, move
   **Roll** to 10°. Watch the last IMU sample and the GP8 and GP11 ankle
   pulses. Select any servo to trace its input through the board. Try
   **Pause**, **Step 10 ms** and **Level & still**.
4. Under **Inject a DUO fault**, try **Open IMU SDA** and run again.
   Startup fails before PWM turns on. Try **Missed deadline · 61 ms**
   to see the program release all six active outputs. **Save run** and
   **Replay saved run** preserve test settings and timed sensor changes.

While stopped, use **Controls → Virtual controller** to switch between the
13 supported boards. **Program** opens MicroPython for Pico 2 and the
simulated Raspberry Pi GPIO profiles, or an Arduino sketch for Nano and
ESP boards. Each target remembers its own saved program. Close an open
draft or switch back to its controller to continue editing it.

The [virtual adapter](CIRCUITS.md#virtual-controllers) routes each program
to the existing Pico socket. The reference wiring, weight and power model
stay fixed so you can compare controller behavior. No alternative physical
build is implied. Never rely on a successful run to establish hardware safety.

### Try complete robot simulation

1. In [My Designs → Circuits](docs/user_circuits.html), choose **Try a
   simulation… → DUO virtual bench** and **Create copy**. In **Controls**,
   enable **Complete robot simulation**. Leave **Simulate 18650 cell in V3
   holder** checked for a 269.65 g robot. The cell adds 44.7 g to the
   moving deck. The bench still uses its separate supplies.
2. Select **Springs** or **Free-standing** and **Live IMU feedback**.
   Leave **Continuous gait** on **High step**. Click
   **High step · Continuous at 100%**, then **Run**. **Continuous**
   repeats the gait without restarting calibration. For a bounded test,
   choose one to four cycles under **Run length**.
   **Walking surface** starts with four 1 mm ridges if the circuit has no
   saved terrain. The first crest is 154 mm from the start. The shaded
   sections of the two-second graph show contact above floor level. The
   yellow line shows the program's roll correction. Stop and choose
   **Flat floor** to compare, or edit the ramps under **World → Physical world**.
   Watch **Clearance L / R** as the feet swing. It shows the lowest
   corner gap per sole. With the cell fitted, high steps averaged
   **59.4 mm/s** with sliding springs and **15.5 mm/s** free-standing
   over 50 cycles on the ridged course. For shorter steps over bumps,
   set **Gait scale** to **25%** and press **Run**. This keeps the
   full lift. The 100% shortcut resets the scale. For speed on a level floor
   choose **Fast walk · Low lift**. Both unsupported gaits can drift
   sideways. See the [test conditions](CIRCUITS.md#continuous-walking).
3. Choose **Split** to see all six live inputs beside the moving robot.
   **Push left** and **Push right** add a short disturbance. Use **Pause**
   and **Step 10 ms** to inspect the response.
4. Press **Stop**, then use **Download robot trace** for a time-aligned JSON
   log of the latest 10,000 events. **Save run** keeps one replay in this circuit.
   For comparison, keep the same push, select **Recorded · 1 cycle at 25%**
   and run again.
   The recorded and timed tests use the original short steps and fixed
   spring anchor. Try a 50 g deck load or reduce **Friction** to 0.08.
5. To see a simulated fall, choose **Live IMU feedback**, **Free-standing**
   and a **2 N** timed push with the other defaults. Observe shutdown and
   the subsequent passive motion. To test a bus failure, select **Open SDA
   at the timed push** under **Inject a DUO fault**.

The [whole-robot model](CIRCUITS.md#complete-duo-robot-simulation) is
exploratory. The masses, floor, supports and servo response still need
hardware calibration. The examples describe virtual experiments only.

### Try the mobile robots

Open [My Designs → Circuits](docs/user_circuits.html), select a robot in
**Try a simulation…**, choose **Create copy** and open **Controls**.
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
**Analysis**, choose **Calibration**.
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

1. In a **DUO virtual bench** copy, open **Controls** and enable
   **Mechanical simulation · one leg**. Choose the left or right leg and set gait
   scale to **50%**. The hip is fixed. Keep the IMU level and press **Run**.
2. After calibration, watch **Target** and **Angle** for the three joints.
   Choose **Roll** in the trace and compare foot lift and floor force.
   Choose **Breadboard**, **3D model** or **Split** to follow the same run.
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
   connect their signals and supplies. The simulation uses the actual
   breadboard connections. The generated program follows rewiring.
   A saved program keeps the pins and addresses you wrote.
5. In **Components & mechanical model**, choose a catalog or personal
   assembly and press **Load model**. Check any ambiguous assignments.
   The circuit stores the model snapshot, assignments and joint edits.

### Test rigid body motion

1. In the [simulation workbench](docs/simulation.html), open **Pan and
   tilt** and select **Mechanics**. Expand **Rigid links and mass
   distribution**. The 31 parts move in three groups. Check which masses
   are missing before interpreting the results. **Show center of mass**
   marks the center of the known masses in the assembled view.
2. Set **Base** to **Free flight**, leave gravity, force and torque at
   zero and choose **Apply test**. **Run** and **Pause**. The base turns
   as the servos move. The center stays put and total angular momentum
   stays near zero. Inspect earlier frames on the timeline.
3. **Stop**, enter **9.81** for gravity and apply the test again. Choose
   **Step 10 ms**. The center drops 0.4905 mm and its Z velocity reaches
   −98.1 mm/s. A second step gives −196.2 mm/s. The camera follows the
   center. Use the readings or plot center velocity under **Signals**.
4. Stop, set gravity back to zero, choose **cradle** under **Load on**,
   set X force to **0.01 N** and duration to **100 ms**. Leave the local
   point at the part origin. Apply and step ten times. The known mass
   of 72.42 g gains about 13.81 mm/s along X. The offset force also spins
   the assembly. The load ends at 100 ms and the motion continues.
5. Stop and choose **Reset to fixed base** to remove the test. Changes
   support **Undo**. A saved run retains its test settings for replay.

For a linked personal assembly, open **Robot → Mechanics** in
My Circuits. Fixed supports can also carry timed loads.
Free flight starts without a floor. [Attach contact spheres](#try-a-collision)
to test landings and impacts in a scene. DUO, active walking contacts and
drivetrains retain their own support models. See the [solver and channel
reference](CIRCUITS.md#rigid-body-mechanics) for assumptions and units.

### Simulate a personal robot

1. Open [My Designs → Models](docs/user_models.html). For a first test, copy
   **Pan and Tilt** or **DUO** and select **Simulate** on its card. Leave
   **Setup** on **Automatic** to create or reopen the personal simulation.
   To choose other wiring or start with an empty breadboard, select
   **Setup → Open or create circuit…** in the model. Projects are stored in
   [My Designs → Circuits](docs/user_circuits.html).
2. In **Settings** (**Controls** in My Circuits), expand **Robot**. Review the measured, estimated and
   missing masses, neutral center of mass and inertia. Check **Assigned
   devices**. Match circuit motors and sensors to individual bodies. Selecting
   an occupied body swaps the assignments. Unassigned motors cannot drive a
   joint. Resolve wiring warnings before testing.
3. In **Joint editor** select a body on the drawing or by name. Use **Fixed**
   to attach a payload to a moving parent. For **Rotational** or **Linear**,
   choose the parent, actuator, axis and signed travel per 90° of shaft rotation.
   For a hinge, click in two views to set all three pivot coordinates.
   Enter both optional stops around zero, then scrub **Preview displacement**.
   Enter a weight in grams and choose **Measured** or **Estimated**. The
   balance panel previews both subtotals, center of mass and inertia. Clear
   the weight to mark the body unknown. **Apply joint and mass** saves the
   edit to this circuit. **Reset draft** discards the preview.
4. Choose a supported program and press **Run**. For a new motorized chassis
   set the left and right drives and wheel geometry in the drivetrain controls.
   Arbitrary assemblies support joint trees and differential drives. Floor
   contact for walking and hopping uses the supported robot geometries.
   DUO rebuilds its masses and sensor mounts from the model while retaining
   the original four-bar leg geometry. Attach extra loads with fixed parents.
5. Use **Edit in My Models** to change placements or add parts. With **Follow
   saved model edits** enabled, return to the circuit to refresh the snapshot.
   Otherwise use **Update model**. Inherited joints follow the model.
   Compatible circuit edits, assignments and individual mass overrides
   survive a refresh. Older circuits keep their compatible saved joints.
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

### Simulation architecture

Follow a circuit from the editor to the worker in this order.

| Responsibility | Entry point | Boundary |
|---|---|---|
| Create a personal project | [DeckRobotProject](docs/lib/simulation/projects.js) | Capture an assembly or initialize a rover. Opening a saved experiment uses the captured placements. |
| Resolve and plan | [DeckCircuit](docs/lib/circuit.js) and [DeckSimulation](docs/lib/simulation/engine.js) | Resolve one switch state. Pass that view to `planResolved` when the editor already has it. Keep temporary faults separate from the original circuit. |
| Choose a behavior | [DeckBehaviors](docs/lib/simulation/behaviors.js) | Use the active capability inventory and the common [wiring checks](docs/lib/simulation/breadboard.js) for dedicated and composed circuits. |
| Prepare a run | [DeckExperiment](docs/lib/simulation/experiment.js) and [DeckFirmware](docs/lib/simulation/firmware.js) | Rebuild routing and select trusted worker code. Only data crosses the worker message port. |
| Execute and observe | [Device runtime](docs/lib/simulation/devices.js) and [DeckChannels](docs/lib/simulation/channels.js) | Create fresh device state on the virtual clock. Read the same fields and units for plots, CSV and calibration. |

The [script inventory](docs/lib/simulation/modules.js) lists dependencies
before their consumers, including references inside callbacks. Declare shared
simulation names at the top level with the `Deck` prefix. Keep headless code
in `engine` and DOM controls in `editor`. A dependency in both directions
usually means that a shared operation belongs in an earlier script or that
the caller should pass data to a lower layer.

Run `node tools/check_architecture.cjs` for a quick check. It checks the
shared naming and dependency conventions, then rebuilds servo experiments
in separate JavaScript contexts without a browser or storage. The source
check covers conventional `Deck` references. Exercise dynamically selected
paths with the behavioral checks below.

### Simulation invariants

The site checks exercise these rules whenever the simulation changes.

| What must stay true | Regression check |
|---|---|
| Each simulation script has one place in the inventory. Planning and restoring a run work independently of the editor. | `node tools/check_architecture.cjs` |
| Every circuit definition has a capability profile. Changing a contact caption cannot enable a GPIO, change a rail or select a different program. | `node tools/check_coverage.cjs` |
| Devices have independent state. Shared pins deliver each edge in order. Resetting a device cancels its pending samples. Live input and replay agree on the target. | `node tools/check_behaviors.cjs` |
| Each controller loads its own firmware adapter. A robot preset creates fresh joints, preserves explicit calibrations and uses mechanical bindings for servo direction. | `node tools/check_runtimes.cjs` |
| Combining fixed parts preserves inertia and joint loads. In free flight, internal actuation preserves total momentum and an external pulse changes it by the applied impulse. | `node tools/check_rigid.cjs` |
| Arduino breakpoints, call frames and watch values follow the running sketch. MicroPython pauses at sleep requests. Stepping preserves electrical feedback timing. | `node tools/check_debugger.cjs` |
| RC, RL and RLC step responses agree with analytical solutions. Branch energy, signed current, replay, Nano PWM and ADC follow actual connections. | `node tools/check_electrical_transients.cjs` |
| Moving objects affect sensor readings and robot motion. Impacts conserve momentum in isolated tests. Reviewing and replaying frames preserves the same physical positions. | `node tools/check_collisions.cjs` and `node tools/check_world.cjs` |
| Automated searches use the same timed inputs and variation for each candidate. Only verified nominal choices can be applied. | `node tools/check_optimization.cjs` |
| Repeating a tolerance study preserves draws, firmware, timed inputs and the nominal design. Failed builds stay visible. | `node tools/check_tolerances.cjs` |
| A stopped run, its recording and its calibration trials share the same starting conditions and timed inputs. Replay and sampled observations agree at the same virtual time. | `node tools/check_experiments.cjs` and `node tools/check_study.cjs` |
| Live plots and experiments read the same numerical channel in the same unit. Missing samples stay missing. Inspecting a sensor cannot trigger another conversion. | `node tools/check_channels.cjs` and `node tools/check_sensors.cjs` |
| Offline scripts load once and failed loads can be retried. Replacing a file invalidates older edits. Cancelling a study releases every pending worker. | `node tools/check_infrastructure.cjs` and `node tools/check_workspace.cjs --logic` |
| Reordering links or changing display labels preserves device behavior. Active cables determine which supply powers each load. | `node tools/check_coverage.cjs` and `node tools/check_invariants.cjs` |
| The same pulses and load produce the same servo motion on Nano, Pico 2 and ESP32-S3. Play, pause, step and replay preserve virtual time and events. | `node tools/check_invariants.cjs` |
| Unknown current and mass stay identifiable. Copying a rover preserves its body masses, payload, axle inertia and motion. | `node tools/check_invariants.cjs` and `node tools/check_personal_robots.cjs` |
| The viewer placement, neutral mass properties and moving joint solver agree on the center and inertia of a rotated body. | `node tools/check_physical.cjs` |
| Restoring a saved run reproduces the worker routing and ordered inputs for every catalog state, including connection tests without a power model. | `node tools/check_coverage.cjs` checks all plans. Add `--full` to stop and validate a real worker run for every state. |

Run `node tools/check_designs.cjs --browser` separately with Chrome and
`playwright-core` to test saving, reloading and restoring through the offline editor.
Older rover recordings and calibration trials using the previous inertia revision
remain in storage. Run the rover again before comparing results with the revised
assembly mass and axle inertia. The chassis and payload allowance still applies
in addition to the model's measured and estimated masses.

### Component capabilities

In **My Designs → Circuits**, open a project. In **Parts**, search for `.py`, `.ino`,
`servo joint` or `motor driver`. Select a component on the board to see
its simulation model. A controller shows the program type and file extension.
The available test depends on the active wiring. For example, the USB-C
PD trigger runs a controller program in **run** and uses a meter in **measure**.

[`DeckCapabilities`](docs/lib/capabilities.js) defines simulation support
for each circuit catalog ID. Use `device(library.version, id)` to read a
profile and `inventory(library.version, resolved.parts)` for the active
components. Each inventory identifies controllers, missing profiles and
connection tests. The generated example menu describes the first state.
The editor and Code Studio check the selected state again after edits.

When adding support, keep physical contacts and electrical routes in the
circuit catalog. Record the simulated GPIO numbers, rails and firmware
profile on the controller. Give each device its behavior, supported inputs,
load references and mechanical role where applicable. Keep unknown current
values as `null`. The planner still checks actual connections, supplies and
device combinations. A simulation profile cannot establish hardware safety.

Run `python3 tools/generate_pages.py` to validate the profiles and refresh
the example index, then `node tools/check_coverage.cjs --full` to exercise
every state, including connection tests, in the offline worker.

### Firmware runtimes and robot configurations

The circuit editor, Code Studio, replay and calibration use the same
[firmware selection](docs/lib/simulation/firmware.js). A controller profile
chooses the language, compiler and execution backend. The robot supplies
the mechanical configuration. For example, the RAT-01 Sprint uses the
same wheel geometry in its ESP32-S3 and Nano V3 experiments.

- **Add a controller** by selecting an existing backend in
  [capabilities.js](docs/lib/capabilities.js) and defining its supported pins.
  Keep language-specific operations in the [Arduino](docs/lib/simulation/arduino.js)
  or [MicroPython](docs/lib/simulation/micropython.js) adapter. Both use
  [shared board I/O](docs/lib/simulation/runtime.js). Add a new backend only
  when the program needs a different execution model.
- **Add a robot preset** in [robot-configs.js](docs/lib/simulation/robot-configs.js).
  Use the source model ID and its body IDs. Define the joints, drive defaults
  and any required contact model there. A personal copy keeps its own joint
  positions, bindings and calibration. The circuit still determines which
  pins and devices actually receive signals.
- **Verify both paths** with `node tools/check_runtimes.cjs` and
  `node tools/check_personal_robots.cjs`. Exercise the original and a personal
  copy. Check a mismatched controller, a disconnected device and replay.

The [shared Python session](docs/lib/simulation/python-session.js) controls
sleep, resume and completion for Pico 2, simulated Pi GPIO and DUO. Run
`node tools/simulation/build_duo.cjs` after changing that session or the
virtual machine adapter. It rebuilds the adapter and the DUO program bundle.
Earlier DUO recordings remain in storage and need a new run before replay
when the fingerprint changes.

### Adding a simulation behavior

The [device runtime](docs/lib/simulation/devices.js) creates a fresh set of
devices for each run. Arduino and MicroPython programs reach the same
devices through their resolved connections. For example, an IMU responds
to its wired I²C address. A manual rotation targets the IMU by instance ID,
so two IMUs in one circuit can report different rates.

1. Define the device in [capabilities.js](docs/lib/capabilities.js).
   For I²C targets, include the default address and the SDA and SCL contact IDs
   in that order. In the planner, validate power, address selection, bus
   routing and any required level conversion. Keep the routing data serializable.
2. Register the behavior during worker setup. Use `devices.reserve` to protect
   peripheral pins, `onPin` to listen for edges and releases, `onInput` to
   handle an external event and `observe` to provide a reading. Multiple
   listeners can share a signal. Each input and reading has one owner.
3. Use `bus.attach` for I²C devices. The [bus](docs/lib/simulation/runtime.js)
   handles address conflicts, acknowledgements and transaction history.
   The device owns its registers. See the [sensor models](docs/lib/simulation/sensors.js)
   for timed conversions and the [instrument models](docs/lib/simulation/instruments.js)
   for measurements of the electrical network.
4. Schedule changes on the virtual clock. Reading a frame must leave the
   next sample unchanged. Keep mutable state inside the device factory.
   Add any new top-level worker functions to `DeckDeviceLibrary` and test
   them with `node tools/check_behaviors.cjs` and the full coverage check.

DUO uses the shared sensor models. After editing `sensors.js`, run
`node tools/simulation/build_duo.cjs` to refresh its recording fingerprint.
The editor keeps older recordings in storage and requires a new run when
the fingerprint changes.

### Checking the model workspace

The [model workspace requirements](MODEL_WORKSPACE.md#step-61-regression-baseline)
list the model entry points, inspection tools, build options, save locations
and acceptance workflows. Run `node tools/check_model_workspace.cjs` to
check the catalog and personal copies without a circuit, server or browser.
The test uses the shipped meshes, a controlled frame clock and isolated
storage. It checks all 20 model definitions and 56 configurations, including
combinations of RAT display, LiDAR and motor driver choices. For each
build, check both the catalog workspace and a reopened personal copy.
The [Step 72 checks](MODEL_WORKSPACE.md#step-72-cleanup-and-verification)
verify which view owns input, how inspections pause playback and how
the canvas returns from Electronics.

Use the [common model session](MODEL_WORKSPACE.md#step-62-common-model-session)
for selection, edits and undo. Read `session.resolved` for assembled positions,
hardware and the parts list. The gallery loads [the workspace](docs/lib/model-workspace.js),
[session](docs/lib/model-session.js) and [draft adapters](docs/lib/model-drafts.js)
on demand. The [Step 63 checks](MODEL_WORKSPACE.md#step-63-merged-viewer-and-editor)
cover selection in an exploded build and the complete Twin Gripper workflow.
The DUO test follows the same selection from a fastener to the editor and
checks the pivot, position fields and 3D placement after undo.

Use [DeckModelScene](docs/lib/model-scene.js) for geometry, framing,
picking, visibility and inspection transforms. Keep camera state and
temporary positions out of the model data. The [Step 64 checks](MODEL_WORKSPACE.md#step-64-shared-3d-scene-and-inspections)
exercise the same installed nodes through **Explode**, cover travel,
RAT motor and wall inspections and the PIP cutaway. They also check
selection through transparent parts and cancellation during loading or
dragging. Camera tools and editing gestures load when a model opens.

The [model format](MODEL_FORMAT.md) includes optional moving links and
per-instance masses. Run `node tools/check_model_mechanics.cjs` to test
the [Step 65 workflow](MODEL_WORKSPACE.md#step-65-reusable-model-mechanics)
with an assembly made from components, catalog presets and linked snapshots.
Keep the [joint fields](tools/workspace/joint-fields.html) and their
[editor logic](docs/lib/simulation/joint-fields.js) shared across both
workspaces. Regenerate pages after editing the HTML fragment.

Run `node tools/check_model_playback.cjs` to check the
[shared playback controls](MODEL_WORKSPACE.md#step-66-shared-animation-and-playback).
Register demonstrations with [DeckModelPlayback](docs/lib/model-playback.js)
and sample absolute time. Keep joint previews on the same prescribed
motion calculation as the circuit inspector. Verify pause, reverse seeking,
inspection, edits, reset and compatibility with personal copies.

Run `node tools/check_model_dynamics.cjs` for the
[standalone mechanical tests](MODEL_WORKSPACE.md#step-67-standalone-mechanical-simulation).
Keep numerical reference cases independent of the solver. Check units,
mass omissions, supported loads, shaft stops, frame review and cancellation.

Run `node tools/check_model_sync.cjs` for
[editing during simulation](MODEL_WORKSPACE.md#step-68-editing-and-simulation-synchronization).
Check cancelled drags, stale calculation and playback callbacks, visual
edits, changed masses and loads, invalid joints, undo and read-only replay.

Run `node tools/check_robot_view.cjs` for the
[shared robot scene](MODEL_WORKSPACE.md#step-69-shared-robot-rendering).
It checks real worker frames against the installed meshes, including PIP
spring compression, STRIDE tilt, rover travel and DUO's IMU. It also checks
selection, camera continuity, terrain, fallback and teardown. This test
substitutes the GPU draw call. Use `node tools/check_workbench.cjs --browser`
and `node tools/check_designs.cjs --browser` for native browser checks.

Run `node tools/check_model_electronics.cjs` to check the optional controller
connection, canvas handoff, model history, snapshot isolation and timeline.
Run `node tools/check_model_recovery.cjs` to verify [saving and recovery](MODEL_WORKSPACE.md#step-71-saving-navigation-and-recovery)
with competing edits, alternate builds and missing or replaced sources.
The [model grid browser test](tools/check_model_grid.cjs) exercises the
same handoff with native events. The generated `lib/model-bench.js` contains
the shared circuit markup and the scripts and styles loaded on request.
Edit the templates in `tools/workspace/` and regenerate the site.

When adding a model or changing a build, review the independent expectations
in [the model check](tools/check_model_workspace.cjs) against the source
assembly, joints, warnings and motion. Add a check for each new action.
Keep the [test host](tools/model_workspace_fixture.cjs) limited to browser
services. Geometry, animation, editing, loads and saving use application code.

`node tools/check_editors.cjs --full` includes the model check and exercises
all circuit templates and guide programs. Also run
`node tools/check_leg.cjs` for DUO poses and SVG projections and
`node tools/check_personal_robots.cjs` for linked projects and replay.
The generated-site checks run all three. Use `node tools/check_model_grid.cjs`
and `node tools/check_page_navigation.cjs` with Chrome and Playwright for
real `file://` navigation, pointer input, animation and mobile loading.

### Checking the circuit editors

The [workspace requirements](CIRCUIT_WORKSPACE.md) record the entry points,
shared layout and acceptance tests. The gallery and wiring links open the
same [project interface](tools/workspace/simulation.html). Code Studio
embeds the [shared board](tools/workspace/circuit-workspace.html), including
its controls, part editor, inspector and wiring tools.

Run `node tools/check_editors.cjs` after a change to the editor or its
shared libraries. Both modes of `python3 tools/generate_pages.py` run this
suite automatically. It covers the shared editing rules, drawing, history,
storage, program and simulation checks.

- Run `node tools/check_circuit_workspace.cjs` to exercise a Nano,
  potentiometer and LED. The guide workflow turns the dial, builds the LED
  circuit, edits the program, moves a lead and connects a scope before the
  first save. It reopens the project to check the source, settings and wiring.
  The suite also covers fault recovery and execution through each entry point. It checks every catalog entry,
  placement on a second board, rotation, lifting, removal, undo and project
  changes during a drag and a run, stale results and cleanup on page exit.
  The inspector checks compare named and drawn contacts, trace a grounded
  rail through repair and restart, switch to a fault in another state and
  verify that a temporary open leaves the physical design unchanged.
  The test advances the page's real worker while switching panels, editing
  colors and labels and undoing changes. It also delivers a late frame after
  a rewiring fault. It compares Nano PWM, scope traces and joint motion
  across all three editors and reviews the DUO stand release using the Pico
  program. It uses an isolated, in-memory file system.
- Use `node tools/check_editor_parity.cjs` for a quick check of the same
  circuit across the temporary guide, My Circuits, workbench and Code Studio.
  The test uses the generated pages, local scripts and in-memory browser
  substitutes. It does not measure layout or browser performance.
- Add `--full` to `node tools/check_editors.cjs` to move and restore every
  detachable lead end, create every programmable example and run the worker
  for every programmable wiring state. Run `node tools/check_designs.cjs --full`
  for the endpoint sweep without the firmware tests.
- Add `--browser` with Chrome and `playwright-core` installed to exercise
  the offline interfaces in a real browser. The two flags can be combined.

For a bug shared across editors, add the reproducing action to the
[cross-editor test](tools/check_editor_parity.cjs) and test the underlying
rule in the relevant focused suite. Keep page-specific expectations, such
as when to show a pending save, explicit.

### Configuring components

In **Parts** on any interactive board, choose **Configure…** on a resistor, capacitor,
DC source or fixed regulator. Choose the units alongside each value. Changing
from Ω to kΩ converts the number in the box. **Add to circuit** places the
configured component as one undoable edit. **Add unfinished** keeps a missing
nominal value unset for later. Select the part to change its values and use
**Apply** to commit or **Reset** to discard pending edits. The circuit still
needs to pass its simulation checks.

In **Electronics → Passive components**, open the
[Axial Resistor](docs/electronics/axial-resistor.html) and choose
**Configure & simulate**. The Nano example starts with two 10 kΩ
resistors. Set R1 to **4.7 kΩ**, choose **Apply** and run the sketch.
The serial monitor should read about **696** on A0. Change R1 back to
**10 kΩ** to get about **512**. Select R2 and choose **Edit values**
to change the lower resistor independently. Saving creates a personal
copy. The 3D model illustrates one 10 kΩ part.

For an **Axial Resistor**, choose a preset or enter a resistance in Ω, kΩ
or MΩ. Set the tolerance and power rating if known. Try **4.7 kΩ** and
**±5%** to see yellow, violet, red and gold. Change to **±1%** to see
yellow, violet, black, brown and brown. The preview labels each band and
its meaning. The same drawing appears on the breadboard and in thumbnails.
Changing the power rating leaves the bands and pin spacing unchanged.

A dashed question mark means the tolerance is unknown or has no supported
color. An explicit ±20% uses three bands when the value fits. If the
resistance has no exact supported code, the editor keeps the entered value
and omits the stripes. Check the [color code reference](https://www.vishay.com/docs/20143/colorcod.pdf)
and the actual part's datasheet for its markings, rating and dimensions.

For a **Linear Rotary Potentiometer**, search for **poti** in Electronics.
Open its [overview](docs/electronics/linear-rotary-potentiometer.html) and
choose **Configure & simulate** to try the Arduino Nano example. Change the
resistance or move the slider, then choose **Apply** and run the sketch.
With the default 10 kΩ track at 50%, the serial monitor should show about
512. Turn the dial during the run. At 25% the wiper reads about 1.25 V
and the next A0 sample is about 256. **Stop** and **Replay** repeat the
changes at their original times. To change the starting position or
resistance, select the rim and choose **Edit values**. This resets the
simulation. Save the experiment to keep a personal copy.

In **Parts**, search for the same part and choose **Configure…**
to place it in your own circuit. The preview shows the resistances from
the wiper (2) to either end (1 and 3). The 3D reference illustrates one
possible package. Check your physical part's terminals and ratings separately.

In the simulation workbench, select a component on the board or in the project
tree and use **Inspect → Edit values**. Temporary wiring experiments stay
temporary until saved. In Code Studio, open the bench and double-click a
component in **Select** or choose it under **Parts**. Changing its values
invalidates the previous simulation and uses the circuit's normal save
and undo handling. Probing a pin and editing
the program remain separate actions.

In a model's component picker, open **Electronics** and use **Choose size…**
on an axial fan. Choose a frame and a compatible depth. The preview and name
identify the exact catalog item that **Add to model** will insert. **Add** on
the original card still inserts that exact part immediately.

### Component generators

[DeckComponentGenerators](docs/lib/component-generators.js) resolves a component
definition and its input values to an immutable variant. A placed instance
keeps its own ID, position, connections and edit history. Two 4.7 kΩ resistors
can share a variant and still be edited independently.

- `catalog(libraries)` adapts the four object catalogs. The model picker loads
  the registry on demand. A fixed entry takes no parameters and returns its
  existing part, helper or model ID. Geometry, placement rules and mass records
  stay in the original catalogs. Pass additional family definitions and
  their builders as `catalog(libraries, families, implementations)` to
  select among those assets without duplicating catalog entries.
- `DeckBoard.generators(DeckCircuitCatalog)` adapts the electrical definitions.
  Declare fields in [circuit_components.cjs](tools/circuit_components.cjs)
  using the units and keys in the [circuit schema](tools/circuit.schema.json).
  Leave unknown ratings unset. Use `showWhenEmpty` for blank editor inputs.
  Add `presets` in base units to offer shortcuts alongside a numeric field.
  The [axial resistor](docs/lib/axial-resistor.js) illustrates how a registered
  generator returns a drawing and accessible description in `properties.visual`.
  The configurator and canvas use the same generator. Keep artwork in trusted
  code and store only the supplied parameters in the circuit.
  Regenerate the site after changing these definitions.
- `create(records, implementations)` builds a registry for a new family.
  Each record has an `id` and an optional `reference` such as `helper`.
  Omitting `generator` makes the record fixed. A `selection` generator maps
  complete rows of `{parameters, component}` in `variants` to existing fixed
  entries. Use `options(id, partial)` to offer only combinations in that table.
  A `parametric` generator names an `implementation` registered by the host.
  Saved designs supply only data. Give each generator a positive integer
  `version` and increment it when the same inputs would produce a different result.

For example, the circuit editor can resolve one resistor and place two copies.

```js
const registry = DeckBoard.generators(DeckCircuitCatalog);
const part = registry.resolve('resistor', {
  resistanceOhm: 4700, powerW: 0.25, tolerancePercent: 1
});
const first = session.addComponent(part.definition, part.parameters);
const second = session.addComponent(part.definition, part.parameters);
session.updateComponent(second, {parameters: {resistanceOhm: 1000}});
```

Use `describe` and `defaults` to inspect fields. Use `validate` to normalize
inputs and `patch` to edit them. A null value clears an optional field.
The variant identity includes the definition ID, generator version and
normalized values in stable key order. It can be recomputed. Existing v1
circuits continue to store the definition ID and supplied parameters.

[DeckComponentConfigurator](docs/lib/component-configurator.js) renders the
same fields inline with `mount` and in a modal with `open`. Provide a label,
base unit, choices or bounds, optional default and any field hint in the
definition. Use `nominal` for a value needed to finish a draft. In a selection
table, put the broadest choice first. Subsequent choices are filtered by the
earlier fields. A changed choice clears any incompatible dependent value.
The host receives an immutable variant and the changed fields after validation.
Keep display units and preview state out of design files.

Run `node tools/check_generators.cjs` for examples of a fan selection table,
a parametric plate, validation failures, saved circuits and simulation.
Run `node tools/check_axial_resistor.cjs` to verify the generated markings,
catalog resistors, board drawings, restored variants and all 13 divider examples.
Run `node tools/axial_resistor.cjs` to rebuild the reference OBJ after changing
its geometry or the shared band palette, then refresh the catalogs and previews.
Run `node tools/check_potentiometer.cjs` for live inputs, replay, the
controller examples, loaded wipers, track tolerances and output conflicts.
The potentiometer uses a
bounded number field with `slider: true`. Set `sliderDigits` to limit the
precision of pointer adjustments while allowing exact numeric entry.
Run `node tools/check_configurator.cjs` for form round trips, conversions,
typed inputs and model size selection.
Run `node tools/check_designs.cjs` to verify the fixed catalog adapters.

### Adding a circuit example

Use [DeckCircuitTemplates](docs/lib/circuit-templates.js) for example names,
grouping and construction. Published pairings come from the circuit catalog.
Add a custom experiment there only when it needs extra parts or settings.
Use a stable ID and select its base circuit from the catalog. Keep any
workbench-specific scene in the starter so the general example stays reusable.

[DeckCircuitCreation](docs/lib/circuit-creation.js) prepares personal copies,
Code Studio projects and temporary wiring experiments. Keep source selection,
controller checks and workspace writes here. A new editor can use the same
functions without loading the My Circuits page.

Run `node tools/check_templates.cjs` to check the inventory, independent
copies, workbench starters and program assignments. Add `--full` to create
and reopen every programmable example and supported guide sketch. Use
`node tools/check_workbench.cjs --full` to exercise the guide simulations.

### Editing circuit connections

Model drafts and circuit sessions use [DeckEditHistory](docs/lib/edit-history.js).
Supply a stable snapshot through `read` and make each complete user action one
`change` on a private copy. Use `prepare` to validate and derive views, `save`
to accept or reject a revision and `publish` to install it. Undo and redo use
the same hooks. A rejected write leaves both stacks intact. Keep derived
views, scene objects, workers and file handles out of snapshots.

Edit the shared board and toolbar in [circuit-workspace.html](tools/workspace/circuit-workspace.html),
the lab in [laboratory.html](tools/workspace/laboratory.html),
the simulation controls in [circuit-transport.html](tools/workspace/circuit-transport.html),
the history controls in [circuit-history.html](tools/workspace/circuit-history.html),
the Parts panel in [circuit-parts.html](tools/workspace/circuit-parts.html)
and the connection panel in [circuit-connections.html](tools/workspace/circuit-connections.html).
In each page template, place `{{CIRCUIT_WORKSPACE}}` once. Place
`{{TRANSPORT}}` once outside the switchable panels and supply the page's
panels with `<template data-slot="…">` fragments. The generator's
`withSimulator()` assembles these at build time so opening a local HTML
file needs no template requests. Regenerate with `python3 tools/generate_pages.py`.

Call [DeckCircuitWorkspace.mount](docs/lib/circuit-workspace.js) once for an
interactive board. Use `workspace.open(data, options)` to create and attach
one [DeckCircuitSession](docs/lib/circuit-session.js) per circuit. Code Studio
uses `DeckCircuitWorkspace.prepare` and `workspace.attach` to share a circuit's
history across operating states. Read the immutable design from
`session.data`, the selected electrical state from
`session.result` and the complete list of issues from `session.diagnostics`.
Use `setOperatingState` to switch views without saving or changing history.
The workspace owns the active tool and board selection. The simulation panel
owns readings and frames. [DeckCircuitPerspectives](docs/lib/circuit-perspectives.js)
binds the instruments, scene controls and timeline once for that panel.
The host supplies the program source and save policy.

Use [DeckBoardContacts](docs/lib/board-contacts.js) for presentation.
`forResult(session.result)` describes the physical wiring. For probes use
`forResult(plan.resolved)` so a simulated open circuit changes the displayed
path. Keep the original contact key as the option value and in saved designs,
recordings and exports. Derive wire colors from the current layout, since
two layouts can share one resolved state.

Use `workspace.draw()` for the first view of an attached circuit. After
that, the workspace subscribes to accepted session changes and updates
the canvas, inspector and simulator together. Detaching removes the
subscription. Keep page-specific status and navigation in the host.
`workspace.simulation(options)` creates the shared panel on first use.
The program source and layout stay bound to the workspace. Changes to
settings and requests to save a recording use the active circuit session.
The workspace binds the history and view controls to its
[DeckBoardCanvas](docs/lib/board-canvas.js). The canvas keeps the view
across redraws and fits a newly opened session.
The workspace binds [DeckCircuitTools](docs/lib/circuit-tools.js) to handle
taps, keyboard shortcuts, pending wires and selection. Use `workspace.tools`
for actions from other panels. [DeckCircuitParts](docs/lib/circuit-parts.js)
owns the picker, selected component form and instance list. Use
`workspace.parts.choosePart(id,true)` to open a part and center it on the board.
[DeckCircuitWires](docs/lib/circuit-wires.js) owns the connection list and
routing controls. The wire editor and canvas use
`DeckPlacement.previewWire` and submit the same `moveWireEnd` session command.
[DeckCircuitInspector](docs/lib/circuit-inspector.js) shares the named contact
picker with the wire editor. Use `workspace.inspector.open(ref,true)` to
select and locate a contact. The host reveals the panel in `showInspector(ref)`
and can supply `selectState(state)` to coordinate state changes with its own
navigation. The inspector reads physical details from `contacts.inspect(ref)`
and accepts simulation snapshots only for the current resolved state.
It shares the panel's worker and clock.
Supply `onSelection`, `onProbe`, `showParts`, `showConnections` and
`showSimulation` as needed to coordinate the host UI.
Code Studio supplies `edit(command)` so edits, undo and redo all wait for
the same save check. Drag previews and navigation stay out of history. A valid
drop calls one session command. Register workspace listeners through
`workspace.listen`. Pass `workspace.signal` to tools that manage their own
listeners. Call `workspace.dispose()` when removing the board.
Use `DeckBoardView.thumbnail` for static previews.

[DeckSimulationSync](docs/lib/simulation/sync.js) coordinates the canvas
and simulation panel. The panel plans from the session's resolved state.
Use `panel.plan` for the active controller, including in Code Studio.
Layout-only edits keep the same immutable electrical result. Repainting
the SVG restores probes and overlays without restarting a worker.
Instance labels can change without altering the inputs of a recording.
Use `workspace.show()` after a lazy load or to resize a reopened bench.
Keep the simulation attached when switching panels. Use
`workspace.detach()` when dropping a target and
`panel.programChanged()` for a new program. Keep asynchronous work scoped
to its inputs. A file lookup and a run have separate lifetimes. Run
`node tools/check_workbench.cjs` to test delayed builds and source reads,
stopped workers, state changes, redraws and rejected saves.

[DeckProgramWorkspace](docs/lib/simulation/program-workspace.js) selects
the active source and manages the shared [program actions](tools/workspace/program-actions.html).
[DeckProgramEditor](docs/lib/simulation/program-view.js) binds Code Studio's
active tab and mounts the embedded editors on demand. Keep text undo
separate from circuit edits. Use the [program session](docs/lib/simulation/program-session.js)
for all builds and diagnostics. Run `node tools/check_programs.cjs` to check
the complete guide, personal file, breakpoint and recovery workflows.

Use the session commands for every edit, including `connect`, `moveWireEnd`,
`routeWire`, `updateComponent` and `setSimulationSettings`. A component form
or an optimization that also changes passive values takes one undo step.
Each edit, undo and redo checks placement and resolves every state, including
states hidden by a wiring guide. Invalid changes leave the last revision and
both history stacks intact. Electrical warnings remain visible during repairs.

Open one [design store session](docs/lib/design-store.js) per saved file
and pass it as the persistence adapter to `DeckCircuitSession.open`. Share
it across operating states. My Circuits and the personal workbench queue
snapshots synchronously. Await the editing session's `save()` before navigation.
Code Studio uses `store.session(entry,{confirmed:true})` so history advances
only after a successful transaction. Retry a rejected command through history.
A temporary wiring experiment omits persistence. **Save to My Circuits**
creates a separate circuit and program together.

Bind [DeckDesignRecovery](docs/lib/design-recovery.js) to the active editor.
Dispose the binding when switching documents. A focus check detects changes
without adopting a new write token. The VFS checks the original file again
inside the write transaction. Recovery copies protect only the exact snapshot
that was copied. Run `node tools/check_infrastructure.cjs` to exercise failed
writes, competing editors, copy races and confirmed undo recovery.

For previews and template construction, use
[DeckPlacement](docs/lib/placement.js), which applies the shared
[connection rules](docs/lib/circuit-connections.js).
Dragging or moving an end by name targets the exact hole or terminal.
When creating a new lead, selecting an installed pin or its intermediate
header can choose the nearest exposed hole on the same clip.

Check each proposed plug against every state in which it is present. A confirmed
rail span asserts continuity without consuming a socket. Component footprints
are permanent. Automatic routing reserves the entire strip across all states,
including explicitly open contacts, requirements and bus lines. Keep geometric
coverage checks in the placement library and use the resolver for electrical
connectivity. Run `node tools/check_designs.cjs` to verify these rules.

### Breadboard geometry

[Board definitions](tools/breadboards.cjs) generate the socket IDs, physical
coordinates, terminal strips, rail segments and default test leads in the
circuit catalog. The [shared geometry library](docs/lib/board-geometry.js)
projects those coordinates for drawing, placement, hit testing and routing.
Select the board in **Parts** to see its socket count, strip
count and pitch. The default MB-102 has 30 numbered columns and 400 sockets.
The [full-size board](docs/electronics/830-point-full-size-breadboard.html)
has 63 columns and 830 sockets, following the
[split-bus layout](https://www.sparkfun.com/breadboard-full-size-bare.html).
Each power rail has a break between sockets 25 and 26. Check continuity
with power disconnected before confirming a span on the actual board.
Use a jumper to connect the two halves only where the circuit calls for it.

The [placement library](docs/lib/placement.js) tries the actual footprints
and connected leads. The full-size board has the same depth as the mini.
If a module covers every socket beside its pins, it may still need external
leads. Run `node tools/check_designs.cjs` to compare board choices, retained
connections and explicit board assignments across the catalog.

When adding a layout, define the terminal banks, spacing and rail segments
from the specific board and register its component and simulation capability.
Keep socket IDs stable. A rail segment limits which spans the user may
confirm. Only explicit links establish rail continuity. See
[breadboard placement](CIRCUITS.md#breadboard-placement) for the coordinate
convention and checks.

### Resolving a circuit state

Select a contact in **Inspect** to see its net and any identifiable
supply. The panel lists problems by state and contact. Opening a switch
can change both the connected contacts and the supply feeding a load.

The editor, circuit viewer, Code Studio and simulation planners use
[`DeckCircuit`](docs/lib/circuit.js) for electrical connectivity. Resolve
once per circuit revision and reuse the read-only view for that state.

```js
const view = DeckCircuit.resolve(doc, DeckCircuitCatalog, state);
const plan = DeckSimulation.planResolved(view, DeckCircuitCatalog, false, options);
```

- `resolveAll(doc, DeckCircuitCatalog)` validates and copies the document once
  for all states. Each view exposes the active `parts`, `links`, `buses` and
  `requirements`. Save contact IDs such as `pico/6`. Net numbers are local
  to a view and may change after an edit or fault.
- Use `connections(contact)` for direct attachments, `connected(a, b)` for
  continuity and `group(net(contact))` for all pins and wires on a net.
  A cable occupies its connectors. Use `peer` or `cabled` to inspect its
  ends because the internal conductors are unspecified.
- `powerSource(contact)` identifies a declared USB feed or a DC positive
  rail, including branches through intact fuses. `fusedNets(n)` lists those
  branches without merging them. Competing feeds have no unique source.
  Device models account for loads across converters.
- `openContact(contact)` and `openSwitch(part)` derive fault views without
  editing the original. Inspect `plan.resolved` when probing a simulation
  with a fault. Only serializable routing data goes to the worker.
- Electrical conflicts block a run. Some signal experiments allow an open
  path so its effect can be observed. Connection tests require every check
  to pass. Diagnostics include the rule, severity, state, affected contacts
  and, when available, nominal voltage and limit. These checks cannot
  establish hardware safety or predict when a fuse will trip.

Run `node tools/check_circuits.cjs` and `node tools/check_invariants.cjs` after
changing circuit resolution. Use `node tools/check_coverage.cjs --full` to
exercise the resulting plans in the worker.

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
each run 65 programmable wiring examples. The bare ESP-12E profile checks its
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
support** and compare the two `Wire.begin` calls. Each board has 65 programmable wiring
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
**Try a simulation…**, select **Create copy** and open **Controls**.
Press **Run** and use **Environment** to change what the program senses.

- **Pico 2 · Distance-controlled servo** starts with a target at 500 mm.
  Drag the yellow target toward the sensor or move **Target distance** to
  160 mm. The program commands the SG90 to turn when the VL53L0X reads
  less than 300 mm. Move the target off the beam to return to center.
- **Nano V3 · Sweep an ultrasonic sensor** turns the HC-SR04 with an SG90.
  Compare **Aim** with the last echo. The shaft continues to turn between
  measurements. Set **Back wall** to zero and move the target aside to
  see the sketch time out.
- **DUO · Obstacle stop** runs a guarded controller program. After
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
   · RAT-01 Sprint** simulation and select **drive-on**. Open **Lab →
   World → Physical world**. Choose **Ramp crossing**, then **Run**.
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
   Edit starting positions while idle. Move the yellow target live and use
   **Save run** to repeat the timed inputs. Selecting a layout replaces the
   objects, target and wall settings. **Undo** restores the last edit.

### Try a collision

Open the [workbench](docs/simulation.html) and choose a starter. The
**World** tab shows the map, current object heights and speeds, and the
most recent contact. From **My Circuits**, choose **Lab → World** and open
**Physical world** to edit the scene.

- **Rover push** places a 50 g ball in front of a Nano-controlled rover.
  Run for about a second. Watch the orange ball and compare chassis travel
  with ball position. Stop, reset and change the mass to 1,000 g. Run the
  same program and compare the distances at the same time. The 1,500 mm
  wall gives the range sensor a return above the low ball.
- **Rolling obstacle** rolls a ball across the Pico 2 distance sensor.
  The servo turns as the ball passes through the beam and returns when
  the beam clears. Pause and move the timeline to inspect the reading
  and servo response together.
- In **Pan and tilt**, select **World → Physical world → Drop onto a
  part**. A ball falls onto a blue contact sphere attached to the cradle.
  Move the sphere using local offsets or choose another part. Add several
  spheres to approximate a shape. To test a landing, place contact
  spheres on the underside first, then choose **Mechanics → Free flight**
  and **Apply test**. The scene supplies gravity.
- **Two-ball impact** launches one ball at another. Change the launch
  velocity, grip or bounce and plot velocity, kinetic energy and contact
  impulse under **Signals → Collisions**. Positive Y velocity points
  rearward. A ball at rest on the floor has center Z equal to its radius.

Only the designated shapes make contact. Meshes can pass through each
other. These [collision models](CIRCUITS.md#collision-detection-and-moving-objects)
are approximations for testing behavior and comparing scenarios.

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

**Simulation details** lists the selected program, runtime, device models
and wiring status. Both examples run precompiled WebAssembly offline with
modeled Arduino calls. Timing has not been validated against hardware.
Faults affect only the test. Stop and save a run to replay the same inputs.

### Try the motion simulation

1. Open [My Designs → Circuits](docs/user_circuits.html), choose **Try motion
   sensor** and **Create copy**. This saves an editable circuit in this browser.
2. Choose **Lab → Serial**, press **Run** and wait for `Ready`. Choose **Trigger
   motion**. OUT and D9 go high together and the sketch prints `Motion`.
   Extending the pulse keeps the signal high without another rising edge.
3. Use **Pause** and **Step 10 ms** to inspect the traces. **Stop** ends the
   run and **Replay** repeats its inputs. **Reset** clears the run.
4. In **Controls**, check **Simulate a broken OUT lead**, run and trigger again. OUT goes high
   while D9 floats. The sketch is suspended. Clear the checkbox to restore
   the original path. This fault never changes the saved circuit.
5. To test a real edit, select the OUT wire in **Wires**, choose
   **Route via breadboard**, then rerun the sketch. Jumpers on the same
   five-hole clip preserve the signal. Wiring changes save automatically.

### Debug a controller program

1. Open the [Simulation workbench](docs/simulation.html), create **Nano RC
   filter** and choose **Debug → Start debugging**. Execution pauses before
   the first statement in `setup()`. A debug session starts at virtual time
   zero. Use **Run** separately when you want to make a recording.
2. In the debugger, click the line number beside `Serial.print("A0 ");` in
   `loop()`. Click **Continue**. At the breakpoint, expect **100 ms**, the
   global variable **high** set to true and about **3.16 V** across the
   capacitor in **Electrical**.
3. Return to **Debug** and click **Step over** twice. Open **Serial** to see
   `A0 646`. On the next cycle, D9 goes low and the capacitor discharges.
   **Continue** stops at the breakpoint again. Click the same line number
   to remove it.
4. Use **Step into** to enter a sketch helper, **Step over** to finish its
   call, or **Step out** to return to its caller. Breakpoints in a helper
   still stop execution. Select a frame under **Call stack** and type
   comma-separated variable names under **Watch names** to filter the
   display. An empty watch field shows all available values.

In any editor, select **Debug** beside the code. The cursor follows the
paused Arduino statement. While paused, click an executable line number
in the editor or debugger to toggle a breakpoint. Use **Show debugger**
to return to the controls. Editing the code ends the session and clears
its breakpoints. Native bundled examples use the editable source when
opened with **Program**.

For MicroPython on the Pico 2, DUO or a simulated Pi, use **Next sleep**
to advance from one virtual wait to the next. Inspect pins, sensor data,
serial output and motion at those instants. Python source breakpoints and
local variable inspection are unavailable. See the [debugger details](CIRCUITS.md#firmware-debugging).

### Edit and run a controller program

1. Open a programmable circuit in **My Designs → Circuits** or the
   workbench. Choose **Program** in the view bar. A wiring guide
   opens its editable example automatically. To select a different file,
   choose **Close** in a saved project and use the file selector in
   the **Program** tab.
2. **Verify** checks the text. **Compile simulation** prepares a virtual build.
   **Run** and **Debug** use the open draft immediately. The editor marks
   compiler errors with a location when available. **Ctrl+Enter** or
   **⌘+Enter** runs, pauses or resumes. Switching panels keeps the draft.
3. **Ctrl+S** or **⌘+S** uses the save action beside the code. **Verify
   and save** updates an assigned file for every circuit using it. **Save
   and assign** gives an example a private file. A temporary guide uses
   **Save to My Circuits** to keep the wiring and program together.
4. If verification fails or the source changed elsewhere, use **Save draft
   copy** in a personal circuit to keep a separate file in this browser,
   even with syntax errors. It leaves the assignment unchanged. **Download
   draft** exports the open text. Close the editor and reopen the saved
   file to compare. Use **Revert** to return to the text you opened.
5. For a recording you can reopen later, save the program, run it again
   and use **Save run**. Replay checks that the source still matches.

To try the same controls with multiple file tabs in Code Studio, follow
the Blink example below.

1. Open `docs/ide.html` directly. Choose **New · Blink an LED** under
   **Circuit** and click **Create copy**. This creates a personal Nano V3
   circuit, assigns a private `Blink.ino` and opens the sketch beside its bench.
2. Click **Run**. The D9 LED changes state once per second.
   Replace **both** `delay(1000)` calls with `delay(200)`. **Verify** checks the
   active tab and points to errors. **Compile simulation** prepares the virtual controller.
   **Run** builds as needed and starts again from time zero.
   Now the LED changes state every 200 ms, five times as often.
3. Add `Serial.begin(115200);` to `setup()` and `Serial.println(millis());`
   after the HIGH write. Inspect the serial
   monitor, the LED current and the signal traces. Use **Pause**, **Step**
   and **Stop** on the simulation bar. Editing the sketch or switching
   source files clears its run. Hiding the bench keeps it running.
4. Runs in Code Studio use the open tab, including unsaved edits. Use
   **Save** to write the current tab as a file. **Save and assign** verifies
   the program before saving and associating it with the selected circuit. In **My Designs → Circuits**
   open the same design and choose **Lab → Program**.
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

### Put a program on a controller

Open [the programming manual](docs/controller-programming.html) directly
or choose **Wiring → Controller programming manual**. It works offline,
including without JavaScript. External links point to the tool downloads
and manufacturer instructions for initial setup.

- From a wiring diagram, scroll to **Setup and first test**. When code
  is available, download the example or copy the listing. The **Program**
  link opens the instructions for that exact board. Some ESP guides use
  MicroPython even though the simulator uses Arduino sketches.
- In the **Program** editor choose **Put on controller** for instructions
  based on the physical board. **Download draft** saves the open file
  including unsaved edits. Opening the manual keeps your draft in place.
  Opening the instructions leaves hardware untouched. **Hardware serial**
  opens a separate monitor for communicating with an existing program.
- For a robot, follow the build guide's commissioning sequence. Use
  `duo.py` for the physical Pico 2 and `Stride.ino` for the classic Nano.
  A virtual controller swap leaves the physical wiring unchanged.

The [deployment notes](concepts/circuits/controller-deployment.md)
describe the browser and desktop integrations and remaining board tests.

### Verify a transfer and monitor physical hardware

Open **Hardware checks & recovery** in **Program → Put on controller**
or **Serial → Hardware serial**. Both show the same recent checks for
the selected board type in this workspace. Confirm the physical device
each time. Isolate loads before connecting. A reset can start a program.

1. For a classic Nano or supported ESP board, select the build or export,
   identify the controller and choose **Verify only**. This compares the
   selected range and its padding without writing flash. For Pico 2, use
   **Check destination** to compare a named file with the open buffer.
   Raspberry Pi OS transfers include SFTP readback.
2. To check a running program, match the baud rate in **Hardware serial**.
   Choose **Exact line** and enter a message such as `READY`, or choose
   **Numeric range**, enter a prefix such as `lux=` and set both limits.
   **Watch next lines** checks new LF or CRLF lines. Arm it before opening
   the port or during capture. The first valid numeric value decides the
   result. Pico 2 also supports this check during **Run once**.
3. **Pause display** keeps capturing. A timeout ends the check only.
   Use **Record observation** to record what you saw, including results
   from a Pi terminal. **Download report** exports the latest operation,
   results and up to 32 events as JSON. **Download log** saves retained
   serial text separately. Review both before sharing.
4. After an interrupted operation, inspect the hardware and follow the
   [recovery instructions](docs/controller-programming.html#hardware-checks)
   for that board. With tab storage available, an inspection warning
   survives reload for that board type. **Acknowledge inspection** clears
   the warning. It cannot certify the device or resume a transfer.

Reports stay in memory until you leave the workspace. A successful byte
comparison or expected output alone cannot establish safe operation.
Physical board qualification remains pending.

### Deploy Python to Raspberry Pi OS

Open the [Pi 5 light sensor example](docs/simulation.html?template=electronics_raspberry_pi_5--electronics_bh1750_gy302&panel=program)
or a circuit with a Raspberry Pi 2, 3, 4, 5 or Zero 2 W. Stop simulation
and choose **Program → Put on controller**. The hardware copy starts with
the original Python 3 wiring example when available. Edit it, paste your
own code or choose **Copy open draft** and port the simulator's MicroPython
calls. This preserves your simulation. Review every pin after rewiring.

- **Download main.py** works offline. Save it in a new directory on the Pi.
- For a headless Pi, see [pair a Pi with OpenSSH](tools/firmware/README.md#pair-a-pi-with-openssh).
  **Transfer to Pi** copies a reviewed file to a new directory and checks
  the returned bytes. Credentials stay with your system SSH client.
- Check the packages and hardware before choosing to start the program in
  a Pi terminal. Stopping simulation leaves physical programs running.

The [Pi deployment manual](docs/controller-programming.html#pi-deployment)
explains startup and recovery. Run `node tools/check_pi_deployment.cjs`
for listing and editor checks. Add `--local-sftp` to exercise OpenSSH over
local pipes with no network or physical Pi.

### Compile real Arduino Nano firmware

From the [Nano servo example](docs/simulation.html?template=electronics_arduino_nano_v3--motor_sg90)
or a personal Nano circuit, stop simulation and open **Program → Firmware
builds**. Choose the ATmega328P processor setting, including the old
bootloader option when appropriate. **Prepare build** captures the exact
open sketch with unsaved edits. **Compile simulation** remains independent.

Follow the [local builder setup](tools/firmware/README.md) to use Arduino
CLI with Arduino AVR Boards 1.8.8. Run `node tools/firmware/build.cjs --check`
from this checkout to check both processor profiles and see available libraries.

With the optional Chrome extension paired on macOS or Linux, click
**Deck2000 Builder** on the toolbar once with **Firmware builds** open.
Check the tool versions, review the prepared sketch and choose **Compile
locally**. Confirm each build. **Cancel request** stops a pending build.
**Disconnect** removes the integration from that page. Other browsers can
download a request and import the helper's result file. The site and
simulation work offline without the helper.

**Local history** stores build records in `/firmware_builds/` in browser
storage. Select a result to inspect the compiler log, navigate diagnostics,
compare memory use and download the application HEX for the current draft
and processor. Changing source or wiring can make a previous build stale.
Choose **Review upload** to open the browser uploader with that build and
processor selected. Arduino IDE remains available for manual uploads.

### Flash a classic Arduino Nano in the browser

The experimental [Nano upload workflow](docs/controller-programming.html#nano-flashing)
supports the 16 MHz Nano V3 with an ATmega328P and either of the standard
[Arduino AVR Boards 1.8.8 bootloaders](https://github.com/arduino/ArduinoCore-avr/blob/1.8.8/boards.txt).
Use a secure desktop browser with Web Serial and a working USB serial driver.
The site can run from disk. Compilation requires the [local builder](tools/firmware/README.md).
No hardware qualification has been performed yet.

1. Back up the program, secure the mechanism and disconnect loads and RX/TX
   peripherals with power off. USB, reset and timeouts can start a sketch.
   Use a simple serial message for your first test. Close serial monitors.
2. In **Program → Firmware builds** compile the current trusted .ino file.
   Select **ATmega328P** for Optiboot 4.4 at 115200 baud or **ATmega328P
   (Old Bootloader)** for ATmegaBOOT 1.16 at 57600 baud.
3. Choose **Review upload** or **Program → Put on controller** with the
   matching processor. Check the build time, HEX checksum and address range.
   The uploader requires the latest successful result for these inputs.
   A newer failed build blocks uploading that older result. Build again
   after changing the wiring, assignment, sketch, dependencies or toolchain.
4. Choose **Choose Nano port → Reset and identify**. Check the board and
   reported signature. A bootloader can report the same signature on
   different boards. Confirm replacement, then select **Flash and verify**.
   Keep the tab visible and USB connected through readback.
5. The sketch may start immediately. Check its output in **Serial → Hardware
   serial** at the sketch’s baud rate. If interrupted, leave loads isolated
   and recover with Arduino IDE using the correct processor.

Only application pages below 0x7800 are eligible. No erase-all, fuse,
EEPROM or bootloader writes are available. Standalone HEX files, Nano Every,
ATmega168, custom bootloaders and simulator-only robot programs use manual
routes. For STRIDE use the hardware source in the build guide.

### Flash ESP firmware in the browser

The experimental [ESP workflow](docs/controller-programming.html#esp-flashing)
is available in the shared **Program → Put on controller** panel. Try the
[ESP32-S3 example](docs/simulation.html?template=electronics_esp32_s3_devkitc_1--electronics_bh1750_gy302).
Use a desktop browser with Web Serial in a secure context. The loaders ship
with the offline site. The Arduino IDE and board packages run separately.

1. Back up the board. Isolate loads with power off, secure the mechanism
   and check the manufacturer’s board and pin documentation. USB and resets
   may start a program. Start with a simple serial message.
2. Choose **Download draft** if you want to use your current sketch.
   Review the source and build it in Arduino IDE for the exact board and
   options. Choose **Sketch → Export Compiled Binary**. Close serial tools.
3. Stop simulation and drop the trusted files together into **Put on
   controller**, or focus the drop area and paste the copied files. The panel
   shows the export name, replaceable sectors and SHA-256 of the bytes before
   sector padding. External binaries have no verified link to the current
   draft. Rebuild and reimport after editing.
4. Choose the port. On a USB-to-UART board, **Reset and identify** requests
   download mode. If needed, put the board in download mode manually after
   choosing the port and select **Already in download mode**. For the
   [Heltec V4.2](https://docs.heltec.org/en/node/esp32/wifi_lora_32/index.html)
   use native USB Serial/JTAG. Hold PRG, tap RST and release PRG **before**
   choosing the port. Use manual identification.
5. Check chip, carrier revision, flash capacity and firmware. Confirm the
   scope and select **Flash and verify**. Keep the tab visible and USB
   connected throughout the transfer and byte comparison. Reset manually
   after verification and check **Serial → Hardware serial**. On interruption,
   keep loads disconnected and restore trusted firmware in download mode
   using Arduino IDE.

| Board | Accepted Arduino export and limits |
| --- | --- |
| ESP32-S3-DevKitC-1 | USB-to-UART port, 4, 8 or 16 MB quad flash. Match module PSRAM. |
| Heltec WiFi LoRa 32 V4.2 | Native USB, ESP32-S3R2 with 16 MB flash and 2 MB PSRAM. |
| D1 Mini ESP8266 USB-C and NodeMCU LoLin V3 | Sketch .bin including eboot at zero, 4 MB, DIO, 40 MHz, 2 MB filesystem. |
| D1 Mini Lite ESP8285 | Sketch .bin including eboot at zero, 1 MB, DOUT, 40 MHz, 64 KB filesystem. |

Both S3 profiles take a **.merged.bin** or the matching **.ino.bin**,
**.ino.bootloader.bin** and **.ino.partitions.bin**. Only the application
at 0x10000 is updated. The installed bootloader and partition table must
match the export and the boot selection must be factory or default ota_0.
Use Arduino IDE for initial installation or layout changes. Secure boot,
flash encryption, custom layouts, bare ESP-12E carriers and OTA updates
are outside this browser workflow.

Run `node tools/check_esp_flash.cjs` to test image validation, serial traffic,
confirmation and recovery with a simulated device. Physical qualification
of all five boards is still pending. See the [loader provenance and license](docs/lib/simulation/vendor/esp-flasher-stub/README.md).

### Run a draft or save a file on a Pico 2

Use the **non-wireless Raspberry Pi Pico 2** with standard
[MicroPython firmware](https://micropython.org/download/RPI_PICO2/),
a USB data cable and a browser with [Web Serial](https://developer.mozilla.org/en-US/docs/Web/API/Serial/requestPort).
First-time UF2 installation and other controllers still use the
[programming manual](docs/controller-programming.html). If Web Serial is
unavailable, use the same manual for the Thonny workflow.

1. Back up the board, disconnect actuator power and secure moving parts.
   Close other serial tools. Connecting USB may start the installed program.
2. Open a [Pico 2 light sensor example](docs/simulation.html?template=electronics_raspberry_pi_pico2--electronics_bh1750_gy302).
   Stop simulation. In **Program**, try a temporary draft containing only
   `print("Ready")`. This first test needs no sensor. The selected .py
   buffer includes unsaved changes. Simulator verification is a separate
   action and may reject hardware-specific APIs.
3. Choose **Put on controller → Choose Pico 2 port**. Verify the USB
   selection before pressing **Interrupt and identify**. This sends Ctrl+C
   and runs an identification probe. Check the reported board and firmware.
4. Choose **Review run → Run once on Pico**. Look for `Ready` in the
   physical output. This executes the preview in the current interpreter
   without installing the draft. The program itself can change files,
   pins or hardware. For examples defining a loop, check **Call run()**
   only when you want Deck2000 to append that call for this run.
   **Interrupt program** requests Ctrl+C. A script can ignore it.
5. To copy the original editor text, use a root module name such as
   `light_test.py` and **Check destination**. Review the exact file.
   **Save file to Pico** creates it without starting it. For an existing
   file, use **Download existing file** before **Replace file on Pico**.
   Deck2000 stages the bytes, checks the destination again and compares
   the final readback. The transfer accepts a single UTF-8 source up to
   64 KiB, subject to free board memory. Startup filenames are protected.
6. Use **Disconnect** when finished. Closing the panel or hiding the page
   can interrupt a transfer. Disconnecting cannot stop hardware. If a
   write was interrupted, check the destination and `/_deck2000/transfer.tmp`
   in Thonny. Recover your data before removing the staging directory.
   Reconnect and verify the board again. No write retries automatically.

Virtual DUO programs stay on the build-guide route. The
[protocol tests](tools/check_pico.cjs) run with `node tools/check_pico.cjs`
using a simulated USB port and the bundled MicroPython interpreter. They
cannot establish physical wiring, firmware or timing compatibility.

### Read and send real serial data

1. Secure the mechanism, isolate actuator power and check the physical
   board. Opening a port can [restart the running program](https://support.arduino.cc/hc/en-us/articles/4839084114460-If-your-board-runs-the-sketch-twice).
   Close any other tool using the port.
2. Open **Serial → Hardware serial** in the workspace or use **Program →
   Put on controller → Hardware serial** on boards with a serial route.
   The circuit identifies the intended board. USB IDs can belong to a
   generic adapter, so verify your selection independently.
3. Match the baud rate in your program and click **Choose port and read**.
   The monitor shows incoming UTF-8 text and byte counts. It keeps the
   last 32,768 characters in memory. Simulation, replay and saved
   measurements stay separate. Use **Measurements** for timestamped CSV.
4. For a known device command, check **Enable sending to this device**.
   Enter one line and choose no ending, LF, CR or CRLF. Click **Review
   send** and inspect the text and byte count, including the ending.
   **Send to device** writes it once. Check the device's response before
   continuing. An interrupted write may have reached the device.
5. **Disconnect** releases the port and leaves the log visible. Closing
   the monitor discards the log. Hiding or leaving the page also disconnects.
   A running controller can continue moving after the port closes.

[Web Serial](https://developer.mozilla.org/en-US/docs/Web/API/Serial/requestPort)
requires a compatible browser and a secure context. When unavailable,
use the board's external serial monitor. The offline simulator, manual and
CSV import still work. Use **Put on controller** for deployment options.

The [connection service](docs/lib/simulation/hardware.js) allows one
owner at a time per page. Run `node tools/check_hardware.cjs` to test
ownership, interruptions, reviewed writes and cleanup with simulated ports.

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

For a new application page, reuse `storageScripts` in
`tools/generate_pages.cjs`. Set `data-vfs-workspace` on the VFS script and
await `window.vfsReady`. Keep file paths absolute. Non-path keys hold UI
state and stay out of listings and exports. The following creates a file
once and protects a later edit from stale writes.

```js
const storage = await window.vfsReady;
await storage.mkdir("/Blink/");
const path = "/Blink/Blink.ino";
const original = await DeckFiles.commit(storage, path, "void setup() {}\n");
const saved = await DeckFiles.commit(storage, path, "void setup() {}\nvoid loop() {}\n", original);
```

Keep the returned revision for the next save. When opening an existing
file, obtain the initial revision with `storage.fileSystem.readFile(path)`.
The [shared file helpers](docs/lib/workspace/files.js) retain the bytes,
modification time and file identity. The VFS checks these inside its write
transaction. After a conflict keep the draft available for recovery.

Personal designs use `DeckFiles.read` and `write` with their own validators.
The [simulation documents](CIRCUITS.md#simulation-experiments) use
`DeckFiles.simulation` to share the same checks. Read before saving. Only
a missing file gets a default value. Malformed files stay untouched.

### Offline application dependencies

- Use [DeckResources](docs/lib/resources.js) to load shipped scripts relative
  to the site root. Use `scripts` for a batch of classic scripts in execution
  order. Await individual `script` calls when the next request must wait for
  a successful load. Use `download` for a Blob or `json` for a document.
- Register a new simulation library in [dependency order](#simulation-architecture).
  The circuit designer, Code Studio and headless simulation checks use this
  inventory. Keep MicroPython and model catalogs lazy. A module running
  inside a worker also needs its trusted definitions in the corresponding
  [firmware backend](docs/lib/simulation/firmware.js).
- Use [DeckWorkers](docs/lib/simulation/workers.js) for worker lifetimes.
  The caller terminates a live worker returned by `start`. The factory
  terminates single-reply requests on completion, timeout or cancellation.
  Close the factory to cancel pending requests and release the script URL.

### Maintaining the workspace pages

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

Find the [prototyping PCBs](docs/electronics/prototyping-pcbs.html) in Electronics.
Use the colored OBJ for placement and the STL for a plastic fit check.

| Search | Board | Hole grid | Oval pads per end | Mounting centers | Weight |
| --- | --- | --- | --- | --- | --- |
| PCB 2x8 | [20 × 80 mm](docs/electronics/prototyping-pcb-20x80x1-6-mm.html) | 6 × 28 | 4 | 16 × 76 mm | Bare board unweighed |
| PCB 3x7 | [30 × 70 mm](docs/electronics/prototyping-pcb-30x70x1-6-mm.html) | 10 × 24 | 8 | 26 × 66 mm | 6 g measured for one bare PCB |
| PCB 4x6 | [40 × 60 mm](docs/electronics/prototyping-pcb-40x60x1-6-mm.html) | 14 × 20 (provisional) | 12 (provisional) | 36 × 56 mm | 7 g measured for one bare PCB |
| PCB 5x7 | [50 × 70 mm](docs/electronics/prototyping-pcb-50x70x1-6-mm.html) | 18 × 24 | 16 | 46 × 66 mm | 10.25 g measured for one bare PCB |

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

In the model editor, choose **Electronics → Prototyping PCBs**. These blank
boards have no predefined circuit or controller wiring. Their OBJ references
live in `docs/components/` and their printable fit samples in `docs/components/fit/`.

To rebuild the geometry, run `python3 tools/perfboard.py` with NumPy and
manifold3d installed. Keep board specifications in `docs/components/library.json`
in sync, then run `python3 tools/update_models.py`. Refresh the simulation
geometry and site as described below.

### Component weights

Look for grams and **measured** or **estimated** on library cards, overviews
and 3D views. [Parts](docs/deck2000_parts.html) also offers a
[CSV of print volumes, weights and their sources](docs/parts/masses.csv).
Open an estimated part's overview for the calculation. A label ending in
**together** covers the named set once. A missing hardware weight is unknown.
The [component mass concept](concepts/circuits/component-masses.md) explains
the density calculation and how simulations use the weights.

### Resolving physical properties

The [shared physical calculations](docs/lib/simulation/physical.js) serve
the assembly editor, offline workers and DUO fixture compiler. Weight and
geometry have separate sources. A motor can have a measured weight and
still use a uniform box to approximate its mass distribution.

- `DeckPhysical.snapshot` copies the catalog weight and status when linking
  an assembly. `resolve` uses that saved value or a personal override. A
  simulation estimate can fill an unweighed helper. An explicit blank stays
  unknown. A variant inherits neither its base shape nor its base weight.
- `summary` separates measured and estimated contributions and lists omitted
  bodies. `properties` returns the known mass in kg, center in mm and tensor
  in kg·m² about that center. The tensor order is XX, YY, ZZ, XY, XZ, YZ.
  `about` shifts it to another reference point, such as a rover axle.
- The [shape compiler](tools/simulation/build_shapes.cjs) uses a calibrated
  body from `docs/parts/mechanics.json` when available. Otherwise it integrates
  the printed solid or uses the helper's bounding box. The generated
  `DeckPhysicalCatalog` stores local centers in mm and tensors per unit mass
  in mm². A measured body without a shape acts as a point at its placement.
  DUO requires known geometry and weight for every member of its rigid groups.

The DUO fixture now uses the same local tensors as personal models. Its
simulation revision changed. Older DUO recordings remain in storage. Run
DUO again to record or calibrate against the new fixture.

### Updating component weights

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
node tools/check_physical.cjs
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

- Maintain physical deployment profiles in `docs/lib/simulation/deployment.js`
  using the controller definition IDs in `docs/lib/capabilities.js`. Keep
  physical toolchains and board options independent of the simulator's
  program modes. Declare `example.language` on any wiring example that
  uses a different language from the board's default. The shared editor
  panel and `tools/controller_manual.cjs` use the same instructions.
  Generate `docs/controller-programming.html` with the site. Its fragment
  links use the electronics overview slugs. Run `node tools/check_deployment.cjs`
  to verify board coverage, guide downloads and program panel targets.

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
  Keep object links in the generator and the common context bar, fullscreen
  controls and gallery return handling in `docs/lib/object-navigation.js`.
  The viewer reuses the article navigation. Keep the main 3D workspace in
  the page layout and reserve modal dialogs for temporary tasks.
- The canonical origin comes from `docs/CNAME`. The check compares generated
  files and crawls local HTML links, images, downloads and structured data.
  Run `node tools/check_page_navigation.cjs` and `node tools/check_model_grid.cjs`
  for Chrome checks using local files and simulated hosted URLs.
