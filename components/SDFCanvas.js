import { vec3 } from "../lib/matrix.js";
import {
  computeRenderSize,
  getVariableLocations,
  initShaderProgram,
  initVerticeBufferRayMarching,
} from "../lib/utils.js";
// TODO import templateHTML from "./template.html" assert { type: "text" };

// TODO refactor

/**
 * Type-only alias for JSDoc annotations (no runtime require).
 * @typedef {import("../lib/figure.js").SDFPart} SDFPart
 */

/**
 * Host-injected delegate that serializes the figure parts and uploads them to
 * the shader's uniform buffer (see `updateFigureBuffer` in `lib/figure.js`).
 * Injecting it keeps the canvas free of a runtime dependency on the data
 * model: the host (main.js) is the only place that connects the two domains.
 * @typedef {(gl: WebGL2RenderingContext, program: WebGLProgram, parts: SDFPart[], buffer: WebGLBuffer | null) => WebGLBuffer | null} FigureUploader
 */

/**
 * @typedef {{ camPos: vec3, lightPos: vec3, figure: SDFPart[], custom: Map<string,any> }} AnimVars
 * Type for parameters passed to and returned by the animation callback in SDFCanvas
 * custom is used for custom states for the animation
 */

const NUM_OF_PARTS_NAME = "numOfPart";
const template = document.createElement("template");
template.innerHTML = `
<style>
  :host {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    background: var(--bg-main);
  }

  #view {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  p {
    text-align: center;
    color: var(--text-muted);
    font-size: 0.9em;
    margin: 12px 0 0 0;
  }

  .gl_container {
    flex: 1;
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    min-height: 0;
  }

  canvas {
    display: block;
    /* Always fill the view; the drawing buffer (width/height attrs) is the
       resolution setting, so a low resolution renders pixelated instead of
       shrinking the element. object-fit keeps the buffer's aspect ratio
       (letterboxed + centered), so the image is never distorted, and
       image-rendering keeps a low resolution crisply pixelated on upscale. */
    width: 100%;
    height: 100%;
    object-fit: contain;
    object-position: center;
    image-rendering: pixelated;
    box-shadow: 0 0 20px rgba(0, 0, 0, 0.3);
  }

  #fps {
    position: absolute;
    top: 16px;
    left: 16px;
    padding: 4px 10px;
    background: var(--bg-input);
    color: var(--accent);
    font-family: var(--font-mono);
    font-size: 13px;
    font-weight: bold;
    border: 1px solid var(--border);
    border-radius: var(--radius);
    backdrop-filter: blur(4px);
  }
</style>

<div id="view">
  <p>Click to move, Scroll while clicked to zoom</p>
  <div class="gl_container">
    <canvas id="glCanvas" width="500" height="500"></canvas>
    <div id="fps">FPS: ⏸</div>
  </div>
</div>
`;

/**
 * @class Canvas for creating a raytracer and using Signed Distance functions to render
 */
export class SDFCanvas extends HTMLElement {
  /** Initial figure
   * @type {SDFPart[]} */
  static SDF_FIGURE = [];
  // initial position TODO
  static CAM_POSITION = vec3.fromValues(-5, 5, 4);
  static LIGHT_POSITION = vec3.fromValues(-15, 10, 8);
  // interval for updating FPS view in ms
  static FPS_INTERVAL = 1000;
  // default for the canvas
  static WIDTH = 500;
  static HEIGHT = 500;
  static FRAG_SHADER_PATH = "./components/s_frag.glsl";
  static VERT_SHADER_PATH = "./components/s_vert.glsl";
  #gl;
  /**@type {WebGLProgram | null}*/
  #shader_program;
  /**@type {Map<string,WebGLUniformLocation|null> | null}*/
  #vars_loc;
  #fs_req;
  /**@type {AnimVars}*/
  #animVars;
  #vs_req;
  #figure;
  #animating;
  #readyPromise;
  #width;
  #height;
  #renderScale = 1;
  /** Target resolution (in pixels) before the quality (render scale) is
   * applied; the actual buffer is this multiplied by {@link #renderScale}.
   * 0 until the host application applies a resolution. */
  #targetWidth = 0;
  #targetHeight = 0;
  /** FPS display state (UI bookkeeping only, no external consumers) */
  #fpsDisplay;
  #fps = 0;
  #frameCount = 0; // frames accumulated in the current second
  #lastTime; // timestamp of the previous frame
  /** Reusable uniform buffer for the figure data, created on first upload.
   * @type {WebGLBuffer | null} */
  #figureBuffer = null;
  /** Injected figure uploader (see {@link FigureUploader}); null until the
   * host wires the model domain in.
   * @type {FigureUploader | null} */
  #figureUploader = null;
  /** Guards against scheduling overlapping render frames */
  #schedule = false;

