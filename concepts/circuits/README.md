# A shared circuit definition for Deck2000

**Original architecture study**

The [implemented circuit format and workflow](../../CIRCUITS.md) now cover
all supported pairings and six robot guides. This study preserves the original
inventory and design examples. The standalone experiment uses its earlier
two-signal format. Use the [current schema](../../tools/circuit.schema.json)
for circuit documents.

For real hardware, see the [controller quick-start manual and deployment proposal](controller-deployment.md).

[Open the DUO experiment](duo.html) directly in a browser. It works offline alongside [trace.js](trace.js). No installation, hardware or physical measurements are needed.

## Decision

**Store the physical connections once. Compute which contacts are electrically joined. Check those results against what the circuit is supposed to do.**

A builder needs to know where a jumper goes. Firmware needs to know whether a controller can reach a device. A simulator also needs to know what happens when the jumper is missing. Keeping the jumper and the intended bus as different facts lets us answer all three questions.

Use one data format for a published controller pairing, a user’s editable breadboard and a complete robot. A pairing is a reusable recipe that produces a circuit. DUO is a circuit in its own right, with a specific assignment of board pins, sensor addresses and actuator channels. Combining six copies of the default servo guide would assign the same output six times.

The experiment illustrates the proposed data flow independently of the site.

## Try it on DUO

Open [duo.html](duo.html) and select each wiring state. Expand the two JSON panels to compare the saved connections with the calculated groups of contacts. Each group is called a **net**.

| Edit | Derived signal nets | What a controller could reach by continuity |
| --- | ---: | --- |
| Guide wiring | 2 | Each Pico signal reaches the corresponding pin on both sensors. |
| Remove A6–J26 | 3 | The sensors still share data with each other. The Pico sees only its own end of that line. Clock stays intact. |
| Bridge B6–B7 | 1 | Every endpoint is reachable, yet data and clock are shorted together. A simple reachability check would miss this failure. |

Follow SDA in the [build guide](../../docs/models/duo-raspberry-pi-pico-2-biped-robot-build-guide.html). GP4 is physical Pico contact 6, seated through the front header in C6. C6 and A6 share a clip. One jumper runs to J26. On that clip, F26 reaches the GY-521’s contact 4 through its header and I26 reaches contact 4 on the VL53L0X by a lead. The same number on two sensor boards identifies two different contacts.

The experiment covers only these two signal lines. The displayed addresses are expectations from the guide. It does not establish power, address selection, pull-up compatibility, bus timing, sensor responses or safe operation. Its layout and three edits are specific to DUO. Its graph is recalculated from the edited links.

## What we can recover today

Run `node concepts/circuits/check.cjs` from the repository root. The [inventory and fixture checks](check.cjs) use the existing profiles, drawing code, pinouts, component library, DUO model, guide and firmware. Counts below describe the repository when this study was written.

| Existing evidence | Entries | How much can be reused |
| --- | ---: | --- |
| Published pinout and `placement.pins` | 28 | Cross-check identity, orientation and order. The lists may cover different contacts. |
| Published pinout only | 15 | Reuse contact identifiers and functions. The Pico 2 is here. Obtain physical positions separately. |
| `placement.pins` only | 5 | Reuse the footprint and labels. Electrical roles need review. |
| Neither of these two sources | 38 | Look for other structured definitions, artwork or guide instructions. The MB-102 has a geometry generator. The SG90 has an illustrated lead. |
| **Total** | **86** | **13 controllers and 73 devices** |

The 43 pinouts contain 716 primary records and 126 auxiliary connector positions. The 429 placement pins overlap that inventory. Never add those counts to estimate unique contacts.

The controller, device and variant combinations yield **953 supported plans and 87 explicit exclusions**. Only 408 supported plans have pinout records for both main participants. This says nothing about coverage for intermediate components. There are 7,188 table rows and 8,952 drawing paths across 1,753 connection groups, 1,350 rail groups and 231 setup groups. A row can describe several wires, a cable or a placement. A path can include a resistor. Neither count is a count of electrical connections.

