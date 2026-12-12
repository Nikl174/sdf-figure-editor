/// <reference lib="deno.ns" />
import {
  collectNodeNames,
  FigureNode,
  resolveUniqueName,
} from "./figureGraph.js";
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

// ------------------------------------------------------------------
// Node name uniqueness helpers
// ------------------------------------------------------------------

/**
 * Build a leaf node with the given name and a default direction.
 * @param {string} name
 * @returns {FigureNode}
 */
function namedNode(name) {
  return FigureNode.create(name, { radius: 1, phi: 0, theta: 0 }, {});
}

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

Deno.test("collectNodeNames: returns all names in pre-order", () => {
  const root = namedNode("root");
  root.addChild(namedNode("child_a"), 1);
  root.addChild(namedNode("child_b"), 1);
  assertEqual(
    collectNodeNames(root),
    ["root", "child_a", "child_b"],
    "collected names",
  );
});

Deno.test("collectNodeNames: handles null/undefined roots", () => {
  assertEqual(collectNodeNames(null), [], "null root");
  assertEqual(collectNodeNames(undefined), [], "undefined root");
});

Deno.test("resolveUniqueName: returns preferred when free", () => {
  const root = namedNode("root");
  assertEqual(resolveUniqueName(root, "torso"), "torso", "free name");
});

Deno.test("resolveUniqueName: appends a suffix when taken", () => {
  const root = namedNode("root");
  root.addChild(namedNode("head"), 1);
  assertEqual(resolveUniqueName(root, "head"), "head_2", "suffixed name");
  // suffixes keep increasing while collisions remain
  root.addChild(namedNode("head_2"), 1);
  assertEqual(resolveUniqueName(root, "head"), "head_3", "next free suffix");
});

Deno.test("resolveUniqueName: excludes the renamed node itself", () => {
  const root = namedNode("root");
  const head = namedNode("head");
  root.addChild(head, 1);
  // renaming `head` to a name it already owns must not produce a suffix
  assertEqual(resolveUniqueName(root, "head", head), "head", "own name kept");
});

Deno.test("resolveUniqueName: falls back to a default base for empty input", () => {
  const root = namedNode("root");
  assertEqual(resolveUniqueName(root, "   "), "node", "fallback base");
});

// ------------------------------------------------------------------
// Authoring helpers: fold / map / uniqueName / findParent / removeChild / clone
// ------------------------------------------------------------------

/**
 * Build a named node with the given param object (kept as-is, like the
 * templated figures do through `FigureNode.create`).
 * @param {string} name
 * @param {*} param
 * @returns {FigureNode}
 */
function namedNodeParam(name, param) {
  return FigureNode.create(name, { radius: 1, phi: 0, theta: 0 }, param);
}

/**
 * Collect the pre-order node names of a subtree via `fold`.
 * @param {FigureNode} root
 * @returns {string[]}
 */
function preOrderNames(root) {
  return root.fold(
    (acc, node) => acc.concat(node.name),
    /** @type {string[]} */ ([]),
  );
}

Deno.test("fold: visits parent before children, accumulating in pre-order", () => {
  const root = namedNode("root");
  const child_a = namedNode("child_a");
  const child_b = namedNode("child_b");
  const grandchild = namedNode("grandchild");
  root.addChild(child_a, 1);
  root.addChild(child_b, 1);
  child_a.addChild(grandchild, 1);

  const names = preOrderNames(root);
  assertEqual(
    names,
    ["root", "child_a", "grandchild", "child_b"],
    "pre-order sum",
  );
});

Deno.test("fold: is safe for parsed nodes with missing childs arrays", () => {
  const root = namedNode("root");
  // The pre-Step-1 deserializer could leave `childs` missing/null; this is
  // intentionally forced at runtime to prove `?? []` guards the traversal.
  delete /** @type {any} */ (root).childs;
  assertEqual(
    preOrderNames(root),
    ["root"],
    "childless subtree folds to its root",
  );
});

Deno.test("map: rebuilds the same tree shape detached from the originals", () => {
  const root = namedNode("root");
  const child_a = namedNode("child_a");
  const child_b = namedNode("child_b");
  const grandchild = namedNode("grandchild");
  root.addChild(child_a, 1);
  root.addChild(child_b, 1);
  child_a.addChild(grandchild, 1);

  const copy = root.map((node) => {
    const c = new FigureNode();
    c.name = node.name;
    c.vector = node.vector;
    c.param = node.param;
    c.attachment = node.attachment;
    return c;
  });

  assertEqual(
    preOrderNames(copy),
    ["root", "child_a", "grandchild", "child_b"],
    "same tree shape",
  );

  // Mutating the mapped copy must not touch the originals.
  copy.name = "renamed";
  copy.childs[0].vector = { radius: 99, phi: 0, theta: 0 };
  if (root.name !== "root") {
    throw new Error("mutating copy.name changed the original");
  }
  if (root.childs[0].vector.radius !== 1) {
    throw new Error("mutating copy child vector changed the original");
  }
});

