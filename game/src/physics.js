// Ridgeline Courier — the flight model.
// One job: turn stick, throttle and time into a plane that flies, stalls,
// turns, lands and crashes. Arcade, but with discipline: speed buys lift,
// banks turn the nose, and fuel is a decision, not a decoration.

import { PLANE, FUEL, RUNWAY, WORLD } from './config.js';
import { groundHeight, isOnRunway, isOverLake, heightAt } from './terrain.js';
import { bearingTo, ringCrossed } from './rings.js';
import { clamp, degToRad, radToDeg, angleDiff } from './random.js';

export const KNOTS_PER_MS = 1.94384;
export const FEET_PER_M = 3.28084;

export function createFlightState() {
  return {
    x: RUNWAY.x,
    y: WORLD.runwayElevation + PLANE.groundClearance,
    z: RUNWAY.zEnd - 40, // parked near the north threshold, facing north
    heading: 0,
    pitch: 0,
    roll: 0,
    speed: 0,
    throttle: 0,
    throttleTarget: 0,
    fuel: FUEL.start,
    ringsPassed: 0,
    score: 0,
    time: 0,
    stalled: false,
    engineOut: false,
    airborne: false,
    verticalSpeed: 0,
  };
}

// Unit forward vector from heading (deg, 0 = north) and pitch (deg).
export function forwardVector(state) {
  const h = degToRad(state.heading);
  const p = degToRad(state.pitch);
  return {
    x: Math.sin(h) * Math.cos(p),
    y: Math.sin(p),
    z: -Math.cos(h) * Math.cos(p),
  };
}

// Unit right vector (east of the nose) from heading and roll.
export function rightVector(state) {
  const h = degToRad(state.heading);
  const r = degToRad(state.roll);
  const right = { x: Math.cos(h), y: 0, z: Math.sin(h) };
  const fwd = forwardVector(state);
  // Rotate the level right vector around the forward axis by the roll.
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  const cross = {
    x: fwd.y * right.z - fwd.z * right.y,
    y: fwd.z * right.x - fwd.x * right.z,
    z: fwd.x * right.y - fwd.y * right.x,
  };
  return {
    x: right.x * cos + cross.x * sin,
    y: right.y * cos + cross.y * sin,
    z: right.z * cos + cross.z * sin,
  };
}

// Autopilot: gentle hands that hold the wings level, point at the target
// ring and keep a sensible speed. It commands pitch and roll *angles*
// (proportional control), never raw stick rates, so it settles instead of
// porpoising. Used by the screenshot modes and the A key.
export function autopilotInput(state, target) {
  const input = { pitch: 0, roll: 0, throttle: 0, brake: false };
  if (!target) return input;
  const bearing = bearingTo(state, target);
  const turn = angleDiff(bearing, state.heading);
  const wantRoll = clamp(turn / 1.5, -30, 30);
  input.roll = clamp((wantRoll - state.roll) / 10, -1, 1);
  const wantPitch = clamp((target.y - state.y) / 12, -10, 10);
  input.pitch = clamp((wantPitch - state.pitch) / 8, -1, 1);
  const dist = Math.hypot(target.x - state.x, target.z - state.z);
  input.throttle = dist > 400 ? 0.7 : 0.55;
  return input;
}

