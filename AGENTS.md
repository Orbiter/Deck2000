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
- Keep the interface in English. Keep the Models and Parts links under
  Deck2000 Designs, followed by My Designs (Models and Circuits), Third-party
  Components (Construction and Electronics) and Guides (Wiring).
  Generate the noindex galleries at `user_models.html` and `user_circuits.html`.
  Their matching VFS folders contain personal files. Keep the debugging
  pages `explorer.html` and `ide.html` unlinked.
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
| Pinouts | Reuse the complete Electronics overview slug | `raspberry-pi-4-model-b.html` |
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
- Use `deck2000_models.html` and `deck2000_parts.html` for the two Deck2000 grids.
  Keep the other flat `<section>.html` grids and `<section>/<slug>.html` overviews.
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
| Personal simulation workbench | `simulation.html` | `simulation.html?circuit=<design-id>` (private, noindex) |
| Overview | `<slug>.html` | `models/cyberpi.html` |
| 3D viewer | `<slug>-3d.html` | `models/cyberpi-3d.html` |
| Assembly editor | `<slug>-editor.html` | `models/cyberpi-editor.html` |
| Build guide | `<slug>-build-guide.html` | `models/rat-01-modular-robot-rover-build-guide.html` |
| Wiring collection | `<controller-or-family>-wiring-diagrams.html` | `wiring/arduino-nano-v3-wiring-diagrams.html` |
| Pinout | `pinouts/<slug>.html` | `pinouts/raspberry-pi-4-model-b.html` |

- Keep overviews unsuffixed. Avoid alternatives such as `-info`,
  `-3d-model` or `-edit`. Each page type has its own static file.
- Reserve `-wiring-diagrams` for collections. Individual wiring guides
  use the pairing name alone, as in `wiring/esp32-s3-devkitc-1-to-sg90-servo.html`.
- Document any new page type here before adding its suffix to the generator.
- Generate the site-wide legal notice at `docs/impressum.html`. On the Models,
  Parts, Construction and Electronics grids, place the standalone “Impressum”
  link below the filter panel. Keep it accessible when filters are collapsed
  or JavaScript is disabled. Other pages retain their author credit and link
  outside the main navigation.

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
| Mounting | `mounting.html` | `mounting/sg90-micro-servo-motor.html` |
| Troubleshooting | `troubleshooting.html` | `troubleshooting/arduino-nano-v3-upload-failed.html` |

## Documentation and generated pages

