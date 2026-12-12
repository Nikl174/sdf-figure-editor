// Side-effect imports: evaluating these modules registers the corresponding
// custom elements (sdf-canvas, figure-tree, figure-node-editor). main.js is
// the sole module entry of index.html, so this is where the browser is asked
// to load the components in the first place. The classes are imported for
// real too, so `getElementAs` can narrow lookups via `instanceof`.
// deno-lint-ignore no-unused-vars
import { FigureNodeEditor } from "./components/FigureNodeEditor.js";
// deno-lint-ignore no-unused-vars
import { FigureTree } from "./components/FigureTree.js";
// deno-lint-ignore no-unused-vars
import { SDFCanvas } from "./components/SDFCanvas.js";

import { SDFEditor } from "./components/FigureEditor.js";
import { CameraController } from "./lib/camera.js";
import {
  getSDFParamSchema,
  SDF_PRIMITIVES,
  SDFPart,
  updateFigureBuffer,
} from "./lib/figure.js";
import { FigureNode } from "./lib/figureGraph.js";
import { mat3, vec3 } from "./lib/matrix.js";
import { createHumanoid } from "./lib/templates.js";
import { figureToJSON } from "./lib/utils.js";

/**
 * @import { ValueChangeDetail } from "./components/FigureNodeEditor.js"
 * @import { FigureList } from "./lib/figureGraph.js"
 */

// SDF options shared by the node editor dropdown and the tree's "Add child"
// primitive select (same `{label, value}` shape). Ids come from
// `SDF_PRIMITIVES` so the UI never hardcodes them.
const sdf_options = [
  { label: "None", value: SDF_PRIMITIVES.SDF_NONE },
  { label: "Sphere", value: SDF_PRIMITIVES.SDF_SPHERE },
  { label: "Capsule", value: SDF_PRIMITIVES.SDF_CAPSULE },
  { label: "Bend Capsule", value: SDF_PRIMITIVES.SDF_BEND_CAPSULE },
  { label: "Round Cone", value: SDF_PRIMITIVES.SDF_ROUND_CONE },
  { label: "Ellipsoid", value: SDF_PRIMITIVES.SDF_ELLIPSOID },
];

const fig_pos = vec3.fromValues(0, 0, 0);
// world-space base for the root node (a y↔z axis swap)
// deno-fmt-ignore
const SCENE_BASE_MATRIX = mat3.fromValues(
      1, 0, 0,
      0, 0, 1,
      0, 1, 0,
    );

/**
 * Name of the currently selected node in the figure tree, or null when nothing
 * is selected. Used to route editor edits back to the right tree node.
 * @type {string | null}
 */
let current_figure_id = null;

let figure = new FigureNode();

/** TODO typechecking for ANY type of parameters!!??
 * @brief Convert Figure Graph List to shader list
 * @param {FigureList} list list of nodes
 * @return {SDFPart[]} SDFPart list used to give to the shader
 */
function convertFigureListToSDFPart(list) {
  /** @type {SDFPart[]}*/
  const parts = [];
  for (const node of list) {
    // TODO WARNING typecheck!!
    parts.push(
      new SDFPart(
        node.param.sdf,
        node.start,
        node.end,
        node.param.color,
        node.param.smooth_min,
        node.param.extra_param,
      ),
    );
  }
  return parts;
}

/** @brief update the visual values inside of the editor
 * @param {FigureNodeEditor} editor the node editor
 * @param {FigureNode} root root node of the figure
 * @param {string | null} name name of the target node (null deselects)
 */
function updateNodeEditor(editor, root, name) {
  if (name === null) {
    editor.setSelection(null);
    return;
  }
  const node = root.findNodeByName(name);
  console.log(name, node, root);
  if (node === null) return;
  editor.setSelection(name);
  editor.setValues(
    node.vector,
    node.param.color,
    node.param.sdf,
    node.param,
    node.attachment,
  );
  // TODO color
}

/**
 * @brief Map an SDF primitive id to its display label (backed by `sdf_options`).
 * @param {number} sdf the primitive id
 * @return {string} the label used as the default name for new parts
 */
function sdfLabel(sdf) {
  return sdf_options.find((option) => option.value === sdf)?.label ?? "Node";
}

/**
 * @brief Create a new part with defaults for the chosen primitive: schema
 * defaults for extra_param, spherical default +Z direction, smooth_min 0.05
 * and a neutral color.
 * @param {string} name unique name for the new part
 * @param {number} sdf the SDF primitive to use
 * @return {FigureNode} a detached leaf node (not yet attached)
 */
