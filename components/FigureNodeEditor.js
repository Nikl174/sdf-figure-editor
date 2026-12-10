import { vec3 } from "../lib/matrix.js";
import { getSDFParamSchema } from "../lib/figure.js";

// Number of decimal places shown in the numeric controls.
const FLOAT_DIGITS = 4;
const FLOAT_FACTOR = 10 ** FLOAT_DIGITS;

// Default value used for parts that do not specify smooth_min.
const DEFAULT_SMOOTH_MIN = 0.05;
// Shared step used by the dynamically generated SDF parameter sliders.
const PARAM_STEP = 0.01;

/**
 * Round a numeric value to the display precision used by the editor.
 * Non-numeric or empty inputs are returned unchanged.
 * @param {number | string | null | undefined} value
 * @returns {string} the value formatted for display
 */
function formatFloat(value) {
  if (value === "" || value === null || value === undefined) {
    return String(value ?? "");
  }
  const number = Number(value);
  if (!Number.isFinite(number)) return String(value);
  return String(Math.round(number * FLOAT_FACTOR) / FLOAT_FACTOR);
}

const template = document.createElement("template");

template.innerHTML = `
<style>

  :host {
    display: block;
    width: 100%;
  }

  fieldset {
    border: 1px solid var(--border);
    border-radius: var(--radius);
    margin: 0;
    display: flex;
    flex-direction: column;
  }

  legend {
    padding: 0 8px;
    color: var(--text-muted);
    font-size: 0.9em;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.05em;
  }

  #itemDisplay {
    align-items: right;
    justify-content: right;
    box-shadow: 0 2px 4px rgba(0, 0, 0, 0.05);
    width: fit-content;
    min-width: 70px;
    max-width: 50%;
  }

  #sdfSelect {
    -webkit-appearance: none;
    -moz-appearance: none;
    background: var(--bg-input);
    border: 1px solid var(--border);
    border-radius: 4px;
    padding: 4px 6px;
    font-family: var(--font-mono);
    font-size: 0.85em;
    width: fit-content;
    min-width: 70px;
    max-width: 50%;
    text-align: right;
    cursor: pointer;
    color: var(--text-main);
  }

  #sdfSelect:focus {
    outline: none;
    border-color: var(--accent);
  }


  .slider-group {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .slider-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-top: 0.5em;
  }

  .slider-header label {
    font-size: 0.9em;
    color: var(--text-muted);
  }

  .value-input {
      -webkit-appearance: none;
      -moz-appearance: textfield;
    width: 70px;
    padding: 4px 6px;
    background: var(--bg-input);
    color: var(--text-main);
    border: 1px solid var(--border);
    border-radius: 4px;
    font-family: var(--font-mono);
    font-size: 0.85em;
    text-align: right;
  }

  .color-controls {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  input[type="color"] {
    width: 40px;
    height: 30px;
    padding: 2px;
    background: var(--bg-input);
    border: 1px solid var(--border);
    border-radius: 4px;
    cursor: pointer;
  }

  .value-input:focus {
    outline: none;
    border-color: var(--accent);
  }

  input[type="range"] {
    width: 100%;
    margin: 0;
    accent-color: var(--accent);
    cursor: pointer;
    background: #0f0;
  }
</style>

<datalist id="piTicks">
  <option value="-3.14" label="-π"></option>
  <option value="-1.57" label="-π/2"></option>
  <option value="0" label="0"></option>
  <option value="1.57" label="π/2"></option>
  <option value="3.14" label="π"></option>
</datalist>

<datalist id="radiusTicks">
  <option value="0"></option>
  <option value="0.5"></option>
  <option value="1"></option>
  <option value="1.5"></option>
  <option value="2"></option>
</datalist>

<fieldset>
  <legend>Edit Part</legend>

  <!-- Node Name -->
  <div class="slider-group">
    <div class="slider-header">
      <label for="radiusSlider">Name</label>
      <input class="value-input" type="text" id="itemDisplay" >
    </div>
  </div>

  <!-- SDFs -->
  <div class="slider-group">
    <div class="slider-header">
      <label for="sdfSelect">SDF</label>
      <select id="sdfSelect"></select>
    </div>
  </div>

  <!-- Smooth Min -->
  <div class="slider-group">
    <div class="slider-header">
      <label for="smoothMinSlider">Smooth Min</label>
      <input class="value-input" type="number" id="smoothMinInput" min="0" max="1" step="0.01">
    </div>
    <input type="range" id="smoothMinSlider" min="0" max="1" step="0.01">
  </div>

  <!-- Radius -->
  <div class="slider-group">
    <div class="slider-header">
      <label for="radiusSlider">Length</label>
      <input class="value-input" type="number" id="radiusInput" min="0.1" max="2.0" step="0.01">
    </div>
    <input type="range" id="radiusSlider" min="0" max="2.0" step="0.01" list="radiusTicks">
  </div>

  <!-- Phi -->
  <div class="slider-group">
    <div class="slider-header">
      <label for="phiSlider">Phi</label>
      <input class="value-input" type="number" id="phiInput" min="-3.1416" max="3.1416" step="0.01">
    </div>
    <input type="range" id="phiSlider" min="-3.14" max="3.14" step="0.01" list="piTicks">
  </div>

  <!-- Theta -->
  <div class="slider-group">
    <div class="slider-header">
      <label for="thetaSlider">Theta</label>
      <input class="value-input" type="number" id="thetaInput" min="-3.1416" max="3.1416" step="0.01">
    </div>
    <input type="range" id="thetaSlider" min="-3.14" max="3.14" step="0.01" list="piTicks">
  </div>

  <!-- Color -->
  <div class="slider-group">
    <div class="slider-header">
      <label for="colorInput">Color</label>
      <div class="color-controls">
        <input type="color" id="colorInput" value="#ffffff">
        <input
          class="value-input"
          type="text"
          id="colorHexInput"
          value="#ffffff"
          maxlength="7"
          pattern="^#[0-9a-fA-F]{6}$"
          spellcheck="false"
          aria-label="Hex color"
        >
      </div>
    </div>
  </div>

  <!-- Per-SDF Parameters (generated dynamically) -->
  <div id="paramControls"></div>

</fieldset>
`;

