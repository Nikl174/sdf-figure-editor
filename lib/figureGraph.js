import { mat3, vec3 } from "./matrix.js";
import { Serializable } from "./Serializable.js";
import {
  calcSphericalBaseMatrix,
  mat3Rotation,
  sphericalToCartesianCoordinates,
  sphericalToVec3,
  vec3ToSpherical,
} from "./utils.js";

/**
 * @import { SphereCoordinates } from "./utils.js"
 */

/**
 * List later converted to the format needed for the shader
 * @typedef {{start: vec3, end: vec3, param: *}[]} FigureList
 */

// const ATTACHMENT_MIN = 0;
// const ATTACHMENT_MAX = 1;

// ------------------
// Node names
// ------------------

/**
 * @brief Collect the names of every node reachable from `root`.
 * Node names are used as the selection id in the tree and node editor, so
 * they must be unique within the whole tree (this helper backs the
 * uniqueness guarantee of {@link resolveUniqueName}).
 * @param {FigureNode|*} root the root of the figure tree
 * @return {string[]} all node names (pre-order traversal)
 */
export function collectNodeNames(root) {
  /** @type {string[]} */
  const names = [];
  if (!root) return names;
  /** @param {FigureNode|*} node */
  const visit = (node) => {
    if (node.name != null) names.push(node.name);
    const childs = node.childs;
    if (Array.isArray(childs)) {
      for (const child of childs) visit(child);
    }
  };
  visit(root);
  return names;
}

/**
 * @brief Return `preferred` when it is free in the tree, otherwise append a
 * numeric suffix increasing until a free name is found.
 * Names of `exclude` (typically the node being renamed) do not block the
 * preferred name, so a node keeps its own name.
 * @param {FigureNode|*} root the root of the figure tree
 * @param {string} preferred the desired name (trimmed; empty falls back to
 *   "node")
 * @param {*} [exclude] node whose current name may be kept
 * @return {string} a name not used by any other node in the tree
 */
export function resolveUniqueName(root, preferred, exclude = null) {
  const base = String(preferred ?? "").trim() || "node";
  /** @type {Set<string>} */
  const used = new Set();
  /** @param {FigureNode|*} node */
  const visit = (node) => {
    if (node !== exclude && node != null && typeof node.name === "string") {
      used.add(node.name);
    }
    if (node != null && Array.isArray(node.childs)) {
      for (const child of node.childs) visit(child);
    }
  };
  if (root) visit(root);
  if (!used.has(base)) return base;
  let suffix = 2;
  while (used.has(`${base}_${suffix}`)) suffix++;
  return `${base}_${suffix}`;
}

// ------------------
// Class
// ------------------
export class FigureNode extends Serializable {
  /**
   * @override
   */
  static schema = {
    name: "string",
    vector: "object",
    param: "object",
    attachment: "number",
    childs: [FigureNode],
  };
  static INITIAL_ATTACHMENT = 1;
  /** @type {vec3}*/
  #end_point;
  /** @type {vec3}*/
  #start_point;
  /** @type {mat3}*/
  #sphere_vec_base;
  /** @type {vec3} */
  #vector;

  toJSON() {
    return {
      name: this.name,
      vector: this.vector,
      param: this.param,
      attachment: this.attachment,
      childs: this.childs,
    };
  }

  // TODO
  constructor() {
    super();
    this.#start_point = vec3.create();
    this.#end_point = vec3.create();
    this.#sphere_vec_base = mat3.create();
    this.#vector = vec3.create();
    // TODO ??
    const d = new Date();
    this.name = "node" + d.getDate();

    /** @type {FigureNode[]}*/
    this.childs = [];
    /** @type {SphereCoordinates}*/
    this.vector = { radius: 0, phi: 0, theta: 0 };

    /** @type {*}*/
    this.param = {};
    /** @type {Number}*/
    this.attachment = FigureNode.INITIAL_ATTACHMENT;
  }

  /**
   * @param {string} name identifier for this node
   * @param {SphereCoordinates} position_vector direction and length of the new part as spherical coordinates
   * TODO: type needed?
   * @param {*} param additional parameter for the current nodes SDF
   * @return {FigureNode} the newly created figure node
   */
  static create = function (name, position_vector, param) {
    const fn = new FigureNode();
    fn.vector = position_vector;
    fn.name = name;
    fn.param = param;
    fn.attachment = FigureNode.INITIAL_ATTACHMENT;
    return fn;
  };

