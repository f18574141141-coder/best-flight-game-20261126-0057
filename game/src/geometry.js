// Ridgeline Courier — low-level triangle mesh helpers.
// One job: turn boxes, prisms and spheres into flat position/normal/color
// arrays that the renderer uploads. Everything is plain data; no WebGL here.

export function createMesh() {
  return { positions: [], normals: [], colors: [], indices: [] };
}

function pushVertex(mesh, x, y, z, nx, ny, nz, r, g, b) {
  mesh.positions.push(x, y, z);
  mesh.normals.push(nx, ny, nz);
  mesh.colors.push(r, g, b);
  return mesh.positions.length / 3 - 1;
}

function tri(mesh, a, b, c) {
  mesh.indices.push(a, b, c);
}

// One quad (two triangles) from four corners, flat-shaded with one normal.
export function pushQuad(mesh, corners, normal, color) {
  const [n0, n1, n2] = normal;
  const idx = corners.map(([x, y, z]) => pushVertex(mesh, x, y, z, n0, n1, n2, ...color));
  tri(mesh, idx[0], idx[1], idx[2]);
  tri(mesh, idx[0], idx[2], idx[3]);
}

// One triangle with its own flat normal, computed from the corners.
export function pushTri(mesh, a, b, c, color) {
  const ux = b[0] - a[0];
  const uy = b[1] - a[1];
  const uz = b[2] - a[2];
  const vx = c[0] - a[0];
  const vy = c[1] - a[1];
  const vz = c[2] - a[2];
  let nx = uy * vz - uz * vy;
  let ny = uz * vx - ux * vz;
  let nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len;
  ny /= len;
  nz /= len;
  const i0 = pushVertex(mesh, ...a, nx, ny, nz, ...color);
  const i1 = pushVertex(mesh, ...b, nx, ny, nz, ...color);
  const i2 = pushVertex(mesh, ...c, nx, ny, nz, ...color);
  tri(mesh, i0, i1, i2);
}

// Axis-aligned box centred at (cx, cy, cz) with size (sx, sy, sz).
// Each face gets its own flat normal; the top face can take another color.
export function pushBox(mesh, cx, cy, cz, sx, sy, sz, color, topColor) {
  const x0 = cx - sx / 2;
  const x1 = cx + sx / 2;
  const y0 = cy - sy / 2;
  const y1 = cy + sy / 2;
  const z0 = cz - sz / 2;
  const z1 = cz + sz / 2;
  const top = topColor || color;
  pushQuad(mesh, [[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], top);
  pushQuad(mesh, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], color);
  pushQuad(mesh, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], color);
  pushQuad(mesh, [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, -1], color);
  pushQuad(mesh, [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [1, 0, 0], color);
  pushQuad(mesh, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], color);
}

// A four-sided pyramid (roof): square base at y0, apex at (cx, y1, cz).
export function pushPyramid(mesh, cx, y0, cz, half, y1, color) {
  const x0 = cx - half;
  const x1 = cx + half;
  const z0 = cz - half;
  const z1 = cz + half;
  const apex = [cx, y1, cz];
  pushTri(mesh, [x0, y0, z1], [x1, y0, z1], apex, color);
  pushTri(mesh, [x1, y0, z0], [x0, y0, z0], apex, color);
  pushTri(mesh, [x1, y0, z1], [x1, y0, z0], apex, color);
  pushTri(mesh, [x0, y0, z0], [x0, y0, z1], apex, color);
}

