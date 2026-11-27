// Ridgeline Courier — the valley: terrain, lake, runway, town, trees, clouds.
// One job: describe the world the plane flies over, and build its meshes.
// The height function is the single source of truth: physics, rings and the
// renderer all ask it where the ground is.

import { WORLD, RUNWAY } from './config.js';
import { fbm, ridged, clamp, lerp, smoothstep, mulberry32 } from './random.js';
import { createMesh, pushQuad, pushBox, pushPyramid, pushCone, pushSphere, finalize } from './geometry.js';

const LAKE = { x: -650, z: -750, radius: 380 };
const VALLEY_FLOOR = 55;

function valleyCenterX(z) {
  return 260 * Math.sin(z * 0.00045);
}

// The ground height at any (x, z), in metres. Deterministic: same seed, same valley.
export function heightAt(x, z) {
  const edge = Math.max(Math.abs(x), Math.abs(z)) / WORLD.halfSize;
  let h = 90 + fbm(x * 0.0009, z * 0.0009, 7, 4) * 120;
  // Mountain ring near the edges.
  h += ridged(x * 0.0006, z * 0.0006, 21, 4) * 640 * smoothstep(0.42, 0.95, edge);
  // A pass through the northern mountains for ring 5.
  const passD = Math.hypot(x - 400, z + 1500);
  h = lerp(h, 300, smoothstep(420, 120, passD) * 0.75);
  // Carve the valley along its winding centre line.
  const valleyD = Math.abs(x - valleyCenterX(z));
  h = lerp(VALLEY_FLOOR + fbm(x * 0.004, z * 0.004, 3, 2) * 14, h, smoothstep(70, 520, valleyD));
  // Lake basin, below the water line.
  const lakeD = Math.hypot(x - LAKE.x, z - LAKE.z);
  h = lerp(28, h, smoothstep(120, LAKE.radius, lakeD));
  // Flatten the airfield.
  const rx = clamp(x, RUNWAY.x - RUNWAY.width / 2, RUNWAY.x + RUNWAY.width / 2);
  const rz = clamp(z, RUNWAY.zStart, RUNWAY.zEnd);
  const runwayD = Math.hypot(x - rx, z - rz);
  h = lerp(WORLD.runwayElevation, h, smoothstep(30, 170, runwayD));
  return Math.max(h, 24);
}

export function isOverLake(x, z) {
  return Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.radius - 20 && heightAt(x, z) < WORLD.waterLevel;
}

// Ground the plane would hit: lake surface counts as ground over the lake.
export function groundHeight(x, z) {
  if (isOverLake(x, z)) return WORLD.waterLevel;
  return heightAt(x, z);
}

export function isOnRunway(x, z) {
  return (
    Math.abs(x - RUNWAY.x) <= RUNWAY.width / 2 + 2 &&
    z >= RUNWAY.zStart - 10 &&
    z <= RUNWAY.zEnd + 10
  );
}

// --- Colours (linear-ish 0..1 triples, tuned to look right in the shader) ---
const GRASS = [0.32, 0.5, 0.24];
const GRASS_DRY = [0.48, 0.55, 0.3];
const FOREST = [0.16, 0.32, 0.16];
const ROCK = [0.52, 0.5, 0.46];
const SNOW = [0.93, 0.95, 0.97];
const SAND = [0.78, 0.7, 0.5];

function terrainColor(x, z, h, slope) {
  const patch = fbm(x * 0.002, z * 0.002, 11, 3);
  const dry = fbm(x * 0.0013 + 40, z * 0.0013, 17, 3);
  let c = [
    lerp(GRASS[0], GRASS_DRY[0], clamp(dry * 0.5 + 0.5, 0, 1)),
    lerp(GRASS[1], GRASS_DRY[1], clamp(dry * 0.5 + 0.5, 0, 1)),
    lerp(GRASS[2], GRASS_DRY[2], clamp(dry * 0.5 + 0.5, 0, 1)),
  ];
  if (patch > 0.18) {
    const t = clamp((patch - 0.18) * 3, 0, 1);
    c = [lerp(c[0], FOREST[0], t), lerp(c[1], FOREST[1], t), lerp(c[2], FOREST[2], t)];
  }
  if (h < WORLD.waterLevel + 4) {
    const t = clamp((WORLD.waterLevel + 4 - h) / 4, 0, 1);
    c = [lerp(c[0], SAND[0], t), lerp(c[1], SAND[1], t), lerp(c[2], SAND[2], t)];
  }
  const rockT = clamp((slope - 0.35) * 2.2, 0, 1) + clamp((h - 520) / 260, 0, 1);
  const rt = clamp(rockT, 0, 1);
  c = [lerp(c[0], ROCK[0], rt), lerp(c[1], ROCK[1], rt), lerp(c[2], ROCK[2], rt)];
  const snowT = clamp((h - 780) / 120, 0, 1) * clamp(slope < 0.55 ? 1 : 0.4, 0, 1);
  c = [lerp(c[0], SNOW[0], snowT), lerp(c[1], SNOW[1], snowT), lerp(c[2], SNOW[2], snowT)];
  return c;
}

