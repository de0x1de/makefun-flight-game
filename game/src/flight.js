// Flight model and course rules for Skyharbor Circuit: an arcade model with real
// structure — throttle, drag, banked turns, stalls — plus ring scoring, the landing
// test on Skyharbor Field's runway, and the ground test everywhere else.
import { COURSE, PLANE, RUNWAY } from './config.js';
import { RINGS, groundHeight, ringFacing, surfaceAt } from './terrain.js';

export const EVENT_RING = 1;
export const EVENT_MISS = 2;
export const EVENT_LANDED = 4;
export const EVENT_CRASHED = 8;
export const EVENT_STALL = 16;

export const PHASE_FLYING = 'flying';
export const PHASE_LANDED = 'landed';
export const PHASE_CRASHED = 'crashed';

const DEG = Math.PI / 180;

function clamp(value, lo, hi) {
  return Math.min(hi, Math.max(lo, value));
}

/** Smallest signed difference between two headings, in degrees. */
export function headingError(a, b) {
  return ((a - b + 540) % 360) - 180;
}

/** Bearing in degrees (0 = north, clockwise) from one point to another. */
export function bearingTo(x0, y0, x1, y1) {
  return (Math.atan2(x1 - x0, y1 - y0) / DEG + 360) % 360;
}

export function createFlight() {
  const state = {
    x: 0,
    y: -4300,
    alt: PLANE.startAltitude,
    heading: 0,
    pitch: 0,
    bank: 0,
    speed: PLANE.startSpeed,
    throttle: 0.62,
    vspeed: 0,
    stalled: false,
    ringIndex: 0,
    ringsPassed: 0,
    score: 0,
    elapsed: 0,
    phase: PHASE_FLYING,
    crashSurface: '',
    lastRingBonus: 0,
    ringFlash: 0, // seconds left on the "ring!" banner
    message: '',
  };
  let prevAlong = null; // signed distance to the current ring's plane, last step

  function reset() {
    state.x = 0;
    state.y = -4300;
    state.alt = PLANE.startAltitude;
    state.heading = 0;
    state.pitch = 0;
    state.bank = 0;
    state.speed = PLANE.startSpeed;
    state.throttle = 0.62;
    state.vspeed = 0;
    state.stalled = false;
    state.ringIndex = 0;
    state.ringsPassed = 0;
    state.score = 0;
    state.elapsed = 0;
    state.phase = PHASE_FLYING;
    state.crashSurface = '';
    state.lastRingBonus = 0;
    state.ringFlash = 0;
    state.message = '';
    prevAlong = null;
  }

  /** Signed distance from the aircraft to ring i's plane, along the ring's facing. */
  function alongRing(i) {
    const ring = RINGS[i];
    const f = ringFacing(i);
    return (state.x - ring.x) * f.x + (state.y - ring.y) * f.y + (state.alt - ring.alt) * f.z;
  }

  /** Sideways distance from the aircraft to ring i's centre line. */
  function radialRing(i) {
    const ring = RINGS[i];
    const along = alongRing(i);
    const f = ringFacing(i);
    const px = state.x - ring.x - f.x * along;
    const py = state.y - ring.y - f.y * along;
    const pz = state.alt - ring.alt - f.z * along;
    return Math.hypot(px, py, pz);
  }

  function checkRing(events) {
    const i = state.ringIndex;
    if (i >= RINGS.length) return events;
    const along = alongRing(i);
    if (prevAlong !== null && prevAlong < 0 && along >= 0) {
      const radial = radialRing(i);
      if (radial <= COURSE.ringRadius) {
        const bonus = Math.round(COURSE.centreBonus * (1 - radial / COURSE.ringRadius));
        state.score += COURSE.ringPoints + bonus;
        state.lastRingBonus = bonus;
        state.ringsPassed += 1;
        state.ringFlash = 1.6;
        state.message = state.ringIndex === RINGS.length - 1 ? 'Course complete — land at Skyharbor Field!' : `Ring ${state.ringsPassed} of ${RINGS.length}`;
        state.ringIndex += 1;
        prevAlong = null;
        return events | EVENT_RING;
      }
    }
    if (along > COURSE.missWindow) {
      state.message = 'Ring missed — on to the next';
      state.ringIndex += 1;
      prevAlong = null;
      return events | EVENT_MISS;
    }
    prevAlong = along;
    return events;
  }

  function checkGround(events) {
    const ground = groundHeight(state.x, state.y);
    if (state.alt > ground + 2.5) return events;
    const onStrip = Math.abs(state.x - RUNWAY.centreX) <= RUNWAY.halfWidth + 6 && state.y >= RUNWAY.southY - 10 && state.y <= RUNWAY.northY + 10;
    const gentle = state.speed <= RUNWAY.maxLandingSpeed && state.vspeed >= -RUNWAY.maxLandingSink && Math.abs(headingError(state.heading, RUNWAY.headingDeg)) <= RUNWAY.maxHeadingError;
    if (state.ringIndex >= RINGS.length && onStrip && gentle) {
      state.phase = PHASE_LANDED;
      state.alt = RUNWAY.elevation;
      const timeBonus = Math.max(0, Math.round((COURSE.parSeconds - state.elapsed) * COURSE.timeBonusPerSecond));
      state.score += COURSE.landingBonus + timeBonus;
      state.message = `Touchdown! Landing ${COURSE.landingBonus} + time bonus ${timeBonus}`;
      return events | EVENT_LANDED;
    }
    state.phase = PHASE_CRASHED;
    state.crashSurface = surfaceAt(state.x, state.y);
    state.alt = Math.max(ground, 0);
    return events | EVENT_CRASHED;
  }

  /**
   * Advance one step. `stick` is { bank: -1..1, pitch: -1..1, throttleDelta: -1..1 }:
   * bank -1 is stick left, pitch 1 is climb. Returns the event bitmask for the step.
   */
  function step(dt, stick) {
    if (state.phase !== PHASE_FLYING) return 0;
    let events = 0;
    state.elapsed += dt;
    if (state.ringFlash > 0) state.ringFlash = Math.max(0, state.ringFlash - dt);

    state.throttle = clamp(state.throttle + stick.throttleDelta * dt * 0.7, 0, 1);

    const targetBank = stick.bank * PLANE.maxBank;
    state.bank += clamp(targetBank - state.bank, -PLANE.bankRate * dt, PLANE.bankRate * dt);
    const targetPitch = stick.pitch * PLANE.maxPitch;
    state.pitch += clamp(targetPitch - state.pitch, -PLANE.pitchRate * dt, PLANE.pitchRate * dt);

    const wasStalled = state.stalled;
    state.stalled = state.speed < PLANE.minSpeed;
    if (state.stalled && !wasStalled) events |= EVENT_STALL;

    const accel = state.throttle * PLANE.accelPerThrottle - PLANE.dragPerSpeed * state.speed - Math.sin(state.pitch * DEG) * 6.5;
    state.speed = clamp(state.speed + accel * dt, 12, PLANE.maxSpeed + 12);

    const turnRate = state.bank * PLANE.turnPerBank * clamp(state.speed / PLANE.cruiseSpeed, 0.55, 1.25);
    state.heading = (state.heading + turnRate * dt + 360) % 360;

    let vspeed = Math.sin(state.pitch * DEG) * state.speed;
    if (state.stalled) vspeed -= PLANE.stallSink;
    state.vspeed = vspeed;

    const headRad = state.heading * DEG;
    state.x += Math.sin(headRad) * state.speed * dt;
    state.y += Math.cos(headRad) * state.speed * dt;
    state.alt += vspeed * dt;

    events = checkRing(events);
    events = checkGround(events);
    return events;
  }

  reset();
  return { state, reset, step, alongRing, radialRing };
}