// Low-poly sphere (latitude/longitude), stretched by (rx, ry, rz).
// Top vertices get colorTop, bottom ones colorBottom, blended by latitude.
export function pushSphere(mesh, cx, cy, cz, rx, ry, rz, segU, segV, colorTop, colorBottom) {
  const ringStart = [];
  for (let v = 0; v <= segV; v++) {
    const phi = (v / segV) * Math.PI;
    const y = Math.cos(phi);
    const ringR = Math.sin(phi);
    const row = [];
    for (let u = 0; u <= segU; u++) {
      const theta = (u / segU) * Math.PI * 2;
      const x = ringR * Math.cos(theta);
      const z = ringR * Math.sin(theta);
      const t = 0.5 + 0.5 * y; // 1 at top, 0 at bottom
      const col = [
        colorBottom[0] + (colorTop[0] - colorBottom[0]) * t,
        colorBottom[1] + (colorTop[1] - colorBottom[1]) * t,
        colorBottom[2] + (colorTop[2] - colorBottom[2]) * t,
      ];
      row.push(pushVertex(mesh, cx + x * rx, cy + y * ry, cz + z * rz, x, y, z, ...col));
    }
    ringStart.push(row);
  }
  for (let v = 0; v < segV; v++) {
    for (let u = 0; u < segU; u++) {
      const a = ringStart[v][u];
      const b = ringStart[v][u + 1];
      const c = ringStart[v + 1][u + 1];
      const d = ringStart[v + 1][u];
      tri(mesh, a, d, c);
      tri(mesh, a, c, b);
    }
  }
}

// A cone (n-sided) standing on y0 with apex at y1.
export function pushCone(mesh, cx, y0, cz, radius, y1, sides, color) {
  const base = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2;
    base.push([cx + Math.cos(a) * radius, y0, cz + Math.sin(a) * radius]);
  }
  const apex = [cx, y1, cz];
  const center = [cx, y0, cz];
  for (let i = 0; i < sides; i++) {
    const p = base[i];
    const q = base[(i + 1) % sides];
    pushTri(mesh, p, q, apex, color);
    pushTri(mesh, center, q, p, color);
  }
}

// A torus ring lying in the XY plane, centred on the origin, axis +Z.
// Used for the glowing course rings (rotated to face the flight path).
export function pushTorus(mesh, radius, tube, radialSegs, tubeSegs, color) {
  const ringStart = [];
  for (let i = 0; i <= radialSegs; i++) {
    const u = (i / radialSegs) * Math.PI * 2;
    const cu = Math.cos(u);
    const su = Math.sin(u);
    const row = [];
    for (let j = 0; j <= tubeSegs; j++) {
      const v = (j / tubeSegs) * Math.PI * 2;
      const cv = Math.cos(v);
      const sv = Math.sin(v);
      const x = (radius + tube * cv) * cu;
      const y = (radius + tube * cv) * su;
      const z = tube * sv;
      row.push(pushVertex(mesh, x, y, z, cv * cu, cv * su, sv, ...color));
    }
    ringStart.push(row);
  }
  for (let i = 0; i < radialSegs; i++) {
    for (let j = 0; j < tubeSegs; j++) {
      const a = ringStart[i][j];
      const b = ringStart[i][j + 1];
      const c = ringStart[i + 1][j + 1];
      const d = ringStart[i + 1][j];
      tri(mesh, a, b, c);
      tri(mesh, a, c, d);
    }
  }
}

// Convert a built mesh to typed arrays for the renderer.
export function finalize(mesh) {
  return {
    positions: new Float32Array(mesh.positions),
    normals: new Float32Array(mesh.normals),
    colors: new Float32Array(mesh.colors),
    indices: new Uint32Array(mesh.indices),
    count: mesh.indices.length,
  };
}

// Merge several finalized geometries into one (for single-draw-call scenery).
export function mergeGeometries(parts) {
  const out = createMesh();
  let base = 0;
  for (const part of parts) {
    const n = part.positions.length / 3;
    for (let i = 0; i < part.positions.length; i++) out.positions.push(part.positions[i]);
    for (let i = 0; i < part.normals.length; i++) out.normals.push(part.normals[i]);
    for (let i = 0; i < part.colors.length; i++) out.colors.push(part.colors[i]);
    for (let i = 0; i < part.indices.length; i++) out.indices.push(part.indices[i] + base);
    base += n;
  }
  return finalize(out);
}
