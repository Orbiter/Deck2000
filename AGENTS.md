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
- Keep model-specific changes under `docs/models/<id>/variants/`. Store
  third-party reference objects separately in `docs/helpers/`, with source,
  attribution, license and modification notes. Run `python3 tools/update_models.py`
  after changing variants or helpers and include both generated catalogs.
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
- Keep the interface in English. Use the Parts, Models and Helpers sections.
  Open the editor from model cards and model details. Preserve old editor links.
  Preserve existing part links, including URLs with `#model=` and no `view`.
- Use the same grid, filters, card and enlarged view for all three libraries.
  Adapt source data in `docs/lib/catalog.js`. Keep the shared controls in
  `docs/lib/library.js`, rendering in `docs/lib/viewer.js` and styles in
  `docs/lib/library.css`. Derive file choices and editing from the entry data.
- For each helper mount, declare `placement.mount` or `placement.mounts` on
  every compatible helper. Use `placement.relatedParts` for accessories with
  their own placement rules. Run `node tools/check_mounts.cjs` to verify
  the links from each helper to its parts and back in the offline library.

## Electrical parts

- Always include an offline wiring diagram when adding an electrical part,
  even if the user only names the part. Add or reuse a profile in
  `docs/lib/wiring.js`. Draw original component views and label their contact
  points in `docs/lib/wiring-art.js`. Connect those points in
  `docs/lib/wiring-diagrams.js` for each supported pairing. Keep the SVG
  illustrations, pin tables and setup steps consistent in both directions.
- Cover every compatible controller or computer in the library. When adding
  a controller, cover existing devices too. Explain incompatible pairings.
- Verify pin labels, supply and logic voltages, and current limits against
  the module documentation. Show any required drivers, level shifters or
  separate supplies. Include a short setup guide and a first test.
- Run `node tools/check_wiring.cjs` and check the new diagrams offline.
  Update the check if you introduce a new electrical category.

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
- Open the models grid by default. Never prompt for a folder or offer a
  folder switcher. Only open a file picker when the user explicitly saves an
  edited OBJ. Keep the download fallback.
- After web app changes, open `docs/index.html` directly. Verify navigation
  between all three sections and the model editor, check that the parts grid appears without a
  prompt, switch between OBJ and STL, and edit a comment on a test copy.
  Testing over HTTP alone is insufficient.
