/// <reference lib="deno.ns" />
import { vec3 } from "./matrix.js";
import { FigureNode } from "./figureGraph.js";
import {
  getSDFParamSchema,
  SDF_PRIMITIVES,
  SDFPart,
} from "./figure.js";

/**
 * Deep equality check for plain values, arrays and objects.
 * @param {*} actual
 * @param {*} expected
 * @param {string} label
 */
function assertEqual(actual, expected, label) {
  const a = JSON.stringify(actual);
  const b = JSON.stringify(expected);
  if (a !== b) {
    throw new Error(`${label}: expected ${expected}, got ${actual}`);
  }
}

/**
 * @param {*} actual
 * @param {*} expected
 * @param {string} label
 */
function assertClose(actual, expected, label, epsilon = 1e-6) {
  if (Math.abs(actual - expected) > epsilon) {
    throw new Error(`${label}: expected ${expected}, got ${actual}`);
  }
}

Deno.test("SDF_PARAM_SCHEMAS: lookup returns the schema for a known SDF", () => {
  const schema = getSDFParamSchema(SDF_PRIMITIVES.SDF_BEND_CAPSULE);
  // bend capsule uses radius -> slot 0 and bend -> slot 1
  const keys = schema.map((def) => def.key);
  const indexes = schema.map((def) => def.index);
  assertEqual(keys, ["radius", "bend"], "keys");
  assertEqual(indexes, [0, 1], "indexes");
});

Deno.test("SDF_PARAM_SCHEMAS: unknown SDF yields an empty schema", () => {
  assertEqual(getSDFParamSchema(9999), [], "unknown schema");
});

Deno.test("SDF_PARAM_SCHEMAS: schemas map to valid extra_param slots", () => {
  for (
    const sdf of [
      SDF_PRIMITIVES.SDF_NONE,
      SDF_PRIMITIVES.SDF_SPHERE,
      SDF_PRIMITIVES.SDF_CAPSULE,
      SDF_PRIMITIVES.SDF_BEND_CAPSULE,
      SDF_PRIMITIVES.SDF_ROUND_CONE,
      SDF_PRIMITIVES.SDF_ELLIPSOID,
    ]
  ) {
    for (const def of getSDFParamSchema(sdf)) {
      if (def.index < 0 || def.index > 2) {
        throw new Error(
          `SDF ${sdf} param "${def.key}" uses out-of-range index ${def.index}`,
        );
      }
    }
  }
});

Deno.test("SDFPart.toGLFloatArray: round cone params land in extra_param slots", () => {
  const zero = vec3.fromValues(0, 0, 0);
  const one = vec3.fromValues(1, 0, 0);
  const red = vec3.fromValues(1, 0, 0);
  const part = new SDFPart(
    SDF_PRIMITIVES.SDF_ROUND_CONE,
    zero,
    one,
    red,
    0.05,
    [0.3, 0.1, 1.0],
  );
  const buf = part.toGLFloatArray();
  // extra_param[0..2] are serialized at these offsets
  assertClose(buf[16], 0.3, "r1 slot");
  assertClose(buf[20], 0.1, "r2 slot");
  assertClose(buf[24], 1.0, "height slot");
  // smooth_min
  assertClose(buf[15], 0.05, "smooth_min");
});

Deno.test("SDF_PARAM_SCHEMAS: defaults match the extra_param buffer layout", () => {
  const schema = getSDFParamSchema(SDF_PRIMITIVES.SDF_ROUND_CONE);
  const defaults = /** @type {[number, number, number]} */ ([
    0,
    0,
    0,
  ]);
  for (const def of schema) {
    defaults[def.index] = def.default;
  }
  const zero = vec3.fromValues(0, 0, 0);
  const one = vec3.fromValues(1, 0, 0);
  const red = vec3.fromValues(1, 0, 0);
  const part = new SDFPart(
    SDF_PRIMITIVES.SDF_ROUND_CONE,
    zero,
    one,
    red,
    0.05,
    defaults,
  );
  const buf = part.toGLFloatArray();
  for (const def of schema) {
    const offset = 16 + def.index * 4;
    assertClose(buf[offset], def.default, `slot ${def.index} default`);
  }
});
