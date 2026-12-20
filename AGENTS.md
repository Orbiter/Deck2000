# Deck2000

## Local use without a web server

The model browser must always work when a user opens `docs/index.html`
directly in a browser via `file://`. Never require a web server, a build
step, or a network connection to use the page.

- Keep all required libraries in `docs/lib/` and load them using relative
  paths that work over `file://`.
- Use `docs/models/` as the only model source. Show the model list immediately
  on launch. Never prompt for a folder or offer a folder switcher.
- When adding, changing, renaming or removing OBJ or STL files, run
  `python3 tools/update_models.py` from the repository root and include the
  updated `docs/models/catalog.js` with the changes. This generated catalog
  lets the browser read the models offline without a folder permission prompt.
- Keep the UI in English. Model viewing and OBJ comment editing must work
  without HTTP requests. Only open a file picker when the user explicitly
  saves an edited OBJ. Keep the download fallback.
- After changes to the web app, open `docs/index.html` directly. Verify that
  the model grid appears without a prompt, switch between OBJ and STL, and
  edit a comment on a test copy. Testing over HTTP alone is insufficient.
