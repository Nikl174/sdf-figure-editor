/// <reference lib="deno.ns" />
import { FigureNode } from "./figureGraph.js";
import { mat3, vec3 } from "./matrix.js";

/**
 * Assert two vec3-like values are close component-wise.
 * @param {*} actual
 * @param {*} expected
 * @param {string} label
 */
function assertVecClose(actual, expected, label, epsilon = 1e-5) {
  for (let i = 0; i < 3; i++) {
    if (Math.abs(actual[i] - expected[i]) > epsilon) {
      throw new Error(
        `${label}[${i}]: expected ${expected[i]}, got ${actual[i]}`,
      );
    }
  }
}

/**
 * Build a leaf node with the given spherical coordinates.
 * @param {string} name
 * @param {{radius: number, phi: number, theta: number}} vector
 * @returns {FigureNode}
 */
function leaf(name, vector) {
  return FigureNode.create(name, vector, {
    sdf: 0,
    smooth_min: 0.05,
    color: vec3.fromValues(1, 1, 1),
    extra_param: [0.1, 0.0, 0.0],
  });
}

Deno.test("transformToList: 2-level tree in pre-order with transformed points", () => {
  const zero = vec3.fromValues(0, 0, 0);
  const root = FigureNode.create("root", { radius: 1, phi: 0, theta: 0 }, {});
  const child = leaf("child", {
    radius: 0.5,
    phi: Math.PI / 2,
    theta: Math.PI / 2,
  });
  root.addChild(child, 1);

  const list = root.transformToList(zero, mat3.create());

  if (list.length !== 2) {
    throw new Error(`expected 2 entries, got ${list.length}`);
  }
  // root: start = origin, end = (0, 0, 1)
  assertVecClose(list[0].start, [0, 0, 0], "root start");
  assertVecClose(list[0].end, [0, 0, 1], "root end");

  // child: starts at the parent end, then extends along its own direction
  assertVecClose(list[1].start, [0, 0, 1], "child start");
  assertVecClose(list[1].end, [0, 0.5, 1], "child end");
});

Deno.test("transformToList: attachment below 0.5 shifts start and flips the base", () => {
  const zero = vec3.fromValues(0, 0, 0);
  const root = FigureNode.create("root", { radius: 2, phi: 0, theta: 0 }, {});
  const child = leaf("child", { radius: 1, phi: 0, theta: Math.PI / 2 });
  root.addChild(child, 0.25);

  const list = root.transformToList(zero, mat3.create());

  if (list.length !== 2) {
    throw new Error(`expected 2 entries, got ${list.length}`);
  }
  assertVecClose(list[0].start, [0, 0, 0], "root start");
  assertVecClose(list[0].end, [0, 0, 2], "root end");

  // child start = 25 % along the parent bone, flipped base points it to -x
  assertVecClose(list[1].start, [0, 0, 0.5], "child start");
  assertVecClose(list[1].end, [-1, 0, 0.5], "child end");
});

Deno.test("transformToList: does not mutate node state between calls", () => {
  const root = FigureNode.create("root", { radius: 1, phi: 0, theta: 0 }, {});
  const child = leaf("child", { radius: 0.5, phi: 0, theta: Math.PI / 2 });
  root.addChild(child, 1);

  const start = vec3.fromValues(1, 2, 3);
  const first = root.transformToList(start, mat3.create());
  const second = root.transformToList(start, mat3.create());

  if (first.length !== second.length) {
    throw new Error("calling transformToList twice produced different lengths");
  }
  for (let i = 0; i < first.length; i++) {
    for (let k = 0; k < 3; k++) {
      if (first[i].start[k] !== second[i].start[k]) {
        throw new Error(
          `entry ${i} start[${k}] changed between calls: ${
            first[i].start[k]
          } vs ${second[i].start[k]}`,
        );
      }
      if (first[i].end[k] !== second[i].end[k]) {
        throw new Error(
          `entry ${i} end[${k}] changed between calls: ${first[i].end[k]} vs ${
            second[i].end[k]
          }`,
        );
      }
    }
  }
});