Across the supported plans we counted 2,042 sheet appearances. The site has 781 distinct guide pages and 1,070 wiring SVG files in this checkout. [The generator](../../tools/generate_pages.cjs) groups equivalent guides and reuses identical renders. Circuit identity must survive changes in presentation and deduplication.

### Source of each attribute

| Source | Import mechanically | Requires an explicit decision |
| --- | --- | --- |
| [Component library](../../docs/components/library.json), [model schema](../../tools/model.schema.json), [DUO assembly](../../docs/models/robot-duo/model.json) | Helper and instance IDs, placement, transforms, known pad coordinates | Exact electrical revision, fitted options, whether two parts actually mate |
| [Pinout records](../../tools/pinouts.cjs) and [auxiliary connectors](../../tools/pinout_connectors.cjs) | Contact number, connector, printed name, functional group, alternate names, references | Selected function, drive type, mutual exclusions, typed electrical limits, internal connections |
| [Wiring profiles](../../docs/lib/wiring.js) | Supported tuples, variant, driver, exclusions, source links, cautions, steps and examples | Resolve each selected pin against the exact board. Turn values buried in prose into reviewed properties. |
| [Artwork](../../docs/lib/wiring-art.js) and [connection groups](../../docs/lib/wiring-diagrams.js) | Named anchors, path endpoint candidates, component annotations and group membership | Assign persistent instances, distinguish setup from operation, expand hidden passives and cable conductors |
| [MB-102 generator](../../tools/mb102.py), [DUO layout](../../tools/duo_layout.py) and [guide](../../tools/guides/robot-duo.html) | Hole pattern, seated parts, orientation and documented jumper positions | Confirm header direction, continuity of each rail segment and which physical rail holes are occupied |
| [DUO program](../../docs/models/robot-duo/duo.py) | Test expectations for GPIOs, I²C port, clock, address and PWM settings | Bind a particular program to a controller. Runtime behavior can change pin modes. |

Two examples explain why conversion needs review. The GY-521 plan includes an AD0 ground connection in its table and drawing note. The main signal drawing has no separate AD0 wire. The MB-102 LED example draws only two external paths. The resistor, polarized LED and return jumper are in the artwork and instructions. A drawing-only import silently loses essential circuit elements.

## The proposed contract

Keep four kinds of data separate. Only the first two describe the assembled electrical topology.

| Record | Owns | Example |
| --- | --- | --- |
| Component definition | Stable contacts, connector positions, internal conductors, capabilities, footprint and evidence for one revision | The Pico exposes physical contact 6 with GP4 and an I²C0 SDA function. |
| Circuit | Instances, chosen variant and operating state, physical links, deliberate open ends, intended buses and requirements | The front header seats Pico contact 6 in C6. The jumper connects A6 to J26. |
| Presentation and procedure | Camera, SVG anchors, colors, sheet grouping, table order, human instructions, source links and references to circuit IDs | Show the controller first. Include the supply key and separate preflight steps. |
| Simulation binding | Program, execution adapter, device behavior, body, joint, sensor frame and calibration references | The IMU is fixed to the electronics deck. One PWM channel drives the left ankle servo. |

### Component definitions

Reuse the existing helper ID. Add an electrical revision only where variants differ. Preserve contact numbers as strings, including `J3.10`, `CH0.P` and `SWD.2`. Scope auxiliary contacts by their connector. Give generic parts such as resistors, jumpers and buffer ICs small electrical definitions even when there is no 3D asset.

A normalized contact has `id`, `label`, `connector`, `position`, optional `functions`, `limits` and `evidence`. Here `position` means a connector position. Keep the optional local `xyzMm`, drawing anchor and software identifier separate. A missing coordinate is unknown. A connection can be resolved electrically even when no drawing position is available.

For example, the following proposed contact is normalized from the [Pico pinout data](../../tools/pinout_controllers.cjs). Functions are abbreviated.

```json
{
  "id": "6",
  "label": "GP4",
  "connector": "edge",
  "position": 6,
  "functions": [
    {"kind": "gpio", "gpio": 4},
    {"kind": "i2c", "peripheral": "I2C0", "role": "sda"}
  ],
  "evidence": ["pico2-pinout"]
}
```

