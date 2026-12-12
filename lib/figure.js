// ------------------
// Common Types
// ------------------

import { Serializable } from "./Serializable.js";

/**
 * @import { vec3 } from "./matrix.js"
 */

/**
 * TODO remove
 * @typedef {{x: number, y: number, z: number}} Vec3 a 3 dimensional floating point for the shader
 *
 * TODO
 * @typedef {[number, number, number]} ExtraParam extra floating parameter type for
 */

// ------------------
// Constants
// ------------------

/**
 * TODO
 * @type {number} Number of Parts in a figure
 */
const NUM_OF_PARTS = 24;

/** TODO
 * @type {string}
 */
const FIGURE_SHADER_VAR_NAME = "FigurePartBlock";

/** SDF Primitives Enum available in the shader
 * @enum {number}
 */
export const SDF_PRIMITIVES = {
  SDF_NONE: -1,
  SDF_SPHERE: 0,
  SDF_CAPSULE: 1,
  SDF_BEND_CAPSULE: 2,
  SDF_ROUND_CONE: 3,
  SDF_ELLIPSOID: 4,
};

/**
 * Definition of one editable parameter of an SDF type.
 * @typedef {{
 *   key: string,
 *   label: string,
 *   index: number,
 *   min: number,
 *   max: number,
 *   default: number,
 * }} SDFParamDef
 * `index` is the slot inside the fixed `extra_param[3]` array of a part.
 */

/**
 * Per-SDF layout of the `extra_param` array, used to generate individual
 * parameter controls in the node editor.
 * @type {Object<number, SDFParamDef[]>}
 */
export const SDF_PARAM_SCHEMAS = {
  [SDF_PRIMITIVES.SDF_NONE]: [],
  [SDF_PRIMITIVES.SDF_SPHERE]: [
    {
      key: "radius",
      label: "Radius",
      index: 0,
      min: 0,
      max: 2,
      default: 0.3,
    },
  ],
  [SDF_PRIMITIVES.SDF_CAPSULE]: [
    {
      key: "radius",
      label: "Radius",
      index: 0,
      min: 0,
      max: 2,
      default: 0.2,
    },
  ],
  [SDF_PRIMITIVES.SDF_BEND_CAPSULE]: [
    {
      key: "radius",
      label: "Radius",
      index: 0,
      min: 0,
      max: 2,
      default: 0.2,
    },
    {
      key: "bend",
      label: "Bend",
      index: 1,
      min: 0,
      max: 2,
      default: 1.0,
    },
  ],
  [SDF_PRIMITIVES.SDF_ROUND_CONE]: [
    {
      key: "r1",
      label: "Bottom radius",
      index: 0,
      min: 0,
      max: 2,
      default: 0.3,
    },
    {
      key: "r2",
      label: "Top radius",
      index: 1,
      min: 0,
      max: 2,
      default: 0.1,
    },
    {
      key: "height",
      label: "Height",
      index: 2,
      min: 0,
      max: 4,
      default: 1.0,
    },
  ],
  [SDF_PRIMITIVES.SDF_ELLIPSOID]: [
    {
      key: "rx",
      label: "X radius",
      index: 0,
      min: 0,
      max: 2,
      default: 0.5,
    },
    {
      key: "ry",
      label: "Y radius",
      index: 1,
      min: 0,
      max: 2,
      default: 0.5,
    },
    {
      key: "rz",
      label: "Z radius",
      index: 2,
      min: 0,
      max: 2,
      default: 0.5,
    },
  ],
};

/**
 * @brief Return the {@link SDFParamDef} list for a given SDF type
 * @param {number} sdf the SDF primitive to look up
 * @return {SDFParamDef[]} the parameter definitions (empty for unknown types)
 */
export function getSDFParamSchema(sdf) {
  return SDF_PARAM_SCHEMAS[sdf] ?? [];
}

// ------------------
// Class
// ------------------

/**
 * Float offsets of the fields of one SDFPart inside the GLSL uniform buffer
 * block. The order must match the `FigurePart` struct of `s_frag.glsl` and is
 * kept in one place so `toGLFloatArray()` does not use magic indices.
 * @type {{
 *   sdf: number,
 *   startPoint: number,
 *   endPoint: number,
 *   color: number,
 *   smoothMin: number,
 *   extraParam: number[],
 *   size: number,
 * }}
 */
const SDF_PART_LAYOUT = {
  sdf: 0,
  startPoint: 4,
  endPoint: 8,
  color: 12,
  smoothMin: 15,
  extraParam: [16, 20, 24],
  size: 28, // floats
};

/**
 * @class Containing informations of one part of the figure used in the shader to render it
 *
 * Used as an array to display multiple SDFs and can be converted to the array structure needed to pass to GLSL Shader
 */
export class SDFPart extends Serializable {
  /**
   * @override
   */
  static schema = {
    "sdf": "number",
    "start_point": "object",
    "end_point": "object",
    "color": "object",
    "smooth_min": "number",
    "extra_param": "object",
  };

