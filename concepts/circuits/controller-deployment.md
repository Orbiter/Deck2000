# From a Deck2000 simulation to a real controller

**Quick-start manual and implementation proposal · 29 December 2026**

**Step 83 implemented.** The [offline programming manual](../../docs/controller-programming.html)
and the shared **Program → Put on controller** panel now use the same
[deployment profiles](../../docs/lib/simulation/deployment.js). Each wiring
guide with a listing offers its source for download.

**Step 84 implemented.** The [shared serial service](../../docs/lib/simulation/hardware.js)
gives either measurement capture or the [hardware monitor](../../docs/lib/simulation/hardware-view.js)
exclusive access within a page, including during selection and cleanup.
Capture receives timestamped CSV. The monitor receives UTF-8 text and
can send one reviewed command at a time. See the [usage instructions](../../README.md#read-and-send-real-serial-data).
The [regression tests](../../tools/check_hardware.cjs) use simulated ports.

**Step 85 implemented.** [Program → Put on controller](../../README.md#run-a-draft-or-save-a-file-on-a-pico-2)
can run a reviewed MicroPython draft or copy it to a non-wireless Pico 2.
The [Pico session](../../docs/lib/simulation/pico.js) uses the shared
serial service and a [raw-paste implementation](../../docs/lib/simulation/raw-repl.js).
The [standard MicroPython RP2 USB IDs](https://github.com/micropython/micropython/blob/master/ports/rp2/mpconfigport.h)
filter the chooser. A print probe checks the runtime, platform, firmware,
[board name](https://github.com/micropython/micropython/blob/master/ports/rp2/boards/RPI_PICO2/mpconfigboard.h)
and [build ID when available](https://docs.micropython.org/en/latest/library/sys.html#sys.implementation).
These are firmware reports. Select a trusted device.

The [automated test](../../tools/check_pico.cjs) uses a Web Serial double
and an in-memory MicroPython filesystem. Physical testing remains open.
First-time Pico firmware installation uses the [manual route](#pico-2).

**Step 86 implemented.** The [local firmware builder](../../tools/firmware/README.md)
compiles classic Nano sketches with Arduino CLI. The [shared build contract](../../docs/lib/simulation/firmware-build.js)
binds the source, path, board profile and circuit revision to the result.
The [workspace](../../docs/lib/simulation/firmware-build-view.js) keeps successful
and failed builds in the VFS and navigates to errors in matching drafts.
Hardware upload is separate. The optional helper exposes compilation only.

**Step 87 implemented, physical qualification pending.** The
[ESP panel](../../docs/lib/simulation/esp-view.js) shares port ownership,
manual fallback and circuit selection with the other deployment routes.
It accepts [Arduino exports](../../README.md#flash-esp-firmware-in-the-browser)
independently of Nano build history. The user must verify source provenance
and the actual board revision. Neither the file format nor the USB identity
can establish them. Changing the draft or assignment invalidates review.

The [image reader](../../docs/lib/simulation/esp-image.js) accepts two
fixed layouts. For [Arduino ESP8266 and ESP8285](https://github.com/esp8266/Arduino/blob/master/tools/elf2bin.py)
it checks both image checksums, eboot padding, length, CRC, mode and
capacity before replacing the combined image at zero. For
[Arduino ESP32-S3](https://github.com/espressif/arduino-esp32/blob/master/platform.txt)
it verifies the chip, [image headers and hashes](https://docs.espressif.com/projects/esptool/en/latest/esp32s3/advanced-topics/firmware-image-format.html),
[partition boundaries](https://docs.espressif.com/projects/esp-idf/en/stable/esp32s3/api-guides/partition-tables.html)
and the installed boot files. It writes one application partition only.

The [serial client](../../docs/lib/simulation/esp-loader.js) uses the
[ESP32-S3](https://docs.espressif.com/projects/esptool/en/latest/esp32s3/advanced-topics/serial-protocol.html)
and [ESP8266](https://docs.espressif.com/projects/esptool/en/latest/esp8266/advanced-topics/serial-protocol.html)
protocols with [pinned manufacturer RAM loaders](../../docs/lib/simulation/vendor/esp-flasher-stub/README.md).
It compares every written byte, including the last sector’s erased padding.
The [simulated ports](../../tools/check_esp_flash.cjs) exercise reset,
identification, validation, interruption and verification. Test actual
exports, reset timing and recovery separately on each physical revision.

**Step 88 implemented, physical qualification pending.** The
[Nano adapter](../../docs/lib/simulation/nano-view.js) and ESP adapter
share the same [upload panel](../../docs/lib/simulation/flash-view.js),
port ownership, consent, progress and interruption handling. The
[STK500v1 client](../../docs/lib/simulation/nano-loader.js) supports the
[Optiboot](https://github.com/arduino/ArduinoCore-avr/blob/1.8.8/bootloaders/optiboot/optiboot.c)
and [ATmegaBOOT](https://github.com/arduino/ArduinoCore-avr/blob/1.8.8/bootloaders/atmega/ATmegaBOOT_168.c)
versions shipped for the classic ATmega328P Nano. Only a verified application
build from the VFS can enter the upload path.

The client reads the bootloader version, reported signature and first
application page before asking for confirmation. Since the sketch may
restart while the user is reviewing the transfer, the client resets and
repeats identification after checking the stored build again. It verifies
all written pages, including padding, before leaving programming mode.
Only unanswered synchronization attempts are retried. After interruption
a partial application can run. Keep loads disconnected during recovery.

The [tests](../../tools/check_nano_flash.cjs) cover both processor options,
real compiler exports with `--real`, simulated serial traffic, target
changes, stale and failed builds, bad acknowledgements, mismatched data
and the final application page. Verify reset timing, physical readback,
restart and recovery on both board revisions before qualification.

**Step 89 implemented.** The [optional local builder](../../tools/firmware/README.md)
checks Arduino CLI, both Nano processor profiles, compiler availability
and known example libraries. The same check runs from the command line
and in **Firmware builds**. It requires no source code. The workspace
previews the current buffer and confirms each local build separately.

The [isolated bridge](../../tools/firmware/extension/bridge.js) is activated
by the extension toolbar for one document. The [worker](../../tools/firmware/extension/worker.js)
uses Chrome's sender URL and a short-lived native port for each operation.
The [host](../../tools/firmware/native.cjs) accepts only the paired checkout
or an explicitly enabled published site. Closing the port signals cancellation.
Both returned and imported builds pass the same request, target, HEX and
history checks before the independent browser upload review.
ESP boards still use Arduino IDE exports. The compiler has no upload,
serial, package installation or general command interface.

**Step 90 implemented, physical qualification pending.** The
[Pi panel](../../docs/lib/simulation/pi-view.js) prepares a Python 3 copy
for all five Linux computers. It reuses the wiring listing when available
and keeps the editor buffer independent. The [transfer contract](../../docs/lib/simulation/pi-deployment.js)
checks the board, locally configured SSH destination, source and digest.
The [optional SFTP helper](../../tools/firmware/pi.cjs) creates a fresh
folder, copies one file and verifies readback. A user starts the program
in a terminal after reviewing hardware and dependencies.

**Step 91 implemented, physical qualification pending.** The
[hardware checks](../../docs/lib/simulation/hardware-checks.js) and
[shared report](../../docs/lib/simulation/hardware-check-view.js) keep
transfer, readback, interpreter state, output and operator observations
separate. [Verify only](../../README.md#verify-a-transfer-and-monitor-physical-hardware)
uses the same Nano and ESP target checks and padded byte comparisons as
upload. It skips erase and programming. Pico 2 compares an existing file
before offering replacement. The Pi records a copy only after validating
the helper's receipt. Running the program remains a separate decision.

The serial monitor and Pico run share a bounded line matcher. Tests cover
split UTF-8, range boundaries, timeouts, interrupted reads and writes,
stale results and independent report and log exports. Only an inspection
flag per board profile can persist in tab storage. A new USB connection
may refer to a different device, so even a later successful comparison
leaves an earlier inspection warning in place until acknowledged.

## Get the right program

1. **Starting from a wiring diagram?** Open **Setup and first test** and copy the code if the guide includes it. Read the dependencies and pin assignments alongside it. If you have changed the wiring, check the program against your actual connections.
2. **Starting from your edits?** Open **Program**. If the editor is closed, choose **Edit saved file** or **Edit example**. Choose **Download draft** to get the current text, including unsaved edits. This downloads one file. Collect any additional modules separately. **Verify**, **Compile** and **Run** here target the simulator.
3. **Building a robot?** Start with the file linked from its build guide. Virtual sensors and walking routines can depend on Deck2000. For example, the virtual DUO Arduino routines call simulator functions that a physical Nano cannot execute.

**Before connecting USB**, secure the mechanism, isolate actuator power and disconnect loads according to the build guide. A reset can immediately start an old or newly uploaded program. Back up files and retain a way to restore the previous firmware. Use a data cable. Close other serial tools, including measurement capture. Test communication with a harmless program first. Power down before reconnecting parts. Follow the manufacturer's documentation and the guide's commissioning sequence. Stopping a simulation has no effect on a real robot.

## Choose your board

Each name links to the matching local pinout. The last column records browser support and remaining work.

| Controller | Shortest path today | Browser support and next tests |
| --- | --- | --- |
| [Raspberry Pi Pico 2 RP2350](../../docs/pinouts/raspberry-pi-pico-2-rp2350.html) | [Web Serial or Thonny](#pico-2) over Micro-USB | Run and save separately. Physical qualification remains open. |
| [Arduino A000005 Nano V3 ATmega328P](../../docs/pinouts/arduino-a000005-nano-v3-atmega328p.html) | [Firmware builds](../../tools/firmware/README.md) → [Review upload](../../README.md#flash-a-classic-arduino-nano-in-the-browser) or [Arduino IDE](#arduino-and-esp). Mini-B USB. | Experimental STK500v1 application upload with full page readback. |
| [Espressif ESP32-S3-DevKitC-1](../../docs/pinouts/espressif-esp32-s3-devkitc-1.html) | [Arduino IDE](#arduino-and-esp) → esp32 → ESP32S3 Dev Module. Start on the [USB-to-UART port](https://docs.espressif.com/projects/esp-dev-kits/en/latest/esp32s3/esp32-s3-devkitc-1/user_guide_v1.1.html). Match the module's flash and PSRAM. | Experimental application update via USB-to-UART. Verify the actual module and PSRAM. |
| [Heltec WiFi LoRa 32 V4](../../docs/pinouts/heltec-wifi-lora-32-v4-esp32-s3-oled.html) | [Arduino IDE](#arduino-and-esp) → Heltec WiFi LoRa 32(V4) over USB-C. Check [V4.2, S3R2, 16 MB flash, 2 MB PSRAM](https://s.heltec.cn/download/WiFi_LoRa_32_V4/datasheet/WiFi_LoRa_32_V4.2.0.pdf). | Experimental application update via native USB Serial/JTAG in manual download mode. Excludes V3 and V4 R8. |
| [D1-MINI-C ESP8266 USB-C](../../docs/pinouts/d1-mini-c-esp8266-usb-c.html) | [Arduino IDE](#arduino-and-esp) → esp8266 → LOLIN(WEMOS) D1 R2 & mini. Confirm the actual board's flash size. | Experimental 4 MB DIO sketch and eboot transfer. |
| [D1MINI-LITE ESP8285](../../docs/pinouts/d1mini-lite-esp8285.html) | [Arduino IDE](#arduino-and-esp) → esp8266 → LOLIN(WEMOS) D1 mini Lite. Micro-USB. | Experimental 1 MB DOUT sketch and eboot transfer. |
| [NodeMCU LoLin V3 ESP8266](../../docs/pinouts/nodemcu-lolin-v3-esp8266.html) | [Arduino IDE](#arduino-and-esp) → esp8266 → NodeMCU 1.0 (ESP-12E Module). Micro-USB. | Experimental 4 MB DIO transfer through the serial bridge. |
| [Ai-Thinker ESP-12E](../../docs/pinouts/ai-thinker-esp-12e-esp8266-wifi-module.html) | [Programming carrier](#bare-esp-12e) and Arduino IDE → esp8266 → Generic ESP8266 Module. | Manual first. A qualified carrier could later expose a serial loader. |
| [Raspberry Pi 2 Model B](../../docs/pinouts/raspberry-pi-2-model-b.html) | [Raspberry Pi OS](#raspberry-pi-computers) → Python 3 locally or over SSH. | Download or paired SFTP. Test on hardware. |
| [Raspberry Pi 3 Model B](../../docs/pinouts/raspberry-pi-3-model-b.html) | [Raspberry Pi OS](#raspberry-pi-computers) → Python 3 locally or over SSH. | Same Linux route. |
| [Raspberry Pi 4 Model B](../../docs/pinouts/raspberry-pi-4-model-b.html) | [Raspberry Pi OS](#raspberry-pi-computers) → Python 3 locally or over SSH. | Same Linux route. |
| [Raspberry Pi 5](../../docs/pinouts/raspberry-pi-5.html) | [Raspberry Pi OS](#raspberry-pi-computers) → Python 3 with Pi 5 compatible GPIO libraries. | Same Linux route. |
| [Raspberry Pi Zero 2 W](../../docs/pinouts/raspberry-pi-zero-2-w.html) | [Raspberry Pi OS](#raspberry-pi-computers) → Python 3. SSH is convenient for a headless board. | Same Linux route. |

### Pico 2

For boards already running MicroPython, use the [direct workspace procedure](../../README.md#run-a-draft-or-save-a-file-on-a-pico-2).
For first-time setup or the external editor route, follow these steps.

1. If MicroPython already works, skip installation. Otherwise download the stable [Pico 2 UF2](https://micropython.org/download/RPI_PICO2/) for the non-wireless model in the catalogue. Hold BOOTSEL while connecting USB, then release it and copy the UF2 to **RP2350**. The board restarts. This [boot drive](https://www.raspberrypi.com/documentation/microcontrollers/micropython.html) installs firmware. Use the MicroPython filesystem for Python files.
2. In [Thonny](https://thonny.org/), choose the MicroPython interpreter for Raspberry Pi Pico and the correct port. Try `print("Deck2000 ready")` in the Shell. Open your reviewed local Python file and press **F5** for a test run. A test can move hardware even if you never save the file to the board.
3. For persistence, use **File → Save as** and select the Pico. Start with a new module name. Only use [`main.py`](https://docs.micropython.org/en/latest/reference/reset_boot.html) when automatic execution on startup is intentional. Keep a backup before replacing any existing file.

**DUO** — Use the [build guide](../../docs/models/duo-raspberry-pi-pico-2-biped-robot-build-guide.html) and save its [duo.py](../../docs/models/robot-duo/duo.py) on the Pico under that exact name. Enter `import duo` in the Shell. Importing the module leaves the outputs off. Follow the supported calibration steps in the guide before commanding any movement. Keep this manual start for the first tests.

### Arduino and ESP

1. In Arduino IDE, install the package in the table through Boards Manager. For third-party packages, follow the relevant setup instructions for [Espressif](https://docs.espressif.com/projects/arduino-esp32/en/latest/installing.html), [Heltec](https://docs.heltec.org/en/node/esp32/esp32_general_docs/quick_start.html) or [ESP8266 and ESP8285](https://arduino-esp8266.readthedocs.io/en/latest/installing.html). If the exact board profile is missing, resolve that first. Check the [S3 memory settings](https://docs.espressif.com/projects/arduino-esp32/en/latest/guides/tools_menu.html) or [ESP8266 board definitions](https://raw.githubusercontent.com/esp8266/Arduino/master/boards.txt) as applicable.
2. Open the downloaded `.ino` and let the IDE create the matching sketch folder, or paste the entire guide sketch into a new sketch. Install the libraries listed in the guide through Library Manager.
3. Select the board, processor where applicable, and the correct port. Use **Verify** in Arduino IDE, then **Upload**. For an older classic Nano, check [ATmega328P (Old Bootloader)](https://support.arduino.cc/hc/en-us/articles/4401874304274-Select-the-right-processor-for-Arduino-Nano). Leave **Burn Bootloader** alone for normal uploads.
4. Check the upload result and the expected first observation in the guide. For serial examples, match the program's baud rate. If the port is missing or busy, check the cable, port selection and competing apps before retrying. See [Arduino's upload guide](https://support.arduino.cc/hc/en-us/articles/4733418441116-Upload-a-sketch-in-Arduino-IDE) and [troubleshooting steps](https://support.arduino.cc/hc/en-us/articles/4403365313810-If-your-sketch-doesn-t-upload).

**First Nano example** — The [rotary potentiometer sketch](../../docs/wiring/arduino-nano-v3-to-rotary-potentiometer.html#example-code) needs no extra library. After following the guide, open the Arduino IDE Serial Monitor at 115200 baud. A reading near 512 at the midpoint that changes when you turn the knob confirms more than an upload success message.

**STRIDE** — Download [Stride.ino](../../docs/models/robot-stride/Stride/Stride.ino) and install Servo. Follow the [build guide](../../docs/models/stride-arduino-quadruped-walking-robot-build-guide.html) with the horns removed and servo leads unplugged. The program commands a pose on startup. Check the serial prompt at 115200 baud before reconnecting anything.

### Bare ESP-12E

Use a documented programming carrier with regulated 3.3 V power, 3.3 V serial logic, boot straps and reset control. The bare module lacks USB and a regulator. Never apply 5 V to the module. Use a supply rated for the module's peak current, independent of the adapter's 3.3 V output. Check [power requirements](https://docs.espressif.com/projects/esptool/en/latest/esp8266/troubleshooting.html) and [boot mode selection](https://docs.espressif.com/projects/esptool/en/latest/esp8266/advanced-topics/boot-mode-selection.html). Confirm the flash configuration and whether you need to preserve factory AT firmware. Use the carrier's download mode for the [Arduino workflow](#arduino-and-esp), then reset into normal boot as documented for that carrier.

### Raspberry Pi computers

Use a **Python 3** example for Raspberry Pi OS. The simulator's virtual MicroPython `machine` API needs porting. Check BCM numbering, enable the bus specified in the guide and install the listed libraries, such as [GPIO Zero](https://www.raspberrypi.com/documentation/computers/os.html) or `smbus2`. Compare the same sensor's [Pi 5 example](../../docs/wiring/raspberry-pi-5-to-bh1750-light-sensor-i2c.html#example-code) and [Pico 2 example](../../docs/wiring/raspberry-pi-pico-2-to-bh1750-light-sensor-i2c.html#example-code).

In **Program → Put on controller**, review the Python 3 hardware copy and
choose **Download main.py** or [pair a Pi with OpenSSH](../../tools/firmware/README.md#pair-a-pi-with-openssh).
Verify the host fingerprint independently. Use the
[Raspberry Pi SSH guide](https://www.raspberrypi.com/documentation/computers/remote-access.html)
for terminal access. Inspect the file in its own folder before starting
`python3 -u main.py` on the Pi.

Use **Ctrl+C** for a foreground test. Verify that outputs return to their intended idle state before leaving the hardware unattended.

## Proposed workflow

**Use the shared “Put on controller” panel in Program.** Open the same panel from a wiring guide's example or a robot build guide. Pass in the exact controller instance, wiring revision and selected source. Keep simulation controls separate. Opening the panel must never open a port, run code or save a draft.

Show the board, the origin and revision of the program, the effect of the next action and the shortest available route. Keep **Manual steps** and **Download source** visible throughout. The action changes with the current project.

| Situation | Primary action | What the panel explains |
| --- | --- | --- |
| Pico 2 running MicroPython, reviewed Python source | Run once on Pico | Interrupts the current program. The transfer leaves startup files alone. Offer **Save file to Pico** separately. |
| Nano or supported ESP with the exact tested build | Upload firmware | Identifies the board, the build and what will be replaced. The board may start immediately. |
| User edited one line of a published sketch | Build locally if a helper is installed, otherwise **Open Arduino IDE instructions** | The published binary is stale for this draft. Export the matching sketch folder and dependency list. |
| Raspberry Pi 5 with a Python 3 guide | Download main.py or transfer to a paired Pi | Review the original pin assignments and the guide's Python packages. |
| Virtual DUO controller, unsupported API or mismatched board | Show required changes | Link to the physical program if one exists. Explain the missing mapping. |
| Diagram without code | Show board setup | Offer a board-only communication test. Explicitly identify that the device still needs a program. |

Publish the manual as generated, offline HTML with a section for every controller, linked from its pinout, wiring and build guides and the Program panel. Render the same instructions without JavaScript. Show one board's steps inline when the target is known. When several controllers are present, require an explicit choice. Keep the unlinked development tools out of this flow.

## How to decide what is possible

Use three independent inputs. This avoids assigning a misleading permanent “uploadable” flag to a board.

1. **Hardware profile.** Key profiles by the stable IDs in [DeckCapabilities.controllers](../../docs/lib/capabilities.js). Include compatible physical revisions, toolchain board and options, boot method, expected transport, reset behaviour, recovery steps and qualification status. A simulated controller mode may cover several different physical targets. A USB bridge ID alone cannot identify the board.
2. **Program and build.** Record the source origin, entry file, dependency versions, required APIs, hardware pin bindings and any simulation-only behaviour. Classify each program as virtual only, needs porting, hardware source or tested build. Bind a build to the exact source files, target, toolchain, dependencies, memory layout and wiring revision. A failed build, edit or reassignment invalidates the upload choice. Never send simulation bytecode to a controller.
3. **Live capabilities.** Check [Web Serial availability and secure context](https://developer.mozilla.org/en-US/docs/Web/API/Serial/requestPort), permissions, port ownership and the board's response. Request a port [only on a user gesture](https://developer.chrome.com/docs/capabilities/serial). Start testing in desktop Chrome and Edge. Keep the manual and downloads working from `file://`, offline and in browsers without serial access. Bundle any approved uploader locally with its licence.

Resolve these inputs once for the [shared program workspace](../../docs/lib/simulation/program-workspace.js), all circuit and model entry points and the guide generator. Static pages can describe possible routes. Only the live workspace can decide whether to enable an action. Pass the active buffer from [the editor](../../docs/lib/simulation/program-view.js), including unsaved edits. Distinguish it from a saved VFS file or a bundled example. The [template loader](../../docs/lib/circuit-templates.js) only imports selected Arduino guide sketches. An automatically generated simulation can differ from the printed guide.

### Direct browser routes

- **Pico 2 source transfer implemented.** A Pico 2 already running MicroPython uses the [raw REPL with flow control](https://docs.micropython.org/en/latest/reference/repl.html) over Web Serial. Ask before interrupting the running program. Inspect the reported board and firmware, run a small test in memory, then offer a separate file transfer with overwrite confirmation and readback. Follow the [mpremote distinction between running and copying](https://docs.micropython.org/en/latest/reference/mpremote.html). Keep first-time UF2 installation manual.
- **Five USB ESP boards implemented.** Use the [ESP browser workflow](../../README.md#flash-esp-firmware-in-the-browser). Test S3, ESP8266 and ESP8285 configurations independently. Keep the bare ESP-12E manual until a specific carrier passes the same tests.
- **Classic Nano implemented.** Use the [Nano browser workflow](../../README.md#flash-a-classic-arduino-nano-in-the-browser) for verified, matching application builds. Test each [processor setting](https://support.arduino.cc/hc/en-us/articles/4401874304274-Select-the-right-processor-for-Arduino-Nano) independently.
- **Five Linux hosts.** Use a reviewed download or the paired file transfer. Keep credentials and host-key checks in the user's SSH client. Test on each model with a print-only script before trying GPIO. No source download or copy starts a real program.

### Building edited sketches

For the classic Nano, use **Program → Firmware builds**. The optional
[local builder](../../tools/firmware/build.cjs) invokes
[Arduino CLI compile](https://docs.arduino.cc/arduino-cli/commands-reference/arduino-cli_compile)
in a fresh directory. It accepts a single reviewed sketch and an approved
processor profile. The [Chrome integration](../../tools/firmware/extension)
uses [native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)
with explicit installation and a per-request action. The JSON file workflow
works without the extension. Source, reports and compiler outputs stay local.

Each record includes source and artifact hashes, target and compiler
versions, used libraries, flash interval, memory use and diagnostics.
Recheck its inputs and HEX contents before export. A matching checksum can
detect accidental changes but does not establish who built the file.
The [publication audit](../../tools/firmware/examples.cjs) compiles the actual
guide listings and STRIDE. Keep these records separate from users' circuit
builds. Only distribute images after hardware qualification and licensing
review. Other toolchains still use their external editors.

### Safety and recovery

- The serial uploaders share port ownership with [measurement capture](../../docs/lib/measurement-view.js) and the hardware monitor. Each session requires explicit connection and releases the port on exit. Physical traffic stays out of the simulation log.
- Warn before connection about reset and interruption. Require a second, explicit confirmation identifying the program, target and write scope before any write or run. Block unknown targets, protected configurations, stale images and overlapping or out-of-range segments. Exclude full-chip erase.
- A cancelled chooser or busy port returns to the manual. If disconnected during a write, mark the board state unknown. Show board-specific recovery steps and require fresh identification before retrying. Never retry a write automatically.
- Report build, transfer, verification and observed behaviour separately. Only claim verification when a device check succeeds. A successful transfer cannot establish that the wiring or robot is safe.

## Evidence and rollout

**Repository check.** I matched the controller registry against the [wiring profiles](../../docs/lib/wiring.js), circuit catalogue and generated guides. All 13 boards have pinouts. The 1,005 controller/device templates share 833 distinct guide pages. Of these pages, 338 contain a code example, 26 per board. Another 364 offer a programmable simulation without printed code. The remaining 131 have neither. The six robot assemblies are separate. The ESP32-2432S028R is currently catalogued as a display peripheral, so it has no controller deployment profile.

**Build check.** I extracted the 26 published Nano examples and compiled the 23 distinct sketches in separate temporary directories using Arduino CLI 1.6.0, Arduino AVR Boards 1.8.8 and `arduino:avr:nano:cpu=atmega328`. Eighteen built, covering 20 guides. [STRIDE](../../docs/models/robot-stride/Stride/Stride.ino) also built. Five stopped at missing headers. Install the libraries listed by the guides before retesting the affected sketches.

| Affected examples | Library Manager packages |
| --- | --- |
| BMP180 | Adafruit BMP085 Library and dependencies |
| ST7789 | Adafruit GFX Library, Adafruit ST7735 and ST7789 Library, Adafruit BusIO |
| TM1637 | TM1637 by Avishay Orpaz |
| WS2812B, two distinct sketches across three guides | Adafruit NeoPixel |

All 156 Python guide listings and DUO passed a Python syntax check. This leaves imports, MicroPython compatibility, GPIO behaviour and timing unverified. No ESP toolchains were installed locally. No controller was connected, flashed or tested.

**Recommended sequence**

1. Generate the offline manual and the shared panel. Require one documented route per controller, with explicit handling of absent code. Verify all links and actions from guides, personal circuits and model workspaces with and without Web Serial.
2. Validate the Pico 2 implementation on a physical board with a print-only script, then the [BH1750 light sensor](../../docs/wiring/raspberry-pi-pico-2-to-bh1750-light-sensor-i2c.html#example-code). Test cancellation, busy ports, reset, interrupted transfers, overwrite rejection and persistence after reboot. Use DUO only after these pass.
3. Qualify one ESP32-S3-DevKitC-1 configuration with a serial-only example, then a classic Nano. Expand by verified board revision. Test wrong boards, stale builds, missing libraries, power interruption recovery and actual output before enabling each profile.
4. Qualify the paired Nano builder and Raspberry Pi SFTP workflow on physical hardware. Consider supported ESP-12E carriers separately. Retain the manual for every route.
