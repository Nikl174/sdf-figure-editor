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
import { SDF_PARAM_SCHEMAS, SDFPart } from "./lib/figure.js";
import { resolveUniqueName, FigureNode } from "./lib/figureGraph.js";
import { mat3, vec3 } from "./lib/matrix.js";
import { createHumanoid } from "./lib/templates.js";
import { figureToJSON } from "./lib/utils.js";

/**
 * @import { ValueChangeDetail } from "./components/FigureNodeEditor.js"
 * @import { FigureList } from "./lib/figureGraph.js"
 */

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
 * @param {string} name name of the new node
 */
function updateNodeEditor(editor, root, name) {
  const node = root.findNodeByName(name);
  console.log(name, node, root);
  if (node === null) return;
  editor.setSelection(name);
  editor.setValues(node.vector, node.param.color, node.param.sdf, node.param);
  // TODO color
}

/**
 * @brief Push the current figure through the whole render pipeline:
 * transform the tree to shader parts, upload them to the canvas and refresh
 * the JSON editor text.
 * @param {FigureNode} figure the root of the figure tree
 * @param {SDFCanvas} canvas the sdf-canvas element
 * @param {SDFEditor} editor the JSON editor element
 */
function syncFigure(figure, canvas, editor) {
  const figure_list = figure.transformToList(fig_pos, SCENE_BASE_MATRIX);
  canvas.figure = convertFigureListToSDFPart(figure_list);
  editor.figureText = figureToJSON(figure);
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
    if (!node_editor) return;
    node_editor.setSelection(detail);
    updateNodeEditor(node_editor, figure, detail);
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
  const sdf_options = [
    { label: "None", value: -1 },
    { label: "Sphere", value: 0 },
    { label: "Capsule", value: 1 },
    { label: "Bend Capsule", value: 2 },
    { label: "Round Cone", value: 3 },
    { label: "Ellipsoid", value: 4 },
  ];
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
        // unique name centrally (lib/figure.js) before applying it.
        const next = resolveUniqueName(figure, detail.value, node);
        if (next !== node.name) {
          node.name = next;
          current_figure_id = next;
        }
        // Always resync the tree and editor: when the resolved name equals
        // the current one (e.g. the preferred name is taken and resolves back
        // to the existing suffix), the field must still snap back to the
        // effective name instead of keeping the stale typed text.
        if (node_tree) {
          node_tree.figure = JSON.parse(figureToJSON(figure));
          node_tree.selectNode(next);
        }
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
      case "sdf": {
        node.param.sdf = detail.value;
        // Reset the SDF parameter array to the defaults of the newly
        // selected SDF type so the rendered part matches the editor sliders.
        const schema = SDF_PARAM_SCHEMAS[Number(detail.value)];
        node.param.extra_param = (schema ?? []).map((def) => def.default);
        break;
      }
      case "smooth_min":
        node.param.smooth_min = detail.value;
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

    syncFigure(figure, canvas, editor);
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

  // figure handling
  // ---------
  syncFigure(figure, canvas, editor);
  console.log("Figure: ", editor.figureText);
  if (node_tree) node_tree.figure = JSON.parse(editor.figureText);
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