A component may declare permanent internal conductors, such as a breadboard clip. Preserve distinct physical contacts even when they share one net. Matching names, proximity, terminal color and matching voltage never establish continuity. Configurable straps, switches and protective devices need explicit state or behavior. Never infer a jumper across a regulator, shunt or level converter.

For the pilot, keep pinout records authoritative for existing contact identities. Add a reviewed mapping from each contact to artwork keys and footprint positions. On Pico 2, the wiring profile’s `sda` selects `GP4 · pin 6`. The pinout gives contact `"6"`, function `I2C0_SDA` and software alias `GPIO4`. DUO supplies the seat at C6. The absence of `placement.pins` on this board need not block the signal check. On boards with multiple grounds, a bare label such as `GND` cannot choose a physical hole.

Collect electrical properties by function as each family is converted. Each field is optional until a check needs it.

| Function | Properties to capture | Check enabled |
| --- | --- | --- |
| Digital I/O | Direction by mode, push-pull or open-drain, reset state, pull, input thresholds, guaranteed output levels at a given load, input ratings | Contention, floating inputs and level compatibility |
| Power | Source, sink or bidirectional, reference return, voltage range, continuous and peak current with duration, reverse-current path, shared limits | Supply conflicts, overloads and backfeed risks |
| Bus | Protocol, controller and target roles, pin multiplexer settings, shared peripheral resources, address straps, clock and pull-up domain | Pin conflicts, duplicate addresses and missing bias |
| Device | Electrical model reference, named channels, polarity, enables, component values and tolerances | Preserve distinct terminals, model component behavior and account for disabled outputs |

### Circuit document

The complete worked signal example is the `application/json` block in [duo.html](duo.html). For production, author plain JSON for individual builds and use small deterministic builders for repeated pairing families. Both must produce the same versioned document. Proposed fields are below.

| Field | Rule |
| --- | --- |
| `version`, `id`, `scope` | Integer format version, stable local ID, declared coverage such as `signals` or `assembly`. Scope is separate from validation results. |
| `model`, `modelInstances[]` | Optional existing model ID and selected instance IDs. Resolve helper references from the model. A fitted battery holder does not imply a connected cell. |
| `instances[]` | Standalone or additional instances with unique `id`, `definition`, optional `revision` and typed parameters such as `resistanceOhm`. IDs cannot collide with model instances. |
| `links[]` | Unique link ID, kind and two endpoints `[instanceId, contactId]`. One jumper is one removable object. A seat can identify a conducting header post in `through`. |
| `buses[]` | Intended controller, mode, peripheral, contact assignments, targets and expected configuration. Store I²C addresses as 7-bit integers and frequency in Hz. Bus membership never creates a wire. |
| `open[]`, `requirements[]` | Deliberately unused contacts, required connections, separations, rail budgets, startup conditions and evidence. Distinguish an unreviewed pin from a deliberate open. |
| `states[]` | Named sets of active links and sources for mutually exclusive arrangements, such as disconnected inspection, programming, charging and operation. Validate one state at a time. |

Use endpoint tuples consistently, including for `through`. In the sample, a header post is a single continuous conductor. The study counts posts from the lowest numbered breadboard row occupied by each strip. This is a local convention for unnumbered strips. A cable with known pin mapping expands into individual links. An unmapped ribbon stays an opaque connector association with an explicit coverage gap.

A placement that establishes electrical contact is a seat link. Derive the hole occupancy and display from that link. A future editor drag changes the seat links together after validating the whole footprint. Moving a label or changing a 3D camera cannot rewire a board.

### Evidence and unknowns

Keep a source register keyed by evidence ID. Record the source file and record key, external reference or measurement setup, applicable revision, conditions and review status. Record numeric values with units in the field name. Separate operating range, absolute maximum, typical value and test measurement. A typical load cannot establish peak supply capacity.

Use `documented`, `measured`, `estimated` and `unknown` for the basis of a value. Track review separately. Missing limits stay unknown. Conflicting evidence creates a review item with both sources. A human must resolve it before the circuit can claim that check passed.