  /**
   * @brief Fetch the source of a (vertex or fragment) shader file as text.
   * @param {RequestInfo} path the request to fetch
   * @return {Promise<string>} the file content
   */
  async #fetchSource(path) {
    const response = await fetch(path);
    if (!response.ok) {
      throw new Error(
        `HTTP error, couldn't retrieve ${path}! Status: ${response.status}`,
      );
    }
    return response.text();
  }

  async initialise() {
    // get the fragmentShader and vertexShader from their glsl files
    this.fs_src = await this.#fetchSource(this.#fs_req);
    this.vs_src = await this.#fetchSource(this.#vs_req);
    // shader programm and animation loop
    this.#shader_program = initShaderProgram(
      this.#gl,
      this.vs_src,
      this.fs_src,
    );
    // prepare vertices for Ray Marching Window
    initVerticeBufferRayMarching(this.#gl);

    this.#vars_loc = getVariableLocations(this.#gl, this.#shader_program, [
      "camPos",
      "lightPos",
      "width",
      "height",
    ]);

    // The figure buffer is uploaded by the injected uploader on the first
    // render (see `figureUploader`), so the canvas needs no model import here.
  }

  /** @brief Initialise basic variables and structures necessary for it to work */
  constructor() {
    // WebComponent initialisation
    super();
    this.attachShadow({ mode: "open" });
    if (!this.shadowRoot) {
      throw new Error("Could not attach ShadowDOM to SDFCanvas!");
    }
    this.shadowRoot.appendChild(template.content.cloneNode(true));

    // FPS display TODO
    {
      const fpsDisplay = this.shadowRoot.getElementById("fps");
      if (!fpsDisplay) throw new Error("FPS display not found!");
      this.#fpsDisplay = fpsDisplay;
      this.#fps = 0;
      this.#frameCount = 0; // frames accumulated in the current second
      this.#lastTime = Date.now(); // timestamp of previous frame
    }

    // WebGL
    {
      // Initialise GL context with transparent background

      let frag = SDFCanvas.FRAG_SHADER_PATH;
      let vert = SDFCanvas.VERT_SHADER_PATH;
      let width = SDFCanvas.WIDTH;
      let height = SDFCanvas.HEIGHT;

      // Parameter from HTML
      if (this.hasAttribute("width")) {
        width = Number(this.getAttribute("width"));
      }
      if (this.hasAttribute("height")) {
        height = Number(this.getAttribute("height"));
      }
      if (this.hasAttribute("frag_shader_link")) {
        frag = String(this.getAttribute("frag_shader_link"));
      }
      if (this.hasAttribute("vert_shader_link")) {
        vert = String(this.getAttribute("vert_shader_link"));
      }
      this.#width = width;
      this.#height = height;

      this.canvas =
        /** @type {HTMLCanvasElement | null} */ (this.shadowRoot.getElementById(
          "glCanvas",
        ));
      if (!this.canvas) throw new Error("WebGL Canvas not found!");
      const gl = this.canvas.getContext("webgl2", {
        // preserveDrawingBuffer: true,
        alpha: true,
      });

      // check for initialisation error
      if (gl != null) {
        this.#gl = gl;
      } else {
        // Only continue if WebGL is available and working
        alert(
          "Unable to initialize WebGL! Aborting...",
        );
        throw new Error("Unable to initialize WebGL! Aborting...");
      }
      //TODO?
      this.#shader_program = null;
      this.#vars_loc = null;

      // prepare shader file requests TODO
      this.#fs_req = new Request(frag);
      this.#vs_req = new Request(vert);
    }

    // SDF figure
    this.#figure = SDFCanvas.SDF_FIGURE;

    // animation
    // bind the currently constructed object to the function so it can use its properties/functions
    // @ts-ignore TODO
    {
      this._animateStep = this._animateStep.bind(this);

      /**
       * @brief callback used to animate the scene giving the current values and retrieving updated ones
       * set by user
       * (called with the current state of them that gets updated (pass by reference))
       * @type {(function(AnimVars): void) | null}
       */
      this.animateCallback = null;
      this.#animating = false;
      this.#animVars = {
        camPos: SDFCanvas.CAM_POSITION,
        lightPos: SDFCanvas.LIGHT_POSITION,
        figure: this.figure,
        custom: new Map(),
      };

      this.#readyPromise = this.initialise();
    }
  }

  /** @brief Returns when initialisation is ready
   */
  async whenReady() {
    await this.#readyPromise;
  }

  /** @brief When the element is actually attached to DOM, this starts the actual render, getting the shader files, compiling it and starting an animation
   */
  async connectedCallback() {
    await this.#readyPromise;
    this.#drawScene();
    if (this.animating) this._animateStep();
  }

  /**
   * @brief Push the current view state (position/lights/size) into the shader
   * uniforms. Idempotent: safe to call from every render/resize path.
   */
  #setViewUniforms() {
    this.#gl.uniform3fv(
      this.#vars_loc?.get("camPos") ?? null,
      this.#animVars.camPos,
    ); // 3d-vector (x,y,z)
    this.#gl.uniform3fv(
      this.#vars_loc?.get("lightPos") ?? null,
      this.#animVars.lightPos,
    ); // 3d-vector (x,y,z)
    this.#gl.uniform1i(
      this.#vars_loc?.get("width") ?? null,
      this.#width,
    ); // int
    this.#gl.uniform1i(
      this.#vars_loc?.get("height") ?? null,
      this.#height,
    ); // int
    this.#gl.viewport(0, 0, this.#width, this.#height);
  }

  /** @brief Create the transparent scene, initialise used variables and */
  #drawScene() {
    this.#gl.clearColor(0.0, 0.0, 0.0, 0.0); // Clear to black, fully opaque
    this.#gl.clearDepth(1.0); // Clear everything
    this.#gl.enable(this.#gl.DEPTH_TEST); // Enable depth testing
    this.#gl.depthFunc(this.#gl.LEQUAL); // Near things obscure far things
    // gl.enable(gl.BLEND);
    // gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    // Clear the canvas before we start drawing on it.
    this.#gl.clear(this.#gl.COLOR_BUFFER_BIT | this.#gl.DEPTH_BUFFER_BIT);
    this.#gl.useProgram(this.#shader_program);

    this.#setViewUniforms();

    this.updateSceneRender();
  }
  /** TODO
   * @brief Updates the FPS display text, should be called every frame
   * @param {number} interval interval in ms when to update the fps display
   */
  updateFps(interval) {
    const now = Date.now();
    const delta = now - this.#lastTime; // ms since last frame
    this.#frameCount++;

    // Update once after interval reached
    if (delta >= interval) {
      this.#fps = (this.#frameCount * interval) / delta; // frames per second
      this.#fpsDisplay.textContent = `FPS: ${this.#fps.toFixed(1)}`;
      // Reset counters for the next interval
      this.#frameCount = 0;
      this.#lastTime = now;
    }
  }
  /** @brief main animation loop function for requestAnimationFrame */
  _animateStep() {
    this.updateSceneRender();

    if (this.#animating) {
      this.updateFps(SDFCanvas.FPS_INTERVAL);
      globalThis.requestAnimationFrame(this._animateStep);
    } else {
      this.#fpsDisplay.textContent = `FPS: ⏸`;
    }
  }
  updateSceneRender() {
    if (this.animateCallback) this.animateCallback(this.#animVars);

    if (this.#animVars) {
      this.#setViewUniforms();
    }
    // to not have to many concurrent requests, schedule them
    if (this.#schedule) return;
    this.#schedule = true;

    globalThis.requestAnimationFrame(
      () => {
        this.#schedule = false;
        const offset = 0;
        const vertexCount = 4;
        if (this.#figureUploader) {
          this.#figureBuffer = this.#figureUploader(
            this.#gl,
            this.#program,
            this.#figure,
            this.#figureBuffer,
          );
        }
        this.#gl.drawArrays(this.#gl.TRIANGLE_STRIP, offset, vertexCount);
      },
    );
  }
  /** @param {boolean} value new value starting the animation when true */
  set animating(value) {
    if (!this.#animating && value) {
      globalThis.requestAnimationFrame(this._animateStep);
    }
    this.#animating = value;
  }
  /** @brief return animating value indicating if animation started */
  get animating() {
    return this.#animating;
  }
  /** @param {SDFPart[]} value new figure */
  set figure(value) {
    this.#figure = value;
    // TODO necessary? + await for shader_program!
    if (this.#shader_program != null) {
      this.#updateNumOfParts();
      this.updateSceneRender();
    }
  }
  /** @return {SDFPart[]} the current figure constructed of SDFPart */
  get figure() {
    return this.#figure;
  }
  /**
   * Set the host-provided uploader that serializes the current figure parts
   * and uploads them to the shader uniform buffer. Wired once by `main.js`
   * (from `lib/figure.js`), keeping the rendering domain independent of the
   * data model.
   * @param {FigureUploader} value
   */
  set figureUploader(value) {
    this.#figureUploader = value;
  }
  /** @return {FigureUploader | null} the injected figure uploader */
  get figureUploader() {
    return this.#figureUploader;
  }
  set width(value) {
    const next = Math.max(1, Math.round(Number(value) || 0));
    this.#targetWidth = next;
    if (this.#targetHeight <= 0) this.#targetHeight = this.#height;
    this.#applyResolution();
  }
  get width() {
    return this.#width;
  }
  set height(value) {
    const next = Math.max(1, Math.round(Number(value) || 0));
    this.#targetHeight = next;
    if (this.#targetWidth <= 0) this.#targetWidth = this.#width;
    this.#applyResolution();
  }
  get height() {
    return this.#height;
  }

  get renderScale() {
    return this.#renderScale;
  }
  set renderScale(value) {
    const next = Number(value);
    this.#renderScale = Number.isFinite(next) && next > 0
      ? Math.min(1, next)
      : 1;
    // Re-apply the resolution so the quality change takes effect immediately.
    this.#applyResolution();
  }

  /**
   * @brief Apply an explicit render resolution (drawing buffer size in
   * pixels). The resolution is stored as a target and combined with the
   * current {@link #renderScale}; call again or change `renderScale` to
   * re-apply. The canvas element always fills the view (via shadow CSS), so a
   * lower resolution simply renders more pixelated.
   * @param {number} width new buffer width in pixels
   * @param {number} height new buffer height in pixels
   */
  setResolution(width, height) {
    const w = Math.max(1, Math.round(Number(width) || 0));
    const h = Math.max(1, Math.round(Number(height) || 0));
    this.#targetWidth = w;
    this.#targetHeight = h;
    this.#applyResolution();
  }

  /**
   * @brief Size the drawing buffer from the resolution target and the current
   * render scale, then upload the view uniforms and re-render.
   */
  #applyResolution() {
    const targetWidth = this.#targetWidth > 0 ? this.#targetWidth : this.#width;
    const targetHeight = this.#targetHeight > 0
      ? this.#targetHeight
      : this.#height;
    // dpr/cap of 1 here: the target is already in pixels, `renderScale`
    // (quality) is the only scale applied.
    const { width } = computeRenderSize(
      targetWidth,
      targetHeight,
      1,
      2,
      this.#renderScale,
    );
    this.#width = width;
    this.#height = Math.max(1, Math.round(targetHeight * this.#renderScale));
    this.canvas.width = this.#width;
    this.canvas.height = this.#height;
    if (this.#gl && this.#vars_loc) {
      this.#setViewUniforms();
    }
    this.dispatchEvent(
      new CustomEvent("render-resize", {
        detail: { width: this.#width, height: this.#height },
        bubbles: true,
      }),
    );
    this.updateSceneRender();
  }

  /** @brief update the shader uniform variable */
  /**
   * The compiled shader program, guaranteed to exist once `initialise()` has
   * run. Central access point: replaces the repeated `#shader_program` casts
   * in the render/update paths.
   * @return {WebGLProgram}
   */
  get #program() {
    const program = this.#shader_program;
    if (program === null) throw new Error("Shader program not initialised!");
    return program;
  }

  #updateNumOfParts() {
    const num_of_parts_loc = this.#gl.getUniformLocation(
      this.#program,
      NUM_OF_PARTS_NAME,
    );
    this.#gl.useProgram(this.#program);
    // TODO set the actual number of parts past to the shader
    this.#gl.uniform1i(
      num_of_parts_loc,
      this.#figure.length,
    );
  }
}

globalThis.customElements.define(
  "sdf-canvas",
  SDFCanvas,
);
