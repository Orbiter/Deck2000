# Deck2000

## Parts and models

- Design parts for reuse beyond their initial application. Prefer generic,
  symmetric shapes and matching features on opposite sides so a part can be
  installed in multiple orientations. Include the usual press-fit recesses
  for threaded inserts at compatible mounting positions, even where the
  intended assembly does not need them. Make exceptions only when a specific
  functional, strength or manufacturing constraint requires one.
- A part is an individual component. Store its OBJ and STL files with the
  same base name in `docs/parts/`. After adding, changing, renaming or removing
  part files, run `python3 tools/update_parts.py` from the repository root and
  include the generated `docs/parts/catalog.js` with the changes.
- A model is an assembly of part and helper instances. Store each definition in
  `docs/models/<id>/model.json` according to [MODEL_FORMAT.md](MODEL_FORMAT.md)
  and [the v1 schema](tools/model.schema.json). After changing models or
  renaming or removing parts, run `python3 tools/update_models.py` and include
  the validated `docs/models/catalog.js` with the changes.
- Every model view, including alternate builds, must offer a reversible
  exploded view. Provide Open lid for models with a removable lid and keep
  other inspection modes alongside Explode. Preview movements must leave
  the assembled geometry, editor, downloads and parts list unchanged.
- Keep model-specific changes under `docs/models/<id>/variants/`. Construction
  and Electronics share `docs/components/` for reference OBJs, licenses and
  `library.json`. Include source, attribution and modification notes. The
  `helper` field in model JSON refers to an ID in this shared library.
  Run `python3 tools/update_models.py` after changing variants or components
  and include both generated catalogs and any changed mesh bundles.
- Follow [MECHANICS.md](MECHANICS.md) for bore definitions and explicit joints.
  Keep port IDs stable. Never infer threads from grid stations or assume that
  variants inherit verified ports. Regenerate hardware with
  `python3 tools/fasteners.py` when its dimensions change. After modifying
  `docs/parts/mechanics.json` or the referenced geometry, run
  `python3 tools/update_models.py` and include the updated helper catalog.
- For aluminium-struts components, follow [ALUMINIUM-STRUTS.md](ALUMINIUM-STRUTS.md). Regenerate
  their OBJ files and helper metadata with `python3 tools/aluminium_struts.py`
  before refreshing the offline catalog. Keep shop pack numbers searchable
  and distinguish placement points from validated mechanical connections.
- Keep nominal dimensions from the part filename. Use millimeters, X right,
  Y rearward and Z up. Apply instance placements with `preparePart` from
  `docs/lib/assembly.js`. Keep preview rotations out of model data.
- Keep the interface in English. Use Models, Parts, Construction, Electronics
  and Wiring in the main navigation.
  Open the editor from model cards and model details.
- Maintain the main menu, section paths, icons, brand and theme switch in
  `docs/lib/site-header.js`. Keep shared styling in `docs/lib/library.css`.
  Pages identify the active section and load the library using a relative
  path. Never inline a copy of the menu in each page. The generator renders
  one `docs/lib/menu.html` for readers without JavaScript. Regenerate after
  editing the menu and check navigation with scripts enabled and disabled.
- When a change to any object, its name or another attribute affects its URL,
  choose a descriptive URL that reflects the updated object. Update all
  internal links and run `python3 tools/generate_pages.py` to refresh the
  pages and sitemap. Do not migrate old links or preserve them with redirects,
  aliases or compatibility code.
- Use the same grid, filters, card and enlarged view for all four object libraries.
  Adapt source data in `docs/lib/catalog.js`. Keep the shared controls in
  `docs/lib/library.js`, rendering in `docs/lib/viewer.js` and styles in
  `docs/lib/library.css`. Derive file choices and editing from the entry data.
- For each helper mount, declare `placement.mount` or `placement.mounts` on
  every compatible helper. Use `placement.relatedParts` for accessories with
  their own placement rules. Run `node tools/check_mounts.cjs` to verify
  the links from each helper to its parts and back in the offline library.

## Public names and URLs

- Keep internal model, part, helper, port and instance IDs stable when editing
  public names. Define names in `tools/page_names.cjs` and electronics identities
  in `tools/electronics_names.cjs`. Never hand-edit generated pages or
  `docs/lib/pages.js`. Choose specific, natural English names. Use each
  identifying term once. Put synonyms and alternative spellings in search
  data and accurate specifications in the overview.
- Use a concise `short` label for grids and a descriptive `name` for the
  overview heading, preview text and structured subject data. Generate the
  slug from the name. Use `urlName` to omit redundant words or an incidental
  specification when the identity is still unique. CyberPi4 uses `cyberpi`.
  Review all overrides when an object changes.

