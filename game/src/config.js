// Skyharbor Circuit: every tuning number for the game lives here, in one place.
// Units are metres, metres per second and degrees unless a name says otherwise.

export const STEP = 1 / 60;

/** The aircraft: a fictional single-prop tourer, the "Kestrel K-2". */
export const PLANE = {
  minSpeed: 24, // below this the wing stalls and the nose drops
  maxSpeed: 78,
  cruiseSpeed: 46,
  accelPerThrottle: 16, // m/s^2 at full throttle before drag
  dragPerSpeed: 0.16, // m/s^2 of drag per m/s of speed
  maxPitch: 28, // degrees of climb or dive the elevator can hold
  pitchRate: 55, // degrees per second the pitch chases its target
  maxBank: 52, // degrees of bank at full stick
  bankRate: 130, // degrees per second the bank chases its target
  turnPerBank: 1.15, // heading degrees per second per degree of bank, scaled by speed below
  stallSink: 9, // extra m/s of sink while stalled
  startAltitude: 265,
  startSpeed: 47,
};

/** The island course: ten rings, then a landing back at Skyharbor Field. */
export const COURSE = {
  ringRadius: 55,
  ringPoints: 1000,
  centreBonus: 500, // extra points for threading the middle of a ring
  missWindow: 130, // metres past a ring's plane where a miss is called
  landingBonus: 2500,
  timeBonusPerSecond: 25,
  parSeconds: 300, // landing faster than this earns the time bonus
};

export const WORLD = {
  islandRadiusX: 2500,
  islandRadiusY: 2900,
  seaLevel: 0,
  viewDistance: 5200,
};

/** Skyharbor Field's runway: a flat strip on the island's south shore, pointing north. */
export const RUNWAY = {
  centreX: 0,
  southY: -1980,
  northY: -1020,
  halfWidth: 34,
  elevation: 12,
  headingDeg: 0, // land toward the north
  maxLandingSpeed: 39,
  maxLandingSink: 6.5,
  maxHeadingError: 28,
};

export const BEST_KEY = 'skyharbor-circuit-best';