Deno.test("uniqueName: returns the base when free and appends a suffix on collision", () => {
  const root = namedNode("root");
  root.addChild(namedNode("head"), 1);

  assertEqual(root.uniqueName("new"), "new", "free base");
  assertEqual(root.uniqueName("head"), "head_2", "collision suffix");
  root.addChild(namedNode("head_2"), 1);
  assertEqual(root.uniqueName("head"), "head_3", "next free suffix");
});

Deno.test("findParent: finds direct and deep parents, returns null for root/missing", () => {
  const root = namedNode("root");
  const pelvis = namedNode("pelvis");
  const leg = namedNode("leg");
  root.addChild(pelvis, 1);
  pelvis.addChild(leg, 1);

  const direct = root.findParent("pelvis");
  if (direct === null || direct.name !== "root") {
    throw new Error("expected root as direct parent of pelvis");
  }
  const deep = root.findParent("leg");
  if (deep === null || deep.name !== "pelvis") {
    throw new Error("expected pelvis as deep parent of leg");
  }
  if (root.findParent("root") !== null) {
    throw new Error("root must not have a parent");
  }
  if (root.findParent("missing") !== null) {
    throw new Error("unknown node must yield null");
  }
});

Deno.test("removeChild: removes only the matching subtree and returns it", () => {
  const root = namedNode("root");
  const child_a = namedNode("child_a");
  const grandchild = namedNode("grandchild");
  const child_b = namedNode("child_b");
  root.addChild(child_a, 1);
  root.addChild(child_b, 1);
  child_a.addChild(grandchild, 1);

  const removed = root.removeChild("child_a");
  if (removed === null || removed.name !== "child_a") {
    throw new Error("expected the child_a subtree to be returned");
  }
  if (removed.childs.length !== 1 || removed.childs[0].name !== "grandchild") {
    throw new Error("removed subtree must keep its own children");
  }

  assertEqual(
    preOrderNames(root),
    ["root", "child_b"],
    "only the matching subtree is removed",
  );
  if (root.removeChild("missing") !== null) {
    throw new Error("removing an unknown node must yield null");
  }
});

Deno.test("clone: deep-copies, renames recursively, and isolates from the original", () => {
  const root = namedNodeParam("root", {
    sdf: 0,
    color: vec3.fromValues(1, 0, 0),
    extra_param: [0.2, 0.3, 0.4],
  });
  const arm = namedNodeParam("arm", { sdf: 0 });
  const hand = namedNodeParam("hand", { sdf: 0 });
  root.addChild(arm, 1);
  arm.addChild(hand, 1);

  const copy = root.clone((node) => node.name + "_copy");
  if (copy === null) throw new Error("clone must return a node");

  assertEqual(
    preOrderNames(copy),
    ["root_copy", "arm_copy", "hand_copy"],
    "rename applies recursively across the subtree",
  );

  // Deep param isolation: mutating the clone does not affect the original.
  copy.param.sdf = 999;
  copy.param.extra_param[0] = 7;
  copy.param.color[0] = 0.5;
  copy.childs[0].name = "modified";
  if (root.param.sdf !== 0 || root.param.extra_param[0] !== 0.2) {
    throw new Error("clone shares param data with the original");
  }
  if (root.param.color[0] !== 1) {
    throw new Error("clone shares the color vec3 with the original");
  }
  assertEqual(
    preOrderNames(root),
    ["root", "arm", "hand"],
    "original subtree unchanged",
  );

  // The copy transforms identically to the original (same geometry).
  const zero = vec3.fromValues(0, 0, 0);
  const a = root.transformToList(zero, mat3.create());
  const b = copy.transformToList(zero, mat3.create());
  if (a.length !== b.length) {
    throw new Error("clone transformed to a different number of parts");
  }
  for (let i = 0; i < a.length; i++) {
    for (let k = 0; k < 3; k++) {
      if (a[i].start[k] !== b[i].start[k] || a[i].end[k] !== b[i].end[k]) {
        throw new Error(`clone part ${i} geometry differs at index ${k}`);
      }
    }
  }
});

Deno.test("clone: keeps names by default", () => {
  const root = namedNode("root");
  root.addChild(namedNode("child_a"), 1);

  const copy = root.clone();
  assertEqual(
    preOrderNames(copy),
    ["root", "child_a"],
    "default rename keeps every name",
  );
});
