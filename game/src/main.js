// Boot and the one loop for Skyharbor Circuit: input is read every frame, the
// flight model advances in fixed 1/60 s steps, and the renderer paints the
// chase view and instruments. Screens: title, play, paused and the end screen
// (touchdown or crash). ?seed=N fixes the clouds; ?shot=start|play|final|end
// stages a screenshot scene and sets window.__shotReady when it is painted.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createFlight, EVENT_CRASHED, EVENT_LANDED, EVENT_MISS, EVENT_RING, EVENT_STALL, PHASE_FLYING } from './flight.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 20261126;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const flight = createFlight();
const renderer = createRenderer(canvas, createRandom(seed));
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, flight);
  let painted = 0;
  function paint() {
    renderer.draw(flight.state, scene.screen, scene.best, 1.25);
    painted += 1;
    if (painted < 3) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  // The title backdrop drifts in a slow turn over the south shore.
  const backdrop = stageShot('start', flight);

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    flight.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    announce('Airborne. Fly ring 1, to the north-east.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (flight.state.score > best) {
      best = flight.state.score;
      saveBest(best);
    }
    announce(flight.state.phase === 'landed' ? `Touchdown. Score ${flight.state.score}.` : `Crashed. Score ${flight.state.score}.`);
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) audio.toggleMute();
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Flying.');
    }
  }

  function stepTitle(dt) {
    const s = flight.state;
    s.heading = (s.heading + 2.4 * dt + 360) % 360;
    const rad = (s.heading * Math.PI) / 180;
    s.x += Math.sin(rad) * s.speed * dt;
    s.y += Math.cos(rad) * s.speed * dt;
    // Keep the backdrop circling the bay south of the island.
    const dist = Math.hypot(s.x + 200, s.y + 2900);
    if (dist > 950) {
      s.x = -350;
      s.y = -3350;
      s.heading = 12;
    }
  }

  function stepPlay() {
    const events = flight.step(STEP, input.stick());
    if (events & EVENT_RING) audio.ring();
    if (events & EVENT_MISS) audio.miss();
    if (events & EVENT_STALL) audio.stall();
    if (events & EVENT_LANDED) {
      audio.landed();
      endGame();
    } else if (events & EVENT_CRASHED) {
      audio.crashed();
      endGame();
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE) {
      stepTitle(dt);
    } else if (screen === SCREEN_PLAY) {
      accumulator += dt;
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        stepPlay();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    audio.engine(flight.state.throttle, flight.state.speed, screen === SCREEN_PLAY && flight.state.phase === PHASE_FLYING);
    renderer.draw(flight.state, screen, best, now / 1000);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Skyharbor Circuit. Press Enter or click to take off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
