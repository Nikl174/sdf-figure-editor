/// <reference lib="deno.ns" />
import { Serializable } from "./Serializable.js";
import { computeRenderSize } from "./utils.js";

class Person extends Serializable {
  /**
   * @override
   */
  static schema = {
    name: "string",
    age: "number",
    childs: [Person],
  };

  constructor() {
    super();
    this.name = "";
    this.age = 0;
    /** @type {Person[]} */
    this.childs = [];
  }
}

Deno.test("Serializable: empty array deserializes to [] and supports push", () => {
  const obj = { name: "Eve", age: 42, childs: [] };
  const person = Person.fromJSON(obj);

  if (!Array.isArray(person.childs)) {
    throw new Error("expected childs to be an array, got " + person.childs);
  }
  if (person.childs.length !== 0) {
    throw new Error("expected childs to be empty, got " + person.childs.length);
  }
  // The previous quirk deserialized empty arrays to `null`, breaking addChild.
  const pushed = person.childs.push({ name: "Alice", age: 30, childs: [] });
  if (pushed !== 1) {
    throw new Error("push after deserialization failed, length " + pushed);
  }
});

Deno.test("Serializable: basic object deserialization does not throw", () => {
  const obj = { name: "Eve", age: 42, childs: [] };

  // If this throws, the test fails automatically.
  Person.fromJSON(obj);
});

Deno.test("Serializable: nested objects do not throw", () => {
  const obj = {
    name: "Eve",
    age: 42,
    childs: [
      { name: "Alice", age: 30, childs: [] },
      { name: "Bob", age: 25, childs: [] },
    ],
  };

  Person.fromJSON(obj);
});

Deno.test("Serializable: throws on wrong type", () => {
  const obj = { name: "Eve", age: "not-a-number", childs: [] };

  let threw = false;
  try {
    Person.fromJSON(obj);
  } catch (_) {
    threw = true;
  }
  if (!threw) throw new Error("Expected fromJSON to throw on wrong type");
});

Deno.test("Serializable: throws on missing required field", () => {
  const obj = { age: 42, childs: [] };

  let threw = false;
  try {
    Person.fromJSON(obj);
  } catch (_) {
    threw = true;
  }
  if (!threw) throw new Error("Expected fromJSON to throw on missing field");
});

Deno.test("Serializable: throws on array type mismatch", () => {
  const obj = {
    name: "Eve",
    age: 42,
    childs: ["not-an-object"],
  };

  let threw = false;
  try {
    Person.fromJSON(obj);
  } catch (_) {
    threw = true;
  }
  if (!threw) {
    throw new Error("Expected fromJSON to throw on invalid array element");
  }
});

Deno.test("Serializable: extra fields allowed (if your implementation ignores them)", () => {
  const obj = {
    name: "Eve",
    age: 42,
    childs: [],
    extra: "unexpected",
  };

  // If your implementation rejects extra fields, wrap this in a try/catch like above.
  Person.fromJSON(obj);
});

/**
 * @param {number} actual
 * @param {number} expected
 * @param {string} label
 * @param {number} [epsilon]
 */
function assertClose(actual, expected, label, epsilon = 1e-4) {
  if (Math.abs(actual - expected) > epsilon) {
    throw new Error(`${label}: expected ${expected}, got ${actual}`);
  }
}

/**
 * @param {*} actual
 * @param {*} expected
 * @param {string} label
 */
function assertEqual(actual, expected, label) {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${expected}, got ${actual}`);
  }
}

Deno.test("computeRenderSize keeps the viewport aspect ratio", () => {
  const size = computeRenderSize(800, 600, 2, 2);
  assertEqual(size.width, 1600, "width");
  assertEqual(size.height, 1200, "height");
  assertClose(size.width / size.height, 800 / 600, "aspect ratio");
});

Deno.test("computeRenderSize caps the device pixel ratio", () => {
  const size = computeRenderSize(500, 250, 3, 2);
  assertEqual(size.scale, 2, "scale");
  assertEqual(size.width, 1000, "width");
  assertEqual(size.height, 500, "height");
});

Deno.test("computeRenderSize applies render scale without changing aspect", () => {
  const size = computeRenderSize(800, 600, 2, 2, 0.5);
  assertEqual(size.width, 800, "width");
  assertEqual(size.height, 600, "height");
  assertClose(size.scale, 1, "scale");
  assertClose(size.width / size.height, 800 / 600, "aspect ratio");
});

Deno.test("computeRenderSize never returns an empty buffer", () => {
  const size = computeRenderSize(0.2, 0.1, 1, 2);
  assertEqual(size.width, 1, "width");
  assertEqual(size.height, 1, "height");

  const invalid = computeRenderSize(Number.NaN, -10, Number.NaN, Number.NaN);
  assertEqual(invalid.width, 1, "invalid width");
  assertEqual(invalid.height, 1, "invalid height");
  assertEqual(invalid.scale, 1, "invalid scale");
});

Deno.test("computeRenderSize follows the CSS size when the ratio is 1", () => {
  const size = computeRenderSize(1024, 768, 1, 2);
  assertEqual(size.width, 1024, "width");
  assertEqual(size.height, 768, "height");
});
