import { rotatedPos, sphericalToCartesianCoordinates } from "./utils.js";
import { vec3 } from "./matrix.js";

/**
 * @import { AnimVars } from "../components/SDFCanvas.js"
 * @import { SDFCanvas } from "../components/SDFCanvas.js"
 */

// horizontal angle
const CAM_THETA = Math.PI / 2;
// vertical angle (avoid 0 or π)
const CAM_PHI = Math.PI / 2;
// radius from camera to [0,0,0]
const CAM_RADIUS = 12;

/**
 * @brief Spherical-orbit camera controller for the SDFCanvas viewer.
 *
 * Owns the camera state (radius/theta/phi) and the pointer interaction
 * (pointer-lock drag to rotate, wheel to zoom). `attach(canvas)` registers
 * the animation callback and all event listeners on the given canvas.
 */
export class CameraController {
  /** Rotation increment in radians applied per animation frame while rotating. */
  static CAM_ROT_INC_RAD = -0.040;

  constructor() {
    /** Radius from camera to [0,0,0]. */
    this.radius = CAM_RADIUS;
    /** Horizontal angle. */
    this.theta = CAM_THETA;
    /** Vertical angle (avoid 0 or π). */
    this.phi = CAM_PHI;
    /** True while the pointer is locked (dragging rotates the view). */
    this.dragging = false;
    /** True while the camera should auto-rotate every frame. */
    this.rotating = false;
  }

  /**
   * Animation callback: position the camera on the orbit sphere described by
   * radius/theta/phi. Called by the canvas animation loop each frame.
   * @param {AnimVars} animVars the mutable animation state of the canvas
   */
  animate(animVars) {
    animVars.camPos = sphericalToCartesianCoordinates({
      radius: this.radius,
      phi: this.phi,
      theta: this.theta,
    });

    // switch y and z axis because of rotated coordinate system
    animVars.camPos = vec3.fromValues(
      animVars.camPos[0],
      animVars.camPos[2],
      animVars.camPos[1],
    );

    if (this.rotating && !this.dragging) {
      animVars.camPos = rotatedPos(this.radius, this.phi, animVars.camPos[1]);
      this.phi += CameraController.CAM_ROT_INC_RAD;
    }
  }

  /**
   * @brief Register `animate` as the canvas animation callback and wire the
   * pointer interaction (pointer-lock drag to rotate, wheel to zoom).
   * @param {SDFCanvas} canvas the sdf-canvas element to control
   */
  attach(canvas) {
    canvas.animateCallback = this.animate.bind(this);

    // Mouse interaction callbacks TODO
    canvas.canvas.addEventListener("mousedown", (e) => {
      if (e.button === 0 && e.buttons > 0) {
        canvas.requestPointerLock();
      }
    });
    document.addEventListener("pointerlockchange", () => {
      this.dragging = document.pointerLockElement === canvas;
    });

    document.addEventListener("mouseup", (e) => {
      if (e.button === 0 && this.dragging) {
        document.exitPointerLock();
      }
    });

    canvas.canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.radius += e.deltaY * 0.01;
      this.radius = Math.max(1, Math.min(20, this.radius));
      canvas.updateSceneRender();
    }, { passive: false });

    document.addEventListener("wheel", (e) => {
      if (!this.dragging) return;

      e.preventDefault();
      this.radius += e.deltaY * 0.01;
      this.radius = Math.max(1, Math.min(20, this.radius));
      canvas.updateSceneRender();
    }, { passive: false });

    document.addEventListener("mousemove", (e) => {
      if (!this.dragging) return;

      this.theta += -e.movementY * 0.01;
      this.phi += e.movementX * 0.01; // Clamp phi to avoid flipping
      canvas.updateSceneRender();
    });
  }
}