- Apply these conventions to new libraries and page types as well as existing
  pages. Update the relevant [README instructions](README.md#editing-the-generated-site),
  examples and checks when changing page structure or contributor workflows.
- Edit the catalogs, `tools/library.html`, `tools/guides/` or the shared
  generator in `tools/generate_pages.cjs`. Generate the visible content,
  internal links and annotations from the same data. Keep one descriptive
  H1, meaningful section headings and ordinary links that work without
  JavaScript. Keep the guide parser in sync with ordered steps and captions.
- After changing page sources, run `python3 tools/generate_pages.py`, review
  and include the generated files, then run `python3 tools/generate_pages.py --check`
  and `node tools/check_page_navigation.cjs`. Extend the checks for new
  layouts, metadata and link targets.

### Search, structured data and sharing

- Write a unique, complete description for each page in
  `tools/page_descriptions.cjs` or the index generator. Describe the specific
  object and what the reader can do there. Mention files, code and features
  only when available. Keep titles and descriptions consistent across HTML,
  JSON-LD, Open Graph and X cards, including after in-page navigation.
- Use `docs/CNAME` for absolute public URLs. Keep canonical links, breadcrumbs,
  collection membership and the sitemap consistent. Exclude the root refresh,
  fallback menu and `noindex` editors from the sitemap. Allow large image
  previews on indexable pages.
- Extend `tools/page_schema.cjs` with Schema.org types that match visible
  content. Reuse stable IDs across views. Keep the `WebSite` and Michael
  Christen’s `Person` linked to the public identity in `impressum.html`.
  Maintain author details and verified profiles in the generator’s `identity`.
- Distinguish a hardware `Product` from its `3DModel`. Describe actual
  downloads as `MediaObject` encodings with their URL, format and byte size.
  Preserve third-party credits and license terms. Never infer a license from
  a source link or invent offers, ratings or specifications.
- Use `CollectionPage` and `ItemList` for grids and collections. Derive
  `TechArticle`, `HowTo` and code examples from the published guides. Keep
  wiring diagrams and setup steps in separately numbered sections. Match
  diagram notes, pin tables, power instructions, troubleshooting and code
  to the visible content and preserve direct links to each section.
- Give images descriptive alt text. Keep `ImageObject` captions, descriptions
  and `primaryImageOfPage` accurate. List each page’s images and every wiring
  sheet in the existing sitemap. Use `socialFields()` for sharing metadata
  with verified image dimensions, format and alt text. Wiring cards use a
  device render while the guide and JSON-LD retain the interactive SVGs.

## Pinouts

- Keep `pinouts.html` under Electronics in the interface. Link each published
  pinout from the static and interactive cards, overview and 3D viewer.
  Keep the main menu unchanged. Each pinout describes one component and
  must work without a wiring partner, pairing state or runtime wiring code.
- The first reference is the Raspberry Pi 4 Model B. The agreed rollout
  covers categories A–C only (controllers, modules with established physical
  pin data and the eight identified modules with illustrated contacts).
  See the scope in [README.md](README.md#pinouts). Publish only reviewed boards.
- Maintain physical contact definitions in `tools/pinouts.cjs`,
  `tools/pinout_controllers.cjs`, `tools/pinout_breakouts.cjs`,
  `tools/pinout_illustrated.cjs` and
  `tools/pinout_modules.cjs`. Use connector-qualified IDs for independent
  headers and keep channel numbers distinct from individual contacts. Verify
  orientation, numbering, reserved pins, electrical limits and alternate
  functions against documentation for the exact revision. Retain repeated
  rails and unused contacts. Reuse component artwork at generation time.
  Drawings for wiring examples can contain only a subset of the pins.
- For Group B modules, match every `placement.pins` entry in catalog order
  and record the component-side rotation relative to the model. Include
  repeated pads, shunt terminals and chain outputs. Give extra contacts
  stable positions after the recorded contacts. Check both axes and
  polarity in `tools/check_pinouts.cjs`. Keep pinout-only artwork separate
  from the wire anchors used in existing pairing diagrams.
- For Group C, reuse the illustrated contacts in `docs/lib/wiring-art.js`.
  Match each contact to an explicit anchor and check connector order,
  coordinates, colors and polarity independently in `tools/check_pinouts.cjs`.
  Preserve manufacturer numbering even when it runs backwards in the view.
  Identify drawing-only positions and document conflicting markings.
  Keep the approved list limited to groups A–C.
- Add verified auxiliary sockets in `tools/pinout_connectors.cjs` to the
  existing board page. Match each socket to its drawing landmark and keep
  its contact IDs distinct from the main header. Check connector order
  against the specific revision. Never infer socket order from a shared
  signal name, chip datasheet or similar board. Keep unverified positions
  unassigned. Generate the inline diagram, offline SVG and structured table
  together. Test connector filters, fragment links and repeated contacts.
- Include a pinout with each new controller or computer. Keep printed
  labels, physical positions and software GPIO numbers separate. Include
  additional debug headers and flash pads. Identify underside test points
  by ID when their physical positions are not shown. Check contact IDs
  and coordinates for collisions, including pins with numeric markings.
- All five Raspberry Pi computers share the physical J8 map. Select the
  function table for the specific GPIO controller. Pi 2, Pi 3 and Zero 2 W
  use the earlier Broadcom layout, Pi 4 uses BCM2711 and Pi 5 uses RP1.
  Check both header rows and board-specific port positions in the component
  view. Distinguish bare pads from populated headers.
- Generate the accessible diagram, downloadable SVG, reference tables and
  TechArticle metadata from the same definitions. Keep the diagram and
  tables available offline without scripts. Load viewer controls only on
  pinout pages and request card previews only on hover or focus.
  Extend `tools/check_pinouts.cjs` with independent manufacturer expectations.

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
- Include the generated `mesh-*.js` bundles alongside their catalogs. Refresh
  assembly previews with `node tools/render_previews.cjs` and individual parts
  and components with `node tools/render_previews.cjs --objects` before page
  generation. Use `python3 tools/generate_pages.py --refresh-previews` for both.
  Keep the live 3D fallback for missing or stale first views.
- The generated `docs/index.html` forwards the site root to `deck2000_models.html`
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

### Mobile loading and performance

- Use `prioritizeImages()` to reserve image dimensions and decode asynchronously.
  Load the first visible image eagerly with high priority and lazy-load later
  images. Keep the individual 1200 × 1200 WebP previews in `docs/previews/`.
- Defer grid scripts and request stills near the viewport. Page generation
  reads `docs/models/previews.js` for camera settings and validation keys.
  Keep the full preview bundle, wiring plans, meshes and editor tools out of
  default grid startup. Load geometry on demand and build detailed parts
  lists only when opened. Release off-screen stills while preserving live poses.
- For loading changes, compare script counts and raw and gzip sizes from
  `python3 tools/generate_pages.py --check` before and after. Run
  `node tools/check_model_grid.cjs` with Chrome and `playwright-core` to check
  mobile startup, scrolling and 3D interaction. Distinguish payload estimates
  from observed browser timings and report any untested behavior. See
  [Measuring loading performance](README.md#measuring-loading-performance).