  /** TODO
   * @type {number} the 32bit size of the SDFPart structs
   *
   * Means the actual number of bits is:
   *    FIGURE_PART_32BIT_SIZE * 32
   * or in bytes:
   *    FIGURE_PART_32BIT_SIZE * 4
   *  This depends on the alignment of the GLSL Struct
   */
  static FIGURE_PART_32BIT_SIZE = 4 + 4 + 4 + 3 + 1 + 3 * 4;
  /**
   * Constructor for one SDF used to give to the Shader
   * @constructor
   * @param {SDF_PRIMITIVES} sdf Signed distance Function to use for part
   * @param {vec3} start_point main x,y,z point, usually where the sdf starts to draw
   * @param {vec3} end_point optional x,y,z end-point the sdf should stop
   * @param {vec3} color color of the part
   * @param {number} smooth_min smooth minimum factor
   * @param {ExtraParam} extra_param extra values used in the specific SDF
   */
  constructor(sdf, start_point, end_point, color, smooth_min, extra_param) {
    super();
    this.sdf = sdf;
    this.start_point = start_point;
    this.end_point = end_point;
    this.color = color;
    this.smooth_min = smooth_min;
    this.extra_param = extra_param;
  }
  /**
   * Convert Datatype to the float representation needed for passing as UBO to the shader
   * @returns {Float32Array} Array in needed structure of one SDFPart of FIGURE_PART_32BIT_SIZE floats
   * TODO
   */
  toGLFloatArray() {
    const buffer = new Float32Array(SDFPart.FIGURE_PART_32BIT_SIZE);

    // WARNING Order is important! Offsets are declared in SDF_PART_LAYOUT and
    // must stay in sync with the `FigurePart` struct of `s_frag.glsl`.
    buffer[SDF_PART_LAYOUT.sdf] = this.sdf;

    buffer[SDF_PART_LAYOUT.startPoint] = this.start_point[0];
    buffer[SDF_PART_LAYOUT.startPoint + 1] = this.start_point[1];
    buffer[SDF_PART_LAYOUT.startPoint + 2] = this.start_point[2];

    buffer[SDF_PART_LAYOUT.endPoint] = this.end_point[0];
    buffer[SDF_PART_LAYOUT.endPoint + 1] = this.end_point[1];
    buffer[SDF_PART_LAYOUT.endPoint + 2] = this.end_point[2];

    buffer[SDF_PART_LAYOUT.color] = this.color[0];
    buffer[SDF_PART_LAYOUT.color + 1] = this.color[1];
    buffer[SDF_PART_LAYOUT.color + 2] = this.color[2];

    buffer[SDF_PART_LAYOUT.smoothMin] = this.smooth_min;
    buffer[SDF_PART_LAYOUT.extraParam[0]] = this.extra_param[0];
    buffer[SDF_PART_LAYOUT.extraParam[1]] = this.extra_param[1];
    buffer[SDF_PART_LAYOUT.extraParam[2]] = this.extra_param[2];

    return buffer;
  }
}

// ------------------
// WebGL related
// ------------------

/** Converts an array of figure parts to a 32Bit Float array needed for the shader
 * @param {SDFPart[]} parts the structure of the figure
 * @returns {Float32Array} the buffer used to pass to the shader
 */
function convertSDFPartsToBuffer(parts) {
  // create a buffer containing each individual floating value
  const buffer = new Float32Array(
    NUM_OF_PARTS * SDFPart.FIGURE_PART_32BIT_SIZE,
  );
  // const zero_buf = new Float32Array(
  //   SDFPart.FIGURE_PART_32BIT_SIZE,
  // );

  for (let i = 0, len = NUM_OF_PARTS; i < len; i++) {
    // add each parts Float32Arrays in the right order
    if (i >= parts.length) {
      break;
      // buffer.set(zero_buf, i * SDFPart.FIGURE_PART_32BIT_SIZE);
      // continue;
    }
    const part = parts[i].toGLFloatArray();
    buffer.set(part, i * SDFPart.FIGURE_PART_32BIT_SIZE); // offset is current part number * number of floats in one part
  }

  return buffer;
}

/**
 * @param {WebGL2RenderingContext} gl WebGL context needed to create the buffer
 * @param {WebGLProgram} prog
 * @param {SDFPart[]} parts parts to pass into the shader programm
 * @param {WebGLBuffer | null} [gl_figure_buffer] An already created uniform
 *   buffer to reuse (avoids allocating a new GL buffer per upload); a new one
 *   is created when omitted or null.
 * @returns {WebGLBuffer | null} the uniform buffer that received the data (the
 *   supplied one, or the newly created one)
 */
export function updateFigureBuffer(gl, prog, parts, gl_figure_buffer) {
  const buffer = gl_figure_buffer ?? gl.createBuffer();
  const parts_buffer = convertSDFPartsToBuffer(parts);
  const parts_loc = gl.getUniformBlockIndex(prog, FIGURE_SHADER_VAR_NAME);

  gl.bindBuffer(gl.UNIFORM_BUFFER, buffer);
  gl.bufferData(gl.UNIFORM_BUFFER, parts_buffer, gl.DYNAMIC_DRAW);
  //TODO
  gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, buffer);
  gl.useProgram(prog);
  //TODO
  gl.uniformBlockBinding(prog, parts_loc, 0);

  return buffer;
}
