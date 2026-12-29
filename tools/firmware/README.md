# Deck2000 Builder

Build one **Arduino Nano V3 ATmega328P** sketch on your own computer.
Both the current and old bootloader settings are available. The result is
an application HEX file and a compiler report. Use the
[classic Nano browser uploader](../../README.md#flash-a-classic-arduino-nano-in-the-browser)
or Arduino IDE for uploads.
The compiler needs no serial port. A separately enabled
[Pi transfer](#pair-a-pi-with-openssh) uses the same extension and native
host to copy Python files. It works without Arduino tools.

## Install the toolchain

1. Use a local Deck2000 checkout, Node.js 22 or later and
   [Arduino CLI](https://docs.arduino.cc/arduino-cli/installation/).
   This setup was tested with Arduino CLI 1.6.0. On macOS the helper also
   detects the CLI inside a standard Arduino IDE 2 installation.
2. Install **Arduino AVR Boards 1.8.8** in Boards Manager. Install
   **Servo 1.3.0** in Library Manager for the servo examples and tests.
   You can also use these commands with Arduino CLI on your PATH.

   ```sh
   arduino-cli core install arduino:avr@1.8.8
   arduino-cli lib install Servo@1.3.0
   ```

3. Install any dependencies for the sketch. The builder uses the AVR core
   libraries and explicitly selects these additional library directories
   from the Arduino data folder or the default sketchbook.

   | Example | Additional packages |
   | --- | --- |
   | Servo and STRIDE | Servo |
   | BMP180 | Adafruit BMP085 Library, Adafruit BusIO and Adafruit Unified Sensor |
   | ST7789 | Adafruit GFX Library, Adafruit ST7735 and ST7789 Library and Adafruit BusIO |
   | TM1637 | TM1637 by Avishay Orpaz |
   | WS2812B | Adafruit NeoPixel |

4. From the checkout, run the setup check.

   ```sh
   node tools/firmware/build.cjs --check
   ```

   A working installation reports the CLI version, AVR core and compiler,
   both Nano profiles and detected additional libraries. A setup error
   appears in `problem` and returns a nonzero exit code. This uses
   [board details](https://docs.arduino.cc/arduino-cli/commands-reference/arduino-cli_board_details/)
   without a sketch or serial port. No packages are installed. Use **Check
   again** in the panel after adding packages.

Set `DECK_ARDUINO_CLI` to the path of a custom CLI executable and
`DECK_ARDUINO_DATA` to a custom package directory. The default directories
are `~/Library/Arduino15` on macOS, `~/.arduino15` on Linux and
`%LOCALAPPDATA%\Arduino15` on Windows. Set overrides in the environment
that launches the helper. Chrome may start with a different PATH from your
terminal. The extension installer records both overrides when set. Re-run
it to update the paths. The helper supplies its own CLI configuration and
ignores inherited `ARDUINO_*` configuration variables.

Compile only trusted code with trusted local packages. The compiler runs
under your account. The request names a fixed profile and supplies one
UTF-8 sketch up to 64 KiB. It cannot supply shell commands, compiler
options, dependency paths or a port. Use plain header names, such as
`#include <Servo.h>`. Use Arduino IDE for multi-file projects or custom cores.

## Compile from the workspace

Open a [Nano servo example](../../docs/simulation.html?template=electronics_arduino_nano_v3--motor_sg90).
Stop simulation and open **Program → Firmware builds**. Select the processor
that matches your board. Choose **Prepare build** and review the source.
The preview includes unsaved edits. You can now use either workflow below.

### Request and result files

1. Open **Build without the extension → Download request**.
2. In the Deck2000 checkout, run the command shown in the panel. Supply
   the actual path to the downloaded file. For example, on macOS or Linux:

   ```sh
   node tools/firmware/build.cjs "$HOME/Downloads/request-0123456789abcdef0123456789abcdef.json"
   ```

3. The helper creates a sibling `.result.json` and refuses to replace an
   existing result. A compiler failure also produces a report and a nonzero
   exit code. Open **Import a trusted local build result** and drop the
   result on the text area or paste its contents. Choose **Import result**.
   Keep the request and result private. Both include the sketch.

### Optional Chrome extension for macOS and Linux

1. Open `chrome://extensions`, enable Developer mode and choose **Load
   unpacked**. Select this checkout's `tools/firmware/extension` directory.
   Copy the extension ID. Enable file URL access in the extension details
   when using Deck2000 directly from disk.
2. Run `node tools/firmware/install.cjs EXTENSION_ID` in the same checkout,
   replacing the last argument with the actual ID. This registers a
   [native messaging host](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging)
   for that extension in the current user's Google Chrome settings. It
   accepts supported workspace pages under this checkout's `docs/` folder.
   To also permit the published site, explicitly add `--hosted`. Repeat
   setup after moving the checkout or changing the Node executable.
3. Open **Program → Firmware builds** and click **Deck2000 Builder** on
   Chrome's toolbar. This checks the local tools without sending your
   sketch. If a reviewed request is already open, the toolbar shortcut
   offers to compile it after the check. Reject the prompt to skip the build.
4. Inspect the detected versions. Hints cover known example headers and
   companion libraries. The compiler determines the actual dependencies.
   Choose **Prepare build**, review the code, then **Compile locally** and
   confirm. Keep the panel open. There is no listening server.
5. **Cancel request** closes the native connection and asks the compiler
   to stop. Closing the panel also cancels pending work. Late responses
   are discarded. The setup status survives reopening the panel in this
   document. **Disconnect** removes the integration from this page.
   Click the toolbar again after reloading or navigating to another page.
6. To uninstall, remove the extension and the two files printed by the
   installer. They are `org.deck2000.builder.sh` and
   `org.deck2000.builder.json` in Chrome's `NativeMessagingHosts` folder.

If the toolbar shows **!** before any status appears, check file access,
the open panel and the page URL. If the panel reports an unavailable
host, verify the extension ID against the installer output and the checkout
you paired. After updating the extension files, reload the extension in
`chrome://extensions` and refresh the workspace after saving your edits.
The [request and result workflow](#request-and-result-files) remains available.

## Pair a Pi with OpenSSH

Use **Download main.py** for an offline copy without pairing. To transfer
from the browser, use Google Chrome on macOS or Linux, a local checkout,
Node.js 22 or later, and OpenSSH with `/usr/bin/sftp`. The user installing
the helper chooses one trusted Pi. The tab cannot supply a different
address, remote command, key or path.

1. Follow [Raspberry Pi remote access](https://www.raspberrypi.com/documentation/computers/remote-access.html)
   to enable SSH, verify the host fingerprint independently and set up key
   authentication. Use an ordinary account with a writable home directory.
   Verify `sftp -oBatchMode=yes -oStrictHostKeyChecking=yes lab-pi` in
   your terminal, substituting your own SSH alias or `user@host`. Enter
   `bye` to disconnect. Chrome needs access to the same SSH configuration
   and agent. Never type credentials into Deck2000.
2. Load or reload [the unpacked Chrome extension](#optional-chrome-extension-for-macos-and-linux).
   Enable file access when working from disk. From the repository root,
   substitute your actual extension ID and destination. This example pairs
   a Pi 5.

   ```sh
   node tools/firmware/install.cjs EXTENSION_ID --pi 5 lab-pi
   ```

   | Board | Model argument |
   | --- | --- |
   | Raspberry Pi 2 Model B | `2b` |
   | Raspberry Pi 3 Model B | `3b` |
   | Raspberry Pi 4 Model B | `4b` |
   | Raspberry Pi 5 | `5` |
   | Raspberry Pi Zero 2 W | `zero2w` |

   The local checkout is enabled by default. Insert `--hosted` before
   `--pi` only if you trust the published site too. Reinstall to change
   the destination or omit `--pi` to disable Pi transfers. The model
   argument records your selection. Verify the physical board yourself.
3. Stop simulation. In **Program → Put on controller**, check the
   Raspberry Pi OS source. The panel loads an available original wiring
   example independently of your simulator changes. Check GPIO numbers,
   libraries and bus settings. **Copy open draft** copies even unsaved
   edits. Port the virtual MicroPython APIs before transfer. The checks
   flag common incompatible calls and cannot guarantee compatibility.
4. Click **Deck2000 Builder** on the toolbar. This reads the pairing
   without contacting the Pi. Confirm the displayed destination. Choose
   **Review for transfer**, then **Transfer to Pi** and confirm. Only
   one reviewed UTF-8 file up to 64 KiB goes to the Pi. OpenSSH
   [batch mode](https://man.openbsd.org/sftp) requires a new directory.
   The helper uploads `main.py` and compares its downloaded bytes.
   Keep the panel open to see the verified folder name.
5. To start, use your own terminal. Connect with `ssh lab-pi`. On the Pi,
   enter the verified folder. Inspect the file and dependencies, isolate
   actuators, then run `python3 -u main.py` in the foreground. Stop with
   Ctrl+C and confirm all outputs are idle. The helper has no remote
   execution or stop operation.

Cancellation or disconnection can leave a partial directory. Inspect it
on the Pi before continuing. Each retry creates a new directory. For an
identity error, independently verify the host fingerprint. For an access
error, check OpenSSH configuration, key availability and permissions.
Keep strict host-key checking enabled.

## Inspect and manage builds

**Local history** contains successful and failed builds in
`/firmware_builds/` in browser storage. Select a record to see the exact
source, compiler log, tool versions, libraries, processor, memory usage and
checksums. Click a diagnostic line for the current sketch to return to the
editor. Delete individual records with **Delete record**.

**Download HEX** requires matching source, assignment path, circuit and
processor. The builder checks [Nano flash and RAM limits](https://github.com/arduino/ArduinoCore-avr/blob/master/boards.txt)
and rejects invalid checksums, gaps, overlaps and bootloader addresses.
The SHA-256 values check consistency. They do not authenticate an imported
file or certify electrical behaviour. Rebuild after changing installed
libraries or tools. External tool changes cannot be detected by the offline page.

Choose **Review upload** for the latest matching successful build. This
opens the same **Put on controller** panel as the Program editor. Opening
it never requests a port. A connection, reset and explicit confirmation
are separate actions. Keep the hardware isolated during identification
and upload. The browser rechecks the build against your current draft
and the stored result before writing.

## Maintainer checks

- `node tools/check_firmware_builds.cjs` tests the shared contract, editor,
  isolated bridge and worker with simulated Chrome messaging. On supported
  desktops it also tests installation in a temporary home directory and
  cancellation of a test process through a real native port.
- `node tools/check_firmware_builds.cjs --real` exercises both bootloader
  profiles, a deliberate compiler error, native message framing and the
  file workflow with the local toolchain.
- `node tools/check_nano_flash.cjs` exercises both bootloader protocols
  with a simulated serial device. Add `--real` to compile the test sketch
  with Arduino CLI. The serial port remains simulated in both modes.
- `node tools/firmware/examples.cjs` audits the published Nano Arduino
  listings and STRIDE. Pass an unused directory path to retain the reports
  for review. Each distinct source builds once. Missing dependencies
  produce a nonzero exit code. No binaries are published automatically.