function createDefaultPart(name, sdf) {
  return FigureNode.create(
    name,
    { radius: 0.5, phi: 0, theta: 0 },
    {
      sdf: sdf,
      smooth_min: 0.05,
      color: vec3.fromValues(0.8, 0.8, 0.8),
      extra_param: getSDFParamSchema(sdf).map((def) => def.default),
    },
  );
}

/**
 * @brief Clone `node` as a renamed copy. Existing names are collected from the
 * whole figure in ONE `fold` pass; every copied node is renamed to a unique
 * `..._copy`, `..._copy_2`, … name (one `map` pass inside `clone`). Total: two
 * tree passes, never a scan per cloned node.
 * @param {FigureNode} node subtree to clone
 * @param {FigureNode} root the whole figure (source of existing names)
 * @return {FigureNode} the renamed root of the cloned subtree
 */
function cloneSubtreeWithUniqueNames(node, root) {
  /** @type {Set<string>} */
  const taken = root.fold((set, n) => set.add(n.name), new Set());
  return node.clone((original) => {
    let candidate = `${original.name}_copy`;
    let suffix = 2;
    while (taken.has(candidate)) {
      candidate = `${original.name}_copy_${suffix}`;
      suffix++;
    }
    taken.add(candidate);
    return candidate;
  });
}

/**
 * @brief Push the current figure through the whole render pipeline and restore
 * the selection: canvas, JSON editor text and tree are all refreshed, and the
 * tree selection is reapplied without re-dispatching a `select` event.
 * @param {FigureNode} figure the root of the figure tree
 * @param {SDFCanvas} canvas the sdf-canvas element
 * @param {SDFEditor} editor the JSON editor element
 * @param {FigureTree|null} node_tree the tree element (restored selection)
 * @param {string|null} [selected] node to select after rendering
 */
function renderFigure(figure, canvas, editor, node_tree, selected = null) {
  const figure_list = figure.transformToList(fig_pos, SCENE_BASE_MATRIX);
  canvas.figure = convertFigureListToSDFPart(figure_list);
  editor.figureText = figureToJSON(figure);
  if (node_tree) {
    // Hand the raw figure data to the tree; it derives the primitive label
    // from each node's own `param.sdf` while rendering.
    node_tree.figure = JSON.parse(editor.figureText);
    node_tree.setSelected(selected);
  }
  current_figure_id = selected;
}

/**
 * @brief Select a node in the editor panel and refresh every editor field.
 * @param {FigureNodeEditor|null} node_editor the node editor element
 * @param {FigureNode} root the root of the figure tree
 * @param {string|null} name name of the node to select (null deselects)
 */
function selectFigureNode(node_editor, root, name) {
  current_figure_id = name;
  // `updateNodeEditor` calls `setSelection` internally.
  if (node_editor) updateNodeEditor(node_editor, root, name);
}

/**
 * @brief Create the orbit camera, attach it to the canvas and wire the
 * "rotate" checkbox to its auto-rotation.
 * @param {SDFCanvas} canvas the sdf-canvas element
 * @return {CameraController} the created camera controller
 */
function setupCamera(canvas) {
  const camera = new CameraController();
  camera.attach(canvas);

  // Settings
  const rotate_box = /** @type {HTMLInputElement|null}*/ (document
    .getElementById("rotate"));
  camera.rotating = rotate_box?.checked ?? false;
  rotate_box?.addEventListener("change", (event) => {
    camera.rotating = (/** @type {HTMLInputElement} */ (event.target)).checked;
  });

  return camera;
}

/**
 * @brief Wire the quality preset/slider and resolution width/height inputs to
 * the canvas render settings, and keep the resolution inputs in sync with the
 * actual canvas size.
 * @param {SDFCanvas} canvas the sdf-canvas element
 */
