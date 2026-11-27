// Ridgeline Courier — world and flight constants.
// One job: every tunable number for the game lives here, so balancing never
// means hunting through the flight model, the terrain or the HUD.

export const WORLD = {
  halfSize: 2000, // terrain spans -2000..2000 m on x and z
  waterLevel: 42, // lake surface height (m)
  runwayElevation: 62, // flattened ground height under the runway
  fogNear: 600,
  fogFar: 5200,
  skyTop: [0.16, 0.42, 0.78],
  skyHorizon: [0.78, 0.88, 0.96],
  sunDirection: [0.45, 0.62, -0.55],
};

export const RUNWAY = {
  x: 0,
  zStart: 350, // south threshold (landing heading north, -z)
  zEnd: 950, // north threshold (takeoff heading north, -z)
  width: 36,
  headingDeg: 0, // runway points north
};

export const PLANE = {
  maxSpeed: 85, // m/s at full throttle (~165 kt)
  cruiseSpeed: 55,
  minSpeed: 20, // below this the wing stops flying
  stallSpeed: 27, // below this: nose drop + STALL warning
  accel: 7, // m/s^2 towards target speed
  brakeDecel: 16,
  pitchRate: 38, // deg/s at full elevator
  rollRate: 75, // deg/s at full aileron
  maxPitchDeg: 40,
  maxRollDeg: 65,
  turnRate: 0.55, // rad/s of heading per sin(roll) at reference speed
  autoLevelRate: 28, // deg/s roll returns to level with no input
  autoTrimRate: 4, // deg/s pitch drifts back toward level
  groundClearance: 1.2, // m above ground before contact
};

export const FUEL = {
  start: 100,
  idleDrain: 0.06, // %/s at throttle 0
  throttleDrain: 0.26, // extra %/s at throttle 1
  lowWarning: 25,
  emptyWarning: 10,
};

export const MISSION = {
  ringScore: 500,
  ringTimeBonus: 120, // seconds of par per ring for the time bonus
  landingScore: 1000,
  fieldLandingScore: 250,
  parSeconds: 300,
  // Ring course: x, z, height above the ground. A loop out of the valley,
  // over the lake, through the mountain pass, and back for a north landing.
  rings: [
    { x: 0, z: 100, alt: 90 },
    { x: -300, z: -400, alt: 150 },
    { x: -700, z: -800, alt: 170 },
    { x: -400, z: -1400, alt: 230 },
    { x: 400, z: -1500, alt: 260 },
    { x: 1000, z: -1100, alt: 200 },
    { x: 1300, z: -400, alt: 160 },
    { x: 1000, z: 400, alt: 130 },
    { x: 500, z: 900, alt: 110 },
    { x: 0, z: 1300, alt: 80 },
  ],
  ringRadius: 30,
  ringPassRadius: 26,
};

export const SCORE = {
  ring: 500,
  landing: 1000,
  fieldLanding: 250,
};
