// Ridgeline Courier — the game itself.
// One job: wire everything together — the state machine (title, flying,
// paused, landed, crashed), the frame loop, the screenshot modes, and the
// score. The flight model, renderer, HUD, sound and input live elsewhere.

import { WORLD, RUNWAY, SCORE } from './config.js';
import { heightAt } from './terrain.js';
import {
  buildTerrainGeometry,
  buildLakeGeometry,
  buildRunwayGeometry,
  buildTreesGeometry,
  buildTownGeometry,
  buildCloudsGeometry,
} from './terrain.js';
import { buildPlaneGeometry, buildPropGeometry, buildNavLightsGeometry, mergePlaneParts } from './plane.js';
import { buildCourse, buildRingGeometry } from './rings.js';
import { createFlightState, stepFlight, autopilotInput } from './physics.js';
import { createRenderer } from './render.js';
import { createHud } from './hud.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { createMesh, pushSphere, finalize } from './geometry.js';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot'); // start | play | cockpit | land (screenshots)

const canvas = document.getElementById('game-canvas');
const renderer = createRenderer(canvas);
const hud = createHud();
const audio = createAudio();
const input = createInput();
input.attach();

// --- Static world: build once, upload once ---
const course = buildCourse();
renderer.upload('terrain', buildTerrainGeometry());
renderer.upload('lake', buildLakeGeometry());
renderer.upload('runway', buildRunwayGeometry());
renderer.upload('trees', buildTreesGeometry());
renderer.upload('town', buildTownGeometry());
renderer.upload('clouds', buildCloudsGeometry().geometry);
renderer.upload('ring', buildRingGeometry());
renderer.upload('plane', mergePlaneParts(buildPlaneGeometry()));
renderer.upload('prop', buildPropGeometry());
renderer.upload('navlights', buildNavLightsGeometry());
{
  const sky = createMesh();
  pushSphere(sky, 0, 0, 0, 1, 1, 1, 24, 12, WORLD.skyTop, WORLD.skyHorizon);
  renderer.upload('sky', finalize(sky));
  const sun = createMesh();
  pushSphere(sun, 0, 0, 0, 1, 1, 1, 12, 8, [1, 1, 1], [1, 1, 1]);
  renderer.upload('sun', finalize(sun));
}

// --- Game state ---
const game = {
  mode: 'title', // title | flying | paused | landed | field | crashed
  camera: 'orbit',
  autopilot: false,
  state: createFlightState(),
  endReason: '',
  time: 0,
  lastFrame: performance.now(),
  muted: false,
  helpOpen: false,
};
window.RIDGELINE = { game, course, version: '1.0.0' };

const titleScreen = document.getElementById('title-screen');
const endScreen = document.getElementById('end-screen');
const pauseScreen = document.getElementById('pause-screen');
const helpScreen = document.getElementById('help-screen');
const hudRoot = document.getElementById('hud');
const cockpitCanvas = document.getElementById('hud-cockpit');

function show(el, on) {
  el.classList.toggle('hidden', !on);
}

function setMode(mode) {
  game.mode = mode;
  show(titleScreen, mode === 'title');
  show(endScreen, mode === 'landed' || mode === 'field' || mode === 'crashed');
  show(pauseScreen, mode === 'paused');
  show(hudRoot, mode === 'flying' || mode === 'paused');
  renderer.camera = mode === 'title' ? 'orbit' : game.camera;
  cockpitCanvas.style.display = game.camera === 'cockpit' && (mode === 'flying' || mode === 'paused') ? 'block' : 'none';
}

function startFlight() {
  game.state = createFlightState();
  for (const ring of course) ring.passed = false;
  game.autopilot = false;
  game.camera = 'chase';
  game.endReason = '';
  game.state.throttleTarget = 0;
  setMode('flying');
  hud.showMessage('FULL THROTTLE — TAKE OFF DOWN THE RUNWAY', performance.now());
}

function endFlight(mode, reason) {
  game.endReason = reason;
  if (mode === 'landed') {
    const fuelBonus = Math.round(game.state.fuel * 10);
    game.state.score += SCORE.landing + fuelBonus;
    audio.thud();
  } else if (mode === 'field') {
    game.state.score += SCORE.fieldLanding;
    audio.thud();
  } else {
    audio.crash();
  }
  setMode(mode);
  const title = document.getElementById('end-title');
  const body = document.getElementById('end-body');
  const stats = document.getElementById('end-stats');
  if (mode === 'landed') {
    title.textContent = 'MISSION COMPLETE';
    body.textContent = 'Wheels down on the runway at Ridgeline Field. The mail is delivered, the courier is a hero, and the plane is in one piece.';
  } else if (mode === 'field') {
    title.textContent = 'FIELD LANDING';
    body.textContent = 'You put her down in one piece, just not on the runway. The mail is late, but the plane — and the pilot — are fine.';
  } else {
    title.textContent = 'CRASHED';
    body.textContent = reason;
  }
  stats.textContent =
    `Score ${game.state.score.toLocaleString('en-US')} · Rings ${game.state.ringsPassed}/${course.length} · ` +
    `Time ${Math.floor(game.state.time / 60)}:${String(Math.floor(game.state.time % 60)).padStart(2, '0')} · ` +
    `Fuel ${Math.round(game.state.fuel)}%`;
}