function setupQualityAndResolution(canvas) {
  const quality_preset_box = /** @type {HTMLSelectElement|null}*/ (document
    .getElementById("quality-preset"));
  const quality_box = /** @type {HTMLInputElement|null}*/ (document
    .getElementById("quality"));
  const resolution_width_box = /** @type {HTMLInputElement|null}*/ (document
    .getElementById("width"));
  const resolution_height_box = /** @type {HTMLInputElement|null}*/ (document
    .getElementById("height"));

  // The canvas element always fills the view (via shadow CSS); the resolution
  // inputs set the drawing buffer instead. A low resolution therefore renders
  // stretched (pixelated) while the canvas keeps filling the view. Width and
  // height stay locked to each other by the current aspect ratio: changing
  // one input re-derives the counterpart (and resets quality to full so the
  // entered value is rendered exactly).
  let aspectRatio = (resolution_width_box?.valueAsNumber || 500) /
    (resolution_height_box?.valueAsNumber || 500);
  if (!Number.isFinite(aspectRatio) || aspectRatio <= 0) aspectRatio = 1;

  const syncResolutionInputs = () => {
    if (resolution_width_box) {
      resolution_width_box.value = String(canvas.width);
    }
    if (resolution_height_box) {
      resolution_height_box.value = String(canvas.height);
    }
    if (canvas.width > 0 && canvas.height > 0) {
      aspectRatio = canvas.width / canvas.height;
    }
  };

  // First application (on load) matches the current view, so the canvas starts
  // sharp; afterwards the resolution inputs fully own the buffer.
  let initializedFromViewport = false;
  /** @param {number} [w] width; falls back to the width input value
   * @param {number} [h] height; falls back to the height input value */
  const applyResolutionMode = (w, h) => {
    if (!initializedFromViewport) {
      initializedFromViewport = true;
      const rect = canvas.canvas.getBoundingClientRect();
      const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);
      const viewportW = Math.max(1, Math.round(rect.width * dpr));
      const viewportH = Math.max(1, Math.round(rect.height * dpr));
      if (
        Number.isFinite(viewportW) && Number.isFinite(viewportH) &&
        viewportW > 0 && viewportH > 0
      ) {
        canvas.setResolution(viewportW, viewportH);
        return;
      }
      // Fall through to the input values when the element is not laid out yet.
    }
    const width = w ?? (resolution_width_box?.valueAsNumber || 500);
    const height = h ?? (resolution_height_box?.valueAsNumber || 500);
    if (!(width > 0) || !(height > 0)) return;
    canvas.setResolution(width, height);
  };

  resolution_width_box?.addEventListener("change", () => {
    if (!resolution_width_box || !resolution_height_box) return;
    const w = resolution_width_box.valueAsNumber;
    if (!(w > 0)) return;
    const h = Math.max(1, Math.round(w / aspectRatio));
    // Entering a resolution means "render exactly this" -> quality to full.
    applyFullQuality();
    resolution_height_box.value = String(h);
    applyResolutionMode(w, h);
  });
  resolution_height_box?.addEventListener("change", () => {
    if (!resolution_width_box || !resolution_height_box) return;
    const h = resolution_height_box.valueAsNumber;
    if (!(h > 0)) return;
    const w = Math.max(1, Math.round(h * aspectRatio));
    applyFullQuality();
    resolution_width_box.value = String(w);
    applyResolutionMode(w, h);
  });

  canvas.addEventListener("render-resize", syncResolutionInputs);
  globalThis.requestAnimationFrame(syncResolutionInputs);

  const applyQuality = () => {
    if (!quality_box) return;
    const value = Number(quality_box.value);
    if (!Number.isFinite(value) || value <= 0) return;
    canvas.renderScale = value;
    if (quality_preset_box) {
      const matching = Array.from(quality_preset_box.options).find(
        (option) => option.value !== "custom" && Number(option.value) === value,
      );
      quality_preset_box.value = matching ? matching.value : "custom";
    }
  };

  /** @brief Reset quality to 100% so an entered resolution is rendered exactly. */
  const applyFullQuality = () => {
    if (!quality_box) return;
    quality_box.value = "1";
    applyQuality();
  };

  quality_preset_box?.addEventListener("change", () => {
    if (!quality_box || !quality_preset_box) return;
    if (quality_preset_box.value === "custom") return;
    quality_box.value = quality_preset_box.value;
    applyQuality();
  });
  // Mouse-wheel/custom quality: scroll over the number field to nudge it.
  // stepUp/stepDown respect the min/max/step attributes; preventDefault stops
  // the browser's inconsistent native number-input scrolling and keeps the
  // sidebar/scrollbars from moving while the cursor is over the field.
  quality_box?.addEventListener("wheel", (event) => {
    if (!quality_box) return;
    event.preventDefault();
    if (event.deltaY < 0) {
      quality_box.stepUp();
    } else {
      quality_box.stepDown();
    }
    applyQuality();
  }, { passive: false });
  quality_box?.addEventListener("change", applyQuality);

  applyQuality();
  applyResolutionMode();
}

/**
 * @brief Wire the "animate" checkbox to the canvas animation loop.
 * @param {SDFCanvas} canvas the sdf-canvas element
 */
