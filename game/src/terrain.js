// The island of Skyharbor: one analytic height field, so the renderer, the physics
// and the crash test all agree about the ground. Open sea, a sandy shore, grass
// hills, one rocky ridge in the north, and a flat plateau cut for the runway.
import { RUNWAY, WORLD } from './config.js';

function smoothstep(edge0, edge1, value) {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Distance-like measure from the island centre: under 1 is on the island. */
function islandShape(x, y) {
  const dx = x / WORLD.islandRadiusX;
  const dy = y / WORLD.islandRadiusY;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Rolling hills plus the northern ridge, before the shore falloff is applied. */
function hillHeight(x, y) {
  let h = 26;
  h += 34 * Math.sin(x * 0.0011 + 1.7) * Math.cos(y * 0.0009 - 0.6);
  h += 22 * Math.sin(x * 0.0023 - 0.4) * Math.sin(y * 0.0019 + 2.1);
  h += 9 * Math.sin(x * 0.006 + y * 0.004);
  const ridge = Math.exp(-(((y - 1350) / 420) ** 2)) * Math.exp(-(((x + 250) / 1500) ** 2));
  h += 235 * ridge;
  const peak = Math.exp(-(((x - 950) / 520) ** 2 + ((y - 420) / 520) ** 2));
  h += 120 * peak;
  return h;
}

/** How strongly the flat runway plateau overrides the hills at (x, y): 1 on the strip. */
function runwayBlend(x, y) {
  const across = 1 - smoothstep(RUNWAY.halfWidth + 25, RUNWAY.halfWidth + 110, Math.abs(x - RUNWAY.centreX));
  const beyond = Math.max(RUNWAY.southY - y, y - RUNWAY.northY, 0);
  const along = 1 - smoothstep(90, 220, beyond);
  return across * along;
}

/** Ground height in metres at (x, y). Sea floor sits a few metres under the water. */
export function groundHeight(x, y) {
  const shape = islandShape(x, y);
  const shore = smoothstep(1.06, 0.82, shape);
  let h = -7 + shore * (hillHeight(x, y) + 7);
  const blend = runwayBlend(x, y);
  if (blend > 0) h = h * (1 - blend) + RUNWAY.elevation * blend;
  return h;
}

/** A short name for the surface at (x, y), used for colours and the crash report. */
export function surfaceAt(x, y) {
  if (Math.abs(x - RUNWAY.centreX) <= RUNWAY.halfWidth && y >= RUNWAY.southY && y <= RUNWAY.northY) return 'runway';
  const h = groundHeight(x, y);
  if (h <= 1.2) return 'water';
  if (h < 7) return 'sand';
  if (h > 195) return 'rock';
  if (h > 90) return 'scrub';
  return 'grass';
}

/**
 * The ring course, flown in order. Each ring faces the direction of travel, from
 * the previous gate toward the next, so threading it means flying the circuit.
 */
export const RINGS = [
  { x: 620, y: -1250, alt: 210 },
  { x: 1420, y: -350, alt: 265 },
  { x: 1330, y: 760, alt: 330 },
  { x: 480, y: 1480, alt: 385 },
  { x: -620, y: 1560, alt: 360 },
  { x: -1420, y: 760, alt: 300 },
  { x: -1500, y: -420, alt: 250 },
  { x: -760, y: -1180, alt: 205 },
  { x: 120, y: -820, alt: 175 },
  { x: 330, y: -1560, alt: 130 },
];

/** Unit vector a ring faces: from the previous point of the course to the next. */
export function ringFacing(index) {
  const prev = index === 0 ? { x: 0, y: -4300, alt: 265 } : RINGS[index - 1];
  const next = index === RINGS.length - 1 ? { x: RUNWAY.centreX, y: RUNWAY.southY, alt: RUNWAY.elevation } : RINGS[index + 1];
  const dx = next.x - prev.x;
  const dy = next.y - prev.y;
  const dz = next.alt - prev.alt;
  const len = Math.hypot(dx, dy, dz) || 1;
  return { x: dx / len, y: dy / len, z: dz / len };
}