  /**
   * @param {FigureNode} node child node to add
   * @param {number|null} attachment attachment ratio along the current node to place the child one, values clamped between 0 and 1
   */
  addChild(node, attachment) {
    if (attachment !== null) {
      node.attachment = attachment; // = clamp(attachment, ATTACHMENT_MIN, ATTACHMENT_MAX);
    }
    this.childs.push(node);
  }

  /**
   * @param {SphereCoordinates} new_vec new vector for part in spherical coordinates
   */
  set vector(new_vec) {
    this.#vector = sphericalToVec3(new_vec);
    // TODO vielleicht gleich transponiert aufschreiben + auslagern + dokumentieren
    this.#sphere_vec_base = calcSphericalBaseMatrix(new_vec);
  }
  /**
   * @return {SphereCoordinates} the current vector used this part
   */
  get vector() {
    return vec3ToSpherical(this.#vector);
  }

  /**
   * @brief Applies transformation recursively constructing the figure 'scene' structure and converting it to the list of points and parameters
   *
   * Pure: does not mutate any node state, the recursion writes into one shared
   * output array (pre-order: current node first, then the child subtrees).
   *
   * @param {vec3} start_point vector point to start the transformation from
   * @param {mat3} vector_base TODO implement static basic one
   * @return {FigureList} the list representation of the transformed node structure
   * TODO REFACTOR especially the spherical and normal vector conversion
   */
  transformToList(start_point, vector_base) {
    /** @type {FigureList} */
    const list = [];
    this._collect(this, start_point, vector_base, list);
    return list;
  }

  /**
   * @brief Recursive collector used by {@link FigureNode#transformToList}.
   * Appends one `{start, end, param}` entry for `node` (pre-order) and then
   * recurses into its children.
   * @param {FigureNode} node the node to collect
   * @param {vec3} start_point world-space start point of this node
   * @param {mat3} vector_base world-space basis of this node
   * @param {FigureList} out the shared list being filled
   */
  _collect(node, start_point, vector_base, out) {
    const conv_trans_vec = sphericalToCartesianCoordinates(node.vector);
    vec3.transformMat3(
      conv_trans_vec,
      conv_trans_vec,
      vector_base,
    );

    const end_point = vec3.create();
    vec3.add(
      end_point,
      start_point,
      conv_trans_vec,
    );

    // calculate new base by applying base base TODO
    const new_sphere_vec_base = mat3.create();
    mat3.multiply(
      new_sphere_vec_base,
      vector_base,
      node.#sphere_vec_base,
    );

    // ---- Recursion ----
    // create list of points for the shader
    out.push({
      start: start_point,
      end: end_point,
      param: node.param,
    });

    if (node.childs != null) {
      //
      // recursively apply transformation to childs
      for (const child of node.childs) {
        const att = child.attachment;
        const new_start_vec = vec3.create();
        const tmp_vec = vec3.create();
        const tmp_new_sphere_base = mat3.create();
        // actually copy the object or else end point is always referenced to the first one
        vec3.copy(new_start_vec, end_point);
        vec3.copy(tmp_vec, conv_trans_vec);
        mat3.copy(tmp_new_sphere_base, new_sphere_vec_base);

        // recalculate the base vector used to calculate the next tree
        // when attachment points is shifted in child
        if (att != FigureNode.INITIAL_ATTACHMENT) {
          vec3.scale(tmp_vec, conv_trans_vec, att);
          // rotate base if attachment below half
          if (att < 0.5) {
            const rot_z = mat3Rotation("z", Math.PI);
            const rot_mat = mat3.create();
            mat3.multiply(rot_mat, rot_mat, rot_z);
            // flip coordinate system -> make it right-handed after rotation
            // deno-fmt-ignore
            const flip_z = mat3.fromValues(
                  1, 0, 0,
                  0, 1, 0,
                  0, 0,-1,
                );
            mat3.multiply(tmp_new_sphere_base, flip_z, tmp_new_sphere_base);
            mat3.multiply(tmp_new_sphere_base, rot_mat, tmp_new_sphere_base);
          }
          // calculate the new spherical base vector for the next coordinate system of the childs
          vec3.add(
            new_start_vec,
            start_point,
            tmp_vec,
          );
        }

        // calculate recursively and add to list
        child._collect(child, new_start_vec, tmp_new_sphere_base, out);
      }
    }
    // ---------------------
  }

  /**
   * @brief constructs a list representation of THE CURRENT and child nodes
   * WARNING: does not transform and calculate start and end points
   * @return {FigureList} the list representation the node structure
   */
  getList() {
    let list = [{
      start: this.#start_point,
      end: this.#end_point,
      param: this.param,
    }];
    for (const child of this.childs) {
      list = list.concat(child.getList());
    }
    return list;
  }

  /**
   * @brief Find a child by its defining name
   * @param {string} name name of the child to find
   * @return {FigureNode|null} the found node or null if not existing
   */
  findNodeByName(name) {
    if (this.name === name) return this;
    if (this.childs) {
      for (const child of this.childs) {
        const found = child.findNodeByName(name);
        if (found) return found;
      }
    }
    return null;
  }

  // ------------------
  // Aggregate traversal (no generators / iterators)
  // ------------------

  /**
   * @brief Pre-order aggregate traversal: visit this node, then every child
   * subtree, threading one accumulator through `fn`. Pure with respect to the
   * tree (only `fn` may mutate state); safe for parsed figures whose childs
   * arrays may be missing.
   * @template T
   * @param {(acc: T, node: FigureNode) => T} fn reducer called once per node
   * @param {T} initial accumulator start value
   * @returns {T} the final accumulator
   */
  fold(fn, initial) {
    let acc = fn(initial, this);
    for (const child of this.childs ?? []) {
      acc = child.fold(fn, acc);
    }
    return acc;
  }

  /**
   * @brief Pre-order rebuild of this subtree. `fn` receives the original node
   * and returns a detached copy WITHOUT children; `map` then re-links the
   * mapped children onto the copy, preserving the tree shape.
   * Pure with respect to the source tree: the original nodes are left intact.
   * @param {(node: FigureNode) => FigureNode} fn node copier
   * @returns {FigureNode} a new subtree in the same shape
   */
  map(fn) {
    const copy = fn(this);
    copy.childs = (this.childs ?? []).map((child) => child.map(fn));
    return copy;
  }

  /**
   * @brief Return `base` when it is free in this subtree, otherwise append an
   * increasing numeric suffix (`base_2`, `base_3`, …) until a free name is
   * found. Suffix style matches {@link resolveUniqueName}.
   * @param {string} base the preferred name (trimmed; empty falls back to "node")
   * @returns {string} a name not used by any node in this subtree
   */
  uniqueName(base) {
    const taken = this.fold((set, node) => set.add(node.name), new Set());
    const candidate = String(base ?? "").trim() || "node";
    if (!taken.has(candidate)) return candidate;
    let suffix = 2;
    while (taken.has(`${candidate}_${suffix}`)) suffix++;
    return `${candidate}_${suffix}`;
  }

  /**
   * @brief Find the parent of the node named `name`.
   * @param {string} name name of the target node
   * @returns {FigureNode|null} the parent node, or `null` when the node does
   *   not exist or is this root itself
   */
  findParent(name) {
    for (const child of this.childs ?? []) {
      if (child.name === name) return this;
      const found = child.findParent(name);
      if (found) return found;
    }
    return null;
  }

  /**
   * @brief Remove the subtree rooted at `name` from the tree and return the
   * detached root node, or `null` when no such node exists.
   * A node cannot remove itself from its own tree; the root is only removed
   * by the host that owns it.
   * @param {string} name name of the subtree root to remove
   * @returns {FigureNode|null} the removed subtree root, or `null`
   */
  removeChild(name) {
    /** @type {FigureNode[]} */
    const childs = this.childs ?? [];
    const index = childs.findIndex((child) => child.name === name);
    if (index !== -1) {
      const removed = childs[index];
      childs.splice(index, 1);
      return removed;
    }
    for (const child of childs) {
      const removed = child.removeChild(name);
      if (removed) return removed;
    }
    return null;
  }

  /**
   * @brief Deep-copy this subtree. `rename` is applied to every copied node
   * and receives the ORIGINAL node, so callers can derive new names from both
   * the original name and its position/vector. The param object is cloned and
   * the child links rebuilt, so mutating the clone does not affect this tree.
   * Implemented with one `map` pass.
   * @param {(node: FigureNode) => string} [rename] naming callback
   * @returns {FigureNode} a detached copy of this subtree
   */
  clone(rename = (node) => node.name) {
    return this.map((node) => {
      const copy = new FigureNode();
      copy.name = rename(node);
      copy.vector = node.vector;
      copy.param = JSON.parse(JSON.stringify(node.param));
      copy.attachment = node.attachment;
      return copy;
    });
  }
}