export class FigureNodeEditor extends HTMLElement {
  /**
   * SDF dropdown options (`{label, value}` list) populating `#sdfSelect`.
   * Backing field of the `sdfOptions` accessor.
   * @type {Array<{label: string, value: number}>|null}
   */
  _sdfOptions = null;

  constructor() {
    super();

    this.attachShadow({ mode: "open" });
    this.shadowRoot.appendChild(template.content.cloneNode(true));

    this.partName = null;
  }

  // TODO
  connectedCallback() {
    // Elements
    this.itemDisplay = this.shadowRoot.querySelector("#itemDisplay");

    // Radius
    this.radiusSlider = this.shadowRoot.querySelector("#radiusSlider");
    this.radiusInput = this.shadowRoot.querySelector("#radiusInput");

    // Phi
    this.phiSlider = this.shadowRoot.querySelector("#phiSlider");
    this.phiInput = this.shadowRoot.querySelector("#phiInput");

    // Theta
    this.thetaSlider = this.shadowRoot.querySelector("#thetaSlider");
    this.thetaInput = this.shadowRoot.querySelector("#thetaInput");

    // Color
    this.colorInput = this.shadowRoot.getElementById("colorInput");
    this.colorHexInput = this.shadowRoot.getElementById("colorHexInput");

    // Smooth min
    this.smoothMinSlider = this.shadowRoot.getElementById("smoothMinSlider");
    this.smoothMinInput = this.shadowRoot.getElementById("smoothMinInput");

    // Dynamic per-SDF parameter container
    this.paramControlsEl = this.shadowRoot.getElementById("paramControls");

    // sdf menu
    this.sdfSelect = this.shadowRoot.getElementById("sdfSelect");
    // (the `sdfOptions` accessor and `_updateSdfSelect()` live on the class)

    // Slider listeners
    this.radiusInput.addEventListener("input", (e) => {
      this.emitValueChange("radius", parseFloat(e.target.value));
    });

    this.phiInput.addEventListener("input", (e) => {
      this.emitValueChange("phi", parseFloat(e.target.value));
    });

    this.thetaInput.addEventListener("input", (e) => {
      this.emitValueChange("theta", parseFloat(e.target.value));
    });

    // color listeners
    this.colorInput.addEventListener("input", (e) => {
      this.emitValueChange("color", this._hexToVec3(e.target.value));
      this.colorHexInput.value = e.target.value;
    });

    this.colorHexInput.addEventListener("input", (e) => {
      const value = e.target.value;

      // TODO
      if (/^#[0-9a-fA-F]{6}$/.test(value)) {
        this.colorInput.value = value;
        this.emitValueChange("color", this._hexToVec3(value));
      }
    });

    // listener for SDF dropdown
    this.sdfSelect.addEventListener("change", (event) => {
      // Rebuild the per-SDF parameter controls for the newly selected type,
      // showing the schema defaults. The node's extra_param is reset to these
      // same defaults in main.js when the SDF type changes.
      this._renderParamControls(Number(event.target.value));
      this.dispatchEvent(
        new CustomEvent("value-change", {
          detail: {
            property: "sdf",
            value: event.target.value,
          },
          bubbles: true,
          composed: true,
        }),
      );
    });

    // sync slider and input field
    this.bindControl(this.radiusSlider, this.radiusInput, (value) => ({
      property: "radius",
      value,
    }));

    this.bindControl(this.phiSlider, this.phiInput, (value) => ({
      property: "phi",
      value,
    }));

    this.bindControl(this.thetaSlider, this.thetaInput, (value) => ({
      property: "theta",
      value,
    }));

    this.bindControl(this.smoothMinSlider, this.smoothMinInput, (value) => ({
      property: "smooth_min",
      value,
    }));

    this._render();
  }

