// Ridgeline Courier — the aeroplane.
// One job: build the low-poly prop plane the player flies, and spin its
// propeller. The airframe is cream with a red cheatline and a dark canopy,
// built from flat-shaded boxes, prisms and cones so it reads as built, not drawn.

import { createMesh, pushBox, pushTri, pushQuad, pushSphere, finalize, mergeGeometries } from './geometry.js';

const CREAM = [0.94, 0.88, 0.74];
const RED = [0.78, 0.16, 0.12];
const DARK = [0.16, 0.2, 0.26];
const GLASS = [0.12, 0.2, 0.3];
const GREY = [0.55, 0.58, 0.62];

// The airframe, nose toward -Z, wings along X, up +Y. About 7 m long.
export function buildPlaneGeometry() {
  const parts = [];
  const body = createMesh();
  // Fuselage: a tapered box (wide at the cabin, narrow at the tail).
  // Built from quads so the taper shows: cabin section, nose, tail cone.
  // Main cabin block.
  pushBox(body, 0, 0, 0.4, 1.5, 1.5, 4.4, CREAM);
  // Red cheatline stripe along both flanks (thin boxes on the sides).
  pushBox(body, 0.76, 0.1, 0.4, 0.06, 0.35, 4.4, RED);
  pushBox(body, -0.76, 0.1, 0.4, 0.06, 0.35, 4.4, RED);
  // Nose: tapering to the spinner.
  pushQuad(body, [[-0.75, -0.75, -1.8], [0.75, -0.75, -1.8], [0.75, 0.75, -1.8], [-0.75, 0.75, -1.8]], [0, 0, -1], CREAM);
  pushQuad(body, [[-0.75, 0.75, -1.8], [0.75, 0.75, -1.8], [0.55, 0.55, -3.4], [-0.55, 0.55, -3.4]], [0, 0.7, -0.7], CREAM);
  pushQuad(body, [[-0.75, -0.75, -1.8], [-0.55, -0.55, -3.4], [0.55, -0.55, -3.4], [0.75, -0.75, -1.8]], [0, -0.7, -0.7], CREAM);
  pushQuad(body, [[-0.75, -0.75, -1.8], [-0.75, 0.75, -1.8], [-0.55, 0.55, -3.4], [-0.55, -0.55, -3.4]], [-0.7, 0, -0.7], CREAM);
  pushQuad(body, [[0.75, 0.75, -1.8], [0.75, -0.75, -1.8], [0.55, -0.55, -3.4], [0.55, 0.55, -3.4]], [0.7, 0, -0.7], CREAM);
  // Tail cone.
  pushQuad(body, [[-0.75, 0.75, 2.6], [0.75, 0.75, 2.6], [0.3, 0.3, 4.6], [-0.3, 0.3, 4.6]], [0, 0.7, 0.7], CREAM);
  pushQuad(body, [[-0.75, -0.75, 2.6], [-0.3, -0.3, 4.6], [0.3, -0.3, 4.6], [0.75, -0.75, 2.6]], [0, -0.7, 0.7], CREAM);
  pushQuad(body, [[-0.75, -0.75, 2.6], [-0.75, 0.75, 2.6], [-0.3, 0.3, 4.6], [-0.3, -0.3, 4.6]], [-0.7, 0, 0.7], CREAM);
  pushQuad(body, [[0.75, 0.75, 2.6], [0.75, -0.75, 2.6], [0.3, -0.3, 4.6], [0.3, 0.3, 4.6]], [0.7, 0, 0.7], CREAM);
  // Canopy: dark glass hump over the cabin.
  pushBox(body, 0, 0.95, -0.3, 1.0, 0.55, 1.9, GLASS);
  pushTri(body, [-0.5, 1.22, -1.25], [0.5, 1.22, -1.25], [0, 0.72, -1.25], GLASS);
  // Main wing: low wing, slight taper, red tips.
  pushBox(body, 0, -0.35, 0.2, 10.4, 0.22, 1.7, CREAM);
  pushBox(body, 5.05, -0.35, 0.2, 0.5, 0.24, 1.7, RED);
  pushBox(body, -5.05, -0.35, 0.2, 0.5, 0.24, 1.7, RED);
  // Horizontal stabiliser.
  pushBox(body, 0, 0.25, 4.1, 3.6, 0.16, 1.1, CREAM);
  // Vertical fin, red.
  pushTri(body, [-0.08, 0.6, 3.6], [0.08, 0.6, 3.6], [0, 2.1, 4.5], RED);
  pushTri(body, [0.08, 0.6, 3.6], [-0.08, 0.6, 3.6], [0, 2.1, 4.5], RED);
  pushTri(body, [-0.08, 0.6, 4.6], [0.08, 0.6, 4.6], [0, 2.1, 4.5], RED);
  pushTri(body, [0.08, 0.6, 4.6], [-0.08, 0.6, 4.6], [0, 2.1, 4.5], RED);
  // Fixed landing gear: two wheels + struts.
  pushBox(body, 0.7, -1.15, -0.6, 0.12, 0.8, 0.12, DARK);
  pushBox(body, -0.7, -1.15, -0.6, 0.12, 0.8, 0.12, DARK);
  pushBox(body, 0.7, -1.55, -0.6, 0.5, 0.5, 0.3, DARK);
  pushBox(body, -0.7, -1.55, -0.6, 0.5, 0.5, 0.3, DARK);
  parts.push(finalize(body));

  // Nose cap: a red dome where the propeller hub sits.
  const nose = createMesh();
  pushSphere(nose, 0, 0, -3.45, 0.36, 0.36, 0.36, 8, 5, RED, [0.5, 0.1, 0.08]);
  parts.push(finalize(nose));
  return parts;
}

// Propeller: two dark blades + hub, spinning around the -Z axis (the nose).
// Built in the XY plane at z = -3.55 so the renderer only has to rotate it.
export function buildPropGeometry() {
  const mesh = createMesh();
  // Hub.
  pushSphere(mesh, 0, 0, 0, 0.26, 0.26, 0.26, 8, 5, GREY, DARK);
  // Two blades: a prop about 2 m across, as on a real light aeroplane.
  for (const sign of [1, -1]) {
    pushBox(mesh, 0, sign * 0.62, 0, 0.26, 1.1, 0.08, DARK);
    pushBox(mesh, 0, sign * 1.08, 0, 0.2, 0.34, 0.06, [0.9, 0.85, 0.6]);
  }
  return finalize(mesh);
}

// Navigation lights: left red, right green, tail white. Drawn emissive.
export function buildNavLightsGeometry() {
  const mesh = createMesh();
  pushSphere(mesh, -5.3, -0.35, 0.2, 0.18, 0.18, 0.18, 6, 4, [1, 0.1, 0.1], [1, 0.1, 0.1]);
  pushSphere(mesh, 5.3, -0.35, 0.2, 0.18, 0.18, 0.18, 6, 4, [0.1, 1, 0.25], [0.1, 1, 0.25]);
  pushSphere(mesh, 0, 0.35, 4.65, 0.15, 0.15, 0.15, 6, 4, [1, 1, 1], [1, 1, 1]);
  return finalize(mesh);
}

export function mergePlaneParts(parts) {
  return mergeGeometries(parts);
}
