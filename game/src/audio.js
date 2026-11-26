// All sound is synthesised with WebAudio: a prop-engine hum whose pitch follows
// the throttle, a chime for a ring, a buzz for a miss, and a soft fanfare for a
// landing. Nothing is loaded; the context starts on the first user gesture.

export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let muted = false;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return true;
    }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    } catch {
      return false;
    }
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineGain = ctx.createGain();
    engineGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 420;
    engineOsc.connect(filter).connect(engineGain).connect(ctx.destination);
    engineOsc.start();
    return true;
  }

  function tone(freq, seconds, type, volume, when = 0, slideTo = null) {
    if (!ensure() || muted) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + seconds);
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + seconds + 0.05);
  }

  return {
    unlock() {
      ensure();
    },
    /** Call every frame while flying: the engine note tracks throttle and speed. */
    engine(throttle, speed, running) {
      if (!ctx || muted) return;
      const target = running ? 0.028 + throttle * 0.02 : 0;
      engineGain.gain.setTargetAtTime(target, ctx.currentTime, 0.12);
      engineOsc.frequency.setTargetAtTime(52 + throttle * 46 + speed * 0.35, ctx.currentTime, 0.12);
    },
    ring() {
      tone(880, 0.16, 'sine', 0.16);
      tone(1318, 0.3, 'sine', 0.14, 0.09);
    },
    miss() {
      tone(196, 0.28, 'square', 0.07, 0, 147);
    },
    stall() {
      tone(1180, 0.09, 'square', 0.05);
      tone(1180, 0.09, 'square', 0.05, 0.14);
    },
    landed() {
      tone(523, 0.22, 'triangle', 0.16);
      tone(659, 0.22, 'triangle', 0.16, 0.14);
      tone(784, 0.5, 'triangle', 0.18, 0.28);
    },
    crashed() {
      tone(140, 0.7, 'sawtooth', 0.2, 0, 38);
    },
    toggleMute() {
      muted = !muted;
      if (engineGain && ctx) engineGain.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
      return muted;
    },
    get muted() {
      return muted;
    },
  };
}