  updateDisplay() {
    if (this.partName === null) {
      this.style.display = "none";
    } else {
      this.style.display = "block"; // or 'flex', 'inline', etc.
    }
  }

  /**
   * SDF dropdown options (`{label, value}` list) populating `#sdfSelect`.
   * Set by the host application; reassigning rebuilds the dropdown.
   * @param {Array<{label: string, value: number}>|null} options
   */
  set sdfOptions(options) {
    this._sdfOptions = options;
    // Guarded: the select only exists after connectedCallback() has run.
    if (this.sdfSelect) this._updateSdfSelect();
  }
  /** @return {Array<{label: string, value: number}>|null} */
  get sdfOptions() {
    return this._sdfOptions;
  }

  /**
   * @brief (Re)build the SDF dropdown from the current `_sdfOptions`.
   */
  _updateSdfSelect() {
    const select = this.sdfSelect;
    select.innerHTML = "";
    if (!this._sdfOptions) return;
    this._sdfOptions.forEach((option) => {
      const opt = document.createElement("option");
      opt.value = option.value;
      opt.textContent = option.label;
      select.appendChild(opt);
    });
  }

  /**
   * @brief Bind a slider+number pair and emit "value-change" events.
   * The two-way sync (slider ⇄ input) and the final "change" normalization
   * are identical for every control; only the emitted event `detail` differs,
   * built by `buildDetail`.
   * @param {HTMLInputElement} slider the range input
   * @param {HTMLInputElement} input the number input
   * @param {(value: number) => object} buildDetail maps the numeric value to the CustomEvent detail
   */
  bindControl(slider, input, buildDetail) {
    const emit = (value) => {
      this.dispatchEvent(
        new CustomEvent("value-change", {
          detail: buildDetail(value),
          bubbles: true,
          composed: true,
        }),
      );
    };

    // Slider -> input
    slider.addEventListener("input", () => {
      input.value = formatFloat(slider.value);
      emit(parseFloat(slider.value));
    });

    // Input -> slider
    input.addEventListener("input", () => {
      slider.value = input.value;
      emit(parseFloat(input.value));
    });

    // Keep the displayed value at the editor precision once editing ends.
    input.addEventListener("change", () => {
      const value = formatFloat(input.value);
      input.value = value;
      slider.value = value;
      emit(parseFloat(value));
    });
  }

  emitValueChange(property, value) {
    // Emit event
    this.dispatchEvent(
      new CustomEvent("value-change", {
        detail: {
          property: property,
          value: value,
        },
        bubbles: true,
        composed: true,
      }),
    );
  }

  /**
   * @param {vec3} color color in RGB to set
   * @param {number} sdf selected SDF primitive
   * @param {{smooth_min?: number, extra_param?: number[]}} [param] the
   *   SDF parameter object of the node used to populate the dynamic controls
   */
  setValues({ radius, phi, theta }, color, sdf, param) {
    this.radiusSlider.value = formatFloat(radius);
    this.radiusInput.value = formatFloat(radius);

    this.phiSlider.value = formatFloat(phi);
    this.phiInput.value = formatFloat(phi);

    this.thetaSlider.value = formatFloat(theta);
    this.thetaInput.value = formatFloat(theta);

    this.sdfSelect.value = sdf; // , + this._updateSdfSelect()?

    this.colorInput.value = this._vec3ToHex(color);
    this.colorHexInput.value = this._vec3ToHex(color);

    const params = param ?? null;
    this._renderParamControls(sdf, params);

    const smooth = params?.smooth_min ?? DEFAULT_SMOOTH_MIN;
    this.smoothMinSlider.value = formatFloat(smooth);
    this.smoothMinInput.value = formatFloat(smooth);
  }