| Section | Order of terms | Example filename |
| --- | --- | --- |
| Models | Project and variant, relevant platform, assembly function | `deck-9-raspberry-pi-4-cyberdeck-case.html` |
| Parts | Compatible component or family, part function, distinguishing variant, nominal dimensions in mm | `sg90-servo-motor-mount-30x40x3-mm.html` |
| Construction | Thread and length or profile size, hardware type, relevant variant or length | `m3x10-socket-head-cap-screw.html` |
| Electronics | Verified maker, product number, board or chip, useful specification or interface, function | `adafruit-815-pca9685-16-channel-servo-driver.html` |
| Wiring | Controller board and variant, `to`, device, relevant bus, optional power source | `esp32-s3-devkitc-1-to-sg90-servo.html` |

- Include only applicable fields. Verify the complete module against its
  documentation before attributing a maker. A chip vendor, seller or example
  drawing alone is insufficient. Omit unknown makers, as in
  `sg90-micro-servo-motor.html`. Set `number` for a verified identifier of
  the complete product or revision. Include it once in the full name and
  URL, keeping the original punctuation for display and search. Omit
  marketplace listing IDs and numbers from merely similar reference parts.
  Use `urlRole` for a shorter electronics function in the URL.
- When a product name already identifies the board, leave the role empty
  and put category terms such as “development board” or “single board
  computer” in search `aliases`. Keep the model and revision, as in
  `raspberry-pi-4-model-b.html`. Omit “module” after a clear device name
  such as “LM393 Sound Sensor”. Keep it where it distinguishes the hardware,
  such as a relay module with control circuitry. Apply the same rule to
  grid labels and wiring names.
- Wiring guides use `short` unless a compact `wire` label is set. Identify
  the board shown in the diagram, including distinguishing variants such as
  Arduino Nano V3, ESP32-S3-DevKitC-1 and D1 Mini ESP8266 USB-C. Each
  controller needs a unique slug for guide links, filters and previews.
  Use `controllerCollection` in `tools/categories.cjs` for single-board
  collections. Reserve family names for groups covering multiple boards.
  Include a device number when it identifies a specific variant, as in
  `raspberry-pi-4-to-pololu-5133-n20-encoder.html`. Include the actual
  interface once and distinguish power options.
- Keep flat `<section>.html` grids and `<section>/<slug>.html` overviews.
  Use lowercase ASCII and single hyphens. Normalize `I²C` to `i2c`,
  `30 × 40 × 3 mm` to `30x40x3-mm`, `M2.5` to `m2-5` and `90°` to
  `90-degree`. Preview tiles open 3D, titles open overviews and wiring
  badges open the wiring gallery.
- Review related collections in `tools/categories.cjs`. Add curated groups
  with useful selection advice and at least two matching entries. Keep
  their section links, member links, structured lists and sitemap in sync.
  Controller collections derive their guides from the supported pairings.
- When a slug changes, refresh the matching `docs/previews/<slug>.webp`
  and remove the obsolete generated image. Reuse an unchanged render if
  only its name changed. Rebuild with `python3 tools/generate_pages.py`,
  then run `python3 tools/generate_pages.py --check` and
  `node tools/check_page_navigation.cjs`. Update examples and test URLs.
  Do not add old URLs, migrations or redirects.

### Page titles

- Write page titles independently of filenames. Use `tools/page_titles.cjs`
  for object, guide and collection titles and `tools/generate_pages.cjs` for
  library indexes. Title edits alone must leave public names, headings,
  slugs, canonical URLs and preview paths unchanged.
- Lead with the recognizable product or project and its distinguishing
  details. Keep verified product numbers on overviews and 3D pages, and
  nominal sizes on parts. Follow the subject with the purpose of the page,
  such as “STL & OBJ”, “3D Model” or “Build Guide”. Identify both ends of a
  wiring guide, its bus and any power option. Mention code only when present.
- Aim for about 65 characters as an editorial guideline. Use complete
  phrases and omit the trailing `| Deck2000` when space is tight. Preserve
  identifying details even when they make a title longer.
- Keep each `<title>` unique and match it in `og:title` and the JSON-LD
  page name. Keep the full object name in JSON-LD `about.name`. Regenerate
  the site and verify metadata with `python3 tools/generate_pages.py --check`.

### Permanent page suffixes

Use the same suffix for each page type across all current and future
libraries. Generate every object page from the same overview slug. Append
at most one suffix immediately before `.html`, even when the object is
renamed. Keep suffixes out of object names and internal IDs.

| Page type | Filename pattern | Example |
| --- | --- | --- |
| Overview | `<slug>.html` | `models/cyberpi.html` |
| 3D viewer | `<slug>-3d.html` | `models/cyberpi-3d.html` |
| Assembly editor | `<slug>-editor.html` | `models/cyberpi-editor.html` |
| Build guide | `<slug>-build-guide.html` | `models/rat-01-modular-robot-rover-build-guide.html` |
| Wiring collection | `<controller-or-family>-wiring-diagrams.html` | `wiring/arduino-nano-v3-wiring-diagrams.html` |

