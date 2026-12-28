# Can Deck2000 run Arduino sketches directly?

**Feasibility report · 25 December 2026 · Investigation only**

**Implementation update** — [Code Studio](../../README.md#edit-and-run-a-controller-program)
now runs edited sketches through an offline simulation compiler for the six
Nano profiles. It also runs DUO MicroPython. The complete Arduino CLI
toolchain discussed below remains a separate integration goal.

## Decision

**Yes. Give the user a sketch editor, Verify, Run, Stop, Reset and a virtual serial monitor.** A user should be able to open STRIDE, edit its Arduino sketch and observe eight servo signals without selecting a firmware file.

Use the same build system as Arduino IDE 2 for the reference build. Run the resulting program in a microcontroller emulator connected to Deck2000's circuits. Arduino supplies the build tools. Deck2000 must supply the simulated board connections, devices and physical world.

The key constraint is [Deck2000's offline requirement](../../AGENTS.md#local-use-without-a-web-server). A normal page opened from disk cannot directly launch the installed Arduino toolchain. I recommend two independently useful capabilities.

1. **Run the published examples offline.** Compile them during site generation and package source and firmware together. A reader needs no Arduino installation. This is the lowest-risk way to prove real program execution.
2. **Compile edits in the browser.** Test a WebAssembly build of the AVR tools for the classic Nano, with a limited, versioned library collection. This is the route to a self-contained editor. Keep the native build as a reference and an optional desktop alternative if browser compilation proves too costly.

The first capability alone cannot run edited source. Demonstrate the second early, before committing to a full editor or additional board families.

## What I verified

I tested the current working tree on Apple Silicon using the CLI bundled with Arduino IDE 2.3.11. I copied sketches to temporary directories, used the existing board packages and libraries, and compiled without uploading. I installed no packages, connected no board and made no application changes.

| Test | Result |
| --- | --- |
| [STRIDE's original sketch](../../docs/models/robot-stride/Stride/Stride.ino) | Built successfully. 6,518 of 30,720 application flash bytes and 304 of 2,048 SRAM bytes for globals. Stack and heap demand remain unmeasured. |
| Source edit | Changing the cycle duration constant in a test copy produced different firmware. An unchanged copy matched the original flash bytes. |
| Broken edit | An undefined identifier produced a failed build and a structured diagnostic at line 59, column 34. **The previous ELF file remained in the reused output directory.** |
| Nano guide coverage | 80 candidate combinations, 75 supported, 62 distinct guide pages, 24 examples, 22 distinct source texts. |
| Build coverage | 17 of 22 distinct guide sketches built, covering 18 of the 24 examples. STRIDE was a separate successful build. |
| Removing the HEX handoff | For all 18 successful distinct programs, raw flash extracted from the ELF matched the decoded application HEX byte for byte. Together they used 57,910 raw bytes, or 77,232 bytes in Base64 before metadata. |
| Build time | One initial STRIDE build took 10.29 s and one unchanged rebuild took 0.35 s. The median for 17 successful guide builds in separate build directories was 1.66 s. These are local CLI observations. Browser performance remains unmeasured. |

**The five failures were dependency failures.** The ST7789 example stopped at `Adafruit_GFX.h` and also includes `Adafruit_ST7789.h`. Two distinct WS2812B examples needed `Adafruit_NeoPixel.h`. The BMP180 and TM1637 examples needed `Adafruit_BMP085.h` and `TM1637Display.h` respectively. A missing header stops examination of later dependencies. These five need another build with a complete library set before claiming compatibility.

I used Arduino CLI 1.6.0, Arduino AVR Boards 1.8.8, AVR GCC 7.3.0-atmel3.6.1-arduino7, Servo 1.3.0 and `arduino:avr:nano:cpu=atmega328` at 16 MHz. I enumerated [the wiring profiles](../../docs/lib/wiring.js#L1940) and compiled the same example strings that [the page generator publishes](../../tools/generate_pages.cjs#L723). Counts distinguish repeated examples and guides shared by several devices.

### How to avoid HEX imports

The [Arduino build process](https://docs.arduino.cc/arduino-cli/sketch-build-process/) handles sketch preprocessing, library discovery, compilation and linking. The [compile command](https://docs.arduino.cc/arduino-cli/commands-reference/arduino-cli_compile) can return structured results and write build outputs separately from upload. For this AVR target the tested extraction was equivalent to the following commands, with a fresh output directory and the installed libraries supplied to the CLI.

```sh
arduino-cli compile --json --jobs 2 --fqbn arduino:avr:nano:cpu=atmega328 \
  --libraries "$LIBRARIES" --build-path "$BUILD" --output-dir "$OUT" "$SKETCH"
avr-objcopy -O binary -R .eeprom "$OUT/Stride.ino.elf" "$OUT/Stride.flash"
```

Here `$SKETCH` is the directory containing `Stride.ino`. The second command runs only after a successful build. The simulator can consume those flash bytes directly. Keep the ELF for symbols and source debugging. Handle EEPROM separately if used, and leave the bootloader out of normal runs. Other board families need their own memory maps and image loaders. [GNU objcopy documentation](https://sourceware.org/binutils/docs/binutils/objcopy.html) describes what raw extraction retains.

**Never run a program just because an output file exists.** Each Verify or Run request needs an identity that covers source files, board options, core, libraries, toolchain and flags. Accept only a successful result for the current request. A failed edit or a late result from an earlier build must leave Run disabled for that revision.

## Which parts of the IDE are useful?

[Arduino IDE 2](https://github.com/arduino/arduino-ide) uses Electron and Theia. It delegates core build tasks to [Arduino CLI](https://docs.arduino.cc/arduino-cli/integration-options/), which supports command-line use, a gRPC daemon and embedding as a Go library. The command-line interface was sufficient for every native test in this investigation.

| Capability | Recommendation |
| --- | --- |
| Sketch editing | Load a small editor on demand, such as [CodeMirror with C++ support](https://github.com/codemirror/lang-cpp). Open a private copy of the published sketch. Preserve original file names and diagnostic line numbers. |
| Board choice | Start from the circuit's controller instance. Offer only verified board profiles. Board revision, processor, clock and pin mapping belong to the profile. |
| Verify and libraries | Pin the build inputs. [Arduino build profiles](https://docs.arduino.cc/arduino-cli/sketch-project-file/) can isolate dependencies but may download missing packages. Prepare dependencies in advance for offline use. Explain missing libraries in the editor. |
| Run and serial monitor | Load the matching image into an emulator. Route serial input and output to a virtual console. Add pause, simulated time and signal traces before source-level debugging. |
| Defer | Physical upload, port discovery, bootloader programming, arbitrary board installation, full library management and [clangd-based completion](https://github.com/arduino/arduino-language-server). None is needed for the first simulation. |

## Comparing the build options

| Route | Published sketches offline | Edited sketches offline | Assessment |
| --- | --- | --- | --- |
| Contributor builds with Arduino CLI | Yes, after packaging | No | High confidence in the build. Best first execution test. |
| Browser AVR toolchain in WebAssembly | Yes | Yes, if all assets and dependencies work from disk | Promising. Requires a direct-file prototype, compiler parity tests and a size budget. |
| Optional desktop helper calling CLI | Yes | Yes, with tools installed | Best native fidelity. Requires a separate installation and a carefully limited communication channel. |
| Remote compiler | Only with cached firmware | No | Excludes disconnected users and introduces source privacy, operating cost and isolation requirements. Exclude from the baseline. |
| Emulate selected Arduino API calls | Possible | Only for a supported source subset or another compiler target | Useful for algorithm experiments. Weak evidence for interrupt, timer and register behavior. |

### Why browser compilation deserves a prototype

There is working precedent. [Arduino Web](https://github.com/Shubin123/arduino-web) describes compiling Nano sketches with AVR GCC and binutils built for WebAssembly. It prebuilds the core, handles sketch preprocessing separately and tests example firmware with AVR8js. It also documents differences from native compilation, including disabled link-time optimization and differences in C compilation. It fetches tools from a CDN.

[Horang's AVR GCC WebAssembly project](https://github.com/horang-corp/avr-gcc-wasm) reports roughly **55 MB of uncompressed compiler and asset inputs** for its configuration. Its example uses a module worker and runtime asset requests over HTTP. The exact Deck2000 Nano package, peak memory and latency need measurement. Porting the CLI alone would still leave the native compiler, assembler and linker to solve.

Deck2000 should test a single Nano target with local classic-script bundles, an in-memory filesystem and a dedicated worker created from packaged code. [Local file origins](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Same-origin_policy) can block ordinary asset fetches. [Blob workers](https://developer.mozilla.org/en-US/docs/Web/API/Worker/Worker) and [embedded WebAssembly assets](https://emscripten.org/docs/tools_reference/settings_reference.html#single-file) are candidates to test. Avoid requiring [shared-memory isolation headers](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/SharedArrayBuffer). Keep compiler resources out of page and grid startup.

An optional desktop build could use an installed helper with a narrow interface, for example [browser extension native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging). Keep the CLI behind that boundary. Allow only approved platforms, libraries and flags, with isolated working directories and time and memory limits. [Platform recipes support executable build hooks](https://docs.arduino.cc/arduino-cli/platform-specification/). An imported project must never choose host commands or arbitrary local files.

## From a sketch to a moving robot

The [v1 circuit schema](../../tools/circuit.schema.json#L11) already records a program's controller, file and environment. [The robot generator](../../tools/robot_circuits.cjs#L41) binds STRIDE to Arduino and DUO to MicroPython. The [offline catalog](../../tools/circuit_pages.cjs#L29) packages circuits. The [resolver](../../docs/lib/circuit.js#L41) computes the active links and nets. None of these runs the program today.

**Keep the electrical definition reusable.** Add a separate program manifest keyed by circuit ID, controller instance and program revision. It should identify source files, exact build profile, locked dependencies, approved runtime, flash and optional EEPROM images, provenance and diagnostics. The same circuit can then run different programs. An edited jumper changes signal routing without requiring a recompile. A changed board target invalidates the firmware.

[AVR8js](https://github.com/wokwi/avr8js) is a reasonable first emulator candidate for the ATmega328P. Its [peripheral implementations](https://github.com/wokwi/avr8js/tree/main/src/peripherals) include GPIO, timers, USART, SPI, TWI and ADC. Their presence does not establish accuracy for our programs. External chips, level conversion, loads and mechanical behavior need separate models. No local AVR emulator was available and the package registry was unreachable, so I did not execute the generated firmware.

### Four tests using real Deck2000 examples

| Test | What must happen |
| --- | --- |
| Nano and HC-SR501 | The [input sketch](../../docs/lib/wiring.js#L179) reports readiness. Drive the sensor output from low to high and check the virtual serial console for one motion event. Disconnect the wire and check that sensor events no longer reach D9. |
| Nano and MAX7219 | The [matrix sketch](../../docs/lib/wiring.js#L886) uses `shiftOut`. Decode the actual data, clock and latch transitions, verify the expected X pattern, then test a broken clock and the chained display. An SPI-only shortcut misses this use of GPIO. |
| Nano and GY-521 | The [sensor sketch](../../docs/lib/wiring.js#L719) writes configuration registers and reads gyro data. Simulate the converter between the two circuit segments, acknowledgement, repeated start and register reads. Remove one lead and check the failure path. Reuse that IMU model for DUO. |
| STRIDE | Run the unchanged sketch and inject `1`, `4` and `x` over the simulated UART. Check the sequence and widths of all eight servo pulse trains, the ramp and return to center. Compare against a hardware trace before claiming timing fidelity. |

STRIDE is the most revealing test. The generated ELF contains handlers for Timer1 compare A, Timer0 overflow and USART receive and transmit-buffer events. The [AVR Servo library](https://raw.githubusercontent.com/arduino-libraries/Servo/master/src/avr/Servo.cpp) schedules pulses using an interrupt. [The sketch](../../docs/models/robot-stride/Stride/Stride.ino#L37) uses serial commands, `millis()` and `delay()`. Running only the application's `loop()` once per animation frame would lose those interactions.

I checked the generated [STRIDE circuit](../../docs/models/robot-stride/circuit.json) and the [Arduino port mapping](https://raw.githubusercontent.com/arduino/ArduinoCore-avr/master/variants/standard/pins_arduino.h). The rear-right knee traces from MCU port PB1 through Arduino D9 to physical Nano contact 12, then through the resolved net to `rear-right-knee/PWM`. On the matrix circuit that same contact reaches DIN. This is why the runtime should route events through actual nets. Expected buses serve as checks. They must never deliver a signal across a missing wire.

Use one **simulation clock**. Timestamp edges from CPU cycles, advance peripherals and physics in time order, and render snapshots independently. Each servo model consumes measured pulses and applies its own calibration, load, speed and joint limits. Physics returns body motion to the IMU model, which supplies the next sensor sample. Record input events so the same test can be replayed. A slow computer may run slower than real time while preserving the simulated sequence.

Run the emulator in bounded batches in a separate worker. An infinite loop is normal in firmware. Stop must remain responsive even if a sketch never returns. Expose only virtual I/O. If a necessary device model, supply assumption or bus behavior is missing, identify it before starting the run. A successful build and a clean connectivity check alone cannot establish that the circuit will work.

### DUO needs another execution path

[DUO's program](../../docs/models/robot-duo/duo.py#L85) is MicroPython on a Pico 2 RP2350. Its [sensor code](../../docs/models/robot-duo/duo.py#L40) checks device identity, calibrates and consumes accelerometer and gyro samples. An Arduino compiler cannot execute that Python program.

Prototype the [MicroPython WebAssembly port](https://github.com/micropython/micropython/blob/master/ports/webassembly/README.md) with simulated `machine.Pin`, `PWM`, `I2C` and virtual time. Test the original calibration and feedback loop with recorded IMU samples before coupling it to physics. Label this as API-level execution. Full RP2350 instruction and peripheral emulation would be a separate project. The [Arduino-Pico core](https://arduino-pico.readthedocs.io/en/latest/) can target RP2350 for a future C++ sketch, but changing compiler targets does not add a CPU emulator.

## Release risks and next decision

**Licensing needs a review before distribution.** Deck2000's [license](../../LICENSE#L15) includes a downstream restriction. [Arduino IDE](https://github.com/arduino/arduino-ide/blob/main/LICENSE.txt) uses AGPLv3 and [Arduino CLI](https://github.com/arduino/arduino-cli/blob/master/LICENSE.txt) uses GPLv3. Do not assume their code can be folded into the current project license. [AVR8js](https://github.com/wokwi/avr8js/blob/main/LICENSE) and [CodeMirror's C++ support](https://github.com/codemirror/lang-cpp) identify MIT terms. Review each shipped compiler component, core, library and firmware image separately. Even contributor-built firmware can include [Arduino AVR core](https://raw.githubusercontent.com/arduino/ArduinoCore-avr/master/cores/arduino/Arduino.h) and [Servo](https://github.com/arduino-libraries/Servo) code with [LGPL obligations](https://spdx.org/licenses/LGPL-2.1-only.html). Preserve notices and establish applicable source and relinking provisions. This report does not determine legal compatibility.

**Recommended next investment** — time-box two independent prototypes to about one engineering week each. Estimate production work after measuring the results.

1. **Execution.** Run native-built Nano firmware locally using AVR8js. Start with the motion sensor and matrix. Then measure STRIDE's eight outputs and how much simulated time advances per wall-clock second. Verify that disconnection, reset, pause and repeated runs behave predictably.
2. **Editing.** Open Deck2000 through `file://` with networking disabled and an empty cache. Compile a changed sketch, show an intentional error at its source line, reject stale output, fix it and run again. Test in Chrome, Firefox and Safari. Measure bytes loaded, peak memory and first and repeated build times. Compare serial and pin traces with the native build. Check mobile separately.

Proceed with browser editing if those tests succeed within the site's performance constraints. If only execution succeeds, ship reviewed examples offline and evaluate the optional desktop compiler for edits. Keep the static application usable in either case. No firmware execution, physical validation, browser compiler benchmark or robot dynamics test was completed in this investigation. Simulation results cannot certify electrical or mechanical safety.
