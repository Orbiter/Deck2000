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
- **Circuits** (`user_circuits.html`) starts with an MB-102 breadboard,
  a published wiring or robot circuit, or a saved circuit. Search the
  Electronics library, add parts and drag them into place. Select two
  contacts on the drawing or by name in **Connections**. Select a wire
  to change its color, remove it or route it through a free clip. Use
  **Checks** to inspect nets and warnings. The editor displays logical
  terminals and checks connectivity. It cannot verify physical fit,
  establish electrical safety or simulate a running device.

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
sketches use C++ highlighting. These tools do not compile or run files.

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

The [pinout library](docs/pinouts.html) covers all 43 entries in groups A–C.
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
| B · Physical pin data | All 22 published. MAX7219, SSD1306, ST7789, ADS1115, AS5600, BH1750, BMP180, D24V50F5, DRV8833, GY-271, HC-SR04, INA219, L76K, L9110S, LM2596S, GY-521, MT3608, PCA9685, YL-83, TB6612FNG, TP4056 and VL53L0X. |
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

### Updating the published pages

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