- Keep overviews unsuffixed. Avoid alternatives such as `-info`,
  `-3d-model` or `-edit`. Each page type has its own static file.
- Reserve `-wiring-diagrams` for collections. Individual wiring guides
  use the pairing name alone, as in `wiring/esp32-s3-devkitc-1-to-sg90-servo.html`.
- Document any new page type here before adding its suffix to the generator.

### Future libraries

- Choose one short English topic for each library. Use the same slug for
  its index (`<topic>.html`) and directory (`<topic>/<slug>.html`). Follow
  the existing flat structure of `wiring.html` and `wiring/<slug>.html`.
- Define the order of terms for the library in the naming table above.
  For one reference page per object, reuse its overview slug. For multiple
  guides about the same object, start with its compact public name and
  variant, then add the task, interface or symptom. The directory already
  identifies the topic, so omit repeated labels such as `-pinout` or
  `-guide` from the filename.
- Reserve the following patterns for future use. Create pages and add
  navigation and sitemap links only when the library has content.

| Example library | Index | Example guide |
| --- | --- | --- |
| Pinouts | `pinouts.html` | `pinouts/raspberry-pi-4-model-b.html` |
| Mounting | `mounting.html` | `mounting/sg90-micro-servo-motor.html` |
| Troubleshooting | `troubleshooting.html` | `troubleshooting/arduino-nano-v3-upload-failed.html` |

## Electrical parts

- Always include an offline wiring diagram when adding an electrical part,
  even if the user only names the part. Add or reuse a profile in
  `docs/lib/wiring.js`. Draw original component views and label their contact
  points in `docs/lib/wiring-art.js`. Connect those points in
  `docs/lib/wiring-diagrams.js` for each supported pairing. Keep the SVG
  illustrations, pin tables and setup steps consistent in both directions.
- Cover every compatible controller or computer in the library. When adding
  a controller, cover existing devices too. Explain incompatible pairings.
- Keep separate static files for each electronics overview
  (`docs/electronics/<slug>.html`), 3D viewer
  (`docs/electronics/<slug>-3d.html`) and distinct wiring guide
  (`docs/wiring/<controller>-to-<device>[-<bus>][-<power-source>].html`). Store
  the SVG drawings in `docs/wiring/diagrams/`. Both ends of a pairing link
  to the same guide, which links back to every component it covers.
- Whenever electronics, wiring or compatibility changes, review every affected
  guide and every potentially affected device, controller and computer,
  including those that share a profile or guide. Update links in both
  directions, adding new pairings and removing obsolete ones. Check the
  badges and previews on `docs/electronics.html`, overview galleries, 3D
  viewer previews, guide selectors, controller collections and the index
  at `docs/wiring.html`.
- Update the source data or generator, then run `python3 tools/generate_pages.py`
  and include the regenerated files. Verify with
  `python3 tools/generate_pages.py --check` and `node tools/check_page_navigation.cjs`.
- Verify pin labels, supply and logic voltages, and current limits against
  the module documentation. Show any required drivers, level shifters or
  separate supplies. Include a short setup guide and a first test.
- Run `node tools/check_wiring.cjs` and check the new diagrams offline.
  Keep independent pin, supply and polarity expectations in
  `tools/check_electrical.cjs` aligned with the manufacturer’s drawing.
  Extend the checks for new categories, hardware revisions and alternate
  power inputs. Review related robot guides and standalone SVGs too.
  Record unresolved limits in [WIRING_REVIEW.md](WIRING_REVIEW.md).

## Local use without a web server

Deck2000 must always work when a user opens `docs/index.html` directly via
`file://`. Never require a web server, a build step or a network connection
to use the page. Catalog generation is a maintenance task for contributors.

- Keep libraries in `docs/lib/` and load them and the catalogs via relative
  paths that work over `file://`.
- Include the generated `mesh-*.js` bundles alongside their catalogs. The
  Models grid uses saved first views from `docs/models/previews.js`. New or
  changed models fall back to live 3D until you refresh them with
  `node tools/render_previews.cjs`. Run `node tools/check_model_grid.cjs` to
  test the grid. These two maintenance tools use Chrome and `playwright-core`.
- The generated `docs/index.html` forwards the site root to `models.html`
  with an immediate relative HTML refresh. Keep this entry out of the sitemap
  and point internal links and structured data directly to the canonical
  destination. This is separate from the rule against migrating object URLs.
- Open the models grid by default. Never prompt for a folder or offer a
  folder switcher. Only open a file picker when the user explicitly saves an
  edited OBJ. Keep the download fallback.
- After web app changes, open `docs/index.html` directly. Verify navigation
  between all sections and the model editor, check that the parts grid appears without a
  prompt, switch between OBJ and STL, and edit a comment on a test copy.
  Testing over HTTP alone is insufficient.