Mass measurements can proceed independently. Key each by existing helper or part ID, physical variant and sample, with `massG`, scale resolution, inclusions and source. Allow an assembly-specific override. A weighed complete deck can check the sum of its children or replace it for a simplified simulation. Never count both. The circuit only references the corresponding model instance.

## How to resolve and check a circuit

1. Resolve IDs and revisions. Reject unknown versions, duplicate IDs, nonexistent contacts and invalid endpoint types. Reject two leads occupying one breadboard socket. Test each contact against the chosen connector and footprint.
2. Select the operating state. Expand seats, mapped cables, terminal clips and confirmed rail segments. Preserve link IDs and endpoints for explanations. Keep setup instruments out of the running circuit unless explicitly present.
3. Build connected components using only continuous conductors. Preserve all component terminals, including isolated ones. Retain the original branches for highlighting, fault injection and later wire-resistance models. Recompute after a deletion. Temporary net numbers are display labels.
4. Compare the result against intent. Check for missing paths, forbidden joins, incompatible functions, bus address conflicts on the same reachable segment and unintentional output contention. A translator can pass a signal between different nets according to its direction, enable and power state.
5. Check voltage domains, return paths, source conflicts, pull-ups, current budgets and protection where data permits. Distinguish known violations, missing evidence and checks outside scope. A topology pass alone can never certify hardware safety.
6. Generate each output from the resolved circuit. Emit diagnostics with a rule ID, state, affected endpoints, relevant link IDs and evidence. A missing path should highlight both disconnected groups.

The unpowered topology remains useful without a CPU emulator. A later simulation adapter maps firmware GPIO changes onto driver states and reads the resolved inputs. Motors and sensors exchange state with the physics engine through model instance IDs. The simulator owns time, voltages, actuator dynamics and sensor samples. The saved design remains unchanged during a run.

## Hard cases to prove before broad migration

| Fixture | Required result |
| --- | --- |
| [Nano and MB-102 LED](../../docs/wiring/arduino-nano-v3-to-mb-102-mini-breadboard.html) | Represent all 400 holes, 60 separate five-hole clips, four rail columns with declared segments, resistor, LED polarity and return jumper. The existing guide leaves exact rail hole choices open. Record that ambiguity until a placement is selected. |
| [Pi 2 and chained MAX7219s](../../docs/wiring/raspberry-pi-2-to-max7219-8x8-led-matrix-two-chained-modules.html) | Two distinct matrix instances, one buffer, separate nets on each side of each gate, explicit enable and unused contacts, pull-downs, bypass parts and supply branches. Preserve DOUT to the next DIN and common clock and latch. Keep all supply wiring in the data while showing the controller first. |
| [Pico 2 and two SG90s via PCA9685](../../docs/wiring/raspberry-pi-pico-2-to-sg90-servo-pair-via-pca9685-i2c.html) | Distinguish logic and servo rails, driver channels and individual signal, supply and return contacts. Preserve links to the intermediate driver. |
| [DUO](../../tools/guides/robot-duo.html) | Extend the sample with power and returns, AD0, unused contacts and six separately identified servos on GP6–GP11. Make the range sensor visible on the bus even though the walking loop uses only the IMU. Check the program’s pin assignments independently. |
| Power accessories and loose headers | Keep charge and discharge exclusive. A continuity-only guide must have no active supply. Preserve unsupported combinations and reasons. |