// One simulation step. Returns events the game loop reacts to.
export function stepFlight(state, input, dt, course) {
  const events = { ring: -1, landed: false, fieldLanding: false, crash: null };
  state.time += dt;

  // Throttle: the lever moves toward where the pilot set it.
  const throttleGoal = state.engineOut ? 0 : clamp(input.throttle ?? state.throttleTarget, 0, 1);
  state.throttleTarget = throttleGoal;
  state.throttle += clamp(throttleGoal - state.throttle, -0.6 * dt, 0.6 * dt);

  // Speed chases the throttle, brakes bite harder.
  const targetSpeed = PLANE.minSpeed + state.throttle * (PLANE.maxSpeed - PLANE.minSpeed);
  const rate = input.brake ? PLANE.brakeDecel : PLANE.accel;
  state.speed += clamp(targetSpeed - state.speed, -rate * dt, rate * dt);

  // Stall: below the wing's flying speed the nose drops and the plane sinks.
  state.stalled = state.speed < PLANE.stallSpeed && state.airborne;
  const pitchInput = state.stalled ? -0.5 : input.pitch || 0;
  state.pitch += pitchInput * PLANE.pitchRate * dt;
  if (!input.pitch) state.pitch -= Math.sign(state.pitch) * Math.min(Math.abs(state.pitch), PLANE.autoTrimRate * dt);
  state.pitch = clamp(state.pitch, -PLANE.maxPitchDeg, PLANE.maxPitchDeg);

  const rollInput = input.roll || 0;
  state.roll += rollInput * PLANE.rollRate * dt;
  if (!rollInput) state.roll -= Math.sign(state.roll) * Math.min(Math.abs(state.roll), PLANE.autoLevelRate * dt);
  state.roll = clamp(state.roll, -PLANE.maxRollDeg, PLANE.maxRollDeg);

  // A bank turns the nose; faster flight turns harder.
  state.heading += Math.sin(degToRad(state.roll)) * PLANE.turnRate * (state.speed / 45) * dt * 57.2958;
  state.heading = ((state.heading % 360) + 360) % 360;

  // Move.
  const prev = { x: state.x, y: state.y, z: state.z };
  const fwd = forwardVector(state);
  const liftFactor = state.stalled ? 0.35 : 1;
  state.x += fwd.x * state.speed * dt;
  state.y += fwd.y * state.speed * liftFactor * dt;
  state.z += fwd.z * state.speed * dt;
  if (state.stalled) state.y -= 6 * dt;
  state.verticalSpeed = fwd.y * state.speed * liftFactor - (state.stalled ? 6 : 0);
  if (state.speed > 5) state.airborne = state.y - groundHeight(state.x, state.z) > 3;

  // Fuel: throttle is thirst.
  if (state.fuel > 0) {
    state.fuel -= (FUEL.idleDrain + state.throttle * FUEL.throttleDrain) * dt;
    if (state.fuel <= 0) {
      state.fuel = 0;
      state.engineOut = true;
    }
  }

  // Ring crossings, in order.
  const next = course[state.ringsPassed];
  if (next && !next.passed) {
    const normal = { x: 0, y: 0, z: 1 }; // rings face along the course (see rings.js)
    // The ring's normal points at the incoming plane: use the bearing from
    // the previous ring (or the runway for ring 0).
    const from = state.ringsPassed === 0 ? { x: RUNWAY.x, z: RUNWAY.zEnd } : course[state.ringsPassed - 1];
    const dx = next.x - from.x;
    const dz = next.z - from.z;
    const len = Math.hypot(dx, dz) || 1;
    normal.x = dx / len;
    normal.z = dz / len;
    normal.y = 0;
    if (ringCrossed(next, prev, state, normal)) {
      next.passed = true;
      state.ringsPassed++;
      const timeBonus = Math.max(0, Math.round(120 - state.time / state.ringsPassed));
      state.score += 500 + timeBonus;
      events.ring = next.index;
    }
  }

  // Ground contact only matters once the plane has actually flown: while
  // it taxis on the runway it simply rolls along the ground.
  const ground = groundHeight(state.x, state.z);
  const clearance = state.y - ground;
  if (clearance <= PLANE.groundClearance) {
    state.y = ground + PLANE.groundClearance;
  }
  if (state.airborne && clearance <= PLANE.groundClearance) {
    const onRunway = isOnRunway(state.x, state.z);
    const gentle = Math.abs(state.verticalSpeed) <= 6 && state.speed <= 62 && Math.abs(state.roll) < 25;
    if (onRunway && gentle) {
      events.landed = true;
    } else if (!onRunway && Math.abs(state.verticalSpeed) <= 2.5 && state.speed <= 26) {
      events.fieldLanding = true;
    } else if (isOverLake(state.x, state.z) && state.y - WORLD.waterLevel <= PLANE.groundClearance + 0.5) {
      events.crash = 'ditched';
    } else {
      events.crash = state.speed > 40 ? 'impact' : 'ground';
    }
  }
  // Out of the world: turn the pilot back.
  if (Math.abs(state.x) > 2400 || Math.abs(state.z) > 2400) {
    events.crash = 'lost';
  }
  return events;
}

// Height above the ground, for the HUD's radar altimeter.
export function altitudeAGL(state) {
  return state.y - heightAt(state.x, state.z);
}
