// Keyboard and mouse flight controls. Arrows or WASD fly the plane, the mouse
// steers by where it sits from the screen's centre, and a few keys run the game.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_MUTE = 4;

const FLY_KEYS = new Set([
  'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
  'KeyA', 'KeyD', 'KeyW', 'KeyS', 'KeyQ', 'KeyE', 'Space',
]);

export function createInput(canvas) {
  const held = new Set();
  let actions = 0;
  let mouseX = null;
  let mouseY = null;
  let mouseDown = false;

  window.addEventListener('keydown', (event) => {
    if (FLY_KEYS.has(event.code)) event.preventDefault();
    if (event.repeat) return;
    held.add(event.code);
    if (event.code === 'Enter' || event.code === 'Space') actions |= ACTION_CONFIRM;
    if (event.code === 'KeyP' || event.code === 'Escape') actions |= ACTION_PAUSE;
    if (event.code === 'KeyM') actions |= ACTION_MUTE;
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());

  canvas.addEventListener('pointermove', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouseX = (event.clientX - rect.left) / rect.width - 0.5;
    mouseY = (event.clientY - rect.top) / rect.height - 0.5;
  });
  canvas.addEventListener('pointerdown', (event) => {
    mouseDown = true;
    if (event.button === 0) actions |= ACTION_CONFIRM;
  });
  window.addEventListener('pointerup', () => { mouseDown = false; });
  canvas.addEventListener('pointerleave', () => { mouseX = null; mouseY = null; });

  function down(...codes) {
    return codes.some((code) => held.has(code)) ? 1 : 0;
  }

  return {
    /** The stick for this frame: bank and pitch in -1..1, throttleDelta in -1..1. */
    stick() {
      // Bank: left keys give -1 (bank left), right keys +1.
      let bank = down('ArrowRight', 'KeyD') - down('ArrowLeft', 'KeyA');
      // Pitch: climb keys give +1, descend keys -1.
      let pitch = down('ArrowUp', 'KeyW') - down('ArrowDown', 'KeyS');
      let throttleDelta = down('ShiftLeft', 'ShiftRight', 'KeyE') - down('ControlLeft', 'KeyQ');
      if (mouseDown) throttleDelta = 1;
      if (mouseX !== null) {
        // The mouse overrides the stick while it is over the canvas: right of
        // centre banks right, above centre climbs.
        bank = Math.max(-1, Math.min(1, mouseX * 2.4));
        pitch = Math.max(-1, Math.min(1, -mouseY * 2.2));
      }
      return { bank, pitch, throttleDelta };
    },
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
