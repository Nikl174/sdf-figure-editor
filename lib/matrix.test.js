/// <reference lib="deno.ns" />
import { mat3 } from "./matrix.js";

// Helper: generate a random mat3
function randomMat3() {
  const m = mat3.create();
  for (let i = 0; i < 9; i++) {
    m[i] = (Math.random() * 20) - 10; // range -10..10
  }
  return m;
}

// Reference implementation (naive, correct)
/**
 * @param {mat3} a
 * @param {mat3} b
 */
function multiplyReferenceMat3(a, b) {
  const out = mat3.create();
  for (let col = 0; col < 3; col++) {
    for (let row = 0; row < 3; row++) {
      let sum = 0;
      for (let k = 0; k < 3; k++) {
        // column-major indexing: index = row + col*3
        sum += a[row + k * 3] * b[k + col * 3];
      }
      out[row + col * 3] = sum;
    }
  }
  return out;
}

Deno.test("mat3.multiply 50 random tests", () => {
  for (let i = 0; i < 50; i++) {
    const a = randomMat3();
    const b = randomMat3();

    const out = mat3.create();
    mat3.multiply(out, a, b);

    const expected = multiplyReferenceMat3(a, b);

    for (let j = 0; j < 9; j++) {
      const diff = Math.abs(out[j] - expected[j]);
      if (diff > 1e-5) {
        throw new Error(
          `Random test failed at iteration ${i}, index ${j}: got ${
            out[j]
          }, expected ${expected[j]}`,
        );
      }
    }
  }
});

/** @brief Helper: compare with tolerance
 *
 * @param {mat3} a first array to compare
 * @param {mat3} b second array to compare
 */
function assertAlmostEqualsArray(a, b, eps = 1e-5) {
  for (let i = 0; i < a.length; i++) {
    const diff = Math.abs(a[i] - b[i]);
    if (diff > eps) {
      throw new Error(
        `Mismatch at index ${i}: got ${a[i]}, expected ${b[i]}`,
      );
    }
  }
}

const I = mat3.fromValues(
  1,
  0,
  0,
  0,
  1,
  0,
  0,
  0,
  1,
);

const Z = mat3.fromValues(
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
);

Deno.test("mat3.multiply: identity * A = A", () => {
  const A = mat3.fromValues(
    2,
    3,
    5,
    7,
    11,
    13,
    17,
    19,
    23,
  );

  const out = mat3.create();
  mat3.multiply(out, I, A);

  assertAlmostEqualsArray(out, A);
});

Deno.test("mat3.multiply: A * identity = A", () => {
  const A = mat3.fromValues(
    -4,
    2,
    9,
    1,
    0,
    3,
    8,
    7,
    -6,
  );

  const out = mat3.create();
  mat3.multiply(out, A, I);

  assertAlmostEqualsArray(out, A);
});

Deno.test("mat3.multiply: zero * A = zero", () => {
  const A = mat3.fromValues(
    3,
    1,
    4,
    1,
    5,
    9,
    2,
    6,
    5,
  );

  const out = mat3.create();
  mat3.multiply(out, Z, A);

  assertAlmostEqualsArray(out, Z);
});

Deno.test("mat3.multiply: A * zero = zero", () => {
  const A = mat3.fromValues(
    10,
    -3,
    2,
    4,
    8,
    1,
    7,
    0,
    -5,
  );

  const out = mat3.create();
  mat3.multiply(out, A, Z);

  assertAlmostEqualsArray(out, Z);
});

Deno.test("mat3.multiply: known matrix multiplication", () => {
  const A = mat3.fromValues(
    1,
    2,
    3,
    4,
    5,
    6,
    7,
    8,
    9,
  );

  const B = mat3.fromValues(
    9,
    8,
    7,
    6,
    5,
    4,
    3,
    2,
    1,
  );

  const expected = mat3.fromValues(
    30,
    24,
    18,
    84,
    69,
    54,
    138,
    114,
    90,
  );

  const out = mat3.create();
  mat3.multiply(out, B, A);

  assertAlmostEqualsArray(out, expected);
});

Deno.test("mat3.multiply: multiplication is not commutative", () => {
  const A = mat3.fromValues(
    1,
    2,
    3,
    0,
    1,
    4,
    5,
    6,
    0,
  );

  const B = mat3.fromValues(
    -2,
    1,
    0,
    3,
    0,
    1,
    4,
    -1,
    2,
  );

  const AB = mat3.create();
  const BA = mat3.create();

  mat3.multiply(AB, A, B);
  mat3.multiply(BA, B, A);

  let same = true;
  for (let i = 0; i < 9; i++) {
    if (Math.abs(AB[i] - BA[i]) > 1e-5) {
      same = false;
      break;
    }
  }

  if (same) {
    throw new Error("A*B unexpectedly equals B*A");
  }
});

Deno.test("mat3.multiply: supports in-place multiplication (out === a)", () => {
  const A = mat3.fromValues(
    2,
    1,
    0,
    1,
    3,
    2,
    4,
    0,
    1,
  );

  const B = mat3.fromValues(
    1,
    2,
    3,
    0,
    1,
    4,
    5,
    6,
    0,
  );

  const expected = mat3.create();
  mat3.multiply(expected, A, B);

  const out = A; // in-place
  mat3.multiply(out, out, B);

  assertAlmostEqualsArray(out, expected);
});

Deno.test("mat3.multiply: supports in-place multiplication (out === b)", () => {
  const A = mat3.fromValues(
    3,
    1,
    4,
    1,
    5,
    9,
    2,
    6,
    5,
  );

  const B = mat3.fromValues(
    8,
    7,
    6,
    5,
    4,
    3,
    2,
    1,
    0,
  );

  const expected = mat3.create();
  mat3.multiply(expected, A, B);

  const out = B; // in-place
  mat3.multiply(out, A, out);

  assertAlmostEqualsArray(out, expected);
});