  /**
   * @brief Render the parameter controls for the given SDF type.
   * One slider + number group per entry of the SDF parameter schema.
   * Values are read from the node's extra_param array, falling back to the
   * schema defaults when absent.
   * @param {number} sdf the SDF primitive to build controls for
   * @param {{extra_param?: number[]}|null} [param] node param object
   */
  _renderParamControls(sdf, param) {
    this._paramControls = [];
    if (!this.paramControlsEl) return;

    this.paramControlsEl.innerHTML = "";
    const schema = getSDFParamSchema(sdf);
    if (schema.length === 0) return;

    const extra = Array.isArray(param?.extra_param)
      ? param.extra_param
      : [];

    for (const def of schema) {
      const value = extra[def.index] ?? def.default;

      const group = document.createElement("div");
      group.className = "slider-group";

      const header = document.createElement("div");
      header.className = "slider-header";

      const label = document.createElement("label");
      label.setAttribute("for", `param-${def.key}`);
      label.textContent = def.label;

      const input = document.createElement("input");
      input.className = "value-input";
      input.type = "number";
      input.id = `param-${def.key}-input`;
      input.min = String(def.min);
      input.max = String(def.max);
      input.step = String(PARAM_STEP);
      input.value = formatFloat(value);

      header.appendChild(label);
      header.appendChild(input);

      const slider = document.createElement("input");
      slider.type = "range";
      slider.id = `param-${def.key}-slider`;
      slider.min = String(def.min);
      slider.max = String(def.max);
      slider.step = String(PARAM_STEP);
      slider.value = String(value);

      group.appendChild(header);
      group.appendChild(slider);
      this.paramControlsEl.appendChild(group);

      this.bindControl(slider, input, (value) => ({
        property: "param",
        key: def.key,
        index: def.index,
        value,
      }));
      this._paramControls.push({ def, slider, input });
    }
  }

  setSelection(name) {
    this.partName = name;
    this.updateDisplay();
    this._render();
  }

  // TODO
  _render() {
    this.itemDisplay.value = this.partName;
  }

  // TODO
  _hexToVec3(hex) {
    // Remove leading '#' if present
    hex = hex.replace(/^#/, "");

    // Handle short hex format (3 characters)
    if (hex.length === 3) {
      hex = hex
        .split("")
        .map((c) => c + c)
        .join("");
    } // Handle long hex with alpha (8 characters): take first 6 characters
    else if (hex.length === 8) {
      hex = hex.slice(0, 6);
    } // Ensure the string is exactly 6 characters long (valid RGB)
    else if (hex.length !== 6) {
      throw new Error(
        "Invalid hex color format. Expected format: #RRGGBB, #RGB, or #RRGGBBAA.",
      );
    }

    // Extract R, G, B components
    const r = parseInt(hex.substring(0, 2), 16);
    const g = parseInt(hex.substring(2, 4), 16);
    const b = parseInt(hex.substring(4, 6), 16);

    // Normalize to the range [0, 1]
    return vec3.fromValues(
      r / 255,
      g / 255,
      b / 255,
    );
  }

  // TODO
  _vec3ToHex(vec) {
    // Clamp each component to [0, 1] to avoid unexpected values
    const r = Math.max(0, Math.min(1, vec[0]));
    const g = Math.max(0, Math.min(1, vec[1]));
    const b = Math.max(0, Math.min(1, vec[2]));

    // Convert to integers in the range [0, 255]
    let rInt = Math.round(r * 255);
    let gInt = Math.round(g * 255);
    let bInt = Math.round(b * 255);

    // Ensure values are within the 0–255 range
    rInt = Math.max(0, Math.min(255, rInt));
    gInt = Math.max(0, Math.min(255, gInt));
    bInt = Math.max(0, Math.min(255, bInt));

    // Helper function to convert integer to 2-digit hex string (uppercase)
    const toHex = (n) => {
      return n.toString(16).padStart(2, "0").toUpperCase();
    };

    // Return the full hex string
    return `#${toHex(rInt)}${toHex(gInt)}${toHex(bInt)}`;
  }
}

customElements.define(
  "figure-node-editor",
  FigureNodeEditor,
);
