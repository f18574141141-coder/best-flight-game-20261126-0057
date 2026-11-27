// Ridgeline Courier — the ring course.
// One job: where the ten glowing rings sit, what they look like, and when the
// plane has flown through one. Rings hang in the air over the valley, the
// lake and the mountain pass, and lead the pilot back for a runway landing.

import { MISSION } from './config.js';
import { heightAt } from './terrain.js';
import { createMesh, pushTorus, finalize } from './geometry.js';

export const RING_COLOR_NEXT = [1.0, 0.55, 0.1]; // amber: the one to fly through
export const RING_COLOR_DONE = [0.25, 0.75, 0.35]; // green: already flown
export const RING_COLOR_LATER = [0.2, 0.65, 0.95]; // blue: coming up

// World positions: y is ground height + the ring's height above ground.
export function buildCourse() {
  return MISSION.rings.map((r, i) => ({
    index: i,
    x: r.x,
    z: r.z,
    y: heightAt(r.x, r.z) + r.alt,
    radius: MISSION.ringRadius,
    passed: false,
  }));
}

// One shared torus mesh; every ring draws it with its own matrix + colour.
export function buildRingGeometry() {
  const mesh = createMesh();
  pushTorus(mesh, MISSION.ringRadius, 1.1, 28, 8, [1, 1, 1]);
  return finalize(mesh);
}

// Has the plane crossed this ring's plane inside its opening?
// The ring faces the flight direction, so check the signed distance along
// the ring's axis (its normal) and the radial distance from its centre.
export function ringCrossed(ring, prevPos, pos, normal) {
  const dx = pos.x - ring.x;
  const dy = pos.y - ring.y;
  const dz = pos.z - ring.z;
  const alongNow = dx * normal.x + dy * normal.y + dz * normal.z;
  const pdx = prevPos.x - ring.x;
  const pdy = prevPos.y - ring.y;
  const pdz = prevPos.z - ring.z;
  const alongPrev = pdx * normal.x + pdy * normal.y + pdz * normal.z;
  if (alongPrev > 0 === alongNow > 0) return false; // no plane crossing
  const radial = Math.hypot(dx, dy, dz);
  const radialNow = Math.sqrt(Math.max(0, radial * radial - alongNow * alongNow));
  return radialNow < MISSION.ringPassRadius;
}

// Compass bearing from the plane to a ring, in degrees (0 = north).
export function bearingTo(from, target) {
  const dx = target.x - from.x;
  const dz = target.z - from.z;
  return (Math.atan2(dx, -dz) * 180) / Math.PI;
}
