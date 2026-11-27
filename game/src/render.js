// Ridgeline Courier — the WebGL renderer.
// One job: draw the world. One shader, vertex colours, lambert sun light and
// distance fog; a sky dome, terrain, lake, runway, town, trees, clouds, the
// ten rings and the plane, from a chase, cockpit or title-orbit camera.

import { WORLD } from './config.js';
import { degToRad } from './random.js';
import { forwardVector, rightVector } from './physics.js';
import { RING_COLOR_NEXT, RING_COLOR_DONE, RING_COLOR_LATER } from './rings.js';

// --- Minimal column-major mat4 helpers (no library) ---
function mat4Identity() {
  return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
}

function mat4Multiply(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = s;
    }
  }
  return out;
}

function mat4Perspective(fovY, aspect, near, far) {
  const f = 1 / Math.tan(fovY / 2);
  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}

function mat4LookAt(eye, target, up) {
  const zx = eye.x - target.x;
  const zy = eye.y - target.y;
  const zz = eye.z - target.z;
  let len = Math.hypot(zx, zy, zz) || 1;
  const z = [zx / len, zy / len, zz / len];
  const xx = up.y * z[2] - up.z * z[1];
  const xy = up.z * z[0] - up.x * z[2];
  const xz = up.x * z[1] - up.y * z[0];
  len = Math.hypot(xx, xy, xz) || 1;
  const x = [xx / len, xy / len, xz / len];
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const out = new Float32Array(16);
  out[0] = x[0]; out[1] = y[0]; out[2] = z[0]; out[3] = 0;
  out[4] = x[1]; out[5] = y[1]; out[6] = z[1]; out[7] = 0;
  out[8] = x[2]; out[9] = y[2]; out[10] = z[2]; out[11] = 0;
  out[12] = -(x[0] * eye.x + x[1] * eye.y + x[2] * eye.z);
  out[13] = -(y[0] * eye.x + y[1] * eye.y + y[2] * eye.z);
  out[14] = -(z[0] * eye.x + z[1] * eye.y + z[2] * eye.z);
  out[15] = 1;
  return out;
}

// Model matrix from a position and three orthonormal basis vectors:
// local +X -> right, +Y -> up, +Z -> back (nose is -Z).
function mat4FromBasis(pos, right, up, back) {
  const out = mat4Identity();
  out[0] = right.x; out[1] = right.y; out[2] = right.z;
  out[4] = up.x; out[5] = up.y; out[6] = up.z;
  out[8] = back.x; out[9] = back.y; out[10] = back.z;
  out[12] = pos.x; out[13] = pos.y; out[14] = pos.z;
  return out;
}

function mat4Translate(x, y, z) {
  const out = mat4Identity();
  out[12] = x; out[13] = y; out[14] = z;
  return out;
}

function mat4RotateY(angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const out = mat4Identity();
  out[0] = c; out[2] = -s;
  out[8] = s; out[10] = c;
  return out;
}

function mat4RotateZ(angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const out = mat4Identity();
  out[0] = c; out[1] = s;
  out[4] = -s; out[5] = c;
  return out;
}

function mat4Scale(x, y, z) {
  const out = mat4Identity();
  out[0] = x; out[5] = y; out[10] = z;
  return out;
}

const VERT_SRC = `
attribute vec3 aPos;
attribute vec3 aNormal;
attribute vec3 aColor;
uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProj;
uniform vec3 uCamPos;
varying vec3 vColor;
varying vec3 vNormal;
varying float vDist;
void main() {
  vec4 world = uModel * vec4(aPos, 1.0);
  vColor = aColor;
  vNormal = mat3(uModel) * aNormal;
  vDist = distance(world.xyz, uCamPos);
  gl_Position = uProj * uView * world;
}`;

const FRAG_SRC = `
precision mediump float;
uniform vec3 uSun;
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
uniform float uEmissive;
uniform vec3 uTint;
varying vec3 vColor;
varying vec3 vNormal;
varying float vDist;
void main() {
  vec3 n = normalize(vNormal);
  float diff = max(dot(n, uSun), 0.0);
  vec3 col = vColor * uTint;
  if (uEmissive > 0.5) {
    col = col * 1.7;
  } else {
    col = col * (0.46 + 0.54 * diff);
  }
  float f = smoothstep(uFogNear, uFogFar, vDist);
  if (uEmissive > 0.5) f *= 0.35;
  col = mix(col, uFogColor, f);
  gl_FragColor = vec4(col, 1.0);
}`;

function compileShader(gl, type, src) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, src);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    throw new Error(`shader compile failed: ${gl.getShaderInfoLog(shader)}`);
  }
  return shader;
}

