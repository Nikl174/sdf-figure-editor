# Agent Guidance for SDF WebGL Repository

## Development Commands

### Lint, Typecheck and Format (using Deno)

```bash
deno lint
deno check main.js        # or any file: deno check <file>
deno fmt                  # format all supported files (verify w/o writing: deno fmt --check)
```

### Run Tests

```bash
deno test lib/<file>.test.js           # a single test file (tests run per file)
deno test                              # complete suite: all lib/*.test.js (28 tests)
```

### Bundle for Deployment

```bash
esbuild --bundle --minify --outfile=b_main.js main.js
# or via Deno
deno bundle --minify -o b_main.js main.js
```

### Start Web Server (for development)

```bash
python -m http.server -b 127.0.0.1 -d . 8000
```

## Agent Workflow & Verification

Rules for any change in this repo:

- **No git operations** — never commit, stage, push, rebase or branch unless
  explicitly asked.
- **Behavior-preserving by default** — refactors must not change runtime
  behavior, JSON/GL-buffer layout, or public APIs. If a change may alter
  behavior, propose it before writing code.
- **Respect the data conventions** — `smooth_min`, `extra_param` and all JSON
  keys stay `snake_case`; never rename data keys.
- **Keep dead code and TODO notes** — no removal of unused code or `// TODO`
  markers without explicit approval.
- **`old/` is a legacy snapshot** — never edit or delete anything inside it.
- **Manual browser testing is the author's workflow** — don't block on it; just
  note when a change is UI-only.
- **Ambiguity** — if a requirement is unclear or has multiple readings, ask a
  short clarifying question before writing code.

### Verification before marking a change done

```bash
deno lint                              # must report 0 errors
deno fmt --check                       # no unformatted files
deno check <file>                      # typecheck every touched file
deno test lib/<file>.test.js           # a single changed test file
deno test                              # full suite after any change
```

- Full suite: **28 tests** across `lib/*.test.js`; all must pass.
- `deno check` must be clean for **every** touched file (`main.js`,
  `components/`, `lib/`).

## Architecture Overview

### Data Flow

1. **Figure Graph** (`lib/figureGraph.js`): Hierarchical tree of `FigureNode`
   objects (skeleton structure with spherical coordinates)
2. **Transformation Engine**: Propagates 3x3 matrices down the tree, converts to
   world-space start/end points for segments
3. **SDF Mapping** (`lib/figure.js`): Flattens hierarchy into linear `SDFPart`
   list; maps node properties (color, smooth_min, extra_param) to shader
   primitives
4. **Rendering Pipeline** (`lib/figure.js`, `components/SDFCanvas.js`):
   Serializes data to `Float32Array` buffers, uploads to WebGL UBOs
5. **UI Components**:
   - `SDFCanvas.js`: WebGL context, shader compilation, animation loop
   - `FigureTree.js`: Hierarchical scene graph view
   - `FigureNodeEditor.js`: Node property inspector (radius, phi, theta, color,
     SDF type)
   - `FigureEditor.js` (class `SDFEditor`, element `sdf-editor`): Raw JSON
     editor with bidirectional state sync

### State Management

- **Single Source of Truth**: `FigureNode` tree (`lib/figureGraph.js`)
- **Selection → Editor** (`main.js`): Syncs selected node to property inspector
- **Editor Updates** → Tree: Changes trigger scene refresh & buffer upload via
  `syncFigure()` in `main.js` (`transformToList` → `convertFigureListToSDFPart`
  → `canvas.figure`, then `SDFCanvas` calls `updateFigureBuffer()`)
- **Buffer Upload**: Flattened data serialized to `Float32Array`, uploaded via
  `updateFigureBuffer()`

### Component Interaction

- `SDFEditor` JSON edits parse → create `FigureNode` from JSON → tree update →
  render
- Tree selection events → update `FigureNodeEditor` values & current figure ID
- Editor value changes → mutate `FigureNode` properties → call `syncFigure()`
  pipeline

## Repository Map

Minimal orientation — the rest is discoverable from the code:

- **Entry point**: `main.js` is the sole module entry of `index.html`; its
  side-effect imports register the custom elements and `main()` wires everything
  (camera, settings, tree, editor).
- **`lib/`** is framework code (no DOM); **`components/`** holds the WebGL
  canvas + UI custom elements, and the GLSL shaders live in `components/*.glsl`.
- The **SDF data contract** lives in `lib/figure.js` (`SDFPart`,
  `SDF_PART_LAYOUT`, `SDF_PRIMITIVES`, `SDF_PARAM_SCHEMAS`, `getSDFParamSchema`
  — the schema drives the dynamic per-SDF sliders in the node editor).
- **Tests** live in `lib/*.test.js` (28 tests).

Don't rely on a catalog — read the code; it is the source of truth.

## Known Gotchas

Deno type-checks all `.js` via JSDoc annotations:

- **Custom elements register themselves via side-effect imports** in `main.js`
  (the only module entry of `index.html`). In other modules, component classes
  are referenced as JSDoc types via `@import` — do **not** import them as
  runtime values unless you need an `instanceof` check.
- **`value-change` / `select` CustomEvents carry typed payloads**: the node
  editor dispatches a discriminated union `ValueChangeDetail` (discriminate on
  `property`); the tree dispatches the selected node name (`string | null`).
  Read their `detail` through a typed helper, not opaque casts at call sites.
- **All rendering logic is in the fragment shader** (`s_frag.glsl`);
  `s_vert.glsl` is a trivial pass-through.
- **`SphereCoordinates`** = `{ radius, theta, phi }` (in `lib/utils.js`);
  spherical↔cartesian helpers live next to it.
- **Node JSON schema**: `{ name, vector: {radius, phi, theta}, param:
  {sdf, color, smooth_min, extra_param}, childs: [] }` — note the `childs`
  key (not `children`); `main.js` configures the tree with
  `childrenKey: "childs"`.
- **Figure JSON rounds all floats** to 4 decimals via `figureToJSON` /
  `limitFloatPrecision` (`lib/utils.js`); don't expect exact float round-trips
  in parsed JSON.
- **Tests run individually per file**; never bundle test files with production
  output. `deno test` (no args) runs the complete suite.
