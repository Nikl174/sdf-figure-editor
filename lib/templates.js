import { SDF_PRIMITIVES } from "./figure.js";
import { FigureNode } from "./figureGraph.js";
import { vec3 } from "./matrix.js";

/**
 * @brief Construct the example human figure using FigureNode structure.
 *
 * Data-driven: the body parts and their parent/attachment edges are declared
 * as plain tables below; the node creation and hierarchy wiring are the only
 * logic. The part order and the edge order are preserved verbatim, so the
 * resulting tree (and therefore its `transformToList` output) is identical to
 * the previous hand-written builder.
 * @return {FigureNode} the constructed human figure
 */
export function createHumanoid() {
  const skin = vec3.fromValues(1.0, 0.75, 0.6);
  const shirt = vec3.fromValues(0.2, 0.2, 0.25);
  const pants = vec3.fromValues(0.1, 0.1, 0.5);

  /**
   * Body part definitions.
   * @type {Array<{
   *   name: string,
   *   vector: {radius: number, phi: number, theta: number},
   *   param: object,
   * }>}
   */
  const parts = [
    {
      name: "body",
      vector: { radius: 1.2, phi: 0, theta: 0 },
      param: {
        sdf: SDF_PRIMITIVES.SDF_CAPSULE,
        smooth_min: 0.05,
        color: shirt,
        extra_param: [0.29, 0.0, 0.0],
      },
    },
    {
      name: "pelvis",
      vector: { radius: 0.2, phi: 0, theta: 0 },
      param: {
        sdf: SDF_PRIMITIVES.SDF_CAPSULE,
        smooth_min: 0.05,
        color: pants,
        extra_param: [0.3, 0.0, 0.0],
      },
    },
    {
      name: "head",
      vector: { radius: 0.35, phi: 0, theta: 0 },
      param: {
        sdf: SDF_PRIMITIVES.SDF_SPHERE,
        smooth_min: 0.03,
        color: skin,
        extra_param: [0.37, 0.0, 0.0],
      },
    },
    {
      name: "upperArm_right",
      vector: { radius: 0.8, phi: 0, theta: Math.PI / 2 },
      param: {
        sdf: SDF_PRIMITIVES.SDF_CAPSULE,
        smooth_min: 0.05,
        color: shirt,
        extra_param: [0.23, 0.0, 0.0],
      },
    },
    {
      name: "upperArm_left",
      vector: { radius: 0.8, phi: 0, theta: -Math.PI / 2 },
      param: {
        sdf: SDF_PRIMITIVES.SDF_CAPSULE,
        smooth_min: 0.05,
        color: shirt,
        extra_param: [0.23, 0.0, 0.0],
      },
    },
    {
      name: "lowerArm_right",
      vector: { radius: 1.0, phi: 0, theta: 0 },
      param: {
        sdf: SDF_PRIMITIVES.SDF_CAPSULE,
        smooth_min: 0.05,
        color: skin,
        extra_param: [0.20, 0.0, 0.0],
      },
    },
    {
      name: "lowerArm_left",
      vector: { radius: 1.0, phi: 0, theta: 0 },
      param: {
        sdf: SDF_PRIMITIVES.SDF_CAPSULE,
        smooth_min: 0.05,
        color: skin,
        extra_param: [0.20, 0.0, 0.0],
      },
    },
    {
      name: "upperLeg_right",
      vector: { radius: 1.0, phi: 0, theta: Math.PI / 8 },
      param: {
        sdf: SDF_PRIMITIVES.SDF_CAPSULE,
        smooth_min: 0.05,
        color: pants,
        extra_param: [0.28, 0.0, 0.0],
      },
    },
    {
      name: "upperLeg_left",
      vector: { radius: 1.0, phi: 0, theta: -Math.PI / 8 },
      param: {
        sdf: SDF_PRIMITIVES.SDF_CAPSULE,
        smooth_min: 0.05,
        color: pants,
        extra_param: [0.28, 0.0, 0.0],
      },
    },
    {
      name: "lowerLeg_right",
      vector: { radius: 1.2, phi: 0, theta: 0 },
      param: {
        sdf: SDF_PRIMITIVES.SDF_CAPSULE,
        smooth_min: 0.05,
        color: pants,
        extra_param: [0.25, 0.0, 0.0],
      },
    },
    {
      name: "lowerLeg_left",
      vector: { radius: 1.2, phi: 0, theta: 0 },
      param: {
        sdf: SDF_PRIMITIVES.SDF_CAPSULE,
        smooth_min: 0.05,
        color: pants,
        extra_param: [0.25, 0.0, 0.0],
      },
    },
  ];

  /**
   * Hierarchy edges: `parent` gains `child` as a child with the given
   * attachment ratio. Order matters for the order of `node.childs`.
   * @type {Array<{parent: string, child: string, attachment: number}>}
   */
  const edges = [
    { parent: "body", child: "head", attachment: 1.5 },
    { parent: "body", child: "pelvis", attachment: 0 },
    { parent: "body", child: "upperArm_left", attachment: 1 },
    { parent: "body", child: "upperArm_right", attachment: 1 },
    { parent: "pelvis", child: "upperLeg_left", attachment: 1 },
    { parent: "pelvis", child: "upperLeg_right", attachment: 1 },
    { parent: "upperLeg_left", child: "lowerLeg_left", attachment: 1 },
    { parent: "upperLeg_right", child: "lowerLeg_right", attachment: 1 },
    { parent: "upperArm_left", child: "lowerArm_left", attachment: 1 },
    { parent: "upperArm_right", child: "lowerArm_right", attachment: 1 },
  ];

  /** @type {Map<string, FigureNode>} */
  const nodes = new Map();
  for (const part of parts) {
    nodes.set(part.name, FigureNode.create(part.name, part.vector, part.param));
  }

  for (const edge of edges) {
    const parent = nodes.get(edge.parent);
    const child = nodes.get(edge.child);
    if (parent && child) {
      parent.addChild(child, edge.attachment);
    }
  }

  return /** @type {FigureNode} */ (nodes.get("body"));
}
