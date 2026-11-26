// The screenshot scenes behind ?shot=start|play|final|end. Each one places the
// real flight state somewhere honest on the course — the title backdrop over the
// south shore, a mid-circuit run at ring 3, the final approach to the runway,
// and the Kestrel at rest after a scored landing — so the frame is the game
// itself, staged, never drawn by hand.
import { RINGS } from './terrain.js';
import { PHASE_LANDED } from './flight.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { RUNWAY } from './config.js';

export function stageShot(name, flight) {
  const state = flight.state;
  flight.reset();
  if (name === 'play') {
    // Two rings banked away, lining up on ring 3 across the island's east shore.
    state.ringIndex = 2;
    state.ringsPassed = 2;
    state.score = 2740;
    state.elapsed = 64;
    state.x = 760;
    state.y = -180;
    state.alt = 300;
    state.heading = 38;
    state.pitch = 3;
    state.bank = 14;
    state.speed = 49;
    state.throttle = 0.68;
    state.vspeed = 2.4;
    state.message = 'Ring 3 ahead — mind the ridge beyond it';
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'final') {
    // The circuit done: on final approach, lined up with the runway, gear of
    // the HUD lit — altitude, speed and heading all in the landing window.
    state.ringIndex = RINGS.length;
    state.ringsPassed = RINGS.length;
    state.score = 12850;
    state.elapsed = 231;
    state.x = 26;
    state.y = RUNWAY.southY - 760;
    state.alt = 96;
    state.heading = 2;
    state.pitch = -6;
    state.bank = -2;
    state.speed = 34;
    state.throttle = 0.3;
    state.vspeed = -4.2;
    state.message = 'Final approach — Skyharbor Field, runway ahead';
    return { screen: SCREEN_PLAY, best: 0 };
  }
  if (name === 'end') {
    state.ringIndex = RINGS.length;
    state.ringsPassed = RINGS.length;
    state.score = 15930;
    state.elapsed = 248;
    state.x = RUNWAY.centreX + 4;
    state.y = RUNWAY.southY + 260;
    state.alt = RUNWAY.elevation;
    state.heading = 0;
    state.pitch = 0;
    state.bank = 0;
    state.speed = 0;
    state.throttle = 0;
    state.vspeed = 0;
    state.phase = PHASE_LANDED;
    state.message = 'Touchdown! Landing 2500 + time bonus 1300';
    return { screen: SCREEN_OVER, best: 14200 };
  }
  // start: the title backdrop — airborne south of the island, the whole course
  // and the runway in view, HUD lit.
  state.x = -350;
  state.y = -3350;
  state.alt = 300;
  state.heading = 12;
  state.pitch = 2;
  state.bank = 8;
  state.speed = 47;
  state.throttle = 0.62;
  return { screen: SCREEN_TITLE, best: 0 };
}