function setupAnimationToggle(canvas) {
  // Settings
  const animate_box = /** @type {HTMLInputElement|null}*/ (document
    .getElementById("animate"));
  canvas.animating = animate_box?.checked ?? false;
  animate_box?.addEventListener("change", (event) => {
    canvas.animating = (/** @type {HTMLInputElement} */ (event.target)).checked;
  });
}

/**
 * @brief Wire the theme toggle button to switch the light/dark stylesheet
 * theme (the stylesheet reacts to the "light" class on <html>).
 */
function setupThemeToggle() {
  const theme_toggle = /** @type {HTMLElement|null}*/ (document
    .getElementById("theme-toggle"));
  theme_toggle?.addEventListener("click", () => {
    document.documentElement.classList.toggle("light");
  });
}

/**
 * @brief Show/hide the tree and node editor panels from the "edit" checkbox.
 * @param {FigureNodeEditor|null} node_editor the node editor element
 * @param {FigureTree|null} node_tree the tree element
 */
function setupFigurePanel(node_editor, node_tree) {
  const edit_figure_box = /** @type {HTMLInputElement|null}*/ (document
    .getElementById("edit"));

  const syncVisibility = () => {
    if (!node_editor || !node_tree || !edit_figure_box) return;
    node_editor.style.display =
      edit_figure_box.checked && current_figure_id !== null ? "block" : "none";
    node_tree.style.display = edit_figure_box.checked ? "block" : "none";
  };

  syncVisibility();
  edit_figure_box?.addEventListener("change", syncVisibility);
}

/**
 * @brief Configure the tree view (key mapping) and forward node selections to
 * the node editor.
 * @param {FigureTree|null} node_tree the tree element
 * @param {FigureNode} figure the root of the figure tree
 * @param {FigureNodeEditor|null} node_editor the node editor element
 */
function setupTree(node_tree, figure, node_editor) {
  const config = {
    nameKey: "name",
    childrenKey: "childs",
    typeKey: "type",
  };
  if (node_tree) node_tree.config = config;

  node_tree?.addEventListener("select", (event) => {
    const detail = /** @type {CustomEvent} */ (event).detail;
    // `updateNodeEditor` already calls `setSelection` internally.
    if (node_editor) updateNodeEditor(node_editor, figure, detail);
    current_figure_id = detail;
  });
}

/**
 * @brief Populate the SDF dropdown and forward node-editor edits back into the
 * figure tree, resyncing the canvas and the JSON editor.
 * @param {FigureNodeEditor|null} node_editor the node editor element
 * @param {FigureNode} figure the root of the figure tree
 * @param {SDFCanvas} canvas the sdf-canvas element
 * @param {SDFEditor} editor the JSON editor element
 * @param {FigureTree|null} node_tree the tree element (refreshed on renames)
 */
function setupNodeEditor(node_editor, figure, canvas, editor, node_tree) {
  if (node_editor) node_editor.sdfOptions = sdf_options;

  // TODO TODO
  node_editor?.addEventListener("value-change", (event) => {
    const detail = /** @type {CustomEvent<ValueChangeDetail>} */ (event).detail;
    if (current_figure_id === null) return;
    const node = figure.findNodeByName(current_figure_id);
    if (node === null) return;
    switch (detail.property) {
      case "color":
        node.param.color = detail.value;
        break;
      case "name": {
        // Names are the selection id used by tree and editor, so they must
        // be unique within the whole tree. The host resolves a guaranteed
        // unique name centrally (lib/figureGraph.js) before applying it.
        const next = figure.uniqueName(detail.value, node);
        if (next !== node.name) {
          node.name = next;
          current_figure_id = next;
        }
        // Always resync the editor: when the resolved name equals the current
        // one (e.g. the preferred name is taken and resolves back to the
        // existing suffix), the field must still snap back to the effective
        // name instead of keeping the stale typed text.
        updateNodeEditor(node_editor, figure, next);
        break;
      }
      case "theta":
      case "radius":
      case "phi": {
        const vec = node.vector;
        vec[detail.property] = detail.value;
        node.vector = vec;
        break;
      }
      case "direction": {
        // Point the part along the axis defined by the preset angles; the
        // vector setter recomputes the node's coordinate base.
        const vec = node.vector;
        vec.phi = detail.phi;
        vec.theta = detail.theta;
        node.vector = vec;
        break;
      }
      case "sdf": {
        // The select emits its value as a string; store a numeric id so the
        // tree's type lookup and the JSON round-trip stay consistent.
        node.param.sdf = Number(detail.value);
        // Reset the SDF parameter array to the defaults of the newly
        // selected SDF type so the rendered part matches the editor sliders.
        const schema = getSDFParamSchema(Number(detail.value));
        node.param.extra_param = (schema ?? []).map((def) => def.default);
        break;
      }
      case "smooth_min":
        node.param.smooth_min = detail.value;
        break;
      case "attachment":
        node.attachment = detail.value;
        break;
      case "param": {
        // Write to the extra_param slot declared by the SDF parameter schema.
        const index = detail.index;
        if (!Array.isArray(node.param.extra_param)) {
          node.param.extra_param = [0, 0, 0];
        }
        node.param.extra_param[index] = detail.value;
        break;
      }
      default:
        // @ts-ignore: maybe something happens in runtime, type above just casted for type checking
        console.warn("property not defined!", detail.property);
    }

    renderFigure(figure, canvas, editor, node_tree, current_figure_id);
  });
}