// --- Terrain mesh: a 160x160 grid, 25 m cells, smooth normals ---
export function buildTerrainGeometry() {
  const N = 160;
  const size = WORLD.halfSize * 2;
  const step = size / N;
  const mesh = createMesh();
  const heights = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const x = -WORLD.halfSize + i * step;
      const z = -WORLD.halfSize + j * step;
      heights[j * (N + 1) + i] = heightAt(x, z);
    }
  }
  const at = (i, j) => heights[clamp(j, 0, N) * (N + 1) + clamp(i, 0, N)];
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const x = -WORLD.halfSize + i * step;
      const z = -WORLD.halfSize + j * step;
      const h = heights[j * (N + 1) + i];
      // Finite-difference normal.
      const dx = (at(i + 1, j) - at(i - 1, j)) / (2 * step);
      const dz = (at(i, j + 1) - at(i, j - 1)) / (2 * step);
      const inv = 1 / Math.hypot(dx, 1, dz);
      const slope = 1 - inv; // 0 on flat ground, ~1 on cliffs
      const col = terrainColor(x, z, h, slope);
      const idx = mesh.positions.length / 3;
      mesh.positions.push(x, h, z);
      mesh.normals.push(-dx * inv, inv, -dz * inv);
      mesh.colors.push(...col);
      if (i < N && j < N) {
        const a = idx;
        const b = idx + 1;
        const c = idx + N + 2;
        const d = idx + N + 1;
        mesh.indices.push(a, d, c, a, c, b);
      }
    }
  }
  return finalize(mesh);
}

export function buildLakeGeometry() {
  const mesh = createMesh();
  const y = WORLD.waterLevel;
  const segs = 40;
  const cx = LAKE.x;
  const cz = LAKE.z;
  const r = LAKE.radius - 6;
  const center = mesh.positions.length / 3;
  mesh.positions.push(cx, y, cz);
  mesh.normals.push(0, 1, 0);
  mesh.colors.push(0.24, 0.52, 0.72);
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const idx = mesh.positions.length / 3;
    mesh.positions.push(cx + Math.cos(a) * r, y, cz + Math.sin(a) * r);
    mesh.normals.push(0, 1, 0);
    // Pale shore ring.
    const t = i % 2 === 0 ? 0.28 : 0.24;
    mesh.colors.push(t, 0.56, 0.76);
    if (i < segs) mesh.indices.push(center, idx + 1, idx);
  }
  return finalize(mesh);
}