export function createRenderer(canvas) {
  // WebGL2: the terrain mesh has more than 65,535 vertices, so its index
  // buffer needs 32-bit indices, which WebGL1 only offers as an extension.
  const gl =
    canvas.getContext('webgl2', { antialias: true, preserveDrawingBuffer: true }) ||
    canvas.getContext('webgl', { antialias: true, preserveDrawingBuffer: true });
  if (!gl) throw new Error('WebGL is not available in this browser');
  const program = gl.createProgram();
  gl.attachShader(program, compileShader(gl, gl.VERTEX_SHADER, VERT_SRC));
  gl.attachShader(program, compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    throw new Error(`program link failed: ${gl.getProgramInfoLog(program)}`);
  }
  gl.useProgram(program);
  const loc = {
    aPos: gl.getAttribLocation(program, 'aPos'),
    aNormal: gl.getAttribLocation(program, 'aNormal'),
    aColor: gl.getAttribLocation(program, 'aColor'),
    uModel: gl.getUniformLocation(program, 'uModel'),
    uView: gl.getUniformLocation(program, 'uView'),
    uProj: gl.getUniformLocation(program, 'uProj'),
    uCamPos: gl.getUniformLocation(program, 'uCamPos'),
    uSun: gl.getUniformLocation(program, 'uSun'),
    uFogColor: gl.getUniformLocation(program, 'uFogColor'),
    uFogNear: gl.getUniformLocation(program, 'uFogNear'),
    uFogFar: gl.getUniformLocation(program, 'uFogFar'),
    uEmissive: gl.getUniformLocation(program, 'uEmissive'),
    uTint: gl.getUniformLocation(program, 'uTint'),
  };
  const sunDir = WORLD.sunDirection;
  const sunLen = Math.hypot(...sunDir);
  const sun = sunDir.map((v) => v / sunLen);

  const renderer = {
    gl,
    buffers: new Map(),
    camera: 'chase',
    eye: { x: 0, y: 120, z: 900 },
    propAngle: 0,
    upload(name, geo) {
      const posBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
      gl.bufferData(gl.ARRAY_BUFFER, geo.positions, gl.STATIC_DRAW);
      const nrmBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, nrmBuf);
      gl.bufferData(gl.ARRAY_BUFFER, geo.normals, gl.STATIC_DRAW);
      const colBuf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, colBuf);
      gl.bufferData(gl.ARRAY_BUFFER, geo.colors, gl.STATIC_DRAW);
      const idxBuf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.indices, gl.STATIC_DRAW);
      this.buffers.set(name, { posBuf, nrmBuf, colBuf, idxBuf, count: geo.count });
    },
    draw(name, model, opts = {}) {
      const b = this.buffers.get(name);
      if (!b) return;
      gl.uniformMatrix4fv(loc.uModel, false, model);
      gl.uniform1f(loc.uEmissive, opts.emissive ? 1 : 0);
      gl.uniform3fv(loc.uTint, opts.tint || [1, 1, 1]);
      gl.bindBuffer(gl.ARRAY_BUFFER, b.posBuf);
      gl.enableVertexAttribArray(loc.aPos);
      gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, b.nrmBuf);
      gl.enableVertexAttribArray(loc.aNormal);
      gl.vertexAttribPointer(loc.aNormal, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, b.colBuf);
      gl.enableVertexAttribArray(loc.aColor);
      gl.vertexAttribPointer(loc.aColor, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b.idxBuf);
      gl.drawElements(gl.TRIANGLES, b.count, gl.UNSIGNED_INT, 0);
    },
    resize() {
      const w = canvas.clientWidth || 1280;
      const h = canvas.clientHeight || 800;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
    },
    render(state, course, time, dt) {
      this.resize();
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      gl.clearColor(...WORLD.skyHorizon, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

      const fwd = forwardVector(state);
      const right = rightVector(state);
      // Plane up = right x forward (roll included, via the rolled right vector).
      const up = {
        x: right.y * fwd.z - right.z * fwd.y,
        y: right.z * fwd.x - right.x * fwd.z,
        z: right.x * fwd.y - right.y * fwd.x,
      };
      // Camera.
      let eye;
      let target;
      if (this.camera === 'cockpit') {
        eye = {
          x: state.x + fwd.x * 0.6,
          y: state.y + 1.05,
          z: state.z + fwd.z * 0.6,
        };
        target = { x: state.x + fwd.x * 120, y: state.y + fwd.y * 120, z: state.z + fwd.z * 120 };
        this.eye = eye;
      } else if (this.camera === 'orbit') {
        const a = time * 0.12;
        eye = {
          x: state.x + Math.cos(a) * 22,
          y: state.y + 7,
          z: state.z + Math.sin(a) * 22,
        };
        target = { x: state.x, y: state.y + 1, z: state.z };
        this.eye = eye;
      } else {
        const want = {
          x: state.x - fwd.x * 13,
          y: state.y + 3.4,
          z: state.z - fwd.z * 13,
        };
        // Chase camera chases the plane smoothly, never snapping.
        const k = 1 - Math.exp(-dt * 5);
        this.eye.x += (want.x - this.eye.x) * k;
        this.eye.y += (want.y - this.eye.y) * k;
        this.eye.z += (want.z - this.eye.z) * k;
        eye = this.eye;
        target = { x: state.x + fwd.x * 26, y: state.y + fwd.y * 26 + 1, z: state.z + fwd.z * 26 };
      }
      const aspect = canvas.width / canvas.height;
      const proj = mat4Perspective(degToRad(62), aspect, 0.5, 9000);
      const view = mat4LookAt(eye, target, { x: 0, y: 1, z: 0 });
      gl.uniformMatrix4fv(loc.uProj, false, proj);
      gl.uniformMatrix4fv(loc.uView, false, view);
      gl.uniform3fv(loc.uCamPos, [eye.x, eye.y, eye.z]);
      gl.uniform3fv(loc.uSun, sun);
      gl.uniform3fv(loc.uFogColor, WORLD.skyHorizon);
      gl.uniform1f(loc.uFogNear, WORLD.fogNear);
      gl.uniform1f(loc.uFogFar, WORLD.fogFar);

      // Sky dome: drawn first, inside-out, no fog, no depth write.
      gl.depthMask(false);
      gl.cullFace(gl.FRONT);
      const skyModel = mat4Multiply(
        mat4Translate(eye.x, eye.y, eye.z),
        mat4Scale(6000, 6000, 6000),
      );
      gl.uniform1f(loc.uFogNear, 1e9);
      gl.uniform1f(loc.uFogFar, 2e9);
      this.draw('sky', skyModel, { emissive: true });
      // Sun disc.
      const sunModel = mat4Multiply(
        mat4Translate(eye.x + sun[0] * 5200, eye.y + sun[1] * 5200, eye.z + sun[2] * 5200),
        mat4Scale(190, 190, 190),
      );
      this.draw('sun', sunModel, { emissive: true, tint: [1.0, 0.95, 0.75] });
      gl.cullFace(gl.BACK);
      gl.depthMask(true);
      gl.uniform1f(loc.uFogNear, WORLD.fogNear);
      gl.uniform1f(loc.uFogFar, WORLD.fogFar);

      const identity = mat4Identity();
      this.draw('terrain', identity);
      this.draw('lake', identity);
      this.draw('runway', identity);
      this.draw('trees', identity);
      this.draw('town', identity);
      // Clouds drift slowly east.
      const drift = ((time * 4) % 800) - 400;
      this.draw('clouds', mat4Translate(drift, 0, 0));

      // Rings: face the course direction, pulse the next one.
      for (let i = 0; i < course.length; i++) {
        const ring = course[i];
        const from = i === 0 ? { x: 0, z: 950 } : course[i - 1];
        const dx = ring.x - from.x;
        const dz = ring.z - from.z;
        const angle = Math.atan2(dx, dz);
        let scale = 1;
        let color = RING_COLOR_LATER;
        if (ring.passed) color = RING_COLOR_DONE;
        else if (i === state.ringsPassed) {
          color = RING_COLOR_NEXT;
          scale = 1 + 0.045 * Math.sin(time * 4);
        }
        const model = mat4Multiply(
          mat4Translate(ring.x, ring.y, ring.z),
          mat4Multiply(mat4RotateY(angle), mat4Scale(scale, scale, scale)),
        );
        this.draw('ring', model, { emissive: true, tint: color });
      }

      // The plane. In the cockpit the airframe is drawn too: the camera sits
      // inside the canopy, so its walls cull away and the nose, wings and
      // tail read as the view over the cowling; the propeller stays hidden
      // there, as a spinning blade would be a blur, not a bar.
      const back = { x: -fwd.x, y: -fwd.y, z: -fwd.z };
      const planeModel = mat4FromBasis(state, right, up, back);
      this.draw('plane', planeModel);
      if (this.camera !== 'cockpit') {
        this.draw('navlights', planeModel, { emissive: true });
      }
      // Propeller spins with the throttle.
      this.propAngle += (8 + state.throttle * 95) * dt;
      if (this.camera !== 'cockpit') {
        const propModel = mat4Multiply(
          planeModel,
          mat4Multiply(mat4Translate(0, 0, -3.55), mat4RotateZ(this.propAngle)),
        );
        this.draw('prop', propModel);
      }
    },
  };
  return renderer;
}