async function main() {
  const canvas =
    /** @type {SDFCanvas|null} */ (document.getElementById("sdf-view"));
  const editor =
    /** @type {SDFEditor|null} */ (document.getElementById("sdf-editor"));
  figure = createHumanoid();

  if (!canvas || !editor) {
    throw new Error("Canvas or editor not found in document!");
  }
  // Connect the rendering and model domains here: the canvas stays generic and
  // receives the model-owned serializer/uploader as an injected delegate.
  canvas.figureUploader = updateFigureBuffer;
  await canvas.whenReady();

  setupCamera(canvas);
  setupQualityAndResolution(canvas);
  setupAnimationToggle(canvas);

  const node_editor = /** @type {FigureNodeEditor|null}*/ (document
    .getElementById("node-editor"));
  const node_tree = /** @type {FigureTree|null}*/ (document
    .getElementById("node-tree"));
  setupThemeToggle();
  setupFigurePanel(node_editor, node_tree);
  setupTree(node_tree, figure, node_editor);
  setupNodeEditor(node_editor, figure, canvas, editor, node_tree);

  // Authoring toolbar: the tree dispatches action requests, the host mutates
  // the figure and re-renders (names are unique within the whole tree).
  if (node_tree) {
    node_tree.sdfOptions = sdf_options.filter(
      (option) => option.value !== SDF_PRIMITIVES.SDF_NONE,
    );
  }
  node_tree?.addEventListener("tree-action", (event) => {
    const detail = /** @type {CustomEvent} */ (event).detail;
    const action = /** @type {"add-child" | "duplicate" | "delete"} */ (
      detail.action
    );
    const node = figure.findNodeByName(detail.name);
    if (node === null) return;

    switch (action) {
      case "add-child": {
        // Create a default part of the chosen primitive under the selected
        // node, then select the new child.
        const name = figure.uniqueName(sdfLabel(detail.sdf));
        const child = createDefaultPart(name, detail.sdf);
        node.addChild(child, 1);
        renderFigure(figure, canvas, editor, node_tree, name);
        selectFigureNode(node_editor, figure, name);
        break;
      }
      case "duplicate": {
        // Clone the selected subtree as a sibling with the same attachment.
        // The root cannot be duplicated.
        if (node === figure) break;
        const parent = figure.findParent(node.name);
        if (parent === null) break;
        const copy = cloneSubtreeWithUniqueNames(node, figure);
        parent.addChild(copy, node.attachment);
        renderFigure(figure, canvas, editor, node_tree, copy.name);
        selectFigureNode(node_editor, figure, copy.name);
        break;
      }
      case "delete": {
        // Remove the selected subtree and select its parent. The root cannot
        // be deleted.
        if (node === figure) break;
        const parent = figure.findParent(node.name);
        if (parent === null) break;
        figure.removeChild(node.name);
        renderFigure(figure, canvas, editor, node_tree, parent.name);
        selectFigureNode(node_editor, figure, parent.name);
        break;
      }
      default:
        console.warn("unknown tree action", action);
    }
  });

  // figure handling
  // ---------
  // Select the root on startup so the toolbar is immediately usable.
  renderFigure(figure, canvas, editor, node_tree, figure.name);
  selectFigureNode(node_editor, figure, figure.name);
  console.log("Figure: ", editor.figureText);
  SDFEditor.onFigureEvent(editor, (event) => {
    const figure_json = JSON.parse(event.detail.figureJson);
    const fig = FigureNode.fromJSON(figure_json);
    const fig_list = fig.transformToList(fig_pos, SCENE_BASE_MATRIX);
    console.log(fig_list);

    canvas.figure = convertFigureListToSDFPart(fig_list);
    if (node_editor && current_figure_id !== null) {
      updateNodeEditor(node_editor, figure, current_figure_id);
    }
  });
  // ---------
}

globalThis.onload = main;