For hardware review use the [Pico 2 pinout](https://pip-assets.raspberrypi.com/categories/1005-raspberry-pi-pico-2/documents/RP-008301-DS-1-Pico-2-Pinout.pdf), [breadboard clip explanation](https://learn.adafruit.com/breadboards-for-beginners?view=all), [TI buffer datasheet](https://www.ti.com/lit/ds/symlink/sn74ahct125.pdf), [MAX7219 datasheet](https://www.analog.com/media/en/technical-documentation/data-sheets/MAX7219-MAX7221.pdf) and [existing review limits](../../WIRING_REVIEW.md). These references do not validate an assembled robot.

## Migration without breaking the library

Before migration, [`profile().connect()`](../../docs/lib/wiring.js) built table blocks. [`circuit()`](../../docs/lib/wiring-diagrams.js) constructed drawing groups separately, and `views()` selected and sometimes combined them. The generator sent both results to [guide pages](../../tools/generate_pages.cjs) and [structured data](../../tools/page_schema.cjs). Keep the existing public paths, variant selectors and controller-first views.

**Proposed flow**

```text
Component definitions + pairing recipe or saved assembly
                         |
                  Circuit document
                         |
          Resolve contacts, links and state
                         |
           Physical branches + derived nets
                 /          |           \
      Guide projections   Checks    Editor and simulation
       /      |      \
     SVG    Tables   Steps and metadata
```

Generate tables and detailed SVGs by referring to link IDs. A summary path through a buffer may cite two wires and a device channel. It must remain visibly interrupted at the device. Give every link a presentation destination or an explicit reason for omission. Keep explanatory copy and first tests authored, with contact, bus and value references inserted from the circuit. Keep pinouts independently usable without loading a pairing or simulator.

### Suggested implementation order

1. **Inventory and normalization.** Add a proposed `tools/circuit.schema.json` and a small shared, DOM-independent `docs/lib/circuit.js`. Build a versioned contact registry from pinout sources with reviewed mappings for artwork, placement pins and accessories. Enumerate the exact `(hostId, deviceId, option)` tuples, including exclusions. An import report should list unmapped anchors, ambiguous labels, prose-only parts and contradictory facts per tuple. Use the original endpoint keys in `directSheet()` before they become drawing objects. Never parse rendered SVG coordinates to recover wiring.
2. **First production pilot.** Convert Pico 2 with GY-521 and VL53L0X, then the MB-102 LED example. Use the same definitions in a proposed `docs/models/robot-duo/circuit.json` sidecar, leaving the strict assembly schema intact. Begin with the two lines demonstrated here. Add power only after reviewing the board variant, address straps, returns, rails and limits. Compare the new output alongside the old one without changing public pages.
3. **Prove the difficult cases.** Add the chained matrix, driver pair, special power modes and unpowered tests above. Check direct and translated variants. Preserve reverse links from every participating component, shared guides, exclusions, drawing downloads, filtered galleries, controller collections, structured steps and sitemap links.
4. **Switch by family.** Use an explicit list of converted tuples. For each converted family the new builder owns topology. Generate the current table and drawing inputs through adapters, remove the duplicate wiring rules and keep independent expectations. Unconverted families continue through the existing generator. Fail on missing or duplicate ownership. A change in wiring needs review even when the picture is unchanged.
5. **Editor and simulation.** Load circuit bundles only when requested. Generate classic local script bundles for direct `file://` use from the same JSON, as with the existing catalogs. Let edits operate on a copy. Preserve version, IDs, contacts and link provenance through save and reopen. Validate imported data before use. Keep program execution separate and opt-in. The existing grids and static guides need no new startup scripts.

### Acceptance gates

- Validate the format and semantic references separately. Round-trip a circuit through JSON. Reordering links or changing labels must preserve the same contact groups. Moving a jumper must change exactly the expected groups.
- Test missing, crossed and shorted bus lines, two occupants in a socket, a break across a split rail, a swapped polarized component, a bypassed buffer, duplicate device addresses, a power-source conflict and an unknown peak load. Only claim checks backed by the declared model.
- Compare each tuple with its original tables, paths, views, procedures and source references. Track deliberate corrections separately from presentation changes. Preserve all supported and excluded tuples unless a reviewed electrical finding changes eligibility.
- Keep [independent electrical expectations](../../tools/check_electrical.cjs) independent. Run `node tools/check_wiring.cjs` and `node tools/check_pinouts.cjs`. For site changes follow the [generation and offline checks](../../README.md#editing-the-generated-site), including `python3 tools/generate_pages.py --check` and `node tools/check_page_navigation.cjs`. Verify direct local opening with scripts enabled and static guides with scripts disabled.

**First milestone** — A single contact edit in a pilot circuit regenerates its connection table, drawing and validation result. The DUO fault examples still fail for the right reasons. No other guide changes. This is enough to start the breadboard editor while physical measurements are collected.