// --- Screenshot modes: fixed, deterministic setups of the real game ---
function applyShot() {
  if (!shot) return;
  const s = game.state;
  if (shot === 'start') {
    setMode('title');
  } else if (shot === 'play') {
    for (const ring of course) ring.passed = false;
    s.x = 0;
    s.z = 500;
    s.y = heightAt(0, 500) + 130;
    s.heading = 0;
    s.pitch = -2;
    s.roll = 0;
    s.speed = 55;
    s.throttle = 0.65;
    s.throttleTarget = 0.65;
    s.airborne = true;
    game.autopilot = true;
    game.camera = 'chase';
    setMode('flying');
  } else if (shot === 'cockpit') {
    for (const ring of course) ring.passed = false;
    s.x = 0;
    s.z = 500;
    s.y = heightAt(0, 500) + 130;
    s.heading = 0;
    s.pitch = -2;
    s.roll = 0;
    s.speed = 55;
    s.throttle = 0.65;
    s.throttleTarget = 0.65;
    s.airborne = true;
    game.autopilot = true;
    game.camera = 'cockpit';
    setMode('flying');
  } else if (shot === 'land') {
    for (let i = 0; i < 9; i++) course[i].passed = true;
    s.ringsPassed = 9;
    s.x = 0;
    s.z = 1550;
    s.y = heightAt(0, 1550) + 60;
    s.heading = 0;
    s.pitch = -3;
    s.roll = 0;
    s.speed = 45;
    s.throttle = 0.4;
    s.throttleTarget = 0.4;
    s.airborne = true;
    game.autopilot = true;
    game.camera = 'chase';
    setMode('flying');
  }
}

// --- Buttons ---
document.getElementById('start-button').addEventListener('click', () => {
  audio.init();
  audio.resume();
  startFlight();
});
document.getElementById('restart-button').addEventListener('click', () => {
  audio.resume();
  startFlight();
});
document.getElementById('help-button').addEventListener('click', () => {
  game.helpOpen = true;
  show(helpScreen, true);
});
document.getElementById('close-help').addEventListener('click', () => {
  game.helpOpen = false;
  show(helpScreen, false);
});
window.addEventListener('pointerdown', () => {
  audio.init();
  audio.resume();
}, { once: true });
window.addEventListener('keydown', () => {
  audio.init();
  audio.resume();
}, { once: true });

const CRASH_TEXT = {
  impact: 'You flew into the mountain. The courier service sends its regards — and a bill for one aeroplane.',
  ground: 'The ground came up faster than the runway did. Next time, mind the vertical speed.',
  ditched: 'You ditched in the lake. The mail is soggy, the plane is sunk, and the fish are unimpressed.',
  lost: 'You flew clean off the map. The valley is behind you; the search party is on its way.',
};

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - game.lastFrame) / 1000);
  game.lastFrame = now;
  game.time += dt;
  const snap = input.snapshot();

  if (game.mode === 'title') {
    if (input.wasPressed(snap, 'Enter', 'Space')) {
      audio.init();
      audio.resume();
      startFlight();
    }
  } else if (game.mode === 'flying') {
    if (input.wasPressed(snap, 'KeyP', 'Escape')) {
      setMode('paused');
    } else {
      // Camera, autopilot, mute, help.
      if (input.wasPressed(snap, 'KeyC')) {
        game.camera = game.camera === 'chase' ? 'cockpit' : 'chase';
        renderer.camera = game.camera;
        cockpitCanvas.style.display = game.camera === 'cockpit' ? 'block' : 'none';
      }
      if (input.wasPressed(snap, 'KeyA')) {
        game.autopilot = !game.autopilot;
        hud.showMessage(game.autopilot ? 'AUTOPILOT ON — FLYING THE COURSE' : 'AUTOPILOT OFF — YOU HAVE THE STICK', now);
      }
      if (input.wasPressed(snap, 'KeyM')) {
        game.muted = !game.muted;
        audio.setMuted(game.muted);
        hud.showMessage(game.muted ? 'SOUND OFF' : 'SOUND ON', now);
      }
      if (input.wasPressed(snap, 'KeyH')) {
        game.helpOpen = !game.helpOpen;
        show(helpScreen, game.helpOpen);
      }
      if (input.wasPressed(snap, 'KeyR')) startFlight();

      let flightInput;
      if (game.autopilot) {
        const next = course[game.state.ringsPassed];
        flightInput = autopilotInput(game.state, next);
        if (!next) {
          // All rings flown: autopilot lines up on the runway.
          flightInput = autopilotInput(game.state, { x: RUNWAY.x, y: heightAt(RUNWAY.x, 600) + 30, z: 1200 });
          flightInput.throttle = 0.4;
        }
        input.throttleTarget = flightInput.throttle;
      } else {
        flightInput = { pitch: snap.pitch, roll: snap.roll, throttle: snap.throttle, brake: snap.brake };
      }
      const events = stepFlight(game.state, flightInput, dt, course);
      audio.update(game.state.throttle, game.state.speed, game.state.airborne);
      if (events.ring >= 0) {
        audio.chime();
        hud.showMessage(`RING ${events.ring + 1}/${course.length} — +${(500).toLocaleString('en-US')} PTS`, now);
      }
      if (game.state.stalled && Math.random() < dt * 2) audio.beep();
      if (events.landed) endFlight('landed');
      else if (events.fieldLanding) endFlight('field');
      else if (events.crash) endFlight('crashed', CRASH_TEXT[events.crash]);
      hud.update(game.state, course, now);
      if (game.camera === 'cockpit') hud.drawCockpitGauges(game.state);
    }
  } else if (game.mode === 'paused') {
    if (input.wasPressed(snap, 'KeyP', 'Escape', 'Enter')) {
      setMode('flying');
    }
    if (input.wasPressed(snap, 'KeyR')) startFlight();
  } else {
    // landed / field / crashed: Enter or R flies again.
    if (input.wasPressed(snap, 'Enter', 'KeyR')) startFlight();
  }

  renderer.render(game.state, course, game.time, dt);
}

applyShot();
if (!shot) setMode('title');
requestAnimationFrame(frame);