export function buildRunwayGeometry() {
  const mesh = createMesh();
  const y = WORLD.runwayElevation + 0.4;
  const x0 = RUNWAY.x - RUNWAY.width / 2;
  const x1 = RUNWAY.x + RUNWAY.width / 2;
  const z0 = RUNWAY.zStart;
  const z1 = RUNWAY.zEnd;
  const asphalt = [0.22, 0.23, 0.25];
  const white = [0.92, 0.92, 0.88];
  pushQuad(mesh, [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [0, 1, 0], asphalt);
  // Edge lines.
  pushQuad(mesh, [[x0 + 1, y + 0.05, z0], [x0 + 3, y + 0.05, z0], [x0 + 3, y + 0.05, z1], [x0 + 1, y + 0.05, z1]], [0, 1, 0], white);
  pushQuad(mesh, [[x1 - 3, y + 0.05, z0], [x1 - 1, y + 0.05, z0], [x1 - 1, y + 0.05, z1], [x1 - 3, y + 0.05, z1]], [0, 1, 0], white);
  // Centreline dashes.
  for (let z = z0 + 20; z < z1 - 10; z += 40) {
    pushQuad(mesh, [[-1.2, y + 0.05, z], [1.2, y + 0.05, z], [1.2, y + 0.05, z + 20], [-1.2, y + 0.05, z + 20]], [0, 1, 0], white);
  }
  // Threshold bars at both ends.
  for (const zt of [z0 + 8, z1 - 20]) {
    for (let k = -3; k <= 3; k++) {
      if (k === 0) continue;
      const bx = k * 4.5;
      pushQuad(mesh, [[bx - 1.5, y + 0.05, zt], [bx + 1.5, y + 0.05, zt], [bx + 1.5, y + 0.05, zt + 12], [bx - 1.5, y + 0.05, zt + 12]], [0, 1, 0], white);
    }
  }
  return finalize(mesh);
}

export function buildTreesGeometry() {
  const mesh = createMesh();
  const rng = mulberry32(20261126);
  let placed = 0;
  let tries = 0;
  while (placed < 260 && tries < 4000) {
    tries++;
    const x = (rng() * 2 - 1) * 1900;
    const z = (rng() * 2 - 1) * 1900;
    const h = heightAt(x, z);
    if (h < 58 || h > 430) continue;
    if (isOverLake(x, z)) continue;
    if (Math.abs(x - RUNWAY.x) < 90 && z > RUNWAY.zStart - 120 && z < RUNWAY.zEnd + 120) continue;
    if (Math.abs(x - 300) < 260 && z > 550 && z < 1150) continue; // keep the town clear
    const slope = Math.abs(heightAt(x + 8, z) - heightAt(x - 8, z)) / 16;
    if (slope > 0.45) continue;
    const s = 0.8 + rng() * 0.7;
    const trunk = [0.23, 0.16, 0.1];
    const leaf = [0.14 + rng() * 0.08, 0.3 + rng() * 0.1, 0.13];
    pushBox(mesh, x, h + 1.6 * s, z, 0.9 * s, 3.2 * s, 0.9 * s, trunk);
    pushCone(mesh, x, h + 2.8 * s, z, 3.4 * s, h + 8 * s, 7, leaf);
    pushCone(mesh, x, h + 5.4 * s, z, 2.4 * s, h + 10.5 * s, 7, leaf);
    placed++;
  }
  return finalize(mesh);
}

export function buildTownGeometry() {
  const mesh = createMesh();
  const rng = mulberry32(777);
  const walls = [
    [0.85, 0.8, 0.68],
    [0.8, 0.72, 0.6],
    [0.72, 0.74, 0.78],
    [0.88, 0.78, 0.62],
  ];
  const roofs = [
    [0.62, 0.24, 0.18],
    [0.45, 0.3, 0.2],
    [0.3, 0.32, 0.38],
    [0.55, 0.4, 0.24],
  ];
  // A little village east of the runway, plus two hangars by the threshold.
  for (let i = 0; i < 18; i++) {
    const x = 150 + rng() * 320;
    const z = 620 + rng() * 420;
    const y = heightAt(x, z);
    const w = 9 + rng() * 6;
    const d = 8 + rng() * 5;
    const hgt = 5 + rng() * 3;
    const wi = i % walls.length;
    pushBox(mesh, x, y + hgt / 2, z, w, hgt, d, walls[wi]);
    pushPyramid(mesh, x, y + hgt, z, Math.max(w, d) / 2 + 0.8, y + hgt + 3.2, roofs[i % roofs.length]);
  }
  // Hangars: long boxes with a pale roof, right by the runway.
  for (const hx of [-70, -110]) {
    const y = heightAt(hx, 700);
    pushBox(mesh, hx, y + 5, 700, 26, 10, 40, [0.62, 0.66, 0.7], [0.8, 0.82, 0.85]);
    pushBox(mesh, hx, y + 2.5, 721, 20, 5, 1, [0.25, 0.28, 0.32]);
  }
  // Windsock pole + orange cone, south of the threshold.
  const wy = heightAt(26, 340);
  pushBox(mesh, 26, wy + 5, 340, 0.5, 10, 0.5, [0.85, 0.85, 0.85]);
  pushCone(mesh, 26, wy + 9.4, 340, 1.1, wy + 12.4, 6, [0.95, 0.45, 0.12]);
  return finalize(mesh);
}

// Clouds drift slowly; the geometry is static, the renderer moves the mesh.
export function buildCloudsGeometry() {
  const mesh = createMesh();
  const rng = mulberry32(4242);
  const white = [0.98, 0.98, 1.0];
  const grey = [0.82, 0.85, 0.9];
  const clouds = [];
  for (let i = 0; i < 14; i++) {
    const cx = (rng() * 2 - 1) * 1800;
    const cy = 520 + rng() * 220;
    const cz = (rng() * 2 - 1) * 1800;
    const puffs = 3 + Math.floor(rng() * 3);
    for (let p = 0; p < puffs; p++) {
      const px = cx + (rng() * 2 - 1) * 55;
      const py = cy + (rng() * 2 - 1) * 8;
      const pz = cz + (rng() * 2 - 1) * 30;
      const r = 22 + rng() * 26;
      pushSphere(mesh, px, py, pz, r, r * 0.42, r * 0.7, 8, 5, white, grey);
    }
    clouds.push({ x: cx, z: cz });
  }
  return { geometry: finalize(mesh), clouds };
}
