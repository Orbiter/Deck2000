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

The site root and `index.html` immediately forward to `models.html` using
a zero-second HTML refresh. The relative destination works offline with
JavaScript disabled. The canonical link, navigation and sitemap point
directly to `models.html`. The generator keeps the entry page separate
so it can become a welcome page later.
The other grids are `parts.html`, `construction.html` and `electronics.html`.
Click a tile preview or its expand control to open the interactive 3D model.
Click the title to read the overview. Each destination has a separate file.

| Destination | Example |
| --- | --- |
| Collection | `electronics/oled-displays.html` |
| Overview | `electronics/joy-it-sbc-oled01-ssd1306-i2c-oled-display.html` |
| 3D viewer | `electronics/joy-it-sbc-oled01-ssd1306-i2c-oled-display-3d.html` |
| Controller collection | `wiring/arduino-nano-v3-wiring-diagrams.html` |
| Wiring guide | `wiring/arduino-nano-v3-to-hc-sr04-ultrasonic-sensor.html` |
| Assembly editor | `models/cyberpi-editor.html` |

Open **Wiring** (`wiring.html`) to search the illustrated guides by board
or device. Combine controller, category and connection filters. The URL
keeps the selection for sharing and reloads. Each card shows the first
drawing, the step count and a Code label when an example is included.

Before building, read the [electrical review and bench checks](WIRING_REVIEW.md).
The drawings are examples for the identified hardware. Confirm the exact board,
pinout, power limits and protection before connecting it.

On an Electronics tile, hover over the wiring badge or focus it with the
keyboard to preview a diagram. Click the badge to browse compatible
pairings on the overview. In the 3D viewer, **View wiring** opens the
featured guide directly. **All wiring diagrams** opens the same gallery
as the badge. Both ends of a connection link to the same guide.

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

- Edit the shared HTML in `tools/library.html`. The generator writes the home
  page and section grids, entry pages, wiring drawings and guides, the route
  map, sitemap and robots file. Commit the generated files under `docs/`.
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
- Edit the shared header and menu in `docs/lib/site-header.js` and the
  styling in `docs/lib/library.css`. Running `python3 tools/generate_pages.py`
  also updates the single fallback menu in `docs/lib/menu.html` for visitors
  with JavaScript disabled. A menu design change leaves the page files intact.
- The canonical origin comes from `docs/CNAME`. The check compares generated
  files and crawls local HTML links, images, downloads and structured data.
  Run `node tools/check_page_navigation.cjs` and `node tools/check_model_grid.cjs`
  for Chrome checks using local files and simulated hosted URLs.
